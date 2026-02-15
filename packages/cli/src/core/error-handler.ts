import chalk from 'chalk';
import type { Ora } from 'ora';
import { ArgusError } from './errors';

/**
 * Error handling options
 */
export interface ErrorHandlerOptions {
  spinner?: Ora;
  verbose?: boolean;
  exitOnError?: boolean;
}

/**
 * Centralized error handler for consistent error display and handling
 */
export class ErrorHandler {
  /**
   * Handle an error with consistent formatting and optional exit
   */
  static handle(error: unknown, options: ErrorHandlerOptions = {}): void {
    const { spinner, verbose = false, exitOnError = true } = options;

    // Stop spinner if present
    if (spinner && !spinner.isSpinning) {
      // Spinner already stopped
    } else if (spinner) {
      spinner.stop();
    }

    console.log(); // Empty line for spacing

    if (error instanceof ArgusError) {
      this.handleArgusError(error, verbose);

      if (!error.recoverable && exitOnError) {
        process.exit(1);
      }
    } else if (error instanceof Error) {
      this.handleGenericError(error, verbose);

      if (exitOnError) {
        process.exit(1);
      }
    } else {
      // Unknown error type
      console.error(chalk.red('  ✗ An unexpected error occurred'));
      console.error(chalk.dim(`  ${String(error)}`));

      if (exitOnError) {
        process.exit(1);
      }
    }

    console.log(); // Empty line for spacing
  }

  /**
   * Handle Argus-specific errors with rich formatting
   */
  private static handleArgusError(error: ArgusError, verbose: boolean): void {
    // Error header
    if (error.recoverable) {
      console.error(chalk.yellow('  ⚠  Warning: ' + (error.userMessage || error.message)));
    } else {
      console.error(chalk.red('  ✗ Error: ' + (error.userMessage || error.message)));
    }

    // Error code
    if (verbose) {
      console.error(chalk.dim(`  Code: ${error.code}`));
    }

    // Solution
    if (error.solution) {
      console.log();
      console.log(chalk.cyan('  💡 Solution:'));
      const solutionLines = error.solution.split('\n');
      solutionLines.forEach((line) => {
        console.log(chalk.white('     ' + line));
      });
    }

    // Stack trace in verbose mode
    if (verbose && error.stack) {
      console.log();
      console.log(chalk.dim('  Stack trace:'));
      const stackLines = error.stack.split('\n').slice(1); // Skip first line (message)
      stackLines.forEach((line) => {
        console.log(chalk.dim('  ' + line));
      });
    }
  }

  /**
   * Handle generic JavaScript errors
   */
  private static handleGenericError(error: Error, verbose: boolean): void {
    console.error(chalk.red('  ✗ Error: ' + error.message));

    // Try to provide helpful context based on error message
    const solution = this.getSolutionForError(error);
    if (solution) {
      console.log();
      console.log(chalk.cyan('  💡 Possible solution:'));
      console.log(chalk.white('     ' + solution));
    }

    // Stack trace in verbose mode
    if (verbose && error.stack) {
      console.log();
      console.log(chalk.dim('  Stack trace:'));
      const stackLines = error.stack.split('\n').slice(1);
      stackLines.forEach((line) => {
        console.log(chalk.dim('  ' + line));
      });
    }
  }

  /**
   * Try to infer solutions from common error patterns
   */
  private static getSolutionForError(error: Error): string | null {
    const message = error.message.toLowerCase();

    // Network errors
    if (message.includes('econnrefused') || message.includes('enotfound')) {
      return 'Check your internet connection and try again';
    }

    if (message.includes('etimedout')) {
      return 'The request timed out. Check your connection or try again later';
    }

    // Permission errors
    if (message.includes('eacces') || message.includes('eperm')) {
      return 'Permission denied. Check file permissions or run with appropriate privileges';
    }

    // File not found
    if (message.includes('enoent')) {
      return 'File or directory not found. Check the path and try again';
    }

    // Command not found
    if (message.includes('command not found') || message.includes('not recognized')) {
      return 'Command not found. Make sure the required tool is installed and in your PATH';
    }

    // JSON parsing
    if (message.includes('json') && message.includes('parse')) {
      return 'Invalid JSON format. Check the file syntax';
    }

    // GitHub CLI
    if (message.includes('gh:') || message.includes('github')) {
      return 'GitHub CLI error. Make sure you are authenticated with: gh auth login';
    }

    return null;
  }

  /**
   * Fail a spinner with error message
   */
  static failSpinner(spinner: Ora | undefined, message: string): void {
    if (spinner) {
      spinner.fail(chalk.red(message));
    } else {
      console.error(chalk.red('  ✗ ' + message));
    }
  }

  /**
   * Warn with a spinner
   */
  static warnSpinner(spinner: Ora | undefined, message: string): void {
    if (spinner) {
      spinner.warn(chalk.yellow(message));
    } else {
      console.warn(chalk.yellow('  ⚠  ' + message));
    }
  }

  /**
   * Display a user-friendly error for common scenarios
   */
  static displayFriendlyError(scenario: string): void {
    const messages: Record<string, { title: string; message: string; solution: string }> = {
      'gh-not-found': {
        title: 'GitHub CLI not found',
        message: 'Argus requires the GitHub CLI (gh) to fetch PR data',
        solution:
          'Install GitHub CLI:\n' +
          '     macOS:   brew install gh\n' +
          '     Ubuntu:  sudo apt install gh\n' +
          '     Windows: winget install GitHub.cli\n\n' +
          '     Then authenticate: gh auth login',
      },
      'ai-not-found': {
        title: 'No AI tool found',
        message: 'Argus requires either Claude Code or Codex CLI',
        solution:
          'Install Claude Code: https://claude.com/claude-code\n' +
          '     Or ensure Codex is in your PATH',
      },
      'not-authenticated': {
        title: 'Not authenticated',
        message: 'You need to authenticate with GitHub',
        solution: 'Run: gh auth login',
      },
    };

    const error = messages[scenario];
    if (error) {
      console.log();
      console.error(chalk.red.bold('  ✗ ' + error.title));
      console.log();
      console.log(chalk.white('     ' + error.message));
      console.log();
      console.log(chalk.cyan('  💡 Solution:'));
      console.log(chalk.white('     ' + error.solution));
      console.log();
    }
  }
}

/**
 * Helper to wrap async operations with error handling
 *
 * @example
 * await withErrorHandling(
 *   () => fetchPR(url),
 *   { spinner, verbose: true }
 * );
 */
export async function withErrorHandling<T>(
  operation: () => Promise<T>,
  options: ErrorHandlerOptions = {}
): Promise<T | null> {
  try {
    return await operation();
  } catch (error) {
    ErrorHandler.handle(error, options);
    return null;
  }
}
