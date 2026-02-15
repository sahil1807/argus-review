/**
 * File Watcher
 * Watches for changes to the SARIF file and triggers refresh
 */

import * as vscode from 'vscode';
import * as path from 'path';

export class FileWatcher implements vscode.Disposable {
  private watcher?: vscode.FileSystemWatcher;
  private debounceTimer?: NodeJS.Timeout;
  private readonly debounceDelay = 500; // ms

  constructor(
    private readonly onFileChanged: () => void
  ) {}

  /**
   * Start watching a file
   */
  public watch(filePath: string): void {
    this.dispose();

    // Create a file system watcher for the specific file
    const pattern = new vscode.RelativePattern(
      path.dirname(filePath),
      path.basename(filePath)
    );

    this.watcher = vscode.workspace.createFileSystemWatcher(pattern);

    // Watch for changes
    this.watcher.onDidChange(() => this.handleFileChange());
    this.watcher.onDidCreate(() => this.handleFileChange());
    this.watcher.onDidDelete(() => this.handleFileChange());
  }

  /**
   * Handle file change with debouncing
   */
  private handleFileChange(): void {
    // Clear existing timer
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }

    // Set new timer
    this.debounceTimer = setTimeout(() => {
      this.onFileChanged();
    }, this.debounceDelay);
  }

  /**
   * Stop watching and clean up
   */
  public dispose(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = undefined;
    }

    if (this.watcher) {
      this.watcher.dispose();
      this.watcher = undefined;
    }
  }

  /**
   * Update the file being watched
   */
  public updateFile(filePath: string): void {
    this.watch(filePath);
  }
}

/**
 * Configuration Watcher
 * Watches for changes to VSCode configuration
 */
export class ConfigurationWatcher implements vscode.Disposable {
  private disposable: vscode.Disposable;

  constructor(
    private readonly onConfigChanged: () => void
  ) {
    this.disposable = vscode.workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration('argus')) {
        this.onConfigChanged();
      }
    });
  }

  public dispose(): void {
    this.disposable.dispose();
  }
}
