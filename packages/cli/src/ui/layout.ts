/**
 * Responsive terminal layout utilities
 */
export class TerminalLayout {
  private static readonly MIN_WIDTH = 60;
  private static readonly MAX_WIDTH = 120;
  private static readonly DEFAULT_WIDTH = 80;

  /**
   * Get the current terminal width
   */
  static getWidth(): number {
    return process.stdout.columns || this.DEFAULT_WIDTH;
  }

  /**
   * Get constrained width (between MIN and MAX)
   */
  static getConstrainedWidth(): number {
    const width = this.getWidth();
    return Math.max(this.MIN_WIDTH, Math.min(width, this.MAX_WIDTH));
  }

  /**
   * Check if terminal is narrow
   */
  static isNarrow(): boolean {
    return this.getWidth() < 80;
  }

  /**
   * Check if terminal is wide
   */
  static isWide(): boolean {
    return this.getWidth() >= 100;
  }

  /**
   * Wrap text to fit terminal width
   */
  static wrapText(text: string, maxWidth?: number): string {
    const width = maxWidth || this.getConstrainedWidth();
    const lines: string[] = [];
    const words = text.split(' ');
    let currentLine = '';

    for (const word of words) {
      if (currentLine.length + word.length + 1 <= width) {
        currentLine += (currentLine ? ' ' : '') + word;
      } else {
        if (currentLine) {
          lines.push(currentLine);
        }
        currentLine = word;
      }
    }

    if (currentLine) {
      lines.push(currentLine);
    }

    return lines.join('\n');
  }

  /**
   * Truncate text with ellipsis if too long
   */
  static truncate(text: string, maxWidth?: number): string {
    const width = maxWidth || this.getConstrainedWidth();

    if (text.length <= width) {
      return text;
    }

    return text.substring(0, width - 3) + '...';
  }

  /**
   * Pad text to center it
   */
  static center(text: string, width?: number): string {
    const targetWidth = width || this.getConstrainedWidth();
    const padding = Math.max(0, Math.floor((targetWidth - text.length) / 2));
    return ' '.repeat(padding) + text;
  }

  /**
   * Create a horizontal line
   */
  static horizontalLine(char: string = '─', width?: number): string {
    const targetWidth = width || this.getConstrainedWidth();
    return char.repeat(targetWidth);
  }

  /**
   * Create a box with text inside
   */
  static box(text: string, options: { width?: number; padding?: number } = {}): string {
    const width = options.width || this.getConstrainedWidth();
    const padding = options.padding || 1;
    const innerWidth = width - 4 - (padding * 2); // Account for borders and padding

    const lines = text.split('\n');
    const wrappedLines: string[] = [];

    // Wrap each line
    for (const line of lines) {
      if (line.length <= innerWidth) {
        wrappedLines.push(line);
      } else {
        const wrapped = this.wrapText(line, innerWidth);
        wrappedLines.push(...wrapped.split('\n'));
      }
    }

    // Build box
    const result: string[] = [];
    result.push('┌' + '─'.repeat(width - 2) + '┐');

    for (const line of wrappedLines) {
      const paddedLine = ' '.repeat(padding) + line + ' '.repeat(innerWidth - line.length + padding);
      result.push('│' + paddedLine + '│');
    }

    result.push('└' + '─'.repeat(width - 2) + '┘');

    return result.join('\n');
  }

  /**
   * Format a table row with proper column widths
   */
  static tableRow(columns: string[], widths?: number[]): string {
    if (!widths) {
      // Auto-calculate equal widths
      const totalWidth = this.getConstrainedWidth() - (columns.length + 1);
      const colWidth = Math.floor(totalWidth / columns.length);
      widths = new Array(columns.length).fill(colWidth);
    }

    const cells = columns.map((col, i) => {
      const width = widths![i];
      if (col.length > width) {
        return col.substring(0, width - 3) + '...';
      }
      return col + ' '.repeat(width - col.length);
    });

    return cells.join(' │ ');
  }

  /**
   * Format code block with line numbers
   */
  static codeBlock(code: string, options: { lineNumbers?: boolean; maxLines?: number } = {}): string[] {
    const lines = code.split('\n');
    const maxLines = options.lineNumbers ? options.maxLines || 50 : options.maxLines || 100;
    const displayLines = lines.slice(0, maxLines);

    if (options.lineNumbers) {
      const maxLineNum = displayLines.length;
      const lineNumWidth = String(maxLineNum).length;

      return displayLines.map((line, i) => {
        const lineNum = String(i + 1).padStart(lineNumWidth, ' ');
        return `${lineNum} │ ${line}`;
      });
    }

    return displayLines;
  }

  /**
   * Create a progress bar
   */
  static progressBar(current: number, total: number, width?: number): string {
    const barWidth = (width || Math.min(40, this.getConstrainedWidth() - 20)) - 2;
    const percentage = Math.min(100, Math.round((current / total) * 100));
    const filledWidth = Math.round((percentage / 100) * barWidth);
    const emptyWidth = barWidth - filledWidth;

    const filled = '█'.repeat(filledWidth);
    const empty = '░'.repeat(emptyWidth);

    return `[${filled}${empty}] ${percentage}% (${current}/${total})`;
  }

  /**
   * Format a list with proper indentation
   */
  static list(items: string[], options: { bullet?: string; indent?: number } = {}): string[] {
    const bullet = options.bullet || '•';
    const indent = options.indent || 2;
    const maxWidth = this.getConstrainedWidth() - indent - bullet.length - 1;

    return items.map((item) => {
      const wrapped = this.wrapText(item, maxWidth);
      const lines = wrapped.split('\n');

      return lines.map((line, i) => {
        if (i === 0) {
          return ' '.repeat(indent) + bullet + ' ' + line;
        }
        return ' '.repeat(indent + bullet.length + 1) + line;
      }).join('\n');
    });
  }

  /**
   * Responsive column layout
   */
  static columns(items: string[], options: { minColumnWidth?: number } = {}): string {
    const minColWidth = options.minColumnWidth || 20;
    const termWidth = this.getConstrainedWidth();
    const numColumns = Math.max(1, Math.floor(termWidth / minColWidth));

    const rows: string[][] = [];
    for (let i = 0; i < items.length; i += numColumns) {
      rows.push(items.slice(i, i + numColumns));
    }

    const colWidth = Math.floor(termWidth / numColumns) - 2;

    return rows.map((row) => {
      return row.map((item) => {
        if (item.length > colWidth) {
          return item.substring(0, colWidth - 3) + '...';
        }
        return item + ' '.repeat(colWidth - item.length);
      }).join('  ');
    }).join('\n');
  }
}
