import prompts from 'prompts';
import chalk from 'chalk';
import { Issue } from '../types';

export interface MenuState {
  prNumber: number;
  prTitle: string;
  issueCount: number;
  criticalCount: number;
  warningCount: number;
  infoCount: number;
  worktreePath: string;
  vscodeOpened: boolean;
}

export type MenuAction =
  | 'open-vscode'
  | 'show-issues'
  | 'approve-comments'
  | 'post-summary'
  | 'post-comments'
  | 'cleanup-exit'
  | 'keep-exit';

export class ReviewMenu {
  private state: MenuState;
  private issues: Issue[];

  constructor(state: MenuState, issues: Issue[]) {
    this.state = state;
    this.issues = issues;
  }

  /**
   * Display the main menu and return selected action
   */
  async show(): Promise<MenuAction> {
    this.printHeader();
    this.printStatus();

    const choices = this.buildMenuChoices();

    const response = await prompts({
      type: 'select',
      name: 'action',
      message: 'Select an action:',
      choices,
      initial: 0,
    });

    return response.action || 'cleanup-exit';
  }

  private printHeader(): void {
    console.clear();
    console.log(chalk.bold.cyan('\n┌' + '─'.repeat(60) + '┐'));
    console.log(
      chalk.bold.cyan('│') + chalk.bold.white(`  PR #${this.state.prNumber}: ${this.truncate(this.state.prTitle, 50)}`.padEnd(59)) + chalk.bold.cyan('│')
    );
    console.log(chalk.bold.cyan('└' + '─'.repeat(60) + '┘'));
  }

  private printStatus(): void {
    console.log();
    console.log(
      `  📊 Issues: ${chalk.red(this.state.criticalCount + ' Critical')} │ ` +
        `${chalk.yellow(this.state.warningCount + ' Warnings')} │ ` +
        `${chalk.blue(this.state.infoCount + ' Info')}`
    );
    console.log(`  📁 Worktree: ${chalk.gray(this.state.worktreePath)}`);
    console.log(`  💻 VSCode: ${this.state.vscodeOpened ? chalk.green('Opened') : chalk.gray('Not opened')}`);
    console.log();
  }

  private buildMenuChoices(): Array<{ title: string; value: MenuAction; description?: string }> {
    const choices: Array<{ title: string; value: MenuAction; description?: string }> = [];

    // 1. Open VSCode (if not opened)
    if (!this.state.vscodeOpened) {
      choices.push({
        title: '1. Open in VSCode',
        value: 'open-vscode',
        description: 'Opens VSCode with Problems panel',
      });
    }

    // 2. Show issues list
    choices.push({
      title: `${choices.length + 1}. Show issues (${this.state.issueCount})`,
      value: 'show-issues',
      description: 'Display all issues in terminal',
    });

    // 3. Interactive approval
    choices.push({
      title: `${choices.length + 1}. Review & approve comments`,
      value: 'approve-comments',
      description: 'Interactive dashboard to approve/edit comments',
    });

    // 4. Post summary
    choices.push({
      title: `${choices.length + 1}. Post summary to PR`,
      value: 'post-summary',
      description: 'Post overall review summary as PR comment',
    });

    // 5. Post line comments
    choices.push({
      title: `${choices.length + 1}. Post line comments`,
      value: 'post-comments',
      description: 'Post approved comments at specific lines',
    });

    // Separator
    choices.push({
      title: chalk.gray('─'.repeat(40)),
      value: 'cleanup-exit',
      description: '',
    });

    // 6. Cleanup and exit
    choices.push({
      title: `${choices.length}. Cleanup & exit`,
      value: 'cleanup-exit',
      description: 'Remove worktree and exit',
    });

    // 7. Keep and exit
    choices.push({
      title: `${choices.length}. Exit (keep worktree)`,
      value: 'keep-exit',
      description: 'Exit without cleanup for later review',
    });

    return choices;
  }

  /**
   * Show issues in terminal
   */
  showIssues(): void {
    console.log(chalk.bold.cyan('\n  Issues Found:\n'));

    for (let i = 0; i < this.issues.length; i++) {
      const issue = this.issues[i];
      const icon = issue.severity === 'critical' ? '🔴' : issue.severity === 'warning' ? '🟡' : 'ℹ️';
      const location = `${issue.location.file}${issue.location.line ? ':' + issue.location.line : ''}`;

      console.log(`  ${icon} ${chalk.bold((i + 1).toString().padStart(2))}. ${issue.title}`);
      console.log(chalk.gray(`      ${location}`));
      if (issue.description) {
        const desc = issue.description.length > 70 ? issue.description.slice(0, 67) + '...' : issue.description;
        console.log(chalk.gray(`      ${desc}`));
      }
      console.log();
    }

    console.log(chalk.gray('  Press Enter to continue...'));
  }

  private truncate(str: string, len: number): string {
    return str.length > len ? str.slice(0, len - 3) + '...' : str;
  }

  /**
   * Update state
   */
  updateState(updates: Partial<MenuState>): void {
    this.state = { ...this.state, ...updates };
  }
}
