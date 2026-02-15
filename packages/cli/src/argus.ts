#!/usr/bin/env node

import { Command } from 'commander';
import prompts from 'prompts';
import chalk from 'chalk';
import ora from 'ora';
import { exec } from 'child_process';
import { promisify } from 'util';
import * as crypto from 'crypto';

import { PRFetcher, PRContext } from './pr-fetcher';
import { PRReviewPrompts } from './pr-prompts';
import { AIInvoker, AITool } from './ai-invoker';
import { ResponseParser } from './response-parser';
import { PRConfigLoader } from './pr-config';
import { ModelRouter } from './model-router';
import { TemplateSelector } from './template-selector';
import { WorktreeManager, WorktreeInfo } from './vscode/worktree-manager';
import { ProblemsFormatter } from './vscode/problems-formatter';
import { DashboardView } from './ui/dashboard-view';
import { SummaryPoster } from './ui/summary-poster';
import { runConfigWizard } from './ui/config-wizard';
import { SEVERITY_FILTERS, Issue, ReviewResult, ApprovedComment, FocusArea } from './types';

// New modules
import { ReviewCache } from './argus/cache';
import { History } from './argus/history';
import { ReviewExporter } from './argus/export';
import { SlackNotifier } from './argus/slack';
import { Stats } from './argus/stats';
import { CustomRules } from './argus/rules';
import { Prerequisites } from './argus/prerequisites';
import { Help } from './argus/help';
import { ReviewWizard, RIGOR_CONFIGS, WizardResult } from './argus/wizard';
import { Defaults } from './argus/defaults';
import { ThemeManager } from './ui/themes';
import { FirstRunTutorial } from './ui/first-run';
import { SessionStats } from './types';
import { VSCodeIntegration } from './argus/vscode-integration';
import { SARIFFormatter } from './output/sarif-formatter';

const execAsync = promisify(exec);
const packageVersion = require('../package.json').version as string;

// ═══════════════════════════════════════════════════════════════════
// GLOBAL PROMPTS CONFIG
// ═══════════════════════════════════════════════════════════════════

// Handle Ctrl+C in all prompts
const promptsOnCancel = () => {
  process.emit('SIGINT', 'SIGINT');
};

// ═══════════════════════════════════════════════════════════════════
// SESSION STATS & EXIT HANDLER
// ═══════════════════════════════════════════════════════════════════

const sessionStats: SessionStats = {
  startTime: Date.now(),
  prsReviewed: 0,
  issuesFound: 0,
};

// Handle Ctrl+C gracefully
process.on('SIGINT', async () => {
  console.clear();
  printBanner();

  const duration = Math.round((Date.now() - sessionStats.startTime) / 60000);

  console.log(chalk.dim('     Session Summary'));
  console.log(chalk.dim('     ─────────────────────────────────────────'));
  console.log(`     PRs reviewed:    ${chalk.white(sessionStats.prsReviewed)}`);
  console.log(`     Issues found:    ${chalk.white(sessionStats.issuesFound)}`);
  console.log(`     Time:            ${chalk.white(duration + ' min')}`);
  console.log();
  console.log(chalk.cyan('     Thanks for using Argus!'));
  console.log(chalk.dim('     The hundred-eyed reviewer is always watching.'));
  console.log();

  process.exit(0);
});

interface AppState {
  prUrl: string | null;
  prContext: PRContext | null;
  result: ReviewResult | null;
  worktreeInfo: WorktreeInfo | null;
  approvedComments: ApprovedComment[];
  vscodeOpened: boolean;
  toolOverride: AITool | null;
}

const state: AppState = {
  prUrl: null,
  prContext: null,
  result: null,
  worktreeInfo: null,
  approvedComments: [],
  vscodeOpened: false,
  toolOverride: null,
};

// CLI Options
interface CLIOptions {
  quick?: boolean;
  output?: string;
  failOn?: 'critical' | 'warning' | 'info';
  tool?: string;
  noCache?: boolean;
  slack?: boolean;
  json?: boolean;
  verbose?: boolean;
  useDefaults?: boolean;
  openVscode?: boolean;
  installVscodeExt?: boolean;
}

// ═══════════════════════════════════════════════════════════════════
// CLI SETUP
// ═══════════════════════════════════════════════════════════════════

const program = new Command();

program
  .name('argus')
  .description('Argus - The hundred-eyed code reviewer')
  .version(packageVersion)
  .argument('[pr-url]', 'GitHub PR URL to review')
  .option('-q, --quick', 'Quick mode - non-interactive analysis')
  .option('-o, --output <path>', 'Export review to file (supports .md and .json)')
  .option('--fail-on <severity>', 'Exit with error code if issues found (critical, warning, info)')
  .option('--tool <tool>', 'AI tool to use (claude or codex)')
  .option('--no-cache', 'Skip cache and force fresh analysis')
  .option('--slack', 'Send Slack notification after review')
  .option('--json', 'Output results as JSON')
  .option('-v, --verbose', 'Verbose output')
  .option('--use-defaults', 'Use saved wizard defaults (skip focus/rigor/model selection)')
  .option('--open-vscode', 'Open results in VSCode after analysis')
  .option('--install-vscode-ext', 'Install Argus VSCode extension')
  .action(async (prUrl?: string, options?: CLIOptions) => {
    state.toolOverride = normalizeAITool(options?.tool) || null;
    if (options?.tool && !state.toolOverride) {
      console.error(chalk.red(`Invalid AI tool "${options.tool}". Use "claude" or "codex".`));
      process.exit(1);
    }

    // Handle VSCode extension installation
    if (options?.installVscodeExt) {
      await handleVSCodeExtensionInstall();
      return;
    }

    if (options?.quick && prUrl) {
      await quickMode(prUrl, options);
    } else {
      await interactiveMode(prUrl, options?.useDefaults);
    }
  });

// Stats subcommand
program
  .command('stats')
  .description('Show review statistics')
  .action(async () => {
    await Stats.display();
    await pause();
  });

// Cache subcommand
program
  .command('cache <action>')
  .description('Manage review cache (clear, stats)')
  .action(async (action: string) => {
    if (action === 'clear') {
      const count = await ReviewCache.clear();
      console.log(chalk.green(`\n  ✓ Cleared ${count} cached reviews\n`));
    } else if (action === 'stats') {
      const stats = await ReviewCache.getStats();
      console.log(chalk.cyan('\n  📦 Cache Statistics'));
      console.log(chalk.dim('  ─────────────────────'));
      console.log(`  Entries: ${stats.count}`);
      console.log(`  Size: ${formatBytes(stats.size)}`);
      if (stats.oldest) {
        console.log(`  Oldest: ${stats.oldest.toLocaleDateString()}\n`);
      }
    } else {
      console.log(chalk.yellow(`  Unknown action: ${action}. Use 'clear' or 'stats'.`));
    }
  });

// History subcommand
program
  .command('history [action]')
  .description('View or clear review history')
  .action(async (action?: string) => {
    if (action === 'clear') {
      await History.clear();
      console.log(chalk.green('\n  ✓ Review history cleared\n'));
    } else {
      const recent = await History.getRecent(10);
      if (recent.length === 0) {
        console.log(chalk.dim('\n  No review history yet\n'));
        return;
      }
      console.log(chalk.cyan('\n  🕐 Recent Reviews'));
      console.log(chalk.dim('  ─────────────────────────────────'));
      for (const entry of recent) {
        const date = new Date(entry.timestamp).toLocaleDateString();
        const title = entry.prTitle.length > 35 ? entry.prTitle.slice(0, 32) + '...' : entry.prTitle;
        console.log(`  ${chalk.dim(date)} PR #${entry.prNumber} ${title}`);
      }
      console.log();
    }
  });

// Init subcommand
program
  .command('init')
  .description('Create a sample .argusrules file')
  .action(async () => {
    await CustomRules.createSample(process.cwd());
    console.log(chalk.green('\n  ✓ Created .argusrules file\n'));
    console.log(chalk.dim('  Edit this file to customize Argus for your project.\n'));
  });

// Config subcommand
program
  .command('config')
  .description('Open configuration wizard')
  .action(async () => {
    await runConfigWizard();
  });

// Defaults subcommand
program
  .command('defaults <action>')
  .description('Manage saved wizard defaults (show, clear)')
  .action(async (action: string) => {
    if (action === 'show') {
      const defaults = await Defaults.load();
      if (!defaults) {
        console.log(chalk.dim('\n  No saved defaults found\n'));
        return;
      }
      console.log(chalk.cyan('\n  📋 Saved Defaults'));
      console.log(chalk.dim('  ─────────────────────'));
      console.log(`  Focus Areas: ${defaults.focusAreas.join(', ')}`);
      console.log(`  Rigor: ${RIGOR_CONFIGS[defaults.rigor].name}`);
      console.log(`  Tool: ${defaults.aiTool || 'auto'}`);
      if (defaults.aiTool === 'codex') {
        console.log('  Model: N/A (Codex)');
      } else {
        console.log(`  Model: ${defaults.model || `${RIGOR_CONFIGS[defaults.rigor].recommendedModel} (auto)`}`);
      }
      console.log();
    } else if (action === 'clear') {
      await Defaults.clear();
      console.log(chalk.green('\n  ✓ Saved defaults cleared\n'));
    } else {
      console.log(chalk.yellow(`  Unknown action: ${action}. Use 'show' or 'clear'.`));
    }
  });

// Theme subcommand
program
  .command('theme [name]')
  .description('View or set color theme (nord, dracula, solarized-dark, solarized-light, monokai, high-contrast)')
  .action((name?: string) => {
    if (!name) {
      // Show all themes
      ThemeManager.displayAllThemes();
    } else if (name === 'list') {
      ThemeManager.displayAllThemes();
    } else if (name === 'preview') {
      ThemeManager.displayPreview();
    } else {
      // Set theme
      const success = ThemeManager.setTheme(name);
      if (success) {
        console.log();
        console.log(chalk.green(`  ✓ Theme set to: ${name}`));
        ThemeManager.displayPreview(name);
        console.log(chalk.dim('  Note: Theme is active for this session only.'));
        console.log(chalk.dim('  For persistent theme, add to config file.'));
        console.log();
      } else {
        console.log();
        console.log(chalk.red(`  ✗ Theme '${name}' not found`));
        console.log();
        console.log(chalk.white('  Available themes:'));
        ThemeManager.getAvailableThemes().forEach((t) => {
          console.log(chalk.dim(`    - ${t}`));
        });
        console.log();
      }
    }
  });

// VSCode subcommand
program
  .command('vscode')
  .description('Check VSCode integration status')
  .action(async () => {
    await VSCodeIntegration.displayStatus();
    await pause();
  });

// ═══════════════════════════════════════════════════════════════════
// AI TOOL SELECTION
// ═══════════════════════════════════════════════════════════════════

function normalizeAITool(tool?: string): AITool | undefined {
  if (!tool) return undefined;

  const normalized = tool.trim().toLowerCase();
  if (normalized === 'claude' || normalized === 'codex') {
    return normalized;
  }
  return undefined;
}

function isAIToolAvailable(tool: AITool, status: { claude: boolean; codex: boolean }): boolean {
  return tool === 'claude' ? status.claude : status.codex;
}

async function resolveAITool(configTool?: AITool): Promise<AITool> {
  const status = await Prerequisites.check();

  // CLI option takes precedence and must be available if explicitly requested.
  if (state.toolOverride) {
    if (!isAIToolAvailable(state.toolOverride, status)) {
      throw new Error(
        `Requested AI tool "${state.toolOverride}" is not available in PATH.`
      );
    }
    return state.toolOverride;
  }

  // Config preference is used when available.
  if (configTool && isAIToolAvailable(configTool, status)) {
    return configTool;
  }

  // Fall back to whichever tool is installed.
  const available = Prerequisites.getAvailableAITool(status);
  if (!available) {
    throw new Error('No AI tool found. Install Claude Code or Codex.');
  }

  return available;
}

// ═══════════════════════════════════════════════════════════════════
// VSCODE EXTENSION INSTALL HANDLER
// ═══════════════════════════════════════════════════════════════════

async function handleVSCodeExtensionInstall() {
  console.clear();
  printBanner();

  console.log(chalk.bold.cyan('  VSCode Extension Installation\n'));

  await VSCodeIntegration.displayStatus();

  const hasVSCode = await VSCodeIntegration.isVSCodeInstalled();
  if (!hasVSCode) {
    console.log(chalk.yellow('  Install VSCode first from: https://code.visualstudio.com/'));
    console.log();
    return;
  }

  // Install SARIF Viewer
  const hasSARIFViewer = await VSCodeIntegration.isSARIFViewerInstalled();
  if (!hasSARIFViewer) {
    const response = await prompts({
      type: 'confirm',
      name: 'install',
      message: 'Install SARIF Viewer extension?',
      initial: true,
    });

    if (response.install) {
      await VSCodeIntegration.installSARIFViewer();
    }
  }

  // Install Argus extension
  const hasArgus = await VSCodeIntegration.isArgusExtensionInstalled();
  if (!hasArgus) {
    const response = await prompts({
      type: 'confirm',
      name: 'install',
      message: 'Install Argus PR Review extension?',
      initial: true,
    });

    if (response.install) {
      await VSCodeIntegration.installArgusExtension();
    }
  }

  console.log();
  console.log(chalk.green('  ✓ Extension setup complete!'));
  console.log();
}

// ═══════════════════════════════════════════════════════════════════
// QUICK MODE (CI/CD)
// ═══════════════════════════════════════════════════════════════════

async function quickMode(prUrl: string, options: CLIOptions) {
  const spinner = ora({ text: 'Starting Argus review...', prefixText: '  ' }).start();

  try {
    // Fetch PR
    spinner.text = 'Fetching PR...';
    const prContext = await PRFetcher.fetchPR(prUrl);
    spinner.succeed(`PR #${prContext.number}: ${prContext.title}`);

    // Check cache
    let result: ReviewResult | null = null;
    const diffHash = crypto.createHash('md5').update(prContext.diff || '').digest('hex');

    if (!options.noCache) {
      spinner.start('Checking cache...');
      result = await ReviewCache.get(prUrl, diffHash);
      if (result) {
        spinner.succeed(chalk.dim('Using cached review'));
      }
    }

    // Run analysis if not cached
    if (!result) {
      spinner.start('Loading configuration...');
      const config = await PRConfigLoader.loadFromGitHub(prUrl);
      const rules = await PRConfigLoader.loadRulesFromGitHub(config);
      const selectedTool = await resolveAITool(config.aiTool);

      // Load custom rules
      const customRulesConfig = await CustomRules.load();
      let customPromptAdditions = '';
      if (customRulesConfig) {
        customPromptAdditions = CustomRules.toPromptAdditions(customRulesConfig);
        spinner.succeed(`${rules.length} rules + custom .argusrules`);
      } else {
        spinner.succeed(`${rules.length} rules loaded`);
      }

      const templateSelection = TemplateSelector.selectTemplate(prContext);
      const modelSelection = selectedTool === 'claude' ? ModelRouter.selectModel(prContext) : null;
      const modelName = selectedTool === 'claude'
        ? ModelRouter.getModelDisplayName(modelSelection!.model)
        : getCodexModelLabel();

      spinner.start(`Analyzing with ${modelName}...`);
      const startTime = Date.now();
      const estimate = getAnalysisEstimate(prContext.stats.filesChanged, prContext.stats.additions + prContext.stats.deletions, selectedTool);
      console.log(chalk.dim(`  Estimated time: ${estimate}`));

      const progressInterval = setInterval(() => {
        const elapsed = Math.floor((Date.now() - startTime) / 1000);
        spinner.text = `Analyzing with ${modelName}... (${elapsed}s) • ${getAnalysisStage(elapsed, selectedTool)}`;
      }, 2000);

      const focusAreas = (customRulesConfig?.focusAreas || config.focusAreas ||
        ['architecture', 'security', 'performance', 'cross-module-impact']) as FocusArea[];

      let prompt = PRReviewPrompts.buildReviewPrompt(prContext, focusAreas, rules, templateSelection.content);
      if (customPromptAdditions) {
        prompt += '\n\n' + customPromptAdditions;
      }

      const invoker = selectedTool === 'claude'
        ? new AIInvoker({ tool: 'claude', model: modelSelection!.model })
        : new AIInvoker({ tool: 'codex' });
      const aiResponse = await invoker.invoke(prompt);

      clearInterval(progressInterval);
      const duration = Date.now() - startTime;
      result = await ResponseParser.parse(aiResponse, prContext, selectedTool);
      result.metadata.duration = duration;

      // Save to cache
      await ReviewCache.set(prUrl, prContext.number, result, diffHash);
      spinner.succeed(`Analysis complete (${Math.round(duration / 1000)}s)`);
    }

    // Save to history
    const repoMatch = prUrl.match(/github\.com\/([^\/]+\/[^\/]+)/);
    await History.add({
      prUrl,
      prNumber: prContext.number,
      prTitle: prContext.title,
      repo: repoMatch ? repoMatch[1] : 'unknown',
      issueCount: result.issues.length,
      criticalCount: result.issues.filter((i) => i.severity === 'critical').length,
      warningCount: result.issues.filter((i) => i.severity === 'warning').length,
      duration: result.metadata.duration || 0,
    });

    // Output results
    console.log();
    const critical = result.issues.filter((i) => i.severity === 'critical').length;
    const warnings = result.issues.filter((i) => i.severity === 'warning').length;
    const info = result.issues.filter((i) => i.severity === 'info').length;

    if (options.json) {
      console.log(ReviewExporter.toJSON(result, prContext));
    } else {
      console.log(chalk.bold('  Summary'));
      console.log(chalk.dim('  ─────────────────────────────────'));
      console.log(`  ${chalk.red('●')} Critical: ${critical}`);
      console.log(`  ${chalk.yellow('●')} Warnings: ${warnings}`);
      console.log(`  ${chalk.blue('●')} Info: ${info}`);
      console.log();

      if (critical > 0) {
        console.log(chalk.bold('  Critical Issues:'));
        for (const issue of result.issues.filter((i) => i.severity === 'critical')) {
          console.log(`  ${chalk.red('→')} ${issue.title}`);
          console.log(chalk.dim(`    ${issue.location.file}:${issue.location.line || 1}`));
        }
        console.log();
      }
    }

    // Export if requested
    if (options.output) {
      const format = options.output.endsWith('.json') ? 'json' : 'md';
      await ReviewExporter.toFile(result, prContext, options.output, format);
      console.log(chalk.green(`  ✓ Exported to ${options.output}\n`));
    }

    // VSCode integration
    if (options.openVscode) {
      spinner.start('Opening in VSCode...');
      try {
        const hasExtension = await VSCodeIntegration.ensureExtensionInstalled();
        if (hasExtension) {
          // Generate SARIF file
          const outputDir = process.cwd();
          const sarifPath = await SARIFFormatter.generate(result.issues, prUrl, outputDir);

          // Open in VSCode
          await VSCodeIntegration.openInVSCode(sarifPath);
          spinner.succeed(chalk.green('Opened in VSCode'));
          console.log(chalk.dim(`  SARIF file: ${sarifPath}`));
        } else {
          spinner.warn('VSCode not available');
        }
      } catch (error: any) {
        spinner.fail(chalk.yellow('Could not open VSCode'));
        if (options.verbose) {
          console.error(error.message);
        }
      }
      console.log();
    }

    // Slack notification
    if (options.slack) {
      const sent = await SlackNotifier.notify(result, prContext);
      if (sent) {
        console.log(chalk.green('  ✓ Slack notification sent\n'));
      }
    }

    // Exit code for CI
    if (options.failOn) {
      if (options.failOn === 'critical' && critical > 0) {
        process.exit(1);
      }
      if (options.failOn === 'warning' && (critical > 0 || warnings > 0)) {
        process.exit(1);
      }
      if (options.failOn === 'info' && result.issues.length > 0) {
        process.exit(1);
      }
    }
  } catch (error: any) {
    spinner.fail(chalk.red(error.message));
    if (options.verbose) {
      console.error(error.stack);
    }
    process.exit(1);
  }
}

// ═══════════════════════════════════════════════════════════════════
// INTERACTIVE MODE
// ═══════════════════════════════════════════════════════════════════

async function interactiveMode(prUrlArg?: string, useDefaults?: boolean) {
  // Check prerequisites first
  const prereqReady = await Prerequisites.checkAndDisplay();
  if (!prereqReady) {
    process.exit(1);
  }

  // Run first-time tutorial if this is the first run
  const isFirstRun = await FirstRunTutorial.isFirstRun();
  if (isFirstRun) {
    await FirstRunTutorial.run();
    // After tutorial, continue to normal flow
  }

  // If PR URL provided, go directly to wizard
  if (prUrlArg && prUrlArg.includes('github.com')) {
    printBanner();

    // Check if we should use defaults
    let wizardResult: WizardResult | null = null;
    if (useDefaults) {
      const defaults = await Defaults.load();
      if (defaults) {
        wizardResult = await ReviewWizard.runWithDefaults(defaults, prUrlArg);
      } else {
        console.log(chalk.yellow('     No saved defaults found. Running full wizard...'));
        console.log();
        wizardResult = await ReviewWizard.run(prUrlArg);
      }
    } else {
      wizardResult = await ReviewWizard.run(prUrlArg);
    }

    if (wizardResult) {
      state.prUrl = wizardResult.prUrl;
      state.prContext = wizardResult.prContext;

      if (wizardResult.fromCache && wizardResult.cachedResult) {
        // Use cached result
        state.result = wizardResult.cachedResult;
        console.log();
        console.log(chalk.dim('     Using cached review'));
        console.log();
        const issues = state.result.issues;
        const critical = issues.filter((i) => i.severity === 'critical').length;
        const warning = issues.filter((i) => i.severity === 'warning').length;
        console.log(`            Found ${chalk.red(critical + ' critical')}, ${chalk.yellow(warning + ' warnings')}, ${chalk.blue(issues.length - critical - warning + ' info')}`);
        await pause();
        await mainMenuLoop();
      } else {
        await runWizardAnalysis(wizardResult);
      }
    }
    return;
  }

  // Show main menu
  await homeMenu();
}

async function homeMenu() {
  while (true) {
    printBanner();

    const recentReviews = await History.getRecent(3);
    const hasDefaults = await Defaults.exists();

    const choices: Array<{ title: string; value: string; description?: string }> = [
      {
        title: chalk.green('Review a PR'),
        value: 'review',
        description: 'Analyze a GitHub pull request',
      },
    ];

    // Add quick review option if defaults exist
    if (hasDefaults) {
      choices.push({
        title: chalk.cyan('Quick review (use saved defaults) ⚡'),
        value: 'review-defaults',
        description: 'Skip wizard - use your saved preferences',
      });
    }

    // Show recent PRs if available
    if (recentReviews.length > 0) {
      for (const entry of recentReviews) {
        const title = entry.prTitle.length > 30 ? entry.prTitle.slice(0, 27) + '...' : entry.prTitle;
        choices.push({
          title: chalk.white(`PR #${entry.prNumber}: ${title}`),
          value: `recent:${entry.prUrl}`,
          description: entry.repo,
        });
      }
    }

    choices.push({
      title: chalk.dim('Stats'),
      value: 'stats',
      description: 'View review statistics',
    });

    choices.push({
      title: chalk.dim('Settings'),
      value: 'config',
    });

    choices.push({
      title: chalk.dim('Help'),
      value: 'help',
      description: 'Commands and configuration',
    });

    // Note: No Exit option - use Ctrl+C

    const response = await prompts(
      {
        type: 'select',
        name: 'action',
        message: chalk.white('>'),
        choices,
        hint: 'Ctrl+C to exit',
      },
      { onCancel: promptsOnCancel }
    );

    const action = response.action;
    if (!action) {
      continue;
    }

    if (action === 'review') {
      printBanner();
      const wizardResult = await ReviewWizard.run();
      if (wizardResult) {
        state.prUrl = wizardResult.prUrl;
        state.prContext = wizardResult.prContext;

        if (wizardResult.fromCache && wizardResult.cachedResult) {
          // Use cached result
          state.result = wizardResult.cachedResult;
          console.log();
          console.log(chalk.dim('     Using cached review'));
          console.log();
          const issues = state.result.issues;
          const critical = issues.filter((i) => i.severity === 'critical').length;
          const warning = issues.filter((i) => i.severity === 'warning').length;
          console.log(`            Found ${chalk.red(critical + ' critical')}, ${chalk.yellow(warning + ' warnings')}, ${chalk.blue(issues.length - critical - warning + ' info')}`);
          await pause();
          await mainMenuLoop();
        } else {
          await runWizardAnalysis(wizardResult);
        }

        // Update session stats
        sessionStats.prsReviewed++;
        if (state.result) {
          sessionStats.issuesFound += state.result.issues.length;
        }
        // Reset state after review
        state.prUrl = null;
        state.prContext = null;
        state.result = null;
        state.approvedComments = [];
      }
    } else if (action === 'review-defaults') {
      // Quick review with saved defaults
      const defaults = await Defaults.load();
      if (!defaults) {
        console.log(chalk.yellow('\n     No saved defaults found. Please run a full review first.\n'));
        await pause();
        continue;
      }

      printBanner();
      const wizardResult = await ReviewWizard.runWithDefaults(defaults);
      if (wizardResult) {
        state.prUrl = wizardResult.prUrl;
        state.prContext = wizardResult.prContext;

        if (wizardResult.fromCache && wizardResult.cachedResult) {
          // Use cached result
          state.result = wizardResult.cachedResult;
          console.log();
          console.log(chalk.dim('     Using cached review'));
          console.log();
          const issues = state.result.issues;
          const critical = issues.filter((i) => i.severity === 'critical').length;
          const warning = issues.filter((i) => i.severity === 'warning').length;
          console.log(`            Found ${chalk.red(critical + ' critical')}, ${chalk.yellow(warning + ' warnings')}, ${chalk.blue(issues.length - critical - warning + ' info')}`);
          await pause();
          await mainMenuLoop();
        } else {
          await runWizardAnalysis(wizardResult);
        }

        // Update session stats
        sessionStats.prsReviewed++;
        if (state.result) {
          sessionStats.issuesFound += state.result.issues.length;
        }
        // Reset state after review
        state.prUrl = null;
        state.prContext = null;
        state.result = null;
        state.approvedComments = [];
      }
    } else if (action === 'help') {
      Help.display();
      await pause();
    } else if (action.startsWith('recent:')) {
      const recentUrl = action.replace('recent:', '');
      printBanner();
      const wizardResult = await ReviewWizard.run(recentUrl);
      if (wizardResult) {
        state.prUrl = wizardResult.prUrl;
        state.prContext = wizardResult.prContext;

        if (wizardResult.fromCache && wizardResult.cachedResult) {
          // Use cached result
          state.result = wizardResult.cachedResult;
          console.log();
          console.log(chalk.dim('     Using cached review'));
          console.log();
          const issues = state.result.issues;
          const critical = issues.filter((i) => i.severity === 'critical').length;
          const warning = issues.filter((i) => i.severity === 'warning').length;
          console.log(`            Found ${chalk.red(critical + ' critical')}, ${chalk.yellow(warning + ' warnings')}, ${chalk.blue(issues.length - critical - warning + ' info')}`);
          await pause();
          await mainMenuLoop();
        } else {
          await runWizardAnalysis(wizardResult);
        }

        // Update session stats
        sessionStats.prsReviewed++;
        if (state.result) {
          sessionStats.issuesFound += state.result.issues.length;
        }
        // Reset state after review
        state.prUrl = null;
        state.prContext = null;
        state.result = null;
        state.approvedComments = [];
      }
    } else if (action === 'stats') {
      await Stats.display();
      await pause();
    } else if (action === 'config') {
      await runConfigWizard();
    }
  }
}

// ═══════════════════════════════════════════════════════════════════
// UI COMPONENTS
// ═══════════════════════════════════════════════════════════════════

function printBanner() {
  console.clear();

  // Enhanced ASCII art logo with better spacing and gradient effect
  const logo = `
${chalk.cyan.bold('        ╔═══════════════════════════════════════════╗')}
${chalk.cyan.bold('        ║')}                                           ${chalk.cyan.bold('║')}
${chalk.cyan('        ║     ▄▀▀▀▄ ')}${chalk.white('▄▀▀▀▄ ▄▀▀▀▀ █   █ ▄▀▀▀▀')}     ${chalk.cyan.bold('║')}
${chalk.cyan('        ║     █▀▀▀█ ')}${chalk.white('█▀▀▀▄ █  ▀█ █   █ ▀▀▀▀█')}     ${chalk.cyan.bold('║')}
${chalk.cyan('        ║     █   █ ')}${chalk.white('█   █ ▀▀▀▀▀ ▀▀▀▀▀ ▀▀▀▀▀')}     ${chalk.cyan.bold('║')}
${chalk.cyan.bold('        ║')}                                           ${chalk.cyan.bold('║')}
${chalk.cyan.bold('        ║')}   ${chalk.white.bold('The Hundred-Eyed Code Reviewer')}    ${chalk.cyan.bold('║')}
${chalk.cyan.bold('        ║')}                                           ${chalk.cyan.bold('║')}
${chalk.cyan.bold('        ╚═══════════════════════════════════════════╝')}
`;

  console.log(logo);
  console.log();
  console.log(chalk.cyan('        ✨ ') + chalk.dim('v2.0.0') + chalk.dim('  │  ') + chalk.dim('AI-Powered PR Analysis') + chalk.cyan('  ✨'));
  console.log();
  console.log(chalk.dim('        📏 PR Size Limits: ') + chalk.yellow('≤ 40 files') + chalk.dim(' │ ') + chalk.yellow('≤ 8K lines changed'));
  console.log();
}

function printStatus() {
  console.clear();
  printBanner();

  // PR Info
  if (state.prUrl) {
    const prMatch = state.prUrl.match(/\/pull\/(\d+)/);
    const prNum = prMatch ? prMatch[1] : '?';

    if (state.prContext) {
      const title = state.prContext.title.length > 50
        ? state.prContext.title.slice(0, 47) + '...'
        : state.prContext.title;

      console.log(chalk.bold.white(`     PR #${prNum}`));
      console.log(chalk.white(`     ${title}`));
      console.log(chalk.dim(`     ${state.prContext.author} • ${state.prContext.stats.filesChanged} files • +${state.prContext.stats.additions}/-${state.prContext.stats.deletions}`));
    } else {
      console.log(chalk.dim(`     ${state.prUrl}`));
    }
    console.log();
  }

  // Issues Summary
  if (state.result) {
    const issues = state.result.issues;
    const critical = issues.filter((i) => i.severity === 'critical').length;
    const warning = issues.filter((i) => i.severity === 'warning').length;
    const info = issues.filter((i) => i.severity === 'info').length;

    console.log(chalk.dim('     ─────────────────────────────────────────'));
    console.log(
      `     ${chalk.red.bold(critical)} ${chalk.dim('critical')}  ` +
      `${chalk.yellow.bold(warning)} ${chalk.dim('warning')}  ` +
      `${chalk.blue.bold(info)} ${chalk.dim('info')}`
    );

    if (state.approvedComments.length > 0) {
      console.log(chalk.green(`     ✓ ${state.approvedComments.length} comments ready`));
    }

    if (state.worktreeInfo) {
      console.log(chalk.dim(`     📁 ${state.worktreeInfo.path}`));
    }

    console.log(chalk.dim('     ─────────────────────────────────────────'));
    console.log();
  }
}

async function promptPRUrl(): Promise<string | null> {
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
    { onCancel: promptsOnCancel }
  );

  return response.url || null;
}

// ═══════════════════════════════════════════════════════════════════
// MENU
// ═══════════════════════════════════════════════════════════════════

async function mainMenuLoop() {
  while (true) {
    printStatus();

    const choices = buildMenuChoices();

    const response = await prompts(
      {
        type: 'select',
        name: 'action',
        message: chalk.white('>'),
        choices,
        hint: ' ',
      },
      { onCancel: promptsOnCancel }
    );

    const action = response.action;
    if (!action || action === 'back') {
      await cleanup();
      return; // Return to home menu
    }

    await handleAction(action);
  }
}

function buildMenuChoices() {
  const choices: Array<{ title: string; value: string; description?: string }> = [];

  if (!state.result) {
    // Before analysis
    choices.push({
      title: chalk.green('Run analysis'),
      value: 'analyze',
    });
  } else {
    // After analysis - main actions
    choices.push({
      title: chalk.white('Open in VSCode'),
      value: 'vscode',
      description: 'Problems panel integration',
    });

    choices.push({
      title: chalk.white('Review issues'),
      value: 'terminal',
      description: 'Approve/reject comments',
    });

    choices.push({
      title: chalk.white('Post summary to PR'),
      value: 'post-summary',
    });

    if (state.approvedComments.length > 0) {
      choices.push({
        title: chalk.green(`Post ${state.approvedComments.length} comments`),
        value: 'post-comments',
      });
    }

    choices.push({
      title: chalk.white('Export review'),
      value: 'export',
      description: 'Markdown or JSON',
    });

    choices.push({
      title: chalk.yellow('Re-analyze'),
      value: 'reanalyze',
    });
  }

  // Always available options
  if (state.worktreeInfo) {
    choices.push({
      title: chalk.dim('Cleanup worktree'),
      value: 'cleanup',
    });
  }

  choices.push({
    title: chalk.dim('Back to menu'),
    value: 'back',
  });

  return choices;
}

async function handleAction(action: string) {
  switch (action) {
    case 'analyze':
    case 'reanalyze':
      await runAnalysis();
      break;
    case 'vscode':
      await openInVSCode();
      break;
    case 'terminal':
      await reviewInTerminal();
      break;
    case 'post-summary':
      await postSummary();
      break;
    case 'post-comments':
      await postComments();
      break;
    case 'export':
      await exportReview();
      break;
    case 'cleanup':
      await cleanup();
      break;
  }
}

// ═══════════════════════════════════════════════════════════════════
// ACTIONS
// ═══════════════════════════════════════════════════════════════════

async function runAnalysis() {
  if (!state.prUrl) return;

  console.log();
  const spinner = ora({ text: 'Fetching PR...', prefixText: '     ' }).start();

  try {
    state.prContext = await PRFetcher.fetchPR(state.prUrl);
    spinner.succeed(chalk.green(`PR #${state.prContext.number}: ${state.prContext.title}`));

    // Check cache
    const diffHash = crypto.createHash('md5').update(state.prContext.diff || '').digest('hex');
    const cached = await ReviewCache.get(state.prUrl, diffHash);

    if (cached) {
      state.result = cached;
      spinner.succeed(chalk.dim('Loaded from cache'));

      const issues = state.result.issues;
      const critical = issues.filter((i) => i.severity === 'critical').length;
      const warning = issues.filter((i) => i.severity === 'warning').length;

      console.log();
      console.log(`            Found ${chalk.red(critical + ' critical')}, ${chalk.yellow(warning + ' warnings')}, ${chalk.blue(issues.length - critical - warning + ' info')}`);
      console.log(chalk.dim(`            (cached result)`));

      await pause();
      return;
    }

    spinner.start('Loading standards...');
    const config = await PRConfigLoader.loadFromGitHub(state.prUrl);
    const rules = await PRConfigLoader.loadRulesFromGitHub(config);
    const selectedTool = await resolveAITool(config.aiTool);

    // Load custom rules
    const customRulesConfig = await CustomRules.load();
    let customPromptAdditions = '';
    if (customRulesConfig) {
      customPromptAdditions = CustomRules.toPromptAdditions(customRulesConfig);
      spinner.succeed(chalk.green(`${rules.length} rules + .argusrules`));
    } else {
      spinner.succeed(chalk.green(`${rules.length} rules loaded`));
    }

    const templateSelection = TemplateSelector.selectTemplate(state.prContext);
    const modelSelection = selectedTool === 'claude' ? ModelRouter.selectModel(state.prContext) : null;
    const modelName = selectedTool === 'claude'
      ? ModelRouter.getModelDisplayName(modelSelection!.model)
      : getCodexModelLabel();

    console.log(chalk.dim(`            Template: ${TemplateSelector.getTemplateDisplayName(templateSelection.template)}`));
    console.log(chalk.dim(`            Tool: ${selectedTool}`));
    console.log(chalk.dim(`            Model: ${modelName}`));
    const estimate = getAnalysisEstimate(state.prContext.stats.filesChanged, state.prContext.stats.additions + state.prContext.stats.deletions, selectedTool);
    console.log(chalk.dim(`            Estimated time: ${estimate}`));

    spinner.start(`Analyzing...`);
    const startTime = Date.now();

    const progressInterval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startTime) / 1000);
      spinner.text = `Analyzing... ${chalk.dim(`(${elapsed}s) • ${getAnalysisStage(elapsed, selectedTool)}`)}`;
    }, 2000);

    const focusAreas = (customRulesConfig?.focusAreas || config.focusAreas ||
      ['architecture', 'security', 'performance', 'cross-module-impact']) as FocusArea[];

    let prompt = PRReviewPrompts.buildReviewPrompt(state.prContext, focusAreas, rules, templateSelection.content);
    if (customPromptAdditions) {
      prompt += '\n\n' + customPromptAdditions;
    }

    const invoker = selectedTool === 'claude'
      ? new AIInvoker({ tool: 'claude', model: modelSelection!.model })
      : new AIInvoker({ tool: 'codex' });
    const aiResponse = await invoker.invoke(prompt);

    clearInterval(progressInterval);
    const duration = Date.now() - startTime;

    state.result = await ResponseParser.parse(aiResponse, state.prContext, selectedTool);
    state.result.metadata.duration = duration;

    // Save to cache
    await ReviewCache.set(state.prUrl, state.prContext.number, state.result, diffHash);

    // Save to history
    const repoMatch = state.prUrl.match(/github\.com\/([^\/]+\/[^\/]+)/);
    await History.add({
      prUrl: state.prUrl,
      prNumber: state.prContext.number,
      prTitle: state.prContext.title,
      repo: repoMatch ? repoMatch[1] : 'unknown',
      issueCount: state.result.issues.length,
      criticalCount: state.result.issues.filter((i) => i.severity === 'critical').length,
      warningCount: state.result.issues.filter((i) => i.severity === 'warning').length,
      duration,
    });

    const issues = state.result.issues;
    const critical = issues.filter((i) => i.severity === 'critical').length;
    const warning = issues.filter((i) => i.severity === 'warning').length;

    spinner.succeed(chalk.green(`Analysis complete`));
    console.log();
    console.log(`            Found ${chalk.red(critical + ' critical')}, ${chalk.yellow(warning + ' warnings')}, ${chalk.blue(issues.length - critical - warning + ' info')}`);
    console.log(chalk.dim(`            Completed in ${Math.round(duration / 1000)}s`));

    // Check for Slack notification
    const sent = await SlackNotifier.notify(state.result, state.prContext);
    if (sent) {
      console.log(chalk.green(`            Slack notification sent`));
    }

    // Auto-export review to reviews folder
    const exportPath = await ReviewExporter.autoExport(state.result, state.prContext, 'md');
    console.log(chalk.dim(`            Saved to ${exportPath}`));

    await pause();
  } catch (error: any) {
    spinner.fail(chalk.red(error.message));
    await pause();
  }
}

async function runWizardAnalysis(wizardResult: WizardResult) {
  if (!state.prUrl || !state.prContext) return;

  console.log();
  const spinner = ora({ text: 'Starting analysis...', prefixText: '     ' }).start();

  try {
    const config = await PRConfigLoader.loadFromGitHub(state.prUrl);
    const selectedTool = await resolveAITool(wizardResult.aiTool || config.aiTool);
    const selectedModel = selectedTool === 'claude'
      ? (wizardResult.model || RIGOR_CONFIGS[wizardResult.rigor].recommendedModel)
      : undefined;
    const cacheModel = selectedTool === 'claude' ? selectedModel : 'codex-default';

    // Check cache (unless using different config)
    const diffHash = crypto.createHash('md5').update(state.prContext.diff || '').digest('hex');
    const configHash = `${selectedTool}-${wizardResult.rigor}-${cacheModel}-${wizardResult.focusAreas.join(',')}`;
    const cacheKey = `${state.prUrl}:${configHash}`;

    const cached = await ReviewCache.get(cacheKey, diffHash);
    if (cached) {
      state.result = cached;
      spinner.succeed(chalk.dim('Loaded from cache'));

      const issues = state.result.issues;
      const critical = issues.filter((i) => i.severity === 'critical').length;
      const warning = issues.filter((i) => i.severity === 'warning').length;

      console.log();
      console.log(`            Found ${chalk.red(critical + ' critical')}, ${chalk.yellow(warning + ' warnings')}, ${chalk.blue(issues.length - critical - warning + ' info')}`);
      console.log(chalk.dim(`            (cached result)`));

      await mainMenuLoop();
      return;
    }

    // Load rules from wizard selection
    spinner.text = 'Loading rules...';
    let rules: string[] = [];
    let customPromptAdditions = '';

    if (wizardResult.rules && wizardResult.rules.length > 0) {
      rules = wizardResult.rules;
      spinner.succeed(chalk.green(`${rules.length} rules loaded`));
    } else {
      rules = await PRConfigLoader.loadRulesFromGitHub(config);

      // Load custom rules
      const customRulesConfig = await CustomRules.load();
      if (customRulesConfig) {
        customPromptAdditions = CustomRules.toPromptAdditions(customRulesConfig);
        spinner.succeed(chalk.green(`${rules.length} rules + .argusrules`));
      } else {
        spinner.succeed(chalk.green(`${rules.length} rules loaded`));
      }
    }

    // Get rigor configuration
    const rigorConfig = RIGOR_CONFIGS[wizardResult.rigor];
    const modelName = selectedTool === 'claude'
      ? ModelRouter.getModelDisplayName(selectedModel!)
      : getCodexModelLabel();

    console.log(chalk.dim(`            PR Type: ${wizardResult.prType}`));
    console.log(chalk.dim(`            Focus: ${wizardResult.focusAreas.join(', ')}`));
    console.log(chalk.dim(`            Rigor: ${rigorConfig.name}`));
    console.log(chalk.dim(`            Tool: ${selectedTool}`));
    console.log(chalk.dim(`            Model: ${modelName}`));
    const estimate = getAnalysisEstimate(state.prContext.stats.filesChanged, state.prContext.stats.additions + state.prContext.stats.deletions, selectedTool, wizardResult.rigor);
    console.log(chalk.dim(`            Estimated time: ${estimate}`));
    if (selectedTool === 'codex' && wizardResult.rigor !== 'quick' && state.prContext.stats.filesChanged > 10) {
      console.log(chalk.dim('            Tip: choose Quick rigor or fewer focus areas for faster runs.'));
    }

    spinner.start(`Analyzing with ${modelName}...`);
    const startTime = Date.now();

    const progressInterval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startTime) / 1000);
      spinner.text = `Analyzing... ${chalk.dim(`(${elapsed}s) • ${getAnalysisStage(elapsed, selectedTool)}`)}`;
    }, 2000);

    // Build prompt with rigor modifier
    const templateSelection = TemplateSelector.selectTemplate(state.prContext);
    let prompt = PRReviewPrompts.buildReviewPrompt(
      state.prContext,
      wizardResult.focusAreas,
      rules,
      templateSelection.content
    );

    // Add rigor modifier
    prompt += `\n\n## Review Rigor: ${rigorConfig.name}\n${rigorConfig.promptModifier}`;

    if (customPromptAdditions) {
      prompt += '\n\n' + customPromptAdditions;
    }

    const invoker = selectedTool === 'claude'
      ? new AIInvoker({ tool: 'claude', model: selectedModel })
      : new AIInvoker({ tool: 'codex' });
    const aiResponse = await invoker.invoke(prompt);

    clearInterval(progressInterval);
    const duration = Date.now() - startTime;

    state.result = await ResponseParser.parse(aiResponse, state.prContext, selectedTool);
    state.result.metadata.duration = duration;

    // Save to cache with config-specific key
    await ReviewCache.set(cacheKey, state.prContext.number, state.result, diffHash);

    // Save to history
    const repoMatch = state.prUrl.match(/github\.com\/([^\/]+\/[^\/]+)/);
    await History.add({
      prUrl: state.prUrl,
      prNumber: state.prContext.number,
      prTitle: state.prContext.title,
      repo: repoMatch ? repoMatch[1] : 'unknown',
      issueCount: state.result.issues.length,
      criticalCount: state.result.issues.filter((i) => i.severity === 'critical').length,
      warningCount: state.result.issues.filter((i) => i.severity === 'warning').length,
      duration,
    });

    const issues = state.result.issues;
    const critical = issues.filter((i) => i.severity === 'critical').length;
    const warning = issues.filter((i) => i.severity === 'warning').length;

    spinner.succeed(chalk.green(`Analysis complete`));
    console.log();
    console.log(`            Found ${chalk.red(critical + ' critical')}, ${chalk.yellow(warning + ' warnings')}, ${chalk.blue(issues.length - critical - warning + ' info')}`);
    console.log(chalk.dim(`            Completed in ${Math.round(duration / 1000)}s`));

    // Check for Slack notification
    const sent = await SlackNotifier.notify(state.result, state.prContext);
    if (sent) {
      console.log(chalk.green(`            Slack notification sent`));
    }

    // Auto-export review to reviews folder
    const exportPath = await ReviewExporter.autoExport(state.result, state.prContext, 'md');
    console.log(chalk.dim(`            Saved to ${exportPath}`));

    // Prompt to save as defaults (if not already saved)
    const hasDefaults = await Defaults.exists();
    if (!hasDefaults) {
      await ReviewWizard.promptSaveAsDefaults(wizardResult);
    }

    await pause();

    // Go to results menu
    await mainMenuLoop();
  } catch (error: any) {
    spinner.fail(chalk.red(error.message));
    await pause();
  }
}

async function openInVSCode() {
  if (!state.prUrl || !state.result || !state.prContext) return;

  console.log();
  const spinner = ora({ text: 'Setting up VSCode...', prefixText: '     ' }).start();

  try {
    if (!state.worktreeInfo) {
      state.worktreeInfo = await WorktreeManager.createForPR(state.prUrl);
    }

    spinner.succeed(chalk.green(`Worktree ready`));
    console.log(chalk.dim(`            ${state.worktreeInfo.path}`));

    // Generate SARIF file for SARIF Viewer extension
    spinner.start('Generating SARIF file...');
    const sarifPath = await ProblemsFormatter.saveSARIF(
      state.result.issues,
      state.prUrl,
      state.worktreeInfo.path
    );
    spinner.succeed(chalk.green(`SARIF file created`));
    console.log(chalk.dim(`            ${sarifPath}`));

    // Also output to terminal for reference
    console.log();
    ProblemsFormatter.output(state.result.issues, state.worktreeInfo.path);

    try {
      // Open VSCode with the worktree folder
      await execAsync(`code "${state.worktreeInfo.path}"`);

      // Open the SARIF file directly so SARIF Viewer activates
      await execAsync(`code "${sarifPath}"`);

      state.vscodeOpened = true;
      console.log(chalk.green('\n     VSCode opened with SARIF Viewer'));
      console.log(chalk.dim('     Install SARIF Viewer extension: ms-sarifvscode.sarif-viewer'));
      console.log(chalk.dim('     Click on issues in the SARIF panel to navigate to code'));
    } catch {
      console.log(chalk.yellow('\n     Could not open VSCode automatically'));
      console.log(chalk.dim(`     Run: code "${state.worktreeInfo.path}"`));
      console.log(chalk.dim(`     Then open: ${sarifPath}`));
    }

    await pause();
  } catch (error: any) {
    spinner.fail(chalk.red(error.message));
    await pause();
  }
}

async function reviewInTerminal() {
  if (!state.result || !state.prContext) return;

  const filter = SEVERITY_FILTERS['all'];
  const dashboard = new DashboardView(state.result.issues, state.prContext, filter);
  const approved = await dashboard.run();

  if (approved.length > 0) {
    state.approvedComments = approved;
    console.log(chalk.green(`\n     ${approved.length} comments approved`));
    await pause();
  }
}

async function postSummary() {
  if (!state.result || !state.prContext) return;

  if (state.approvedComments.length === 0) {
    state.approvedComments = state.result.issues.map((issue) => ({
      issue,
      comment: issue.prComment || issue.description,
      file: issue.location.file,
      line: issue.location.line || 1,
      edited: false,
    }));
  }

  const poster = new SummaryPoster(state.prContext, state.result.issues, state.approvedComments);
  await poster.post('summary-only');
  await pause();
}

async function postComments() {
  if (!state.prContext || state.approvedComments.length === 0) return;

  const poster = new SummaryPoster(state.prContext, state.result?.issues || [], state.approvedComments);
  await poster.post('comments-only');
  await pause();
}

async function exportReview() {
  if (!state.result || !state.prContext) return;

  const response = await prompts(
    {
      type: 'select',
      name: 'format',
      message: 'Export format',
      choices: [
        { title: 'Markdown (.md)', value: 'md' },
        { title: 'JSON (.json)', value: 'json' },
      ],
    },
    { onCancel: promptsOnCancel }
  );

  if (!response.format) return;

  const filename = `argus-review-pr${state.prContext.number}.${response.format}`;
  await ReviewExporter.toFile(state.result, state.prContext, filename, response.format);
  console.log(chalk.green(`\n     Exported to ${filename}`));
  await pause();
}

async function cleanup() {
  if (state.worktreeInfo) {
    const spinner = ora({ text: 'Cleaning up...', prefixText: '     ' }).start();
    await WorktreeManager.cleanup(state.worktreeInfo);
    state.worktreeInfo = null;
    state.vscodeOpened = false;
    spinner.succeed(chalk.green('Cleaned up'));
  }
}

async function pause() {
  console.log();
  await prompts(
    {
      type: 'invisible',
      name: 'continue',
      message: chalk.dim('Press enter to continue...'),
    },
    { onCancel: promptsOnCancel }
  );
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

function getCodexModelLabel(): string {
  const model = process.env.ARGUS_CODEX_MODEL?.trim() || 'gpt-5-codex';
  return `Codex (${model})`;
}

function getAnalysisStage(elapsedSeconds: number, tool: AITool): string {
  if (elapsedSeconds < 20) return 'sending prompt';
  if (elapsedSeconds < 60) return tool === 'codex' ? 'loading review context' : 'reading diff and rules';
  if (elapsedSeconds < 180) return 'deep analysis';
  if (elapsedSeconds < 360) return 'finalizing findings';
  return 'taking longer than usual (large PR or heavy prompt)';
}

function getAnalysisEstimate(
  filesChanged: number,
  linesChanged: number,
  tool: AITool,
  rigor: 'quick' | 'standard' | 'thorough' = 'standard'
): string {
  const filesFactor = Math.min(filesChanged / 10, 4);
  const linesFactor = Math.min(linesChanged / 800, 5);
  const rigorFactor = rigor === 'quick' ? 0.7 : rigor === 'thorough' ? 1.4 : 1;
  const toolFactor = tool === 'codex' ? 1.15 : 1;

  const baselineMin = 0.8;
  const baselineMax = 2.0;
  const complexity = (filesFactor + linesFactor) * rigorFactor * toolFactor;

  const min = Math.max(1, Math.round(baselineMin + complexity));
  const max = Math.max(min + 1, Math.round(baselineMax + complexity * 1.5));

  return `~${min}-${max} min`;
}

// ═══════════════════════════════════════════════════════════════════
// RUN
// ═══════════════════════════════════════════════════════════════════

program.parse();
