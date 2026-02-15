import { ReviewConfig } from './types';
import { AITool } from './ai-invoker';
import { StandardsSource, GitHubRulesFetcher } from './github-rules-fetcher';
import { ConfigFetcher } from './config-fetcher';
import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';

export interface PRReviewConfig extends Omit<ReviewConfig, 'apiKey' | 'model'> {
  aiTool?: AITool;
  standardsSource?: StandardsSource;
  rules?: {
    always?: string[];
    contextual?: Record<string, string[]>;
    files?: string[];
  };
  reviewTemplate?: string;
}

export class PRConfigLoader {
  /**
   * Load config from GitHub repository for a specific PR
   * Falls back to local config if GitHub fetch fails
   */
  static async loadFromGitHub(prUrl: string): Promise<PRReviewConfig> {
    // Load global defaults first
    const globalDefaults = this.loadGlobalDefaults();

    try {
      // Fetch repo-specific config from GitHub
      const config = await ConfigFetcher.fetchConfigForPR(prUrl, globalDefaults);
      return config;
    } catch (error: any) {
      // Don't log full error stack for file not found cases
      if (error.message?.includes('Not Found') || error.message?.includes('404')) {
        // Silently use defaults when config doesn't exist
        return globalDefaults;
      }
      console.warn('Could not fetch config from GitHub, using defaults');
      return globalDefaults;
    }
  }

  /**
   * Load global defaults from local config file or hardcoded defaults
   */
  static loadGlobalDefaults(configPath?: string): PRReviewConfig {
    const config: PRReviewConfig = {
      aiTool: undefined, // Will be selected at runtime
      outputDir: './reviews',
      focusAreas: ['architecture', 'security', 'performance', 'cross-module-impact', 'technical-debt'],
      customRules: [],
      excludePatterns: ['node_modules/**', 'dist/**', 'build/**', '*.min.js', 'package-lock.json'],
    };

    // Try to load from local global config file (optional)
    const configFile = configPath || this.findConfigFile();
    if (configFile && existsSync(configFile)) {
      try {
        const fileConfig = JSON.parse(readFileSync(configFile, 'utf-8'));
        Object.assign(config, fileConfig);
      } catch (error) {
        console.warn(`Warning: Could not parse config file ${configFile}`);
      }
    }

    // Load custom rules from .cursorrules or similar (if no GitHub source configured)
    if (!config.standardsSource) {
      const customRulesFile = this.findCustomRulesFile();
      if (customRulesFile) {
        const rules = this.parseCustomRules(customRulesFile);
        config.customRules = [...(config.customRules || []), ...rules];
      }
    }

    return config;
  }

  /**
   * Legacy method - loads config from local filesystem only
   * @deprecated Use loadFromGitHub() instead
   */
  static load(configPath?: string): PRReviewConfig {
    return this.loadGlobalDefaults(configPath);
  }

  /**
   * Load rules from GitHub standards repository
   */
  static async loadRulesFromGitHub(config: PRReviewConfig): Promise<string[]> {
    if (!config.standardsSource) {
      return config.customRules || [];
    }

    const fetcher = new GitHubRulesFetcher(config.standardsSource);
    const filesToFetch: string[] = [];

    // Determine which files to fetch
    if (config.rules?.files) {
      // Manual file selection
      filesToFetch.push(...config.rules.files);
    } else {
      // Auto-selection: always load critical rules
      if (config.rules?.always) {
        filesToFetch.push(...config.rules.always);
      } else {
        // Default: load LLM-optimized standard rules (P0 + P1)
        filesToFetch.push('_llm/standard.md');
      }

      // Context-aware loading (simplified for now, can be enhanced later)
      if (config.rules?.contextual) {
        // Load all contextual rules for now
        // TODO: Make this smarter based on PR context
        for (const files of Object.values(config.rules.contextual)) {
          filesToFetch.push(...files);
        }
      }
    }

    // Fetch files from GitHub
    const ruleFiles = await fetcher.fetchFiles(filesToFetch);

    // Parse and extract rules
    const rules = GitHubRulesFetcher.parseRules(ruleFiles);

    // Combine with any local custom rules
    return [...rules, ...(config.customRules || [])];
  }

  private static findConfigFile(): string | null {
    const possiblePaths = ['.codereview.json', '.codereviewrc', 'codereview.config.json'];

    for (const path of possiblePaths) {
      const fullPath = resolve(process.cwd(), path);
      if (existsSync(fullPath)) {
        return fullPath;
      }
    }

    return null;
  }

  private static findCustomRulesFile(): string | null {
    const possiblePaths = [
      // New: LLM-optimized rules (preferred)
      'docs/standards/_llm/standard.md',
      'docs/standards/_llm/critical.md',
      // Legacy
      '.cursorrules',
      '.windsurfrules',
      '.github/review-guidelines.md',
      'ARCHITECTURE.md',
    ];

    for (const path of possiblePaths) {
      const fullPath = resolve(process.cwd(), path);
      if (existsSync(fullPath)) {
        return fullPath;
      }
    }

    return null;
  }

  private static parseCustomRules(filePath: string): string[] {
    try {
      const content = readFileSync(filePath, 'utf-8');
      const rules: string[] = [];

      const lines = content.split('\n');
      for (const line of lines) {
        const trimmed = line.trim();

        // New LLM format: [ID|origin|category] rule text
        const llmMatch = trimmed.match(/^\[([A-Z]+-[A-Z0-9-]+)\|(\w+)\|([^\]]+)\]\s+(.+)$/);
        if (llmMatch) {
          const [, id, origin, , ruleText] = llmMatch;
          rules.push(`[${id}] (${origin}) ${ruleText}`);
          continue;
        }

        // Legacy: bullet points or numbered lists
        const match = trimmed.match(/^[-*•]\s+(.+)$/) || trimmed.match(/^\d+\.\s+(.+)$/);
        if (match) {
          rules.push(match[1]);
        }
      }

      // If no structured rules found, return first few paragraphs
      if (rules.length === 0) {
        const paragraphs = content.split('\n\n').filter((p) => p.trim().length > 0);
        return paragraphs.slice(0, 5);
      }

      return rules;
    } catch (error) {
      return [];
    }
  }

  static createSampleConfig(): string {
    return JSON.stringify(
      {
        aiTool: 'claude',
        outputDir: './reviews',
        standardsSource: {
          type: 'github',
          repo: 'your-org/your-repo',
          branch: 'main',
          path: 'standards',
        },
        rules: {
          always: ['_llm/standard.md'],
        },
        reviewTemplate: 'architecture',
        focusAreas: ['architecture', 'security', 'performance', 'cross-module-impact', 'technical-debt'],
        customRules: [],
        excludePatterns: ['node_modules/**', 'dist/**', 'build/**', '*.min.js'],
      },
      null,
      2
    );
  }
}
