import * as fs from 'fs/promises';
import * as path from 'path';

const RULES_FILENAME = '.argusrules';

export interface CustomRule {
  name: string;
  description: string;
  pattern?: string; // File pattern to match
  severity?: 'critical' | 'warning' | 'info';
  check: string; // What to check for
}

export interface ArgusRulesConfig {
  extends?: string; // Base ruleset to extend
  rules?: CustomRule[];
  ignore?: string[]; // Files to ignore
  focusAreas?: string[];
  customPrompt?: string; // Additional prompt text
}

export class CustomRules {
  /**
   * Find .argusrules file in project
   */
  static async findRulesFile(startDir?: string): Promise<string | null> {
    let dir = startDir || process.cwd();

    // Walk up the directory tree
    for (let i = 0; i < 10; i++) {
      const rulesPath = path.join(dir, RULES_FILENAME);
      try {
        await fs.access(rulesPath);
        return rulesPath;
      } catch {
        const parent = path.dirname(dir);
        if (parent === dir) break;
        dir = parent;
      }
    }

    return null;
  }

  /**
   * Load custom rules from .argusrules
   */
  static async load(startDir?: string): Promise<ArgusRulesConfig | null> {
    const rulesPath = await this.findRulesFile(startDir);
    if (!rulesPath) return null;

    try {
      const content = await fs.readFile(rulesPath, 'utf-8');

      // Support both JSON and YAML-like format
      if (content.trim().startsWith('{')) {
        return JSON.parse(content);
      }

      // Simple key-value parsing for non-JSON
      return this.parseSimpleFormat(content);
    } catch {
      return null;
    }
  }

  /**
   * Parse simple format (similar to .cursorrules)
   */
  private static parseSimpleFormat(content: string): ArgusRulesConfig {
    const config: ArgusRulesConfig = {};
    const rules: CustomRule[] = [];

    const lines = content.split('\n');
    let currentRule: Partial<CustomRule> | null = null;

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;

      // Check for rule definition
      if (trimmed.startsWith('- ')) {
        if (currentRule && currentRule.name && currentRule.check) {
          rules.push(currentRule as CustomRule);
        }
        currentRule = { name: trimmed.slice(2), check: '', severity: 'warning' };
      } else if (currentRule) {
        // Add to current rule's check
        currentRule.check = (currentRule.check || '') + trimmed + '\n';
      } else if (trimmed.startsWith('ignore:')) {
        config.ignore = trimmed
          .slice(7)
          .split(',')
          .map((s) => s.trim());
      } else if (trimmed.startsWith('focus:')) {
        config.focusAreas = trimmed
          .slice(6)
          .split(',')
          .map((s) => s.trim());
      }
    }

    // Add last rule
    if (currentRule && currentRule.name && currentRule.check) {
      rules.push(currentRule as CustomRule);
    }

    if (rules.length > 0) {
      config.rules = rules;
    }

    return config;
  }

  /**
   * Convert rules to prompt additions
   */
  static toPromptAdditions(config: ArgusRulesConfig): string {
    const lines: string[] = [];

    if (config.customPrompt) {
      lines.push(config.customPrompt);
      lines.push('');
    }

    if (config.rules && config.rules.length > 0) {
      lines.push('## Project-Specific Rules');
      lines.push('');
      lines.push('Apply these additional rules during review:');
      lines.push('');

      for (const rule of config.rules) {
        lines.push(`### ${rule.name}`);
        if (rule.description) {
          lines.push(rule.description);
        }
        lines.push(rule.check);
        lines.push('');
      }
    }

    return lines.join('\n');
  }

  /**
   * Create sample .argusrules file
   */
  static async createSample(dir: string): Promise<void> {
    const sample = `# Argus Custom Rules
# Place this file in your project root

# Files to ignore during review
ignore: node_modules/**, dist/**, *.test.ts

# Focus areas for this project
focus: security, performance, architecture

# Custom rules
- No hardcoded secrets
  Check for any hardcoded API keys, passwords, or secrets.
  Flag any string that looks like a credential.
  Severity: critical

- Async error handling
  Ensure all async functions have proper try/catch blocks.
  Check for unhandled promise rejections.

- Database queries
  All database queries should use parameterized statements.
  Check for SQL injection vulnerabilities.
`;

    await fs.writeFile(path.join(dir, RULES_FILENAME), sample);
  }

  /**
   * Get ignore patterns
   */
  static getIgnorePatterns(config: ArgusRulesConfig | null): string[] {
    const defaults = ['node_modules/**', 'dist/**', 'build/**', '*.min.js', 'package-lock.json'];

    if (!config?.ignore) return defaults;

    return [...defaults, ...config.ignore];
  }
}
