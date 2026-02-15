import * as https from 'https';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';
import { ReviewResult, Issue } from '../types';
import { PRContext } from '../pr-fetcher';

const CONFIG_FILE = path.join(os.homedir(), '.argus', 'config.json');

export interface SlackConfig {
  webhookUrl?: string;
  channel?: string;
  notifyOn?: 'critical' | 'warning' | 'all' | 'none';
  mentionUsers?: string[];
}

export class SlackNotifier {
  /**
   * Load Slack config
   */
  static async loadConfig(): Promise<SlackConfig> {
    try {
      const data = await fs.readFile(CONFIG_FILE, 'utf-8');
      const config = JSON.parse(data);
      return config.slack || {};
    } catch {
      return {};
    }
  }

  /**
   * Save Slack config
   */
  static async saveConfig(slackConfig: SlackConfig): Promise<void> {
    try {
      const dir = path.dirname(CONFIG_FILE);
      await fs.mkdir(dir, { recursive: true });

      let config: any = {};
      try {
        const data = await fs.readFile(CONFIG_FILE, 'utf-8');
        config = JSON.parse(data);
      } catch {
        // File doesn't exist
      }

      config.slack = slackConfig;
      await fs.writeFile(CONFIG_FILE, JSON.stringify(config, null, 2));
    } catch {
      // Silently fail
    }
  }

  /**
   * Check if notification should be sent
   */
  static shouldNotify(result: ReviewResult, config: SlackConfig): boolean {
    if (!config.webhookUrl || config.notifyOn === 'none') {
      return false;
    }

    const hasCritical = result.issues.some((i) => i.severity === 'critical');
    const hasWarning = result.issues.some((i) => i.severity === 'warning');

    switch (config.notifyOn) {
      case 'critical':
        return hasCritical;
      case 'warning':
        return hasCritical || hasWarning;
      case 'all':
        return result.issues.length > 0;
      default:
        return hasCritical; // Default to critical only
    }
  }

  /**
   * Build Slack message payload
   */
  static buildMessage(result: ReviewResult, prContext: PRContext, config: SlackConfig): object {
    const critical = result.issues.filter((i) => i.severity === 'critical');
    const warnings = result.issues.filter((i) => i.severity === 'warning');
    const info = result.issues.filter((i) => i.severity === 'info');

    const emoji = critical.length > 0 ? ':rotating_light:' : warnings.length > 0 ? ':warning:' : ':white_check_mark:';
    const status = critical.length > 0 ? 'Critical Issues Found' : warnings.length > 0 ? 'Warnings Found' : 'Review Complete';

    const blocks: any[] = [
      {
        type: 'header',
        text: {
          type: 'plain_text',
          text: `${emoji} Argus Review: ${status}`,
          emoji: true,
        },
      },
      {
        type: 'section',
        fields: [
          {
            type: 'mrkdwn',
            text: `*PR:*\n<${prContext.url}|#${prContext.number} ${prContext.title}>`,
          },
          {
            type: 'mrkdwn',
            text: `*Author:*\n${prContext.author}`,
          },
        ],
      },
      {
        type: 'section',
        fields: [
          {
            type: 'mrkdwn',
            text: `*Critical:* ${critical.length}`,
          },
          {
            type: 'mrkdwn',
            text: `*Warnings:* ${warnings.length}`,
          },
          {
            type: 'mrkdwn',
            text: `*Info:* ${info.length}`,
          },
          {
            type: 'mrkdwn',
            text: `*Files:* ${prContext.stats.filesChanged}`,
          },
        ],
      },
    ];

    // Add critical issues if any
    if (critical.length > 0) {
      const issueList = critical
        .slice(0, 5)
        .map((i) => `• ${i.title} (\`${i.location.file}:${i.location.line || 1}\`)`)
        .join('\n');

      blocks.push({
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*Critical Issues:*\n${issueList}${critical.length > 5 ? `\n_...and ${critical.length - 5} more_` : ''}`,
        },
      });
    }

    // Add mentions if configured
    if (config.mentionUsers && config.mentionUsers.length > 0 && critical.length > 0) {
      const mentions = config.mentionUsers.map((u) => `<@${u}>`).join(' ');
      blocks.push({
        type: 'context',
        elements: [
          {
            type: 'mrkdwn',
            text: `cc: ${mentions}`,
          },
        ],
      });
    }

    return {
      channel: config.channel,
      blocks,
      text: `Argus Review: ${status} for PR #${prContext.number}`, // Fallback text
    };
  }

  /**
   * Send notification to Slack
   */
  static async notify(result: ReviewResult, prContext: PRContext): Promise<boolean> {
    const config = await this.loadConfig();

    if (!this.shouldNotify(result, config)) {
      return false;
    }

    const message = this.buildMessage(result, prContext, config);

    return new Promise((resolve) => {
      try {
        const url = new URL(config.webhookUrl!);

        const req = https.request(
          {
            hostname: url.hostname,
            path: url.pathname,
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
          },
          (res) => {
            resolve(res.statusCode === 200);
          }
        );

        req.on('error', () => resolve(false));
        req.write(JSON.stringify(message));
        req.end();
      } catch {
        resolve(false);
      }
    });
  }
}
