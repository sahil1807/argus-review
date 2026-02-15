import chalk from 'chalk';
import { History } from './history';
import { ReviewCache } from './cache';

export class Stats {
  /**
   * Display stats dashboard
   */
  static async display(): Promise<void> {
    console.clear();

    console.log();
    console.log(chalk.cyan('    ╭─────────────────────────────────────────╮'));
    console.log(chalk.cyan('    │') + chalk.bold.white('         ARGUS STATISTICS               ') + chalk.cyan('│'));
    console.log(chalk.cyan('    ╰─────────────────────────────────────────╯'));
    console.log();

    // History stats
    const historyStats = await History.getStats();
    const cacheStats = await ReviewCache.getStats();

    console.log(chalk.bold('    📊 Review History'));
    console.log(chalk.dim('    ─────────────────────────────────────────'));
    console.log(`    Total Reviews:        ${chalk.cyan(historyStats.totalReviews)}`);
    console.log(`    Total Issues Found:   ${chalk.cyan(historyStats.totalIssues)}`);
    console.log(`    Avg Issues/Review:    ${chalk.cyan(historyStats.avgIssuesPerReview)}`);
    console.log(`    Avg Review Duration:  ${chalk.cyan(historyStats.avgDuration + 's')}`);
    console.log();

    // Most reviewed repos
    if (historyStats.mostReviewedRepos.length > 0) {
      console.log(chalk.bold('    🏆 Most Reviewed Repos'));
      console.log(chalk.dim('    ─────────────────────────────────────────'));
      for (const { repo, count } of historyStats.mostReviewedRepos) {
        const bar = '█'.repeat(Math.min(count * 2, 20));
        console.log(`    ${repo.padEnd(25)} ${chalk.green(bar)} ${count}`);
      }
      console.log();
    }

    // Cache stats
    console.log(chalk.bold('    💾 Cache'));
    console.log(chalk.dim('    ─────────────────────────────────────────'));
    console.log(`    Cached Reviews:       ${chalk.cyan(cacheStats.count)}`);
    console.log(`    Cache Size:           ${chalk.cyan(this.formatBytes(cacheStats.size))}`);
    if (cacheStats.oldest) {
      console.log(`    Oldest Entry:         ${chalk.cyan(cacheStats.oldest.toLocaleDateString())}`);
    }
    console.log();

    // Recent reviews
    const recentReviews = await History.getRecent(5);
    if (recentReviews.length > 0) {
      console.log(chalk.bold('    🕐 Recent Reviews'));
      console.log(chalk.dim('    ─────────────────────────────────────────'));
      for (const entry of recentReviews) {
        const date = new Date(entry.timestamp).toLocaleDateString();
        const title = entry.prTitle.length > 30 ? entry.prTitle.slice(0, 27) + '...' : entry.prTitle;
        const issues =
          entry.criticalCount > 0
            ? chalk.red(`${entry.criticalCount} critical`)
            : entry.warningCount > 0
              ? chalk.yellow(`${entry.warningCount} warnings`)
              : chalk.green('clean');

        console.log(`    ${chalk.dim(date)} PR #${entry.prNumber} ${title}`);
        console.log(`             ${issues} | ${chalk.dim(entry.repo)}`);
      }
      console.log();
    }

    // Tips
    console.log(chalk.dim('    ─────────────────────────────────────────'));
    console.log(chalk.dim('    Tips:'));
    console.log(chalk.dim('      argus cache clear   - Clear cached reviews'));
    console.log(chalk.dim('      argus history clear - Clear review history'));
    console.log();
  }

  /**
   * Format bytes to human readable
   */
  private static formatBytes(bytes: number): string {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  }

  /**
   * Get summary for CI output
   */
  static getSummary(result: any): string {
    const critical = result.issues.filter((i: any) => i.severity === 'critical').length;
    const warnings = result.issues.filter((i: any) => i.severity === 'warning').length;
    const info = result.issues.filter((i: any) => i.severity === 'info').length;

    return `Issues: ${critical} critical, ${warnings} warnings, ${info} info`;
  }
}
