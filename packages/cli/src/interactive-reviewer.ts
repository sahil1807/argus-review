import prompts from 'prompts';
import chalk from 'chalk';
import { exec, execFile } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { Issue, ReviewResult, ReviewMode, SeverityFilter, SEVERITY_FILTERS, ApprovedComment } from './types';
import { PRContext } from './pr-fetcher';
import { DashboardView } from './ui/dashboard-view';
import { SummaryPoster } from './ui/summary-poster';
import { CodeContextExtractor } from './ui/code-context';

const execAsync = promisify(exec);
const execFileAsync = promisify(execFile);

/**
 * Interactive PR Comment Review Workflow
 *
 * Allows reviewers to:
 * 1. Filter issues by severity (P0 only, P0+P1, all)
 * 2. Choose review mode (dashboard overview or sequential)
 * 3. Preview each generated comment with code context
 * 4. Edit comments before posting
 * 5. Approve/skip/reject comments
 * 6. Post summary and/or line comments to GitHub
 */
export class InteractiveReviewer {
  private approvedComments: ApprovedComment[] = [];
  private skippedIssues: Issue[] = [];
  private rejectedIssues: Issue[] = [];
  private prContext: PRContext | null = null;

  /**
   * Start interactive review workflow
   */
  async startReview(result: ReviewResult, prUrl: string, prContext?: PRContext): Promise<void> {
    console.log(chalk.green('\n✓ Review complete!'));

    if (prContext) {
      this.prContext = prContext;
    }

    const { owner, repo, prNumber } = this.parsePRUrl(prUrl);

    // Step 1: Severity filter
    const filter = await this.promptSeverityFilter(result.issues);
    const filteredIssues = this.filterIssues(result.issues, filter);

    if (filteredIssues.length === 0) {
      console.log(chalk.yellow('\n⚠️  No issues match the selected filter. Exiting.'));
      return;
    }

    console.log(chalk.cyan(`\n📊 ${filteredIssues.length} issues to review (filtered from ${result.issues.length})\n`));

    // Step 2: Choose review mode
    const mode = await this.promptReviewMode();

    if (mode === 'dashboard' && this.prContext) {
      // Dashboard mode with multi-select
      await this.runDashboardMode(filteredIssues, prUrl);
    } else {
      // Sequential mode (original behavior)
      await this.runSequentialMode(filteredIssues, owner, repo, prNumber);
    }
  }

  /**
   * Prompt for severity filter
   */
  private async promptSeverityFilter(issues: Issue[]): Promise<SeverityFilter> {
    const criticalCount = issues.filter((i) => i.severity === 'critical').length;
    const warningCount = issues.filter((i) => i.severity === 'warning').length;
    const infoCount = issues.filter((i) => i.severity === 'info').length;

    console.log(chalk.cyan('\n┌' + '─'.repeat(50) + '┐'));
    console.log(chalk.cyan('│') + chalk.bold.white('  Filter Issues by Severity'.padEnd(49)) + chalk.cyan('│'));
    console.log(chalk.cyan('└' + '─'.repeat(50) + '┘'));
    console.log();

    const response = await prompts({
      type: 'select',
      name: 'filter',
      message: 'What would you like to review?',
      choices: [
        {
          title: `🔴 Critical only (${criticalCount} issues) - P0 blockers`,
          value: 'critical',
        },
        {
          title: `🟡 Critical + Warnings (${criticalCount + warningCount} issues) - Actionable`,
          value: 'warning',
        },
        {
          title: `📋 All issues (${issues.length} issues)`,
          value: 'all',
        },
      ],
      initial: criticalCount > 0 ? 0 : 1, // Default to critical if any exist
    });

    return SEVERITY_FILTERS[response.filter || 'all'];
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
   * Prompt for review mode
   */
  private async promptReviewMode(): Promise<ReviewMode> {
    const response = await prompts({
      type: 'select',
      name: 'mode',
      message: 'How would you like to review?',
      choices: [
        {
          title: '📊 Dashboard (see all, select multiple)',
          value: 'dashboard',
          description: 'Overview of all issues with multi-select',
        },
        {
          title: '📝 Sequential (one by one)',
          value: 'sequential',
          description: 'Review each issue in order',
        },
      ],
      initial: 0,
    });

    return response.mode || 'sequential';
  }

  /**
   * Run dashboard mode
   */
  private async runDashboardMode(issues: Issue[], prUrl: string): Promise<void> {
    if (!this.prContext) {
      console.log(chalk.yellow('Dashboard mode requires PR context. Falling back to sequential.'));
      const { owner, repo, prNumber } = this.parsePRUrl(prUrl);
      await this.runSequentialMode(issues, owner, repo, prNumber);
      return;
    }

    const filter = SEVERITY_FILTERS['all']; // Already filtered
    const dashboard = new DashboardView(issues, this.prContext, filter);
    const approvedComments = await dashboard.run();

    if (approvedComments.length === 0) {
      console.log(chalk.yellow('\n⚠️  No comments approved. Exiting.'));
      return;
    }

    // Use SummaryPoster for posting options
    const poster = new SummaryPoster(this.prContext, issues, approvedComments);
    const postingMode = await poster.promptPostingMode();

    if (postingMode) {
      await poster.post(postingMode);
    }
  }

  /**
   * Run sequential mode (original behavior)
   */
  private async runSequentialMode(issues: Issue[], owner: string, repo: string, prNumber: string): Promise<void> {
    console.log(chalk.cyan(`✓ Entering interactive comment approval mode...\n`));

    // Review each issue interactively
    for (let i = 0; i < issues.length; i++) {
      const issue = issues[i];

      this.printIssueHeader(i + 1, issues.length, issue);

      // Show code context if available
      if (this.prContext) {
        const codeContext = CodeContextExtractor.getContextOrFallback(issue, this.prContext);
        if (codeContext) {
          console.log(codeContext);
          console.log();
        }
      }

      const action = await this.promptAction(issue);

      if (action === 'cancel') {
        console.log(chalk.yellow('\n🛑 Review cancelled by user'));
        return;
      }

      await this.handleAction(action, issue, owner, repo, prNumber);

      console.log(); // Blank line between issues
    }

    // Show summary and confirm posting
    await this.showSummaryAndPost(owner, repo, prNumber);
  }

  /**
   * Display issue header
   */
  private printIssueHeader(current: number, total: number, issue: Issue): void {
    const separator = chalk.gray('━'.repeat(60));

    console.log(separator);
    console.log(chalk.bold.white(`Issue ${current} of ${total}: ${issue.title}`));
    console.log(separator);
    console.log();

    const locationStr = issue.location.line
      ? `${issue.location.file}:${issue.location.line}`
      : issue.location.file;

    console.log(chalk.cyan('📄 File:'), locationStr);
    console.log(chalk.red('🔴 Severity:'), this.getSeverityLabel(issue.severity));

    if (issue.category) {
      const labels: string[] = [issue.category];
      const ruleMatch = issue.title.match(/\b(CRIT-\d+|SEC-\d+|TENANT-\d+|AUTH-\d+)\b/);
      if (ruleMatch) labels.push(ruleMatch[1]);

      console.log(chalk.blue('🏷️  Tags:'), labels.join(', '));
    }

    console.log();
  }

  /**
   * Prompt user for action
   */
  private async promptAction(issue: Issue): Promise<string> {
    // Show generated comment
    if (issue.prComment) {
      this.printComment(issue.prComment);
    } else {
      console.log(chalk.yellow('⚠️  No PR comment generated for this issue'));
    }

    const response = await prompts({
      type: 'select',
      name: 'action',
      message: 'What would you like to do?',
      choices: [
        { title: '✅ Approve & post this comment', value: 'approve' },
        { title: '✏️  Edit comment before posting', value: 'edit' },
        { title: '⏭️  Skip this issue', value: 'skip' },
        { title: '🗑️  Reject (don\'t post)', value: 'reject' },
        { title: '👁️  View full details', value: 'details' },
        { title: '🛑 Cancel & exit', value: 'cancel' },
      ],
    });

    return response.action;
  }

  /**
   * Handle user action
   */
  private async handleAction(
    action: string,
    issue: Issue,
    owner: string,
    repo: string,
    prNumber: string
  ): Promise<void> {
    switch (action) {
      case 'approve':
        await this.approveComment(issue);
        break;

      case 'edit':
        await this.editAndApprove(issue);
        break;

      case 'skip':
        this.skippedIssues.push(issue);
        console.log(chalk.yellow(`⏭️  Skipped (${this.skippedIssues.length} skipped)`));
        break;

      case 'reject':
        this.rejectedIssues.push(issue);
        console.log(chalk.red(`🗑️  Rejected (${this.rejectedIssues.length} rejected)`));
        break;

      case 'details':
        this.printFullDetails(issue);
        // Ask action again after showing details
        const newAction = await this.promptAction(issue);
        await this.handleAction(newAction, issue, owner, repo, prNumber);
        break;
    }
  }

  /**
   * Approve comment as-is
   */
  private async approveComment(issue: Issue): Promise<void> {
    if (!issue.prComment) {
      console.log(chalk.red('❌ Cannot approve: No PR comment available'));
      return;
    }

    this.approvedComments.push({
      issue,
      comment: issue.prComment,
      file: issue.location.file,
      line: issue.location.line || 1,
      edited: false,
    });

    console.log(chalk.green(`✓ Approved! (${this.approvedComments.length}/${this.getTotalCount()} approved)`));
  }

  /**
   * Edit comment before approving
   */
  private async editAndApprove(issue: Issue): Promise<void> {
    const originalComment = issue.prComment || this.generateBasicComment(issue);

    console.log(chalk.cyan('\n✏️  Editing comment...\n'));

    // Write to temp file and open in editor
    const tempFile = path.join(os.tmpdir(), `pr-comment-${Date.now()}.md`);
    await fs.writeFile(tempFile, originalComment);

    const editor = process.env.EDITOR || process.env.VISUAL || 'vim';

    try {
      await execAsync(`${editor} ${tempFile}`);

      const editedComment = await fs.readFile(tempFile, 'utf-8');
      await fs.unlink(tempFile);

      if (editedComment.trim() === '') {
        console.log(chalk.red('❌ Empty comment, discarding'));
        return;
      }

      console.log(chalk.green('\n✓ Comment updated!\n'));

      // Show edited comment
      this.printComment(editedComment);

      // Confirm approval
      const confirm = await prompts({
        type: 'confirm',
        name: 'approve',
        message: 'Approve edited comment?',
        initial: true,
      });

      if (confirm.approve) {
        this.approvedComments.push({
          issue,
          comment: editedComment,
          file: issue.location.file,
          line: issue.location.line || 1,
          edited: true,
        });

        console.log(chalk.green(`✓ Approved! (${this.approvedComments.length}/${this.getTotalCount()} approved)`));
      } else {
        console.log(chalk.yellow('⏭️  Skipped edited comment'));
      }
    } catch (error) {
      console.error(chalk.red('❌ Error editing comment:'), error);
      await fs.unlink(tempFile).catch(() => {});
    }
  }

  /**
   * Show summary and confirm posting
   */
  private async showSummaryAndPost(owner: string, repo: string, prNumber: string): Promise<void> {
    const separator = chalk.gray('━'.repeat(60));

    console.log(separator);
    console.log(chalk.bold.white('All issues reviewed!'));
    console.log(separator);
    console.log();

    console.log(chalk.bold('📊 Review Summary:'));
    console.log(chalk.green(`  ✅ Approved: ${this.approvedComments.length} comments`));
    console.log(chalk.yellow(`  ⏭️  Skipped: ${this.skippedIssues.length} comments`));
    console.log(chalk.red(`  🗑️  Rejected: ${this.rejectedIssues.length} comments`));
    console.log();

    if (this.approvedComments.length === 0) {
      console.log(chalk.yellow('⚠️  No comments approved. Exiting.'));
      return;
    }

    const confirm = await prompts({
      type: 'confirm',
      name: 'post',
      message: `Ready to post ${this.approvedComments.length} comments to GitHub PR #${prNumber}?`,
      initial: true,
    });

    if (!confirm.post) {
      console.log(chalk.yellow('\n🛑 Posting cancelled'));
      return;
    }

    // Post comments to GitHub
    await this.postCommentsToGitHub(owner, repo, prNumber);
  }

  /**
   * Post approved comments to GitHub PR
   */
  private async postCommentsToGitHub(owner: string, repo: string, prNumber: string): Promise<void> {
    console.log(chalk.cyan('\n⠹ Posting comments to GitHub...\n'));

    let successCount = 0;
    let failCount = 0;

    for (const approved of this.approvedComments) {
      try {
        await this.postSingleComment(owner, repo, prNumber, approved);
        console.log(chalk.green(`✓ Posted comment on ${approved.file}:${approved.line}`));
        successCount++;
      } catch (error) {
        console.error(chalk.red(`❌ Failed to post comment on ${approved.file}:${approved.line}`));
        console.error(chalk.red(`   Error: ${error instanceof Error ? error.message : error}`));
        failCount++;
      }
    }

    console.log();
    console.log(chalk.green(`✅ Successfully posted ${successCount} comments to PR #${prNumber}`));

    if (failCount > 0) {
      console.log(chalk.red(`❌ Failed to post ${failCount} comments`));
    }

    console.log(chalk.cyan(`🔗 View PR: https://github.com/${owner}/${repo}/pull/${prNumber}`));
  }

  /**
   * Post a single comment to GitHub
   */
  private async postSingleComment(
    owner: string,
    repo: string,
    prNumber: string,
    approved: ApprovedComment
  ): Promise<void> {
    // Get the latest commit SHA
    const { stdout: commitSha } = await execFileAsync('gh', [
      'api',
      `repos/${owner}/${repo}/pulls/${prNumber}`,
      '--jq',
      '.head.sha',
    ]);

    const trimmedSha = commitSha.trim();

    // Post comment using gh CLI
    await execFileAsync('gh', [
      'api',
      `repos/${owner}/${repo}/pulls/${prNumber}/comments`,
      '-f',
      `body=${approved.comment}`,
      '-f',
      `commit_id=${trimmedSha}`,
      '-f',
      `path=${approved.file}`,
      '-F',
      `line=${approved.line}`,
    ]);
  }

  /**
   * Print comment in a box
   */
  private printComment(comment: string): void {
    const maxWidth = 60;
    const lines = comment.split('\n');

    console.log(chalk.gray('┌' + '─'.repeat(maxWidth - 2) + '┐'));

    lines.forEach(line => {
      if (line.length > maxWidth - 4) {
        // Wrap long lines
        const words = line.split(' ');
        let currentLine = '';

        words.forEach(word => {
          if ((currentLine + word).length > maxWidth - 4) {
            console.log(chalk.gray('│ ') + currentLine.padEnd(maxWidth - 4) + chalk.gray(' │'));
            currentLine = word + ' ';
          } else {
            currentLine += word + ' ';
          }
        });

        if (currentLine.trim()) {
          console.log(chalk.gray('│ ') + currentLine.padEnd(maxWidth - 4) + chalk.gray(' │'));
        }
      } else {
        console.log(chalk.gray('│ ') + line.padEnd(maxWidth - 4) + chalk.gray(' │'));
      }
    });

    console.log(chalk.gray('└' + '─'.repeat(maxWidth - 2) + '┘'));
    console.log();
  }

  /**
   * Print full issue details
   */
  private printFullDetails(issue: Issue): void {
    console.log(chalk.bold('\n📋 Full Issue Details:\n'));

    console.log(chalk.bold('Title:'), issue.title);
    console.log(chalk.bold('Description:'), issue.description);
    console.log(chalk.bold('Impact:'), issue.impact);

    if (issue.suggestion) {
      console.log(chalk.bold('\nSuggested Fix:'));
      console.log(issue.suggestion);
    }

    if (issue.fixExample) {
      console.log(chalk.bold('\nFix Example:'));
      console.log(issue.fixExample);
    }

    if (issue.llmFixPrompt) {
      console.log(chalk.bold('\nLLM Fix Prompt:'));
      console.log(issue.llmFixPrompt);
    }

    console.log();
  }

  /**
   * Generate basic comment from issue
   */
  private generateBasicComment(issue: Issue): string {
    return `## ${this.getSeverityEmoji(issue.severity)} ${issue.title}

**Issue:** ${issue.description}

**Impact:** ${issue.impact}

${issue.suggestion ? `**Suggested Fix:**\n\`\`\`\n${issue.suggestion}\n\`\`\`\n` : ''}

**Category:** ${issue.category}
**Severity:** ${issue.severity}`;
  }

  /**
   * Parse PR URL
   */
  private parsePRUrl(url: string): { owner: string; repo: string; prNumber: string } {
    const match = url.match(/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/);

    if (!match) {
      throw new Error(`Invalid PR URL: ${url}`);
    }

    return {
      owner: match[1],
      repo: match[2],
      prNumber: match[3],
    };
  }

  private getSeverityLabel(severity: string): string {
    switch (severity) {
      case 'critical': return chalk.red.bold('Critical');
      case 'warning': return chalk.yellow.bold('Warning');
      case 'info': return chalk.blue.bold('Info');
      default: return severity;
    }
  }

  private getSeverityEmoji(severity: string): string {
    switch (severity) {
      case 'critical': return '🔴';
      case 'warning': return '🟡';
      case 'info': return 'ℹ️';
      default: return '📌';
    }
  }

  private getTotalCount(): number {
    return this.approvedComments.length + this.skippedIssues.length + this.rejectedIssues.length;
  }
}
