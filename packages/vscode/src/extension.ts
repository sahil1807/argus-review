/**
 * Argus PR Review Extension
 * Main extension activation and command registration
 */

import * as vscode from 'vscode';
import * as path from 'path';
import { IssueTreeProvider } from './providers/issueTreeProvider';
import { SarifParser } from './providers/sarifParser';
import { FileWatcher, ConfigurationWatcher } from './utils/fileWatcher';
import { ArgusIssue } from './models/types';
import { registerPostCommands } from './commands/postCommands';

let issueTreeProvider: IssueTreeProvider;
let fileWatcher: FileWatcher;
let configWatcher: ConfigurationWatcher;

/**
 * Extension activation
 */
export async function activate(context: vscode.ExtensionContext): Promise<void> {
  console.log('Argus PR Review extension is now active');

  // Initialize tree provider
  issueTreeProvider = new IssueTreeProvider();

  // Register tree view
  const treeView = vscode.window.createTreeView('argus.issueExplorer', {
    treeDataProvider: issueTreeProvider,
    showCollapseAll: true
  });

  context.subscriptions.push(treeView);

  // Register commands
  registerCommands(context);

  // Register post commands with issue provider access
  registerPostCommands(context, () => issueTreeProvider.getAllIssues());

  // Initialize file watcher
  fileWatcher = new FileWatcher(() => handleSarifFileChange());
  context.subscriptions.push(fileWatcher);

  // Initialize configuration watcher
  configWatcher = new ConfigurationWatcher(() => handleConfigChange());
  context.subscriptions.push(configWatcher);

  // Initial load
  await loadIssues();
}

/**
 * Register all extension commands
 */
function registerCommands(context: vscode.ExtensionContext): void {
  // Refresh issues
  context.subscriptions.push(
    vscode.commands.registerCommand('argus.refreshIssues', async () => {
      await loadIssues();
    })
  );

  // Toggle issue selection
  context.subscriptions.push(
    vscode.commands.registerCommand('argus.toggleIssueSelection', (node: any) => {
      if (node && node.issue) {
        issueTreeProvider.toggleIssueSelection(node.issue.id);
      }
    })
  );

  // Note: Post commands (postSelected, postAllCritical) are registered in registerPostCommands

  // Copy AI prompt
  context.subscriptions.push(
    vscode.commands.registerCommand('argus.copyAIPrompt', async (node: any) => {
      if (node && node.issue) {
        const issue: ArgusIssue = node.issue;
        await vscode.env.clipboard.writeText(issue.aiPrompt);
        vscode.window.showInformationMessage('AI prompt copied to clipboard');
      }
    })
  );

  // Edit comment
  context.subscriptions.push(
    vscode.commands.registerCommand('argus.editComment', async (node: any) => {
      if (node && node.issue) {
        const issue: ArgusIssue = node.issue;
        const newComment = await vscode.window.showInputBox({
          prompt: 'Edit issue comment',
          value: issue.description,
          placeHolder: 'Enter comment for this issue'
        });

        if (newComment !== undefined) {
          issue.description = newComment;
          issueTreeProvider.refresh();
          vscode.window.showInformationMessage('Comment updated');
        }
      }
    })
  );

  // Open file at issue location
  context.subscriptions.push(
    vscode.commands.registerCommand('argus.openFile', async (issue: ArgusIssue) => {
      try {
        const workspaceFolders = vscode.workspace.workspaceFolders;
        if (!workspaceFolders || workspaceFolders.length === 0) {
          vscode.window.showErrorMessage('No workspace folder open');
          return;
        }

        // Resolve the file path relative to workspace
        const workspaceRoot = workspaceFolders[0].uri.fsPath;
        const absolutePath = path.isAbsolute(issue.file)
          ? issue.file
          : path.join(workspaceRoot, issue.file);

        const document = await vscode.workspace.openTextDocument(absolutePath);
        const editor = await vscode.window.showTextDocument(document);

        // Navigate to the line
        const line = Math.max(0, issue.line - 1); // Convert to 0-based index
        const position = new vscode.Position(line, 0);
        editor.selection = new vscode.Selection(position, position);
        editor.revealRange(
          new vscode.Range(position, position),
          vscode.TextEditorRevealType.InCenter
        );

        // Highlight the line temporarily
        const decoration = vscode.window.createTextEditorDecorationType({
          backgroundColor: new vscode.ThemeColor('editor.findMatchHighlightBackground'),
          isWholeLine: true
        });

        editor.setDecorations(decoration, [new vscode.Range(position, position)]);

        // Remove highlight after 2 seconds
        setTimeout(() => {
          decoration.dispose();
        }, 2000);

      } catch (error) {
        vscode.window.showErrorMessage(
          `Failed to open file: ${(error as Error).message}`
        );
      }
    })
  );
}

/**
 * Load issues from SARIF file
 */
async function loadIssues(): Promise<void> {
  try {
    issueTreeProvider.setLoading(true);

    const sarifPath = getSarifFilePath();
    if (!sarifPath) {
      issueTreeProvider.setError('SARIF file path not configured');
      return;
    }

    // Check if file exists
    const fileExists = await SarifParser.fileExists(sarifPath);
    if (!fileExists) {
      issueTreeProvider.setError(`SARIF file not found: ${sarifPath}`);

      // Setup watcher anyway for when the file is created
      if (shouldAutoRefresh()) {
        fileWatcher.watch(sarifPath);
      }
      return;
    }

    // Parse SARIF file
    const issues = await SarifParser.parseFile(sarifPath);
    issueTreeProvider.setIssues(issues);

    // Setup file watcher if auto-refresh is enabled
    if (shouldAutoRefresh()) {
      fileWatcher.watch(sarifPath);
    }

    vscode.window.showInformationMessage(
      `Loaded ${issues.length} issue(s) from Argus`
    );

  } catch (error) {
    const errorMessage = `Failed to load issues: ${(error as Error).message}`;
    issueTreeProvider.setError(errorMessage);
    vscode.window.showErrorMessage(errorMessage);
    console.error('Error loading issues:', error);
  }
}

/**
 * Get SARIF file path from configuration
 */
function getSarifFilePath(): string | undefined {
  const config = vscode.workspace.getConfiguration('argus');
  const configPath = config.get<string>('sarifPath');

  if (!configPath) {
    return undefined;
  }

  // If path is absolute, use it directly
  if (path.isAbsolute(configPath)) {
    return configPath;
  }

  // Otherwise, resolve relative to workspace root
  const workspaceFolders = vscode.workspace.workspaceFolders;
  if (!workspaceFolders || workspaceFolders.length === 0) {
    return undefined;
  }

  return path.join(workspaceFolders[0].uri.fsPath, configPath);
}

/**
 * Check if auto-refresh is enabled
 */
function shouldAutoRefresh(): boolean {
  const config = vscode.workspace.getConfiguration('argus');
  return config.get<boolean>('autoRefresh', true);
}

/**
 * Handle SARIF file change
 */
async function handleSarifFileChange(): Promise<void> {
  console.log('SARIF file changed, reloading issues...');
  await loadIssues();
}

/**
 * Handle configuration change
 */
async function handleConfigChange(): Promise<void> {
  console.log('Configuration changed, reloading issues...');
  await loadIssues();
}

/**
 * Extension deactivation
 */
export function deactivate(): void {
  console.log('Argus PR Review extension is now deactivated');
}
