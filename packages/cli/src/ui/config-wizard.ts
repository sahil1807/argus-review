import prompts from 'prompts';
import chalk from 'chalk';
import * as fs from 'fs/promises';
import * as path from 'path';
import { PRReviewConfig } from '../pr-config';

interface WizardState {
  step: number;
  totalSteps: number;
  config: Partial<PRReviewConfig>;
}

export class ConfigWizard {
  private state: WizardState;

  constructor() {
    this.state = {
      step: 1,
      totalSteps: 4,
      config: {},
    };
  }

  /**
   * Run the config wizard
   */
  async run(): Promise<PRReviewConfig | null> {
    console.clear();
    console.log(chalk.bold.cyan('\n┌' + '─'.repeat(50) + '┐'));
    console.log(chalk.bold.cyan('│') + chalk.bold.white('  PR Review Configuration Wizard'.padEnd(49)) + chalk.bold.cyan('│'));
    console.log(chalk.bold.cyan('└' + '─'.repeat(50) + '┘'));
    console.log();

    try {
      // Step 1: AI Tool Selection
      await this.stepAITool();

      // Step 2: Standards Source
      await this.stepStandardsSource();

      // Step 3: Focus Areas
      await this.stepFocusAreas();

      // Step 4: Review & Save
      const saved = await this.stepReviewAndSave();

      return saved ? (this.state.config as PRReviewConfig) : null;
    } catch (error) {
      console.log(chalk.yellow('\n⚠️  Configuration cancelled.'));
      return null;
    }
  }

  /**
   * Step 1: AI Tool Selection
   */
  private async stepAITool(): Promise<void> {
    this.printStepHeader(1, 'AI Tool Selection');

    const response = await prompts({
      type: 'select',
      name: 'aiTool',
      message: 'Select your preferred AI tool:',
      choices: [
        { title: 'Claude Code (recommended)', value: 'claude' },
        { title: 'Codex', value: 'codex' },
      ],
      initial: 0,
    });

    if (response.aiTool === undefined) {
      throw new Error('Cancelled');
    }

    this.state.config.aiTool = response.aiTool;
  }

  /**
   * Step 2: Standards Source
   */
  private async stepStandardsSource(): Promise<void> {
    this.printStepHeader(2, 'Standards Source');

    const response = await prompts({
      type: 'select',
      name: 'sourceType',
      message: 'Where should review standards be loaded from?',
      choices: [
        { title: 'GitHub repository (recommended)', value: 'github' },
        { title: 'Local file (.cursorrules)', value: 'local' },
        { title: 'None (use defaults only)', value: 'none' },
      ],
      initial: 0,
    });

    if (response.sourceType === undefined) {
      throw new Error('Cancelled');
    }

    if (response.sourceType === 'github') {
      const repoResponse = await prompts([
        {
          type: 'text',
          name: 'repo',
          message: 'GitHub repository (owner/repo):',
          initial: 'your-org/standards',
        },
        {
          type: 'text',
          name: 'branch',
          message: 'Branch:',
          initial: 'main',
        },
        {
          type: 'text',
          name: 'path',
          message: 'Path to standards:',
          initial: 'standards',
        },
      ]);

      if (repoResponse.repo) {
        const [owner, repo] = repoResponse.repo.split('/');
        this.state.config.standardsSource = {
          type: 'github',
          repo: repoResponse.repo,
          branch: repoResponse.branch || 'main',
          path: repoResponse.path || 'standards',
        };

        // Default rules
        this.state.config.rules = {
          always: ['_critical/top-10-rules.md'],
        };
      }
    }
  }

  /**
   * Step 3: Focus Areas
   */
  private async stepFocusAreas(): Promise<void> {
    this.printStepHeader(3, 'Review Focus');

    const response = await prompts({
      type: 'multiselect',
      name: 'focusAreas',
      message: 'Select focus areas for reviews:',
      choices: [
        { title: 'Architecture patterns & principles', value: 'architecture', selected: true },
        { title: 'Security vulnerabilities', value: 'security', selected: true },
        { title: 'Performance concerns', value: 'performance', selected: true },
        { title: 'Cross-module impact', value: 'cross-module-impact', selected: true },
        { title: 'Technical debt', value: 'technical-debt', selected: false },
      ],
      min: 1,
    });

    if (response.focusAreas === undefined) {
      throw new Error('Cancelled');
    }

    this.state.config.focusAreas = response.focusAreas;
  }

  /**
   * Step 4: Review & Save
   */
  private async stepReviewAndSave(): Promise<boolean> {
    this.printStepHeader(4, 'Review & Save');

    // Show summary
    console.log(chalk.bold('\n  Configuration Summary:\n'));
    console.log(`  AI Tool:        ${chalk.cyan(this.state.config.aiTool)}`);

    if (this.state.config.standardsSource) {
      console.log(`  Standards:      ${chalk.cyan(this.state.config.standardsSource.repo)} (GitHub)`);
    } else {
      console.log(`  Standards:      ${chalk.gray('None (defaults only)')}`);
    }

    console.log(`  Focus Areas:    ${chalk.cyan(this.state.config.focusAreas?.join(', '))}`);
    console.log(`  Output Dir:     ${chalk.cyan('./reviews')}`);
    console.log();

    // Choose save location
    const saveResponse = await prompts({
      type: 'select',
      name: 'saveLocation',
      message: 'Save configuration to:',
      choices: [
        { title: '.codereview.json (project-level)', value: 'project' },
        { title: '~/.codereviewrc (global)', value: 'global' },
        { title: 'Both', value: 'both' },
        { title: 'Don\'t save (just show)', value: 'none' },
      ],
      initial: 0,
    });

    if (saveResponse.saveLocation === undefined || saveResponse.saveLocation === 'none') {
      console.log(chalk.yellow('\n⚠️  Configuration not saved.'));
      return false;
    }

    // Build final config
    const config: PRReviewConfig = {
      aiTool: this.state.config.aiTool,
      outputDir: './reviews',
      focusAreas: this.state.config.focusAreas,
      standardsSource: this.state.config.standardsSource,
      rules: this.state.config.rules,
      excludePatterns: ['node_modules/**', 'dist/**', 'build/**', '*.min.js', 'package-lock.json'],
    };

    const configJson = JSON.stringify(config, null, 2);

    // Save to selected locations
    if (saveResponse.saveLocation === 'project' || saveResponse.saveLocation === 'both') {
      const projectPath = path.join(process.cwd(), '.codereview.json');
      await fs.writeFile(projectPath, configJson);
      console.log(chalk.green(`\n✓ Saved to ${projectPath}`));
    }

    if (saveResponse.saveLocation === 'global' || saveResponse.saveLocation === 'both') {
      const globalPath = path.join(process.env.HOME || '~', '.codereviewrc');
      await fs.writeFile(globalPath, configJson);
      console.log(chalk.green(`✓ Saved to ${globalPath}`));
    }

    console.log(chalk.cyan('\n🎉 Configuration complete!\n'));
    console.log(chalk.gray('  Run `pr-review <PR_URL>` to start reviewing.\n'));

    return true;
  }

  /**
   * Print step header
   */
  private printStepHeader(step: number, title: string): void {
    console.log();
    console.log(chalk.gray('  ' + '─'.repeat(48)));
    console.log(chalk.bold(`  Step ${step} of ${this.state.totalSteps}: ${title}`));
    console.log(chalk.gray('  ' + '─'.repeat(48)));
    console.log();
  }
}

/**
 * Run the config wizard (standalone entry point)
 */
export async function runConfigWizard(): Promise<void> {
  const wizard = new ConfigWizard();
  await wizard.run();
}
