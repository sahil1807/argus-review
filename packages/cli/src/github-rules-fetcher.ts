import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export interface StandardsSource {
  type: 'github' | 'local';
  repo?: string;        // e.g., 'your-org/docs'
  branch?: string;      // e.g., 'main'
  ref?: string;         // e.g., 'v1.0' or commit SHA (overrides branch)
  path?: string;        // e.g., 'standards'
  localPath?: string;   // For local type
}

export interface RuleFile {
  path: string;
  content: string;
}

export class GitHubRulesFetcher {
  private source: StandardsSource;

  constructor(source: StandardsSource) {
    this.source = source;
  }

  /**
   * Fetch a single rule file from GitHub
   */
  async fetchFile(filePath: string): Promise<string> {
    if (this.source.type === 'local') {
      return this.fetchLocalFile(filePath);
    }

    const { repo, ref, branch, path } = this.source;

    if (!repo) {
      throw new Error('GitHub repo is required for type "github"');
    }

    const refOrBranch = ref || branch || 'main';
    const fullPath = path ? `${path}/${filePath}` : filePath;

    try {
      // Try using gh CLI first (works for private repos)
      const { stdout } = await execFileAsync(
        'gh',
        ['api', `repos/${repo}/contents/${fullPath}`, '--jq', '.content'],
        { timeout: 30000, maxBuffer: 5 * 1024 * 1024 }
      );
      return Buffer.from(stdout.replace(/\s+/g, ''), 'base64').toString('utf-8');
    } catch (ghError) {
      // Fallback to raw GitHub URL (public repos only)
      try {
        const url = `https://raw.githubusercontent.com/${repo}/${refOrBranch}/${fullPath}`;
        const { stdout } = await execFileAsync('curl', ['-fsSL', url], { timeout: 30000, maxBuffer: 5 * 1024 * 1024 });
        return stdout;
      } catch (curlError) {
        throw new Error(
          `Failed to fetch ${filePath} from GitHub. ` +
            `Make sure gh CLI is authenticated or repo is public.`
        );
      }
    }
  }

  /**
   * Fetch multiple rule files from GitHub
   */
  async fetchFiles(filePaths: string[]): Promise<RuleFile[]> {
    const results: RuleFile[] = [];

    for (const filePath of filePaths) {
      try {
        const content = await this.fetchFile(filePath);
        results.push({ path: filePath, content });
      } catch (error) {
        console.warn(`Warning: Could not fetch ${filePath}:`, error instanceof Error ? error.message : error);
      }
    }

    return results;
  }

  /**
   * Fetch rules from local filesystem (fallback)
   */
  private async fetchLocalFile(filePath: string): Promise<string> {
    const { localPath } = this.source;

    if (!localPath) {
      throw new Error('localPath is required for type "local"');
    }

    const { readFile } = await import('fs/promises');
    const { join } = await import('path');

    const fullPath = join(localPath, filePath);
    return await readFile(fullPath, 'utf-8');
  }

  /**
   * Parse rule files and extract rules as strings
   */
  static parseRules(ruleFiles: RuleFile[]): string[] {
    const allRules: string[] = [];

    for (const file of ruleFiles) {
      const rules = this.extractRulesFromMarkdown(file.content);
      allRules.push(...rules);
    }

    return allRules;
  }

  /**
   * Extract individual rules from markdown content
   * Supports both old format (ID, Category, Severity) and new LLM format [ID|origin|category]
   */
  private static extractRulesFromMarkdown(content: string): string[] {
    const rules: string[] = [];

    // Try new LLM format first: [ID|origin|category] rule text
    const lines = content.split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      const llmMatch = trimmed.match(/^\[([A-Z]+-[A-Z0-9-]+)\|(\w+)\|([^\]]+)\]\s+(.+)$/);
      if (llmMatch) {
        const [, id, origin, , ruleText] = llmMatch;
        rules.push(`[${id}] (${origin}) ${ruleText}`);
      }
    }

    // If LLM format found, return those rules
    if (rules.length > 0) {
      return rules;
    }

    // Fallback: old format with H2 headers and structured metadata
    const sections = content.split(/^## /m);

    for (const section of sections) {
      if (!section.trim()) continue;

      // Check if this looks like a rule (has ID, Category, Severity)
      if (
        section.includes('**ID:**') &&
        section.includes('**Category:**') &&
        section.includes('**Severity:**')
      ) {
        // Extract the rule statement (under ### Rule)
        const ruleMatch = section.match(/### Rule\s+(.*?)(?=\s+###|\n\n|$)/s);
        if (ruleMatch) {
          rules.push(ruleMatch[1].trim());
        }
      }
    }

    // If no structured rules found, return the whole content as one rule block
    if (rules.length === 0) {
      return [content];
    }

    return rules;
  }

  /**
   * Check if gh CLI is available
   */
  static async checkGhCLI(): Promise<boolean> {
    try {
      await execFileAsync('gh', ['--version']);
      return true;
    } catch {
      return false;
    }
  }
}
