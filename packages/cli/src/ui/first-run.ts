import chalk from 'chalk';
import prompts from 'prompts';
import { Prerequisites } from '../argus/prerequisites';
import { ThemeManager } from './themes';
import { Defaults, WizardDefaults } from '../argus/defaults';
import { VSCodeIntegration } from '../argus/vscode-integration';
import * as fs from 'fs/promises';
import * as path from 'path';
import { homedir } from 'os';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

/**
 * First-run tutorial and setup wizard
 */
export class FirstRunTutorial {
  private static readonly FIRST_RUN_FLAG = path.join(homedir(), '.argus', 'first-run-complete');

  /**
   * Check if this is the first run
   */
  static async isFirstRun(): Promise<boolean> {
    try {
      await fs.access(this.FIRST_RUN_FLAG);
      return false; // File exists, not first run
    } catch {
      return true; // File doesn't exist, first run
    }
  }

  /**
   * Mark first run as complete
   */
  static async markComplete(): Promise<void> {
    try {
      const dir = path.dirname(this.FIRST_RUN_FLAG);
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(this.FIRST_RUN_FLAG, new Date().toISOString(), 'utf-8');
    } catch {
      // Ignore errors
    }
  }

  /**
   * Run the first-time tutorial
   */
  static async run(): Promise<void> {
    console.clear();

    // Welcome screen
    this.printWelcome();

    // Ask if user wants tutorial
    const response = await prompts({
      type: 'confirm',
      name: 'tutorial',
      message: 'Would you like a quick tour of Argus?',
      initial: true,
    });

    if (!response.tutorial) {
      console.log();
      console.log(chalk.green('  ✓ You can always run') + chalk.white(' argus --help ') + chalk.green('for documentation'));
      console.log();
      await this.markComplete();
      return;
    }

    // Step 1: Prerequisites
    await this.stepPrerequisites();

    // Step 2: Features
    await this.stepFeatures();

    // Step 3: Theme
    await this.stepTheme();

    // Step 4: Set defaults
    await this.stepDefaults();

    // Completion
    this.printCompletion();

    await this.markComplete();
  }

  /**
   * Welcome screen
   */
  private static printWelcome(): void {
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
    console.log(chalk.cyan.bold('        🎉  Welcome to Argus!  🎉'));
    console.log();
    console.log(chalk.white('        Argus provides AI-powered, architect-level'));
    console.log(chalk.white('        code reviews for your GitHub pull requests.'));
    console.log();
  }

  /**
   * Step 1: Check prerequisites
   */
  private static async stepPrerequisites(): Promise<void> {
    console.clear();
    console.log(chalk.bold.cyan('\n  Step 1: Prerequisites\n'));
    console.log(chalk.white('  Argus needs a few tools to work:'));
    console.log();

    const status = await Prerequisites.check();

    console.log(chalk.dim('  Checking...'));
    console.log();

    if (status.gh) {
      console.log(chalk.green('  ✓ GitHub CLI (gh)') + chalk.dim(' - installed'));
    } else {
      console.log(chalk.red('  ✗ GitHub CLI (gh)') + chalk.dim(' - not found'));
      console.log();
      console.log(chalk.yellow('  Install GitHub CLI:'));
      console.log(chalk.white('    macOS:   brew install gh'));
      console.log(chalk.white('    Ubuntu:  sudo apt install gh'));
      console.log(chalk.white('    Windows: winget install GitHub.cli'));
    }

    const hasAI = status.claude || status.codex;
    if (hasAI) {
      const tool = status.claude ? 'Claude Code' : 'Codex';
      console.log(chalk.green(`  ✓ AI Tool (${tool})`) + chalk.dim(' - installed'));
    } else {
      console.log(chalk.red('  ✗ AI Tool') + chalk.dim(' - not found'));
      console.log();
      console.log(chalk.yellow('  Install Claude Code:'));
      console.log(chalk.white('    https://claude.com/claude-code'));
    }

    console.log();
    console.log(chalk.dim('  ──────────────────────────────────────'));
    console.log();
    console.log(chalk.cyan('  💡 Optional: Enhanced VSCode Integration'));
    console.log();
    console.log(chalk.white('  For better viewing of review results in VSCode, install:'));
    console.log();
    console.log(chalk.white('    📦 SARIF Viewer extension (by Microsoft)'));
    console.log(chalk.dim('       View PR issues directly in editor with clickable links'));
    console.log();
    console.log(chalk.white('    📦 Argus PR Review extension'));
    console.log(chalk.dim('       • Post comments to GitHub from VSCode'));
    console.log(chalk.dim('       • Edit and preview comments inline'));
    console.log(chalk.dim('       • Bulk comment operations'));
    console.log(chalk.dim('       • One-click navigation to issues'));
    console.log();

    if (!Prerequisites.isReady(status)) {
      console.log(chalk.yellow('  ⚠️  Please install missing tools and run') + chalk.white(' argus ') + chalk.yellow('again.'));
      console.log();
      process.exit(1);
    }

    // Offer to install VSCode extensions
    const vscodeInstalled = await VSCodeIntegration.isVSCodeInstalled();
    if (vscodeInstalled) {
      const installExtensions = await prompts({
        type: 'confirm',
        name: 'install',
        message: 'Install VSCode extensions now?',
        initial: false,
      });

      if (installExtensions.install) {
        console.log(chalk.cyan('\n  📦 Installing VSCode extensions...\n'));

        // Install SARIF Viewer
        const hasSARIF = await VSCodeIntegration.isSARIFViewerInstalled();
        if (!hasSARIF) {
          const installed = await VSCodeIntegration.installSARIFViewer();
          if (!installed) {
            console.log(chalk.yellow('  💡 Tip: Close VSCode if it\'s open and try again'));
          }
        } else {
          console.log(chalk.green('  ✓ SARIF Viewer already installed'));
        }

        // Install Argus extension
        const hasArgus = await VSCodeIntegration.isArgusExtensionInstalled();
        if (!hasArgus) {
          const installed = await VSCodeIntegration.installArgusExtension();
          if (!installed) {
            console.log(chalk.yellow('  💡 Tip: Close VSCode if it\'s open and try again'));
          }
        } else {
          console.log(chalk.green('  ✓ Argus PR Review already installed'));
        }

        console.log();
      }
    } else {
      console.log(chalk.dim('  VSCode not found. Install from: https://code.visualstudio.com/'));
      console.log();
    }

    await prompts({
      type: 'confirm',
      name: 'continue',
      message: 'Continue to next step?',
      initial: true,
    });
  }

  /**
   * Step 2: Key features
   */
  private static async stepFeatures(): Promise<void> {
    console.clear();
    console.log(chalk.bold.cyan('\n  Step 2: Key Features\n'));

    console.log(chalk.white('  Argus offers:'));
    console.log();

    const features = [
      { icon: '🎯', title: 'Multiple URL Formats', desc: 'Use full URLs, org/repo#123, or just #123' },
      { icon: '⚡', title: 'Quick Defaults', desc: 'Save wizard preferences for instant reviews' },
      { icon: '🔄', title: 'Auto Retry', desc: 'Handles network failures automatically' },
      { icon: '🎨', title: 'Themes', desc: 'Choose from 7 color schemes' },
      { icon: '💾', title: 'Smart Caching', desc: '24-hour cache to avoid re-analyzing' },
      { icon: '📊', title: 'VSCode Integration', desc: 'Review issues directly in your editor' },
    ];

    features.forEach((f) => {
      console.log(`  ${f.icon}  ${chalk.bold(f.title)}`);
      console.log(`     ${chalk.dim(f.desc)}`);
      console.log();
    });

    await prompts({
      type: 'confirm',
      name: 'continue',
      message: 'Continue to theme selection?',
      initial: true,
    });
  }

  /**
   * Step 3: Theme selection
   */
  private static async stepTheme(): Promise<void> {
    console.clear();
    console.log(chalk.bold.cyan('\n  Step 3: Choose a Theme\n'));

    console.log(chalk.white('  Argus supports multiple color themes:'));
    console.log();

    const themeResponse = await prompts({
      type: 'select',
      name: 'theme',
      message: 'Select a theme',
      choices: [
        { title: 'Default', value: 'default', description: 'Standard terminal colors' },
        { title: 'Nord', value: 'nord', description: 'Arctic, north-bluish color palette' },
        { title: 'Dracula', value: 'dracula', description: 'Dark theme with vibrant colors' },
        { title: 'Solarized Dark', value: 'solarized-dark', description: 'Popular dark theme' },
        { title: 'Solarized Light', value: 'solarized-light', description: 'Light variant' },
        { title: 'Monokai', value: 'monokai', description: 'Classic code editor theme' },
        { title: 'High Contrast', value: 'high-contrast', description: 'Maximum visibility' },
      ],
      initial: 0,
    });

    if (themeResponse.theme) {
      ThemeManager.setTheme(themeResponse.theme);
      console.log();
      console.log(chalk.green(`  ✓ Theme set to: ${themeResponse.theme}`));
      console.log();
      ThemeManager.displayPreview(themeResponse.theme);

      console.log(chalk.dim('  Note: This is for the current session only.'));
      console.log(chalk.dim('  To make it permanent, edit ~/.argus/config.json'));
    }

    console.log();
    await prompts({
      type: 'confirm',
      name: 'continue',
      message: 'Continue to set up defaults?',
      initial: true,
    });
  }

  /**
   * Step 4: Set up wizard defaults
   */
  private static async stepDefaults(): Promise<void> {
    console.clear();
    console.log(chalk.bold.cyan('\n  Step 4: Wizard Defaults (Optional)\n'));

    console.log(chalk.white('  You can save default preferences to skip the wizard:'));
    console.log();

    const setupDefaults = await prompts({
      type: 'confirm',
      name: 'setup',
      message: 'Would you like to set up default review preferences now?',
      initial: false,
    });

    if (!setupDefaults.setup) {
      console.log();
      console.log(chalk.dim('  You can set defaults later with:') + chalk.white(' argus defaults'));
      return;
    }

    // Focus areas
    const focusResponse = await prompts({
      type: 'multiselect',
      name: 'focusAreas',
      message: 'Select default focus areas:',
      choices: [
        { title: 'Architecture', value: 'architecture', selected: true },
        { title: 'Security', value: 'security', selected: true },
        { title: 'Performance', value: 'performance', selected: true },
        { title: 'Cross-module Impact', value: 'cross-module-impact' },
        { title: 'Technical Debt', value: 'technical-debt' },
      ],
      hint: 'Space to select, Enter to confirm',
    });

    // Rigor level
    const rigorResponse = await prompts({
      type: 'select',
      name: 'rigor',
      message: 'Select default rigor level:',
      choices: [
        { title: 'Quick', value: 'quick', description: 'Fast, critical issues only (~30s)' },
        { title: 'Standard', value: 'standard', description: 'Balanced review (~1-2min)' },
        { title: 'Thorough', value: 'thorough', description: 'Deep analysis (~3-5min)' },
      ],
      initial: 1,
    });

    if (focusResponse.focusAreas && rigorResponse.rigor) {
      const defaults: WizardDefaults = {
        focusAreas: focusResponse.focusAreas,
        rigor: rigorResponse.rigor,
      };

      await Defaults.save(defaults);

      console.log();
      console.log(chalk.green('  ✓ Defaults saved!'));
      console.log();
      console.log(chalk.white('  Use') + chalk.cyan(' --use-defaults ') + chalk.white('flag to skip the wizard:'));
      console.log(chalk.dim('    argus https://github.com/org/repo/pull/123 --use-defaults'));
    }

    console.log();
  }

  /**
   * Print completion message
   */
  private static printCompletion(): void {
    console.clear();
    console.log();
    console.log(chalk.bold.green('  ✓ Setup Complete!'));
    console.log();
    console.log(chalk.white('  You\'re all set! Here are some commands to get started:'));
    console.log();

    const commands = [
      { cmd: 'argus', desc: 'Start interactive review' },
      { cmd: 'argus <PR_URL>', desc: 'Review a specific PR' },
      { cmd: 'argus org/repo#123', desc: 'Use shorthand format' },
      { cmd: 'argus --help', desc: 'View all commands' },
      { cmd: 'argus stats', desc: 'View review statistics' },
      { cmd: 'argus theme', desc: 'Change color theme' },
    ];

    commands.forEach(({ cmd, desc }) => {
      console.log(`  ${chalk.cyan(cmd.padEnd(25))} ${chalk.dim(desc)}`);
    });

    console.log();
    console.log(chalk.dim('  Documentation: https://github.com/sahil1807/argus-review'));
    console.log();
    console.log(chalk.bold.white('  Happy reviewing! 🎯'));
    console.log();
  }
}
