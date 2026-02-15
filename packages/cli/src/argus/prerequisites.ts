import { exec } from 'child_process';
import { promisify } from 'util';
import chalk from 'chalk';
import { GitHubError, AIError } from '../core/errors';
import { ErrorHandler } from '../core/error-handler';

const execAsync = promisify(exec);

export interface PrerequisiteStatus {
  gh: boolean;
  claude: boolean;
  codex: boolean;
  hasAITool: boolean;
}

export class Prerequisites {
  /**
   * Check if a command exists in PATH
   */
  private static async commandExists(command: string): Promise<boolean> {
    try {
      await execAsync(`which ${command}`);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Check all prerequisites
   */
  static async check(): Promise<PrerequisiteStatus> {
    const [gh, claude, codex] = await Promise.all([
      this.commandExists('gh'),
      this.commandExists('claude'),
      this.commandExists('codex'),
    ]);

    return {
      gh,
      claude,
      codex,
      hasAITool: claude || codex,
    };
  }

  /**
   * Display prerequisite status
   */
  static display(status: PrerequisiteStatus): void {
    console.log();
    console.log(chalk.yellow('     Prerequisites'));
    console.log(chalk.dim('     ─────────────────────────────────────────'));
    console.log();

    // GitHub CLI
    if (status.gh) {
      console.log(chalk.green('     ✓ gh') + chalk.dim(' (GitHub CLI)'));
    } else {
      console.log(chalk.red('     ✗ gh') + chalk.dim(' (GitHub CLI)'));
      console.log(chalk.dim('       Install: brew install gh'));
      console.log(chalk.dim('       Then: gh auth login'));
    }

    // Claude
    if (status.claude) {
      console.log(chalk.green('     ✓ claude') + chalk.dim(' (Claude CLI)'));
    } else {
      console.log(chalk.dim('     ○ claude') + chalk.dim(' (Claude CLI - optional)'));
    }

    // Codex
    if (status.codex) {
      console.log(chalk.green('     ✓ codex') + chalk.dim(' (Codex CLI)'));
    } else {
      console.log(chalk.dim('     ○ codex') + chalk.dim(' (Codex CLI - optional)'));
    }

    console.log();

    // Summary
    if (!status.gh) {
      console.log(chalk.red('     ⚠️  GitHub CLI is required for PR fetching'));
      console.log();
    }

    if (!status.hasAITool) {
      console.log(chalk.red('     ⚠️  At least one AI tool (claude or codex) is required'));
      console.log();
    }
  }

  /**
   * Check if prerequisites are met
   */
  static isReady(status: PrerequisiteStatus): boolean {
    return status.gh && status.hasAITool;
  }

  /**
   * Get available AI tool
   */
  static getAvailableAITool(status: PrerequisiteStatus): 'claude' | 'codex' | null {
    if (status.claude) return 'claude';
    if (status.codex) return 'codex';
    return null;
  }

  /**
   * Display missing prerequisites error and return false, or return true if ready
   */
  static async checkAndDisplay(): Promise<boolean> {
    const status = await this.check();

    if (!this.isReady(status)) {
      // Use improved error messages
      if (!status.gh && !status.hasAITool) {
        // Both missing
        console.log();
        console.log(chalk.red.bold('  ✗ Missing Prerequisites'));
        console.log();

        // GitHub CLI
        console.log(chalk.yellow('  GitHub CLI (gh) - Required'));
        console.log(chalk.white('     Argus needs gh to fetch PR data from GitHub'));
        console.log();
        console.log(chalk.cyan('  💡 Install GitHub CLI:'));
        console.log(chalk.white('     macOS:   brew install gh'));
        console.log(chalk.white('     Ubuntu:  sudo apt install gh'));
        console.log(chalk.white('     Windows: winget install GitHub.cli'));
        console.log();
        console.log(chalk.dim('     Then authenticate: gh auth login'));
        console.log();

        // AI Tool
        console.log(chalk.yellow('  AI Tool (Claude or Codex) - Required'));
        console.log(chalk.white('     At least one AI tool is needed for code analysis'));
        console.log();
        console.log(chalk.cyan('  💡 Install an AI tool:'));
        console.log(chalk.white('     Claude Code: https://claude.com/claude-code'));
        console.log(chalk.white('     Or ensure Codex is in your PATH'));
        console.log();
      } else if (!status.gh) {
        // Only GitHub CLI missing
        ErrorHandler.handle(GitHubError.cliNotFound(), { exitOnError: false });
      } else if (!status.hasAITool) {
        // Only AI tool missing
        const error = AIError.toolNotFound('claude or codex');
        ErrorHandler.handle(error, { exitOnError: false });
      }

      return false;
    }

    return true;
  }

  /**
   * Ensure GitHub CLI is authenticated
   */
  static async ensureGitHubAuth(): Promise<void> {
    try {
      await execAsync('gh auth status');
    } catch {
      throw GitHubError.notAuthenticated();
    }
  }
}
