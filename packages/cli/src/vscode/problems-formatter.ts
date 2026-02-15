import { Issue } from '../types';
import chalk from 'chalk';
import * as fs from 'fs/promises';
import * as path from 'path';
import { SARIFFormatter } from '../output/sarif-formatter';

/**
 * VSCode Problems Panel Output Formatter
 *
 * VSCode's built-in terminal problem matcher recognizes this format:
 *   file:line:column: severity: message
 *
 * Example:
 *   src/index.ts:42:1: error: Missing error handling
 *   src/index.ts:56:1: warning: Consider adding type annotation
 *
 * When running in VSCode's integrated terminal, these will:
 * - Appear in the Problems panel
 * - Be clickable to navigate to the exact line
 * - Show with appropriate severity icons
 */
export class ProblemsFormatter {
  /**
   * Output issues in VSCode Problems Panel format
   * This should be called after the worktree is created so paths are relative to it
   */
  static output(issues: Issue[], worktreePath?: string): void {
    if (issues.length === 0) {
      console.log(chalk.green('\nNo issues found!'));
      return;
    }

    console.log(chalk.bold.cyan('\n--- ISSUES (VSCode Problems Panel Format) ---\n'));

    let criticalCount = 0;
    let warningCount = 0;
    let infoCount = 0;

    for (const issue of issues) {
      const line = this.formatIssue(issue, worktreePath);
      console.log(line);

      if (issue.severity === 'critical') criticalCount++;
      else if (issue.severity === 'warning') warningCount++;
      else infoCount++;
    }

    console.log(chalk.bold.cyan('\n--- END ISSUES ---'));
    console.log();
    console.log(
      `Summary: ${chalk.red(criticalCount + ' errors')} | ` +
        `${chalk.yellow(warningCount + ' warnings')} | ` +
        `${chalk.blue(infoCount + ' info')}`
    );
    console.log();
  }

  /**
   * Format a single issue in VSCode Problems format
   * Format: file:line:column: severity: message
   */
  static formatIssue(issue: Issue, worktreePath?: string): string {
    const file = issue.location.file;
    const line = issue.location.line || 1;
    const column = 1; // We don't have column info, default to 1

    // Map severity to VSCode-recognized keywords
    const severity = this.mapSeverity(issue.severity);

    // Create issue ID for tracking
    const issueId = this.createIssueId(issue);

    // Format: file:line:column: severity: [ID] message
    return `${file}:${line}:${column}: ${severity}: [${issueId}] ${issue.title}`;
  }

  /**
   * Map our severity levels to VSCode-recognized keywords
   * VSCode recognizes: "error", "warning", "info"
   */
  private static mapSeverity(severity: 'critical' | 'warning' | 'info'): string {
    switch (severity) {
      case 'critical':
        return 'error';
      case 'warning':
        return 'warning';
      case 'info':
        return 'info';
      default:
        return 'info';
    }
  }

  /**
   * Create a short issue ID for tracking
   */
  private static createIssueId(issue: Issue): string {
    const prefix = issue.severity === 'critical' ? 'CRIT' : issue.severity === 'warning' ? 'WARN' : 'INFO';

    // Create a short hash from the title
    const hash = issue.title
      .split(' ')
      .map((w) => w[0] || '')
      .join('')
      .toUpperCase()
      .slice(0, 4);

    const line = issue.location.line || 0;
    return `${prefix}-${hash}-${line}`;
  }

  /**
   * Output issues as JSON for programmatic consumption
   */
  static outputJSON(issues: Issue[]): void {
    const formatted = issues.map((issue) => ({
      file: issue.location.file,
      line: issue.location.line || 1,
      column: 1,
      severity: this.mapSeverity(issue.severity),
      message: issue.title,
      description: issue.description,
      suggestion: issue.suggestion,
      category: issue.category,
    }));

    console.log(JSON.stringify(formatted, null, 2));
  }

  /**
   * Output as SARIF format (Static Analysis Results Interchange Format)
   * This is a more standardized format that many tools can consume
   */
  static outputSARIF(issues: Issue[], prUrl: string): void {
    const sarif = {
      $schema: 'https://raw.githubusercontent.com/oasis-tcs/sarif-spec/master/Schemata/sarif-schema-2.1.0.json',
      version: '2.1.0',
      runs: [
        {
          tool: {
            driver: {
              name: 'pr-review',
              version: '2.0.0',
              informationUri: 'https://github.com/sahil1807/argus-review',
              rules: this.extractRules(issues),
            },
          },
          results: issues.map((issue, idx) => ({
            ruleId: `${issue.category}-${idx}`,
            level: this.mapSeverityToSARIF(issue.severity),
            message: {
              text: issue.title + (issue.description ? '\n\n' + issue.description : ''),
            },
            locations: [
              {
                physicalLocation: {
                  artifactLocation: {
                    uri: issue.location.file,
                  },
                  region: {
                    startLine: issue.location.line || 1,
                    startColumn: 1,
                  },
                },
              },
            ],
          })),
        },
      ],
    };

    console.log(JSON.stringify(sarif, null, 2));
  }

  private static extractRules(issues: Issue[]): Array<{ id: string; name: string; shortDescription: { text: string } }> {
    const categories = new Set(issues.map((i) => i.category));
    return Array.from(categories).map((cat, idx) => ({
      id: `${cat}-${idx}`,
      name: cat,
      shortDescription: { text: `Issues related to ${cat}` },
    }));
  }

  private static mapSeverityToSARIF(severity: 'critical' | 'warning' | 'info'): string {
    switch (severity) {
      case 'critical':
        return 'error';
      case 'warning':
        return 'warning';
      case 'info':
        return 'note';
      default:
        return 'none';
    }
  }

  /**
   * Save SARIF file to disk for VSCode SARIF Viewer
   * Returns the path to the saved file
   *
   * Now uses the enhanced SARIFFormatter with AI fix prompts
   */
  static async saveSARIF(issues: Issue[], prUrl: string, outputDir: string): Promise<string> {
    return SARIFFormatter.generate(issues, prUrl, outputDir);
  }
}
