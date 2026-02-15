import chalk from 'chalk';
import boxen from 'boxen';
import { ReviewResult, Issue } from '../types';

export class TerminalFormatter {
  static format(result: ReviewResult): string {
    const sections: string[] = [];

    // Header
    sections.push(this.formatHeader(result));

    // Summary
    sections.push(this.formatSummary(result));

    // Critical Issues
    const criticalIssues = result.issues.filter((i) => i.severity === 'critical');
    if (criticalIssues.length > 0) {
      sections.push(this.formatCriticalIssues(criticalIssues));
    }

    // Warnings
    const warnings = result.issues.filter((i) => i.severity === 'warning');
    if (warnings.length > 0) {
      sections.push(this.formatWarnings(warnings));
    }

    // Recommendations
    if (result.recommendations.length > 0) {
      sections.push(this.formatRecommendations(result.recommendations));
    }

    // Footer
    sections.push(this.formatFooter(result));

    return sections.join('\n\n');
  }

  private static formatHeader(result: ReviewResult): string {
    const title = `🏗️  Architecture Review - ${result.context.branch}`;
    return boxen(title, {
      padding: 1,
      margin: 0,
      borderStyle: 'double',
      borderColor: 'cyan',
    });
  }

  private static formatSummary(result: ReviewResult): string {
    const { summary, context } = result;

    const overallColor = this.getOverallColor(summary.overall);
    const overallBadge = this.getBadge(summary.overall);

    const lines = [
      chalk.bold('📊 Summary'),
      '─'.repeat(60),
      '',
      `${chalk.gray('Branch:')} ${chalk.cyan(context.branch)} → ${chalk.cyan(context.baseBranch)}`,
      `${chalk.gray('Files Changed:')} ${context.stats.filesChanged}`,
      `${chalk.gray('Lines:')} ${chalk.green(`+${context.stats.additions}`)} ${chalk.red(`-${context.stats.deletions}`)}`,
      '',
      `${chalk.gray('Overall:')} ${overallColor(overallBadge)}`,
      `${chalk.gray('Issues:')} ${chalk.red(`${summary.criticalCount} critical`)} ${chalk.yellow(`${summary.warningCount} warnings`)} ${chalk.green(`${summary.passedCount} passed`)}`,
    ];

    if (summary.highlights.length > 0) {
      lines.push('', chalk.bold('Key Highlights:'));
      summary.highlights.forEach((highlight) => {
        lines.push(`  ${chalk.cyan('•')} ${highlight}`);
      });
    }

    return lines.join('\n');
  }

  private static formatCriticalIssues(issues: Issue[]): string {
    const lines = [
      chalk.bold.red(`⚠️  CRITICAL ISSUES (${issues.length})`),
      chalk.red('─'.repeat(60)),
      '',
    ];

    issues.forEach((issue, index) => {
      lines.push(this.formatIssue(issue, index + 1));
      if (index < issues.length - 1) {
        lines.push('');
      }
    });

    return lines.join('\n');
  }

  private static formatWarnings(issues: Issue[]): string {
    const lines = [
      chalk.bold.yellow(`⚡ WARNINGS (${issues.length})`),
      chalk.yellow('─'.repeat(60)),
      '',
    ];

    issues.forEach((issue, index) => {
      lines.push(this.formatIssue(issue, index + 1));
      if (index < issues.length - 1) {
        lines.push('');
      }
    });

    return lines.join('\n');
  }

  private static formatIssue(issue: Issue, number: number): string {
    const lines = [];

    // Title with number
    const severityIcon = issue.severity === 'critical' ? '🔴' : '🟡';
    const categoryBadge = chalk.bgBlue.white(` ${issue.category.toUpperCase()} `);

    lines.push(`${severityIcon} ${chalk.bold(`${number}. ${issue.title}`)} ${categoryBadge}`);

    // Location
    const locationStr = issue.location.line
      ? `${issue.location.file}:${issue.location.line}`
      : issue.location.file;
    lines.push(`   ${chalk.gray('→')} ${chalk.cyan(locationStr)}`);

    // Description
    lines.push(`   ${chalk.gray(issue.description)}`);

    // Impact
    if (issue.impact) {
      lines.push(`   ${chalk.yellow('Impact:')} ${issue.impact}`);
    }

    // Suggestion
    if (issue.suggestion) {
      lines.push(`   ${chalk.green('Fix:')} ${issue.suggestion}`);
    }

    return lines.join('\n');
  }

  private static formatRecommendations(recommendations: string[]): string {
    const lines = [
      chalk.bold.blue('💡 Recommendations'),
      chalk.blue('─'.repeat(60)),
      '',
    ];

    recommendations.forEach((rec) => {
      lines.push(`  ${chalk.blue('•')} ${rec}`);
    });

    return lines.join('\n');
  }

  private static formatFooter(result: ReviewResult): string {
    const { metadata } = result;
    const duration = (metadata.duration / 1000).toFixed(2);

    const lines = [
      chalk.gray('─'.repeat(60)),
      chalk.gray(`Model: ${metadata.model} | Duration: ${duration}s | Tokens: ${metadata.tokensUsed || 'N/A'}`),
    ];

    return lines.join('\n');
  }

  private static getOverallColor(overall: string): (text: string) => string {
    switch (overall) {
      case 'critical':
        return chalk.red.bold;
      case 'warning':
        return chalk.yellow.bold;
      case 'good':
        return chalk.green.bold;
      case 'excellent':
        return chalk.green.bold;
      default:
        return chalk.white;
    }
  }

  private static getBadge(overall: string): string {
    switch (overall) {
      case 'critical':
        return '❌ NEEDS WORK';
      case 'warning':
        return '⚠️  REVIEW NEEDED';
      case 'good':
        return '✅ GOOD';
      case 'excellent':
        return '🌟 EXCELLENT';
      default:
        return overall.toUpperCase();
    }
  }
}
