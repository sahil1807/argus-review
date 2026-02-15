import ora, { Ora } from 'ora';
import chalk from 'chalk';
import { TerminalLayout } from './layout';

/**
 * Progress tracking for file-by-file analysis
 */
export class ProgressTracker {
  private spinner: Ora;
  private total: number = 0;
  private current: number = 0;
  private startTime: number = Date.now();
  private currentFile: string = '';
  private files: string[] = [];

  constructor(private operation: string) {
    this.spinner = ora({
      text: operation,
      prefixText: '     ',
    });
  }

  /**
   * Start progress tracking
   */
  start(files?: string[]): void {
    if (files) {
      this.files = files;
      this.total = files.length;
    }
    this.startTime = Date.now();
    this.spinner.start();
    this.updateDisplay();
  }

  /**
   * Update progress to next file
   */
  nextFile(fileName: string): void {
    this.current++;
    this.currentFile = fileName;
    this.updateDisplay();
  }

  /**
   * Complete progress
   */
  succeed(message?: string): void {
    const duration = this.getElapsedTime();
    this.spinner.succeed(message || `${this.operation} complete (${duration})`);
  }

  /**
   * Fail progress
   */
  fail(message?: string): void {
    this.spinner.fail(chalk.red(message || `${this.operation} failed`));
  }

  /**
   * Warn progress
   */
  warn(message: string): void {
    this.spinner.warn(chalk.yellow(message));
  }

  /**
   * Stop spinner
   */
  stop(): void {
    this.spinner.stop();
  }

  /**
   * Update the spinner display
   */
  private updateDisplay(): void {
    const elapsed = this.getElapsedTime();
    let text = this.operation;

    if (this.total > 0) {
      // Show progress bar
      const percentage = Math.round((this.current / this.total) * 100);
      const barWidth = TerminalLayout.isNarrow() ? 20 : 30;
      const filledWidth = Math.round((percentage / 100) * barWidth);
      const emptyWidth = barWidth - filledWidth;

      const bar = chalk.cyan('█'.repeat(filledWidth)) + chalk.dim('░'.repeat(emptyWidth));

      // Show current file if available
      const fileName = this.currentFile ? ` - ${this.truncateFileName(this.currentFile)}` : '';

      text = `${this.operation} [${bar}] ${percentage}% (${this.current}/${this.total})${fileName} ${chalk.dim(`(${elapsed})`)}`;
    } else {
      text = `${this.operation}... ${chalk.dim(`(${elapsed})`)}`;
    }

    this.spinner.text = text;
  }

  /**
   * Truncate file name to fit display
   */
  private truncateFileName(fileName: string): string {
    const maxLength = TerminalLayout.isNarrow() ? 30 : 50;

    if (fileName.length <= maxLength) {
      return fileName;
    }

    // Show beginning and end of path
    const parts = fileName.split('/');
    if (parts.length > 2) {
      const first = parts[0];
      const last = parts[parts.length - 1];
      const middle = '...';

      const combined = `${first}/${middle}/${last}`;
      if (combined.length <= maxLength) {
        return combined;
      }
    }

    // Just truncate with ellipsis
    return fileName.substring(0, maxLength - 3) + '...';
  }

  /**
   * Get elapsed time formatted
   */
  private getElapsedTime(): string {
    const elapsed = Date.now() - this.startTime;
    const seconds = Math.floor(elapsed / 1000);

    if (seconds < 60) {
      return `${seconds}s`;
    }

    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes}m ${remainingSeconds}s`;
  }
}

/**
 * Multi-stage progress tracker
 */
export class MultiStageProgress {
  private stages: Map<string, { status: 'pending' | 'running' | 'complete' | 'failed'; message?: string }> = new Map();
  private currentStage: string | null = null;
  private spinner: Ora | null = null;

  constructor(stages: string[]) {
    stages.forEach((stage) => {
      this.stages.set(stage, { status: 'pending' });
    });
  }

  /**
   * Start a stage
   */
  startStage(stageName: string, message?: string): void {
    this.currentStage = stageName;
    const stage = this.stages.get(stageName);
    if (stage) {
      stage.status = 'running';
      stage.message = message;
    }

    if (this.spinner) {
      this.spinner.stop();
    }

    this.spinner = ora({
      text: message || stageName,
      prefixText: '     ',
    }).start();
  }

  /**
   * Complete current stage
   */
  completeStage(message?: string): void {
    if (this.currentStage) {
      const stage = this.stages.get(this.currentStage);
      if (stage) {
        stage.status = 'complete';
        if (message) {
          stage.message = message;
        }
      }

      if (this.spinner) {
        this.spinner.succeed(chalk.green(message || stage?.message || this.currentStage));
      }
    }
  }

  /**
   * Fail current stage
   */
  failStage(message: string): void {
    if (this.currentStage) {
      const stage = this.stages.get(this.currentStage);
      if (stage) {
        stage.status = 'failed';
        stage.message = message;
      }

      if (this.spinner) {
        this.spinner.fail(chalk.red(message));
      }
    }
  }

  /**
   * Display all stages status
   */
  displayStatus(): void {
    console.log();
    console.log(chalk.bold('  Progress:'));
    console.log(chalk.dim('  ─────────────────────────────────────────'));

    this.stages.forEach((stage, name) => {
      let icon = chalk.dim('○');
      let text = chalk.dim(name);

      switch (stage.status) {
        case 'running':
          icon = chalk.cyan('⏳');
          text = chalk.white(name);
          break;
        case 'complete':
          icon = chalk.green('✓');
          text = chalk.green(name);
          break;
        case 'failed':
          icon = chalk.red('✗');
          text = chalk.red(name);
          break;
      }

      const message = stage.message ? ` - ${stage.message}` : '';
      console.log(`  ${icon} ${text}${chalk.dim(message)}`);
    });

    console.log();
  }
}

/**
 * Simple progress updater with callbacks
 */
export function withProgress<T>(
  operation: string,
  task: (updateProgress: (message: string) => void) => Promise<T>
): Promise<T> {
  const spinner = ora({
    text: operation,
    prefixText: '     ',
  }).start();

  const updateProgress = (message: string) => {
    spinner.text = message;
  };

  return task(updateProgress)
    .then((result) => {
      spinner.succeed(chalk.green('Complete'));
      return result;
    })
    .catch((error) => {
      spinner.fail(chalk.red('Failed'));
      throw error;
    });
}
