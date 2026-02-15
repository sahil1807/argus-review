/**
 * Issue Tree Provider
 * Provides tree view for security issues grouped by severity
 */

import * as vscode from 'vscode';
import * as path from 'path';
import { ArgusIssue, IssueSeverity } from '../models/types';

export class IssueTreeProvider implements vscode.TreeDataProvider<TreeNode> {
  private _onDidChangeTreeData: vscode.EventEmitter<TreeNode | undefined | null | void> =
    new vscode.EventEmitter<TreeNode | undefined | null | void>();
  readonly onDidChangeTreeData: vscode.Event<TreeNode | undefined | null | void> =
    this._onDidChangeTreeData.event;

  private issues: ArgusIssue[] = [];
  private loading: boolean = false;
  private errorMessage?: string;

  constructor() {}

  /**
   * Refresh the tree view
   */
  public refresh(): void {
    this._onDidChangeTreeData.fire();
  }

  /**
   * Set the issues to display
   */
  public setIssues(issues: ArgusIssue[]): void {
    this.issues = issues;
    this.errorMessage = undefined;
    this.loading = false;
    this.refresh();
  }

  /**
   * Set loading state
   */
  public setLoading(loading: boolean): void {
    this.loading = loading;
    this.refresh();
  }

  /**
   * Set error message
   */
  public setError(message: string): void {
    this.errorMessage = message;
    this.loading = false;
    this.refresh();
  }

  /**
   * Get all issues
   */
  public getIssues(): ArgusIssue[] {
    return this.issues;
  }

  /**
   * Get all issues (alias for getIssues)
   */
  public getAllIssues(): ArgusIssue[] {
    return this.issues;
  }

  /**
   * Toggle issue selection
   */
  public toggleIssueSelection(issueId: string): void {
    const issue = this.issues.find(i => i.id === issueId);
    if (issue) {
      issue.selected = !issue.selected;
      this.refresh();
    }
  }

  /**
   * Get selected issues
   */
  public getSelectedIssues(): ArgusIssue[] {
    return this.issues.filter(i => i.selected);
  }

  /**
   * Select all critical issues
   */
  public selectAllCritical(): void {
    this.issues.forEach(issue => {
      if (issue.level === 'critical') {
        issue.selected = true;
      }
    });
    this.refresh();
  }

  /**
   * Get tree item for a node
   */
  public getTreeItem(element: TreeNode): vscode.TreeItem {
    return element;
  }

  /**
   * Get children for a node
   */
  public getChildren(element?: TreeNode): Thenable<TreeNode[]> {
    if (this.loading) {
      return Promise.resolve([
        new MessageNode('Loading issues...', 'loading')
      ]);
    }

    if (this.errorMessage) {
      return Promise.resolve([
        new MessageNode(this.errorMessage, 'error')
      ]);
    }

    if (this.issues.length === 0) {
      return Promise.resolve([
        new MessageNode('No issues found', 'info')
      ]);
    }

    if (!element) {
      // Root level - return severity categories
      return Promise.resolve(this.getSeverityCategories());
    }

    if (element instanceof CategoryNode) {
      // Return issues for this severity level
      return Promise.resolve(this.getIssuesForSeverity(element.severity));
    }

    return Promise.resolve([]);
  }

  /**
   * Get severity category nodes
   */
  private getSeverityCategories(): TreeNode[] {
    const categories: TreeNode[] = [];
    const severities: IssueSeverity[] = ['critical', 'warning', 'info'];

    for (const severity of severities) {
      const issuesCount = this.issues.filter(i => i.level === severity).length;
      if (issuesCount > 0) {
        categories.push(new CategoryNode(severity, issuesCount));
      }
    }

    return categories;
  }

  /**
   * Get issue nodes for a severity level
   */
  private getIssuesForSeverity(severity: IssueSeverity): TreeNode[] {
    const issues = this.issues.filter(i => i.level === severity);
    return issues.map(issue => new IssueNode(issue));
  }
}

/**
 * Base tree node class
 */
abstract class TreeNode extends vscode.TreeItem {
  constructor(
    label: string,
    collapsibleState: vscode.TreeItemCollapsibleState
  ) {
    super(label, collapsibleState);
  }
}

/**
 * Category node for grouping issues by severity
 */
class CategoryNode extends TreeNode {
  constructor(
    public readonly severity: IssueSeverity,
    public readonly count: number
  ) {
    super(
      CategoryNode.getLabel(severity, count),
      vscode.TreeItemCollapsibleState.Expanded
    );

    this.contextValue = 'category';
    this.iconPath = new vscode.ThemeIcon(CategoryNode.getIcon(severity));
  }

  private static getLabel(severity: IssueSeverity, count: number): string {
    const labels = {
      critical: 'Critical',
      warning: 'Warnings',
      info: 'Info'
    };
    return `${labels[severity]} (${count})`;
  }

  private static getIcon(severity: IssueSeverity): string {
    const icons = {
      critical: 'error',
      warning: 'warning',
      info: 'info'
    };
    return icons[severity];
  }
}

/**
 * Issue node representing a single security issue
 */
class IssueNode extends TreeNode {
  constructor(public readonly issue: ArgusIssue) {
    super(
      IssueNode.getLabel(issue),
      vscode.TreeItemCollapsibleState.None
    );

    this.contextValue = 'issue';
    this.description = IssueNode.getDescription(issue);
    this.tooltip = IssueNode.getTooltip(issue);
    this.iconPath = IssueNode.getIcon(issue);
    this.resourceUri = vscode.Uri.file(issue.file);

    // Make the item clickable to open the file
    this.command = {
      command: 'argus.openFile',
      title: 'Open File',
      arguments: [issue]
    };
  }

  private static getLabel(issue: ArgusIssue): string {
    const icon = issue.selected ? '☑' : '☐';
    return `${icon} ${issue.title}`;
  }

  private static getDescription(issue: ArgusIssue): string {
    const fileName = path.basename(issue.file);
    return `${fileName}:${issue.line}`;
  }

  private static getTooltip(issue: ArgusIssue): vscode.MarkdownString {
    const tooltip = new vscode.MarkdownString();
    tooltip.isTrusted = true;

    tooltip.appendMarkdown(`**${issue.title}**\n\n`);
    tooltip.appendMarkdown(`**Rule:** ${issue.ruleViolated}\n\n`);
    tooltip.appendMarkdown(`**Description:** ${issue.description}\n\n`);
    tooltip.appendMarkdown(`**File:** ${issue.file}:${issue.line}\n\n`);

    if (issue.suggestion) {
      tooltip.appendMarkdown(`**Suggestion:** ${issue.suggestion}\n\n`);
    }

    if (issue.codeSnippet) {
      tooltip.appendMarkdown(`**Code:**\n\`\`\`\n${issue.codeSnippet}\n\`\`\`\n`);
    }

    return tooltip;
  }

  private static getIcon(issue: ArgusIssue): vscode.ThemeIcon {
    const icons = {
      critical: new vscode.ThemeIcon('circle-filled', new vscode.ThemeColor('errorForeground')),
      warning: new vscode.ThemeIcon('circle-filled', new vscode.ThemeColor('editorWarning.foreground')),
      info: new vscode.ThemeIcon('circle-filled', new vscode.ThemeColor('editorInfo.foreground'))
    };
    return icons[issue.level];
  }
}

/**
 * Message node for displaying status messages
 */
class MessageNode extends TreeNode {
  constructor(message: string, type: 'loading' | 'error' | 'info') {
    super(message, vscode.TreeItemCollapsibleState.None);

    this.contextValue = 'message';

    const icons = {
      loading: 'loading~spin',
      error: 'error',
      info: 'info'
    };
    this.iconPath = new vscode.ThemeIcon(icons[type]);
  }
}
