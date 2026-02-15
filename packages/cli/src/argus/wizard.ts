import prompts from 'prompts';
import chalk from 'chalk';
import ora from 'ora';

import { PRFetcher, PRContext } from '../pr-fetcher';

// Handle Ctrl+C in prompts
const onCancel = () => {
  process.emit('SIGINT', 'SIGINT');
};
import { PRConfigLoader } from '../pr-config';
import { ClaudeModel } from '../model-router';
import { ReviewTemplate } from '../template-selector';
import { FocusArea, ReviewResult } from '../types';
import { ReviewCache, CachedReview } from './cache';
import { Defaults, WizardDefaults } from './defaults';
import { AITool } from '../ai-invoker';
import { Prerequisites } from './prerequisites';

// ═══════════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════════

export type ReviewRigor = 'quick' | 'standard' | 'thorough';

export type PRType = 'schema' | 'spec' | 'code' | 'mixed';

export interface RigorConfig {
  name: string;
  description: string;
  defaultFocusAreas: FocusArea[];
  promptModifier: string;
  recommendedModel: ClaudeModel;
}

export interface WizardResult {
  prUrl: string;
  prContext: PRContext;
  prType: PRType;
  rules: string[];
  focusAreas: FocusArea[];
  rigor: ReviewRigor;
  aiTool?: AITool;
  model?: ClaudeModel;
  template: ReviewTemplate;
  // Cache-related fields
  fromCache?: boolean;
  cachedResult?: ReviewResult;
  customRules?: string[];
}

// ═══════════════════════════════════════════════════════════════════
// CONSTANTS
// ═══════════════════════════════════════════════════════════════════

export const RIGOR_CONFIGS: Record<ReviewRigor, RigorConfig> = {
  quick: {
    name: 'Quick',
    description: 'Critical issues only (~30s)',
    defaultFocusAreas: ['security'],
    promptModifier: 'Focus ONLY on critical security and data integrity issues. Be concise. Maximum 5 issues.',
    recommendedModel: 'claude-haiku-3.5',
  },
  standard: {
    name: 'Standard',
    description: 'Balanced review (~1-2min)',
    defaultFocusAreas: ['architecture', 'security', 'performance'],
    promptModifier: 'Provide a balanced review covering important issues.',
    recommendedModel: 'claude-sonnet-4.5',
  },
  thorough: {
    name: 'Thorough',
    description: 'Deep analysis (~3-5min)',
    defaultFocusAreas: ['architecture', 'security', 'performance', 'cross-module-impact', 'technical-debt'],
    promptModifier: 'Perform comprehensive analysis. Include all issues including minor improvements and suggestions.',
    recommendedModel: 'claude-opus-4.5',
  },
};

const FOCUS_AREA_LABELS: Record<FocusArea, { label: string; description: string }> = {
  architecture: {
    label: 'Architecture',
    description: 'Module boundaries, dependencies, design patterns',
  },
  security: {
    label: 'Security',
    description: 'Vulnerabilities, data protection, auth issues',
  },
  performance: {
    label: 'Performance',
    description: 'Indexes, queries, caching, bottlenecks',
  },
  'cross-module-impact': {
    label: 'Cross-module impact',
    description: 'Effects on other parts of the system',
  },
  'technical-debt': {
    label: 'Technical debt',
    description: 'Code quality, maintainability, cleanup',
  },
};

const PR_TYPE_SUGGESTED_FOCUS: Record<PRType, FocusArea[]> = {
  schema: ['security', 'performance', 'architecture'],
  spec: ['architecture', 'cross-module-impact'],
  code: ['security', 'performance', 'architecture'],
  mixed: ['architecture', 'security', 'performance', 'cross-module-impact'],
};

// ═══════════════════════════════════════════════════════════════════
// WIZARD CLASS
// ═══════════════════════════════════════════════════════════════════

export class ReviewWizard {
  /**
   * Run the full wizard flow
   */
  static async run(initialPrUrl?: string): Promise<WizardResult | null> {
    // Step 1: PR URL
    const prUrl = initialPrUrl || (await this.promptPRUrl());
    if (!prUrl) return null;

    // Fetch PR details
    console.log();
    const spinner = ora({ text: 'Fetching PR details...', prefixText: '     ' }).start();
    let prContext: PRContext;

    try {
      prContext = await PRFetcher.fetchPR(prUrl);
      spinner.succeed(chalk.green(`PR #${prContext.number}: ${prContext.title}`));
      console.log(chalk.dim(`            ${prContext.author} • ${prContext.stats.filesChanged} files • +${prContext.stats.additions}/-${prContext.stats.deletions}`));
    } catch (error: any) {
      spinner.fail(chalk.red(error.message));
      return null;
    }

    // Check for cached review
    const cachedData = await ReviewCache.findForPR(prUrl);
    if (cachedData) {
      const cacheChoice = await this.promptCacheChoice(cachedData.age, cachedData.cached);
      if (cacheChoice === 'use-cached') {
        // Return cached result
        return {
          prUrl,
          prContext,
          prType: 'code', // Default, will be overridden
          rules: [],
          focusAreas: ['architecture', 'security', 'performance'],
          rigor: 'standard',
          aiTool: 'claude',
          model: 'claude-sonnet-4.5',
          template: 'code-review',
          fromCache: true,
          cachedResult: cachedData.cached.result,
        };
      }
      // User chose to start fresh, continue with wizard
    }

    // Step 2: Ruleset
    const rules = await this.promptRuleset(prUrl);

    // Step 3: PR Type Detection
    const prType = this.detectPRType(prContext);
    await this.displayPRType(prType, prContext);

    // Step 4: Focus Areas
    const focusAreas = await this.promptFocusAreas(prType);
    if (!focusAreas || focusAreas.length === 0) return null;

    // Step 5: Rigor Level
    const rigor = await this.promptRigor();
    if (!rigor) return null;

    // Step 6: AI Tool Selection
    const aiTool = await this.promptAITool();
    if (!aiTool) return null;

    // Step 7: Model Selection (Claude only)
    let model: ClaudeModel | undefined;
    if (aiTool === 'claude') {
      const selectedModel = await this.promptModel(prType, rigor);
      if (!selectedModel) return null;
      model = selectedModel;
    }

    // Determine template from PR type
    const template = this.getTemplateForPRType(prType);

    return {
      prUrl,
      prContext,
      prType,
      rules,
      focusAreas,
      rigor,
      aiTool,
      model,
      template,
    };
  }

  /**
   * Step 1: Prompt for PR URL
   */
  static async promptPRUrl(): Promise<string | null> {
    console.log(chalk.dim('     Enter GitHub PR (URL, org/repo#123, #123, or 123)\n'));

    const response = await prompts(
      {
        type: 'text',
        name: 'url',
        message: chalk.white('>'),
        validate: (value) => {
          if (!value) return 'PR reference is required';

          // Accept full GitHub URL
          if (value.includes('github.com') && value.includes('/pull/')) {
            return true;
          }

          // Accept org/repo#123 format
          if (/^[^/]+\/[^#]+#\d+$/.test(value)) {
            return true;
          }

          // Accept #123 format
          if (/^#\d+$/.test(value)) {
            return true;
          }

          // Accept just number
          if (/^\d+$/.test(value)) {
            return true;
          }

          return 'Valid formats: URL, org/repo#123, #123, or 123';
        },
      },
      { onCancel }
    );

    return response.url || null;
  }

  /**
   * Prompt user to use cached review or start fresh
   */
  static async promptCacheChoice(age: string, cached: CachedReview): Promise<'use-cached' | 'start-fresh'> {
    const issueCount = cached.result.issues.length;
    const critical = cached.result.issues.filter((i) => i.severity === 'critical').length;
    const warnings = cached.result.issues.filter((i) => i.severity === 'warning').length;

    console.log();
    console.log(chalk.yellow(`     Found cached review from ${age}`));
    console.log(chalk.dim(`            ${critical} critical, ${warnings} warnings, ${issueCount - critical - warnings} info`));
    console.log();

    const response = await prompts(
      {
        type: 'select',
        name: 'choice',
        message: chalk.white('Use cached review?'),
        choices: [
          {
            title: chalk.green('Use cached review (Recommended)'),
            value: 'use-cached',
            description: 'Skip analysis, view previous results',
          },
          {
            title: chalk.white('Start fresh analysis'),
            value: 'start-fresh',
            description: 'Run new analysis with current settings',
          },
        ],
        initial: 0,
        hint: ' ',
      },
      { onCancel }
    );

    return response.choice || 'start-fresh';
  }

  /**
   * Step 2: Load and optionally customize ruleset
   */
  static async promptRuleset(prUrl: string): Promise<string[]> {
    const spinner = ora({ text: 'Loading rules...', prefixText: '     ' }).start();

    try {
      const config = await PRConfigLoader.loadFromGitHub(prUrl);
      const rules = await PRConfigLoader.loadRulesFromGitHub(config);

      spinner.succeed(chalk.green(`${rules.length} rules loaded`));

      // Show loaded rules source
      if (config.standardsSource) {
        const source = config.standardsSource;
        if (source.type === 'github') {
          console.log(chalk.dim(`            Source: ${source.repo}/${source.path || 'standards'}`));
        }
      }

      console.log();

      // Ask if user wants to customize
      const response = await prompts(
        {
          type: 'select',
          name: 'action',
          message: chalk.white('Ruleset'),
          choices: [
            { title: chalk.green('Use loaded rules (Recommended)'), value: 'default' },
            { title: chalk.dim('Specify custom ruleset URL'), value: 'custom' },
            { title: chalk.dim('Load from local .codereview.json'), value: 'local' },
          ],
          hint: ' ',
        },
        { onCancel }
      );

      if (response.action === 'custom') {
        const customResponse = await prompts(
          {
            type: 'text',
            name: 'url',
            message: 'Ruleset URL (GitHub raw URL or local path)',
          },
          { onCancel }
        );
        // TODO: Load from custom URL
        console.log(chalk.yellow('     Custom ruleset loading not yet implemented, using defaults'));
      }

      return rules;
    } catch (error: any) {
      spinner.warn(chalk.yellow('Could not load remote rules, using defaults'));
      return [];
    }
  }

  /**
   * Step 3: Detect PR type from changed files
   */
  static detectPRType(prContext: PRContext): PRType {
    const hasSchemaFiles = prContext.changedFiles.some(
      (file) =>
        file.path.includes('DATABASE_SCHEMA') ||
        file.path.includes('schema.prisma') ||
        file.path.includes('/schema/') ||
        file.path.includes('migrations/')
    );

    const hasSpecFiles = prContext.changedFiles.some(
      (file) =>
        file.path.startsWith('spec/') ||
        file.path.includes('/spec/') ||
        file.path.startsWith('docs/spec/') ||
        file.path.includes('ADR-') ||
        file.path.includes('ARCHITECTURE')
    );

    const hasCodeFiles = prContext.changedFiles.some(
      (file) =>
        file.path.endsWith('.ts') ||
        file.path.endsWith('.js') ||
        file.path.endsWith('.tsx') ||
        file.path.endsWith('.jsx') ||
        file.path.endsWith('.py') ||
        file.path.endsWith('.go') ||
        file.path.endsWith('.rs')
    );

    // Determine type
    if (hasSchemaFiles && !hasSpecFiles && !hasCodeFiles) return 'schema';
    if (hasSpecFiles && !hasSchemaFiles && !hasCodeFiles) return 'spec';
    if (hasSchemaFiles || hasSpecFiles) return 'mixed';
    return 'code';
  }

  /**
   * Display detected PR type
   */
  static async displayPRType(prType: PRType, prContext: PRContext): Promise<void> {
    console.log();

    const typeLabels: Record<PRType, string> = {
      schema: 'Database Schema Change',
      spec: 'Specification/Architecture',
      code: 'Code Implementation',
      mixed: 'Mixed (Schema + Code)',
    };

    console.log(chalk.bold.white(`     Detected: ${typeLabels[prType]}`));
    console.log();

    // Show relevant files
    const relevantFiles = prContext.changedFiles.slice(0, 5);
    for (const file of relevantFiles) {
      const status = file.status === 'added' ? chalk.green('new') :
        file.status === 'modified' ? chalk.yellow('mod') :
          file.status === 'deleted' ? chalk.red('del') : chalk.dim('ren');
      console.log(chalk.dim(`       ${status} ${file.path}`));
    }

    if (prContext.changedFiles.length > 5) {
      console.log(chalk.dim(`       ... and ${prContext.changedFiles.length - 5} more`));
    }

    console.log();
  }

  /**
   * Step 4: Select focus areas
   */
  static async promptFocusAreas(prType: PRType): Promise<FocusArea[] | null> {
    const suggested = PR_TYPE_SUGGESTED_FOCUS[prType];

    const choices = (Object.entries(FOCUS_AREA_LABELS) as [FocusArea, { label: string; description: string }][]).map(
      ([area, { label, description }]) => ({
        title: label,
        value: area,
        selected: suggested.includes(area),
        description,
      })
    );

    const response = await prompts(
      {
        type: 'multiselect',
        name: 'areas',
        message: chalk.white('Focus areas'),
        choices,
        instructions: false,
        hint: 'Space to toggle, Enter to confirm',
      },
      { onCancel }
    );

    return response.areas || null;
  }

  /**
   * Step 5: Select review rigor
   */
  static async promptRigor(): Promise<ReviewRigor | null> {
    const choices = (Object.entries(RIGOR_CONFIGS) as [ReviewRigor, RigorConfig][]).map(
      ([rigor, config]) => ({
        title: rigor === 'standard'
          ? chalk.green(`${config.name} (Recommended)`)
          : chalk.white(config.name),
        value: rigor,
        description: config.description,
      })
    );

    const response = await prompts(
      {
        type: 'select',
        name: 'rigor',
        message: chalk.white('Review depth'),
        choices,
        initial: 1, // Default to 'standard'
        hint: ' ',
      },
      { onCancel }
    );

    return response.rigor || null;
  }

  /**
   * Step 6: Select AI tool
   */
  static async promptAITool(initialTool?: AITool): Promise<AITool | null> {
    const status = await Prerequisites.check();
    const choices: Array<{ title: string; value: AITool; description: string }> = [];

    if (status.claude) {
      choices.push({
        title: chalk.green('Claude Code (Recommended)'),
        value: 'claude',
        description: 'Supports model selection (Haiku/Sonnet/Opus)',
      });
    }

    if (status.codex) {
      choices.push({
        title: chalk.white('Codex'),
        value: 'codex',
        description: 'Use Codex CLI for review generation',
      });
    }

    if (choices.length === 0) {
      return null;
    }

    if (choices.length === 1) {
      const only = choices[0];
      console.log();
      console.log(chalk.dim(`     AI tool: ${only.value} (only available tool)`));
      console.log();
      return only.value;
    }

    const initialIndex = initialTool
      ? choices.findIndex((choice) => choice.value === initialTool)
      : 0;

    const response = await prompts(
      {
        type: 'select',
        name: 'tool',
        message: chalk.white('AI tool'),
        choices,
        initial: initialIndex >= 0 ? initialIndex : 0,
        hint: ' ',
      },
      { onCancel }
    );

    return response.tool || null;
  }

  /**
   * Step 7: Select model
   */
  static async promptModel(prType: PRType, rigor: ReviewRigor): Promise<ClaudeModel | null> {
    const recommendedModel = this.getRecommendedModel(prType, rigor);

    const models: { model: ClaudeModel; name: string; description: string }[] = [
      { model: 'claude-haiku-3.5', name: 'Haiku 3.5', description: 'Fast, cost-effective' },
      { model: 'claude-sonnet-4.5', name: 'Sonnet 4.5', description: 'Balanced' },
      { model: 'claude-opus-4.5', name: 'Opus 4.5', description: 'Highest capability' },
    ];

    const choices = models.map(({ model, name, description }) => ({
      title: model === recommendedModel
        ? chalk.green(`${name} (Recommended)`)
        : chalk.white(name),
      value: model,
      description,
    }));

    // Set initial to recommended model
    const initialIndex = models.findIndex((m) => m.model === recommendedModel);

    console.log();
    console.log(chalk.dim(`     Recommendation based on: ${this.getPRTypeLabel(prType)} + ${RIGOR_CONFIGS[rigor].name}`));
    console.log();

    const response = await prompts(
      {
        type: 'select',
        name: 'model',
        message: chalk.white('AI model'),
        choices,
        initial: initialIndex >= 0 ? initialIndex : 1,
        hint: ' ',
      },
      { onCancel }
    );

    return response.model || null;
  }

  /**
   * Get recommended model based on PR type and rigor
   */
  static getRecommendedModel(prType: PRType, rigor: ReviewRigor): ClaudeModel {
    // Thorough always recommends Opus
    if (rigor === 'thorough') return 'claude-opus-4.5';

    // Quick always recommends Haiku
    if (rigor === 'quick') return 'claude-haiku-3.5';

    // Standard: depends on PR type
    if (prType === 'schema' || prType === 'spec' || prType === 'mixed') {
      return 'claude-opus-4.5'; // Architectural reviews need higher capability
    }

    return 'claude-sonnet-4.5'; // Default for code PRs
  }

  /**
   * Get template for PR type
   */
  static getTemplateForPRType(prType: PRType): ReviewTemplate {
    switch (prType) {
      case 'schema':
        return 'schema-review';
      case 'spec':
        return 'spec-review';
      default:
        return 'code-review';
    }
  }

  /**
   * Get PR type label
   */
  static getPRTypeLabel(prType: PRType): string {
    const labels: Record<PRType, string> = {
      schema: 'Schema Change',
      spec: 'Spec/Architecture',
      code: 'Code',
      mixed: 'Mixed',
    };
    return labels[prType];
  }

  /**
   * Get rigor prompt modifier
   */
  static getRigorPromptModifier(rigor: ReviewRigor): string {
    return RIGOR_CONFIGS[rigor].promptModifier;
  }

  /**
   * Run wizard with saved defaults (skips focus/rigor/model selection)
   */
  static async runWithDefaults(defaults: WizardDefaults, initialPrUrl?: string): Promise<WizardResult | null> {
    // Step 1: PR URL
    const prUrl = initialPrUrl || (await this.promptPRUrl());
    if (!prUrl) return null;

    // Fetch PR details
    console.log();
    const spinner = ora({ text: 'Fetching PR details...', prefixText: '     ' }).start();
    let prContext: PRContext;

    try {
      prContext = await PRFetcher.fetchPR(prUrl);
      spinner.succeed(chalk.green(`PR #${prContext.number}: ${prContext.title}`));
      console.log(chalk.dim(`            ${prContext.author} • ${prContext.stats.filesChanged} files • +${prContext.stats.additions}/-${prContext.stats.deletions}`));
    } catch (error: any) {
      spinner.fail(chalk.red(error.message));
      return null;
    }

    // Check for cached review
    const cachedData = await ReviewCache.findForPR(prUrl);
    if (cachedData) {
      const cacheChoice = await this.promptCacheChoice(cachedData.age, cachedData.cached);
      if (cacheChoice === 'use-cached') {
        return {
          prUrl,
          prContext,
          prType: 'code',
          rules: [],
          focusAreas: defaults.focusAreas,
          rigor: defaults.rigor,
          aiTool: Defaults.getAITool(defaults),
          model: Defaults.getAITool(defaults) === 'codex' ? undefined : Defaults.getModel(defaults),
          template: 'code-review',
          fromCache: true,
          cachedResult: cachedData.cached.result,
        };
      }
    }

    // Step 2: Ruleset
    const rules = await this.promptRuleset(prUrl);

    // Step 3: PR Type Detection
    const prType = this.detectPRType(prContext);
    await this.displayPRType(prType, prContext);

    // Use saved defaults for focus areas, rigor, and model
    console.log();
    console.log(chalk.cyan('     Using saved defaults:'));
    console.log(chalk.dim(`            Focus: ${defaults.focusAreas.join(', ')}`));
    console.log(chalk.dim(`            Rigor: ${RIGOR_CONFIGS[defaults.rigor].name}`));
    const aiTool = Defaults.getAITool(defaults);
    if (aiTool) {
      console.log(chalk.dim(`            Tool: ${aiTool}`));
    }
    const model = aiTool === 'codex' ? undefined : Defaults.getModel(defaults);
    console.log(chalk.dim(`            Model: ${model ? this.getModelDisplayName(model) : 'N/A (Codex)'}`));
    console.log();

    // Determine template from PR type
    const template = this.getTemplateForPRType(prType);

    return {
      prUrl,
      prContext,
      prType,
      rules,
      focusAreas: defaults.focusAreas,
      rigor: defaults.rigor,
      aiTool,
      model,
      template,
    };
  }

  /**
   * Prompt user if they want to save wizard selections as defaults
   */
  static async promptSaveAsDefaults(result: WizardResult): Promise<void> {
    console.log();
    const response = await prompts(
      {
        type: 'confirm',
        name: 'save',
        message: chalk.white('Save these preferences as default for future reviews?'),
        initial: false,
      },
      { onCancel: () => {} } // Don't exit on cancel
    );

    if (response.save) {
      const defaults = Defaults.create(
        result.focusAreas,
        result.rigor,
        result.model,
        result.aiTool
      );
      await Defaults.save(defaults);
      console.log(chalk.green('     ✓ Defaults saved'));
      console.log(chalk.dim('     Use --use-defaults flag or "Quick review" option to skip wizard'));
    }
  }

  /**
   * Get model display name
   */
  private static getModelDisplayName(model: ClaudeModel): string {
    const names: Record<ClaudeModel, string> = {
      'claude-opus-4.5': 'Claude Opus 4.5',
      'claude-sonnet-4.5': 'Claude Sonnet 4.5',
      'claude-haiku-3.5': 'Claude Haiku 3.5',
    };
    return names[model];
  }
}
