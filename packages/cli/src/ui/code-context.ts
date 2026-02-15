import chalk from 'chalk';
import { CodeContext, CodeContextLine, Issue } from '../types';
import { PRContext } from '../pr-fetcher';

const CONTEXT_LINES = 3; // Lines to show before/after target

export class CodeContextExtractor {
  /**
   * Extract code context for an issue from the PR diff
   */
  static extractContext(issue: Issue, prContext: PRContext): CodeContext | null {
    const file = issue.location.file;
    const targetLine = issue.location.line;

    if (!targetLine) {
      return null;
    }

    // Find the file in changed files
    const changedFile = prContext.changedFiles.find((f) => f.path === file);
    if (!changedFile) {
      return null;
    }

    // Parse the diff to extract line content
    const lines = this.parseDiffForFile(prContext.diff, file, targetLine);

    if (lines.length === 0) {
      return null;
    }

    return {
      file,
      startLine: lines[0].number,
      endLine: lines[lines.length - 1].number,
      lines,
    };
  }

  /**
   * Parse diff to extract lines around target line for a specific file
   */
  private static parseDiffForFile(
    diff: string,
    filePath: string,
    targetLine: number
  ): CodeContextLine[] {
    const lines: CodeContextLine[] = [];

    // Find the file section in the diff
    const filePattern = new RegExp(`diff --git a/.*${filePath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'g');
    const match = diff.match(filePattern);

    if (!match) {
      return lines;
    }

    // Find the start of this file's diff
    const fileStart = diff.indexOf(match[0]);
    const nextFileStart = diff.indexOf('\ndiff --git', fileStart + 1);
    const fileDiff = nextFileStart > 0 ? diff.slice(fileStart, nextFileStart) : diff.slice(fileStart);

    // Parse hunks
    const hunkRegex = /@@ -(\d+),?\d* \+(\d+),?\d* @@/g;
    let hunkMatch;
    let currentNewLine = 0;

    const diffLines = fileDiff.split('\n');

    for (let i = 0; i < diffLines.length; i++) {
      const line = diffLines[i];

      // Check for hunk header
      const hunkHeader = line.match(/@@ -(\d+),?\d* \+(\d+),?\d* @@/);
      if (hunkHeader) {
        currentNewLine = parseInt(hunkHeader[2], 10);
        continue;
      }

      // Skip header lines
      if (line.startsWith('diff') || line.startsWith('index') || line.startsWith('---') || line.startsWith('+++')) {
        continue;
      }

      // Process content lines
      if (line.startsWith('+') && !line.startsWith('+++')) {
        // Addition
        if (Math.abs(currentNewLine - targetLine) <= CONTEXT_LINES) {
          lines.push({
            number: currentNewLine,
            content: line.slice(1),
            isTarget: currentNewLine === targetLine,
            type: 'addition',
          });
        }
        currentNewLine++;
      } else if (line.startsWith('-') && !line.startsWith('---')) {
        // Deletion - don't increment line number
        if (Math.abs(currentNewLine - targetLine) <= CONTEXT_LINES) {
          lines.push({
            number: currentNewLine,
            content: line.slice(1),
            isTarget: false,
            type: 'deletion',
          });
        }
      } else if (line.startsWith(' ') || line === '') {
        // Context line
        if (Math.abs(currentNewLine - targetLine) <= CONTEXT_LINES) {
          lines.push({
            number: currentNewLine,
            content: line.startsWith(' ') ? line.slice(1) : line,
            isTarget: currentNewLine === targetLine,
            type: 'context',
          });
        }
        currentNewLine++;
      }
    }

    // Sort by line number and remove duplicates
    return lines
      .sort((a, b) => a.number - b.number)
      .filter((line, index, arr) => index === 0 || line.number !== arr[index - 1].number);
  }

  /**
   * Format code context for terminal display
   */
  static formatForTerminal(context: CodeContext, maxWidth: number = 60): string {
    const lines: string[] = [];
    const lineNumWidth = Math.max(4, String(context.endLine).length);

    lines.push(chalk.cyan('┌─ CODE ' + '─'.repeat(maxWidth - 8) + '┐'));

    for (const line of context.lines) {
      const lineNum = String(line.number).padStart(lineNumWidth);
      const prefix = line.isTarget ? chalk.yellow('▶') : ' ';

      let content = line.content;
      // Truncate if too long
      if (content.length > maxWidth - lineNumWidth - 6) {
        content = content.slice(0, maxWidth - lineNumWidth - 9) + '...';
      }

      // Color based on type
      let formattedContent: string;
      if (line.type === 'addition') {
        formattedContent = chalk.green(content);
      } else if (line.type === 'deletion') {
        formattedContent = chalk.red(content);
      } else {
        formattedContent = content;
      }

      // Highlight target line
      if (line.isTarget) {
        formattedContent = chalk.bold(formattedContent);
      }

      const lineDisplay = `${prefix} ${chalk.gray(lineNum)} │ ${formattedContent}`;
      lines.push(chalk.gray('│') + lineDisplay.padEnd(maxWidth - 1) + chalk.gray('│'));
    }

    lines.push(chalk.cyan('└' + '─'.repeat(maxWidth - 1) + '┘'));

    return lines.join('\n');
  }

  /**
   * Get code context with fallback to issue's codeSnippet
   */
  static getContextOrFallback(issue: Issue, prContext: PRContext): string | null {
    const context = this.extractContext(issue, prContext);

    if (context && context.lines.length > 0) {
      return this.formatForTerminal(context);
    }

    // Fallback to issue's codeSnippet if available
    if (issue.codeSnippet) {
      const lines = [
        chalk.cyan('┌─ CODE SNIPPET ' + '─'.repeat(44) + '┐'),
        ...issue.codeSnippet.split('\n').map((line) => chalk.gray('│ ') + line.padEnd(57) + chalk.gray(' │')),
        chalk.cyan('└' + '─'.repeat(59) + '┘'),
      ];
      return lines.join('\n');
    }

    return null;
  }
}
