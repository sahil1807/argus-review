import prompts from 'prompts';
import chalk from 'chalk';
import { Issue, DashboardState, SeverityFilter, SEVERITY_FILTERS, ApprovedComment } from '../types';
import { PRContext } from '../pr-fetcher';
import { CodeContextExtractor } from './code-context';

export class DashboardView {
  private state: DashboardState;
  private prContext: PRContext;
  private approvedComments: ApprovedComment[] = [];

  constructor(issues: Issue[], prContext: PRContext, filter: SeverityFilter) {
    this.prContext = prContext;
    this.state = {
      issues: this.filterIssues(issues, filter),
      selectedIndices: new Set(),
      approvedIndices: new Set(),
      skippedIndices: new Set(),
      rejectedIndices: new Set(),
      currentIndex: 0,
      filter,
    };
  }

  /**
   * Filter issues by severity
   */
  private filterIssues(issues: Issue[], filter: SeverityFilter): Issue[] {
    const severityOrder = { info: 0, warning: 1, critical: 2 };
    const minOrder = severityOrder[filter.minSeverity];

    return issues.filter((issue) => severityOrder[issue.severity] >= minOrder);
  }

  /**
   * Main dashboard loop
   */
  async run(): Promise<ApprovedComment[]> {
    console.clear();

    while (true) {
      this.printDashboard();

      const action = await this.promptAction();

      switch (action) {
        case 'toggle':
          this.toggleCurrentSelection();
          break;
        case 'detail':
          await this.showDetailView();
          break;
        case 'approve-selected':
          await this.approveSelected();
          break;
        case 'approve-all':
          await this.approveAll();
          break;
        case 'summary':
          return this.approvedComments; // Return to show summary
        case 'post':
          return this.approvedComments; // Return to post
        case 'cancel':
          return [];
        case 'next':
          this.moveNext();
          break;
        case 'prev':
          this.movePrev();
          break;
      }
    }
  }

  /**
   * Print the dashboard view
   */
  private printDashboard(): void {
    console.clear();

    const { issues } = this.state;

    // Header
    console.log(chalk.bold.cyan('\n┌' + '─'.repeat(70) + '┐'));
    console.log(chalk.bold.cyan('│') + chalk.bold.white(`  PR #${this.prContext.number}: ${this.prContext.title}`.padEnd(69)) + chalk.bold.cyan('│'));
    console.log(chalk.bold.cyan('└' + '─'.repeat(70) + '┘'));

    // Stats
    const criticalCount = issues.filter((i) => i.severity === 'critical').length;
    const warningCount = issues.filter((i) => i.severity === 'warning').length;
    const infoCount = issues.filter((i) => i.severity === 'info').length;

    console.log();
    console.log(
      `  📊 Summary: ${chalk.red.bold(criticalCount + ' Critical')} │ ` +
        `${chalk.yellow.bold(warningCount + ' Warnings')} │ ` +
        `${chalk.blue(infoCount + ' Info')}`
    );
    console.log(
      `  ✅ Approved: ${chalk.green(this.state.approvedIndices.size)} │ ` +
        `⏭️  Skipped: ${chalk.gray(this.state.skippedIndices.size)} │ ` +
        `🗑️  Rejected: ${chalk.red(this.state.rejectedIndices.size)}`
    );
    console.log();

    // Issue list
    console.log(chalk.gray('  ' + '─'.repeat(68)));

    for (let i = 0; i < issues.length; i++) {
      const issue = issues[i];
      const isCurrent = i === this.state.currentIndex;
      const isSelected = this.state.selectedIndices.has(i);
      const isApproved = this.state.approvedIndices.has(i);
      const isSkipped = this.state.skippedIndices.has(i);
      const isRejected = this.state.rejectedIndices.has(i);

      // Checkbox/status
      let checkbox: string;
      if (isApproved) {
        checkbox = chalk.green('✓');
      } else if (isSkipped) {
        checkbox = chalk.gray('⏭');
      } else if (isRejected) {
        checkbox = chalk.red('✗');
      } else if (isSelected) {
        checkbox = chalk.cyan('●');
      } else {
        checkbox = chalk.gray('○');
      }

      // Cursor
      const cursor = isCurrent ? chalk.yellow('▶') : ' ';

      // Severity icon
      const severityIcon =
        issue.severity === 'critical'
          ? chalk.red('🔴')
          : issue.severity === 'warning'
            ? chalk.yellow('🟡')
            : chalk.blue('ℹ️ ');

      // Title (truncate if too long)
      let title = issue.title;
      if (title.length > 35) {
        title = title.slice(0, 32) + '...';
      }

      // Location
      const location = `${issue.location.file}${issue.location.line ? ':' + issue.location.line : ''}`;
      const shortLocation = location.length > 20 ? '...' + location.slice(-17) : location;

      const line = `  ${cursor} ${checkbox} ${i + 1}. ${severityIcon} ${title.padEnd(35)} ${chalk.gray(shortLocation)}`;

      if (isCurrent) {
        console.log(chalk.bgGray.white(line));
      } else {
        console.log(line);
      }
    }

    console.log(chalk.gray('  ' + '─'.repeat(68)));
    console.log();

    // Help
    console.log(chalk.gray('  [↑↓] Navigate  [Space] Toggle  [Enter] Detail  [a] Approve selected'));
    console.log(chalk.gray('  [A] Approve all  [s] View summary  [p] Post  [q] Cancel'));
    console.log();
  }

  /**
   * Prompt for dashboard action
   */
  private async promptAction(): Promise<string> {
    const response = await prompts({
      type: 'select',
      name: 'action',
      message: 'Action',
      choices: [
        { title: '↓ Next issue', value: 'next' },
        { title: '↑ Previous issue', value: 'prev' },
        { title: 'Toggle selection', value: 'toggle' },
        { title: 'View detail', value: 'detail' },
        { title: 'Approve selected', value: 'approve-selected' },
        { title: 'Approve ALL visible', value: 'approve-all' },
        { title: 'View summary & post', value: 'summary' },
        { title: 'Cancel', value: 'cancel' },
      ],
      initial: 0,
    });

    return response.action || 'cancel';
  }

  /**
   * Toggle selection of current issue
   */
  private toggleCurrentSelection(): void {
    const { currentIndex, selectedIndices } = this.state;
    if (selectedIndices.has(currentIndex)) {
      selectedIndices.delete(currentIndex);
    } else {
      selectedIndices.add(currentIndex);
    }
  }

  /**
   * Move to next issue
   */
  private moveNext(): void {
    if (this.state.currentIndex < this.state.issues.length - 1) {
      this.state.currentIndex++;
    }
  }

  /**
   * Move to previous issue
   */
  private movePrev(): void {
    if (this.state.currentIndex > 0) {
      this.state.currentIndex--;
    }
  }

  /**
   * Show detail view for current issue
   */
  private async showDetailView(): Promise<void> {
    const issue = this.state.issues[this.state.currentIndex];

    while (true) {
      console.clear();

      // Header
      console.log(
        chalk.bold.cyan(`\n  Issue ${this.state.currentIndex + 1} of ${this.state.issues.length}: ${issue.title}`)
      );
      console.log(chalk.gray('  ' + '─'.repeat(68)));

      // Location and severity
      const severityText =
        issue.severity === 'critical'
          ? chalk.red.bold('CRITICAL')
          : issue.severity === 'warning'
            ? chalk.yellow.bold('WARNING')
            : chalk.blue('INFO');

      console.log(`  📄 ${issue.location.file}${issue.location.line ? ':' + issue.location.line : ''}  │  ${severityText}`);
      console.log();

      // Code context
      const codeContext = CodeContextExtractor.getContextOrFallback(issue, this.prContext);
      if (codeContext) {
        console.log(codeContext);
        console.log();
      }

      // AI Comment
      if (issue.prComment) {
        console.log(chalk.cyan('  ┌─ AI COMMENT ' + '─'.repeat(54) + '┐'));
        const commentLines = issue.prComment.split('\n');
        for (const line of commentLines.slice(0, 15)) {
          // Limit lines shown
          console.log(chalk.gray('  │ ') + line.slice(0, 65).padEnd(65) + chalk.gray(' │'));
        }
        if (commentLines.length > 15) {
          console.log(chalk.gray('  │ ') + chalk.italic('... (truncated)').padEnd(65) + chalk.gray(' │'));
        }
        console.log(chalk.cyan('  └' + '─'.repeat(68) + '┘'));
        console.log();
      }

      // Actions
      const response = await prompts({
        type: 'select',
        name: 'action',
        message: 'What would you like to do?',
        choices: [
          { title: chalk.green('✅ Approve this comment'), value: 'approve' },
          { title: chalk.yellow('✏️  Edit before approving'), value: 'edit' },
          { title: chalk.gray('⏭️  Skip this issue'), value: 'skip' },
          { title: chalk.red('🗑️  Reject this issue'), value: 'reject' },
          { title: chalk.cyan('👁️  View full details'), value: 'details' },
          { title: chalk.white('← Back to list'), value: 'back' },
        ],
      });

      const action = response.action;

      if (action === 'approve') {
        this.approveIssue(this.state.currentIndex, issue.prComment || issue.description);
        return;
      } else if (action === 'skip') {
        this.state.skippedIndices.add(this.state.currentIndex);
        return;
      } else if (action === 'reject') {
        this.state.rejectedIndices.add(this.state.currentIndex);
        return;
      } else if (action === 'edit') {
        const edited = await this.editComment(issue.prComment || issue.description);
        if (edited) {
          this.approveIssue(this.state.currentIndex, edited);
          return;
        }
      } else if (action === 'details') {
        await this.showFullDetails(issue);
      } else if (action === 'back') {
        return;
      }
    }
  }

  /**
   * Show full issue details
   */
  private async showFullDetails(issue: Issue): Promise<void> {
    console.clear();
    console.log(chalk.bold.cyan('\n  📋 Full Issue Details\n'));
    console.log(chalk.gray('  ' + '─'.repeat(68)));

    console.log(`\n  ${chalk.bold('Title:')} ${issue.title}`);
    console.log(`  ${chalk.bold('Category:')} ${issue.category}`);
    console.log(`  ${chalk.bold('Severity:')} ${issue.severity}`);
    console.log(`  ${chalk.bold('File:')} ${issue.location.file}${issue.location.line ? ':' + issue.location.line : ''}`);

    console.log(`\n  ${chalk.bold('Description:')}`);
    console.log('  ' + issue.description.split('\n').join('\n  '));

    if (issue.impact) {
      console.log(`\n  ${chalk.bold('Impact:')}`);
      console.log('  ' + issue.impact);
    }

    if (issue.suggestion) {
      console.log(`\n  ${chalk.bold('Suggestion:')}`);
      console.log('  ' + issue.suggestion);
    }

    if (issue.fixExample) {
      console.log(`\n  ${chalk.bold('Fix Example:')}`);
      console.log(chalk.green('  ' + issue.fixExample.split('\n').join('\n  ')));
    }

    console.log();
    await prompts({
      type: 'confirm',
      name: 'continue',
      message: 'Press Enter to continue...',
      initial: true,
    });
  }

  /**
   * Edit comment in editor
   */
  private async editComment(originalComment: string): Promise<string | null> {
    const fs = await import('fs/promises');
    const os = await import('os');
    const path = await import('path');
    const { exec } = await import('child_process');
    const { promisify } = await import('util');
    const execAsync = promisify(exec);

    const tmpFile = path.join(os.tmpdir(), `pr-comment-${Date.now()}.md`);

    try {
      await fs.writeFile(tmpFile, originalComment, 'utf-8');

      const editor = process.env.EDITOR || 'vim';
      await execAsync(`${editor} "${tmpFile}"`, { stdio: 'inherit' } as any);

      const edited = await fs.readFile(tmpFile, 'utf-8');
      await fs.unlink(tmpFile);

      if (edited.trim() !== originalComment.trim()) {
        const confirm = await prompts({
          type: 'confirm',
          name: 'approve',
          message: 'Approve edited comment?',
          initial: true,
        });

        if (confirm.approve) {
          return edited;
        }
      }

      return null;
    } catch (error) {
      console.log(chalk.red('Failed to open editor'));
      return null;
    }
  }

  /**
   * Approve a single issue
   */
  private approveIssue(index: number, comment: string): void {
    const issue = this.state.issues[index];

    this.state.approvedIndices.add(index);
    this.state.selectedIndices.delete(index);
    this.state.skippedIndices.delete(index);
    this.state.rejectedIndices.delete(index);

    this.approvedComments.push({
      issue,
      comment,
      file: issue.location.file,
      line: issue.location.line || 1,
      edited: false,
    });

    console.log(chalk.green(`  ✓ Approved! (${this.state.approvedIndices.size}/${this.state.issues.length})`));
  }

  /**
   * Approve all selected issues
   */
  private async approveSelected(): Promise<void> {
    const { selectedIndices, issues } = this.state;

    if (selectedIndices.size === 0) {
      console.log(chalk.yellow('\n  No issues selected. Use Space to select issues first.'));
      await this.pause();
      return;
    }

    for (const index of selectedIndices) {
      const issue = issues[index];
      const comment = issue.prComment || issue.description;
      this.approveIssue(index, comment);
    }

    console.log(chalk.green(`\n  ✓ Approved ${selectedIndices.size} issues!`));
    this.state.selectedIndices.clear();
    await this.pause();
  }

  /**
   * Approve all visible issues
   */
  private async approveAll(): Promise<void> {
    const { issues } = this.state;

    const confirm = await prompts({
      type: 'confirm',
      name: 'value',
      message: `Approve all ${issues.length} issues?`,
      initial: false,
    });

    if (!confirm.value) {
      return;
    }

    for (let i = 0; i < issues.length; i++) {
      if (!this.state.approvedIndices.has(i) && !this.state.rejectedIndices.has(i)) {
        const issue = issues[i];
        const comment = issue.prComment || issue.description;
        this.approveIssue(i, comment);
      }
    }

    console.log(chalk.green(`\n  ✓ Approved all issues!`));
    await this.pause();
  }

  /**
   * Pause for user to read message
   */
  private async pause(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  /**
   * Get approved comments
   */
  getApprovedComments(): ApprovedComment[] {
    return this.approvedComments;
  }

  /**
   * Get state summary
   */
  getSummary(): {
    total: number;
    approved: number;
    skipped: number;
    rejected: number;
  } {
    return {
      total: this.state.issues.length,
      approved: this.state.approvedIndices.size,
      skipped: this.state.skippedIndices.size,
      rejected: this.state.rejectedIndices.size,
    };
  }
}
