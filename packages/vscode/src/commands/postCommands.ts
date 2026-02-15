/**
 * VSCode Command Handlers for Posting Comments
 *
 * Provides command handlers for posting Argus issues to GitHub PRs
 * with progress notifications and user confirmations.
 */

import * as vscode from 'vscode';
import { ArgusIssue } from '../models/types';
import { postBatchComments, validateIssuesForPosting } from '../github/commenter';
import { PostTracker, createIssueId, filterUnpostedIssues } from '../state/postTracker';
import { formatComment } from '../formatters/commentFormatter';
import { isAuthenticated } from '../github/auth';

/**
 * Posts selected issues to GitHub PR
 *
 * @param issues Array of selected issues
 * @param context Extension context
 */
export async function postSelectedIssues(
  issues: ArgusIssue[],
  _context: vscode.ExtensionContext
): Promise<void> {
  // Get workspace root
  const workspaceRoot = getWorkspaceRoot();
  if (!workspaceRoot) {
    vscode.window.showErrorMessage('No workspace folder open. Please open a workspace.');
    return;
  }

  // Check GitHub authentication
  const authenticated = await isAuthenticated();
  if (!authenticated) {
    const result = await vscode.window.showErrorMessage(
      'GitHub CLI is not authenticated. Please run "gh auth login" in your terminal.',
      'Open Instructions'
    );
    if (result === 'Open Instructions') {
      vscode.env.openExternal(vscode.Uri.parse('https://cli.github.com/manual/gh_auth_login'));
    }
    return;
  }

  // Filter only selected issues
  const selectedIssues = issues.filter(issue => issue.selected);

  if (selectedIssues.length === 0) {
    vscode.window.showWarningMessage('No issues selected. Please select issues to post.');
    return;
  }

  // Get PR URL from configuration
  const config = vscode.workspace.getConfiguration('argus');
  let prUrl = config.get<string>('prUrl');

  if (!prUrl) {
    // Prompt user for PR URL
    prUrl = await vscode.window.showInputBox({
      prompt: 'Enter GitHub PR URL',
      placeHolder: 'https://github.com/owner/repo/pull/123 or owner/repo#123',
      validateInput: (value) => {
        if (!value) {
          return 'PR URL is required';
        }
        if (!value.includes('github.com') && !value.match(/^[^\/]+\/[^#]+#\d+$/)) {
          return 'Invalid PR URL format';
        }
        return null;
      },
    });

    if (!prUrl) {
      return; // User cancelled
    }

    // Save PR URL to configuration
    await config.update('prUrl', prUrl, vscode.ConfigurationTarget.Workspace);
  }

  // Validate issues
  const validation = await validateIssuesForPosting(selectedIssues, prUrl, workspaceRoot);
  if (!validation.valid) {
    vscode.window.showErrorMessage(
      `Cannot post issues: ${validation.errors.join(', ')}`
    );
    return;
  }

  // Check for duplicates
  const tracker = new PostTracker(workspaceRoot);
  const unpostedIssues = await filterUnpostedIssues(selectedIssues, tracker);
  const alreadyPostedCount = selectedIssues.length - unpostedIssues.length;

  if (alreadyPostedCount > 0) {
    const result = await vscode.window.showWarningMessage(
      `${alreadyPostedCount} of ${selectedIssues.length} issues have already been posted. Post remaining ${unpostedIssues.length} issues?`,
      'Yes',
      'No'
    );

    if (result !== 'Yes') {
      return;
    }
  }

  const issuesToPost = unpostedIssues.length > 0 ? unpostedIssues : selectedIssues;

  // Confirm before posting
  const confirmBeforePosting = config.get<boolean>('confirmBeforePosting', true);
  if (confirmBeforePosting) {
    const result = await vscode.window.showInformationMessage(
      `Post ${issuesToPost.length} issue(s) to ${prUrl}?`,
      'Post',
      'Cancel'
    );

    if (result !== 'Post') {
      return;
    }
  }

  // Post issues with progress
  await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: 'Posting issues to GitHub',
      cancellable: false,
    },
    async (progress) => {
      progress.report({ message: 'Starting...', increment: 0 });

      try {
        const result = await postBatchComments(issuesToPost, {
          prUrl,
          workspaceRoot,
        });

        // Update tracker for successful posts
        for (const item of result.results) {
          if (item.commentId) {
            const issueId = createIssueId(item.issue);
            const commentContent = formatComment(item.issue, workspaceRoot);
            await tracker.markAsPosted(issueId, item.commentId, commentContent);
          }
        }

        // Show summary
        if (result.failed > 0) {
          vscode.window.showWarningMessage(
            `Posted ${result.successful} of ${result.total} comments. ${result.failed} failed.`
          );
        } else {
          vscode.window.showInformationMessage(
            `Successfully posted ${result.successful} comment(s) to PR`
          );
        }
      } catch (error: any) {
        vscode.window.showErrorMessage(`Failed to post comments: ${error.message}`);
      }
    }
  );
}

/**
 * Posts all critical issues to GitHub PR
 *
 * @param allIssues Array of all issues
 * @param context Extension context
 */
export async function postAllCritical(
  allIssues: ArgusIssue[],
  _context: vscode.ExtensionContext
): Promise<void> {
  // Filter critical issues
  const criticalIssues = allIssues.filter(issue => issue.level === 'critical');

  if (criticalIssues.length === 0) {
    vscode.window.showInformationMessage('No critical issues found.');
    return;
  }

  // Mark all as selected
  criticalIssues.forEach(issue => issue.selected = true);

  // Use postSelectedIssues logic
  await postSelectedIssues(criticalIssues, _context);
}

/**
 * Updates an existing comment on GitHub
 *
 * @param issue Issue to update
 * @param context Extension context
 */
export async function updateComment(
  issue: ArgusIssue,
  _context: vscode.ExtensionContext
): Promise<void> {
  const workspaceRoot = getWorkspaceRoot();
  if (!workspaceRoot) {
    vscode.window.showErrorMessage('No workspace folder open.');
    return;
  }

  // Check if issue was previously posted
  const tracker = new PostTracker(workspaceRoot);
  const issueId = createIssueId(issue);
  const commentId = await tracker.getPostedCommentId(issueId);

  if (!commentId) {
    vscode.window.showWarningMessage(
      'This issue has not been posted yet. Use "Post to GitHub" instead.'
    );
    return;
  }

  // Check if comment has changed
  const newContent = formatComment(issue, workspaceRoot);
  const hasChanged = await tracker.hasCommentChanged(issueId, newContent);

  if (!hasChanged) {
    vscode.window.showInformationMessage('Comment has not changed. No update needed.');
    return;
  }

  // Confirm update
  const result = await vscode.window.showInformationMessage(
    'Update existing GitHub comment?',
    'Update',
    'Cancel'
  );

  if (result !== 'Update') {
    return;
  }

  // Update comment
  await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: 'Updating GitHub comment',
      cancellable: false,
    },
    async () => {
      try {
        const { updateComment } = await import('../github/api');
        const config = vscode.workspace.getConfiguration('argus');
        const prUrl = config.get<string>('prUrl');

        if (!prUrl) {
          throw new Error('PR URL not configured');
        }

        const { parsePRUrl } = await import('../models/prInfo');
        const prInfo = await parsePRUrl(prUrl, workspaceRoot);

        await updateComment(prInfo.owner, prInfo.repo, commentId, newContent);

        // Update tracker
        await tracker.markAsPosted(issueId, commentId, newContent);

        vscode.window.showInformationMessage('Comment updated successfully');
      } catch (error: any) {
        vscode.window.showErrorMessage(`Failed to update comment: ${error.message}`);
      }
    }
  );
}

/**
 * Shows posting statistics
 *
 * @param context Extension context
 */
export async function showPostStats(
  _context: vscode.ExtensionContext
): Promise<void> {
  const workspaceRoot = getWorkspaceRoot();
  if (!workspaceRoot) {
    vscode.window.showErrorMessage('No workspace folder open.');
    return;
  }

  const tracker = new PostTracker(workspaceRoot);
  const stats = await tracker.getStats();

  const message = `
Posted Comments Statistics:
- Total: ${stats.total}
- Last 24 hours: ${stats.last24Hours}
- Last 7 days: ${stats.last7Days}
${stats.oldestPost ? `- Oldest: ${stats.oldestPost.toLocaleDateString()}` : ''}
${stats.newestPost ? `- Newest: ${stats.newestPost.toLocaleDateString()}` : ''}
  `.trim();

  vscode.window.showInformationMessage(message);
}

/**
 * Clears posting history
 *
 * @param context Extension context
 */
export async function clearPostHistory(
  _context: vscode.ExtensionContext
): Promise<void> {
  const workspaceRoot = getWorkspaceRoot();
  if (!workspaceRoot) {
    vscode.window.showErrorMessage('No workspace folder open.');
    return;
  }

  const result = await vscode.window.showWarningMessage(
    'Clear all posting history? This cannot be undone.',
    'Clear',
    'Cancel'
  );

  if (result !== 'Clear') {
    return;
  }

  const tracker = new PostTracker(workspaceRoot);
  await tracker.clear();

  vscode.window.showInformationMessage('Posting history cleared');
}

/**
 * Helper to get workspace root
 */
function getWorkspaceRoot(): string | undefined {
  const workspaceFolders = vscode.workspace.workspaceFolders;
  if (!workspaceFolders || workspaceFolders.length === 0) {
    return undefined;
  }
  return workspaceFolders[0].uri.fsPath;
}

/**
 * Registers all post commands
 *
 * @param context Extension context
 * @param getIssues Function to get current issues
 */
export function registerPostCommands(
  context: vscode.ExtensionContext,
  getIssues: () => ArgusIssue[]
): void {
  // Register postSelected command
  context.subscriptions.push(
    vscode.commands.registerCommand('argus.postSelected', async () => {
      const issues = getIssues();
      await postSelectedIssues(issues, context);
    })
  );

  // Register postAllCritical command
  context.subscriptions.push(
    vscode.commands.registerCommand('argus.postAllCritical', async () => {
      const issues = getIssues();
      await postAllCritical(issues, context);
    })
  );

  // Register updateComment command
  context.subscriptions.push(
    vscode.commands.registerCommand('argus.updateComment', async (issue: ArgusIssue) => {
      await updateComment(issue, context);
    })
  );

  // Register showPostStats command
  context.subscriptions.push(
    vscode.commands.registerCommand('argus.showPostStats', async () => {
      await showPostStats(context);
    })
  );

  // Register clearPostHistory command
  context.subscriptions.push(
    vscode.commands.registerCommand('argus.clearPostHistory', async () => {
      await clearPostHistory(context);
    })
  );
}
