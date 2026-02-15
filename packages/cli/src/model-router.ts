import { PRContext } from './pr-fetcher';

export type ClaudeModel = 'claude-opus-4.5' | 'claude-sonnet-4.5' | 'claude-haiku-3.5';

export interface ModelSelectionReason {
  model: ClaudeModel;
  reason: string;
}

export class ModelRouter {
  /**
   * Select the appropriate Claude model based on PR content
   *
   * Rules:
   * 1. If PR touches spec/ folder → Opus (architectural review needs highest intelligence)
   * 2. If PR is small (< 5 files, < 200 lines) → Haiku (fast and cost-effective)
   * 3. Otherwise → Sonnet (balanced performance)
   */
  static selectModel(prContext: PRContext): ModelSelectionReason {
    const hasSpecChanges = this.hasSpecFolderChanges(prContext);
    const isSmallPR = this.isSmallPR(prContext);

    // Priority 1: Spec changes need Opus
    if (hasSpecChanges) {
      return {
        model: 'claude-opus-4.5',
        reason: 'PR modifies spec/entity/model files - using Opus for architectural review',
      };
    }

    // Priority 2: Small PRs can use Haiku
    if (isSmallPR) {
      return {
        model: 'claude-haiku-3.5',
        reason: 'Small PR (< 5 files, < 200 lines) - using Haiku for speed',
      };
    }

    // Default: Sonnet for balanced performance
    return {
      model: 'claude-sonnet-4.5',
      reason: 'Standard PR - using Sonnet for balanced performance',
    };
  }

  /**
   * Check if PR has changes in spec/ folder
   */
  private static hasSpecFolderChanges(prContext: PRContext): boolean {
    return prContext.changedFiles.some((file) =>
      file.path.startsWith('spec/') ||
      file.path.includes('/spec/') ||
      file.path.startsWith('docs/spec/') ||
      file.path.includes('/docs/spec/')
    );
  }

  /**
   * Check if PR is small enough for Haiku
   */
  private static isSmallPR(prContext: PRContext): boolean {
    const fileCount = prContext.stats.filesChanged;
    const lineCount = prContext.stats.additions + prContext.stats.deletions;

    return fileCount < 5 && lineCount < 200;
  }

  /**
   * Get model display name for logging
   */
  static getModelDisplayName(model: ClaudeModel): string {
    switch (model) {
      case 'claude-opus-4.5':
        return 'Claude Opus 4.5';
      case 'claude-sonnet-4.5':
        return 'Claude Sonnet 4.5';
      case 'claude-haiku-3.5':
        return 'Claude Haiku 3.5';
    }
  }
}
