import chalk from 'chalk';

/**
 * Theme color definitions
 */
export interface Theme {
  name: string;
  colors: {
    critical: string;
    warning: string;
    info: string;
    success: string;
    primary: string;
    secondary: string;
    dim: string;
    highlight: string;
  };
}

/**
 * Predefined color themes
 */
export const THEMES: Record<string, Theme> = {
  default: {
    name: 'Default',
    colors: {
      critical: '#FF5555',    // Red
      warning: '#FFFF55',     // Yellow
      info: '#55FFFF',        // Cyan
      success: '#55FF55',     // Green
      primary: '#5555FF',     // Blue
      secondary: '#FF55FF',   // Magenta
      dim: '#808080',         // Gray
      highlight: '#FFFFFF',   // White
    },
  },

  nord: {
    name: 'Nord',
    colors: {
      critical: '#BF616A',    // Nord11 - Red
      warning: '#EBCB8B',     // Nord13 - Yellow
      info: '#88C0D0',        // Nord8 - Cyan
      success: '#A3BE8C',     // Nord14 - Green
      primary: '#5E81AC',     // Nord10 - Blue
      secondary: '#B48EAD',   // Nord15 - Purple
      dim: '#4C566A',         // Nord3 - Dark Gray
      highlight: '#ECEFF4',   // Nord6 - White
    },
  },

  dracula: {
    name: 'Dracula',
    colors: {
      critical: '#FF5555',    // Red
      warning: '#F1FA8C',     // Yellow
      info: '#8BE9FD',        // Cyan
      success: '#50FA7B',     // Green
      primary: '#BD93F9',     // Purple
      secondary: '#FF79C6',   // Pink
      dim: '#6272A4',         // Comment
      highlight: '#F8F8F2',   // Foreground
    },
  },

  'solarized-dark': {
    name: 'Solarized Dark',
    colors: {
      critical: '#DC322F',    // Red
      warning: '#B58900',     // Yellow
      info: '#2AA198',        // Cyan
      success: '#859900',     // Green
      primary: '#268BD2',     // Blue
      secondary: '#6C71C4',   // Violet
      dim: '#586E75',         // Base01
      highlight: '#93A1A1',   // Base1
    },
  },

  'solarized-light': {
    name: 'Solarized Light',
    colors: {
      critical: '#DC322F',    // Red
      warning: '#B58900',     // Yellow
      info: '#2AA198',        // Cyan
      success: '#859900',     // Green
      primary: '#268BD2',     // Blue
      secondary: '#6C71C4',   // Violet
      dim: '#93A1A1',         // Base1
      highlight: '#073642',   // Base02
    },
  },

  monokai: {
    name: 'Monokai',
    colors: {
      critical: '#F92672',    // Pink
      warning: '#E6DB74',     // Yellow
      info: '#66D9EF',        // Cyan
      success: '#A6E22E',     // Green
      primary: '#AE81FF',     // Purple
      secondary: '#FD971F',   // Orange
      dim: '#75715E',         // Comment
      highlight: '#F8F8F2',   // Foreground
    },
  },

  'high-contrast': {
    name: 'High Contrast',
    colors: {
      critical: '#FF0000',    // Bright Red
      warning: '#FFFF00',     // Bright Yellow
      info: '#00FFFF',        // Bright Cyan
      success: '#00FF00',     // Bright Green
      primary: '#0000FF',     // Bright Blue
      secondary: '#FF00FF',   // Bright Magenta
      dim: '#808080',         // Gray
      highlight: '#FFFFFF',   // White
    },
  },
};

/**
 * Current active theme
 */
let currentTheme: Theme = THEMES.default;

/**
 * Theme manager
 */
export class ThemeManager {
  /**
   * Set the active theme
   */
  static setTheme(themeName: string): boolean {
    const theme = THEMES[themeName];
    if (theme) {
      currentTheme = theme;
      return true;
    }
    return false;
  }

  /**
   * Get the current theme
   */
  static getCurrentTheme(): Theme {
    return currentTheme;
  }

  /**
   * Get list of available theme names
   */
  static getAvailableThemes(): string[] {
    return Object.keys(THEMES);
  }

  /**
   * Get themed chalk function for a color
   */
  static critical(text: string): string {
    return chalk.hex(currentTheme.colors.critical)(text);
  }

  static warning(text: string): string {
    return chalk.hex(currentTheme.colors.warning)(text);
  }

  static info(text: string): string {
    return chalk.hex(currentTheme.colors.info)(text);
  }

  static success(text: string): string {
    return chalk.hex(currentTheme.colors.success)(text);
  }

  static primary(text: string): string {
    return chalk.hex(currentTheme.colors.primary)(text);
  }

  static secondary(text: string): string {
    return chalk.hex(currentTheme.colors.secondary)(text);
  }

  static dim(text: string): string {
    return chalk.hex(currentTheme.colors.dim)(text);
  }

  static highlight(text: string): string {
    return chalk.hex(currentTheme.colors.highlight)(text);
  }

  /**
   * Display theme preview
   */
  static displayPreview(themeName?: string): void {
    const theme = themeName ? THEMES[themeName] : currentTheme;
    if (!theme) {
      console.log(chalk.red(`Theme '${themeName}' not found`));
      return;
    }

    console.log();
    console.log(chalk.bold(`  ${theme.name} Theme Preview`));
    console.log(chalk.dim('  ─────────────────────────────────────────'));
    console.log();

    console.log(`  ${chalk.hex(theme.colors.critical)('●')} Critical: ${chalk.hex(theme.colors.critical)('Critical issues found')}`);
    console.log(`  ${chalk.hex(theme.colors.warning)('●')} Warning: ${chalk.hex(theme.colors.warning)('Warning detected')}`);
    console.log(`  ${chalk.hex(theme.colors.info)('●')} Info: ${chalk.hex(theme.colors.info)('Information message')}`);
    console.log(`  ${chalk.hex(theme.colors.success)('●')} Success: ${chalk.hex(theme.colors.success)('Operation successful')}`);
    console.log(`  ${chalk.hex(theme.colors.primary)('●')} Primary: ${chalk.hex(theme.colors.primary)('Primary text')}`);
    console.log(`  ${chalk.hex(theme.colors.secondary)('●')} Secondary: ${chalk.hex(theme.colors.secondary)('Secondary text')}`);
    console.log(`  ${chalk.hex(theme.colors.dim)('●')} Dim: ${chalk.hex(theme.colors.dim)('Dimmed text')}`);
    console.log(`  ${chalk.hex(theme.colors.highlight)('●')} Highlight: ${chalk.hex(theme.colors.highlight)('Highlighted text')}`);
    console.log();
  }

  /**
   * Display all available themes with previews
   */
  static displayAllThemes(): void {
    console.log();
    console.log(chalk.bold.cyan('  Available Themes'));
    console.log(chalk.dim('  ─────────────────────────────────────────'));
    console.log();

    const themeNames = this.getAvailableThemes();
    const currentThemeName = Object.keys(THEMES).find((k) => THEMES[k] === currentTheme) || 'default';

    themeNames.forEach((name) => {
      const isCurrent = name === currentThemeName;
      const theme = THEMES[name];

      if (isCurrent) {
        console.log(chalk.green(`  ✓ ${theme.name} (active)`));
      } else {
        console.log(chalk.white(`    ${theme.name}`));
      }

      // Show color sample
      console.log(`    ${chalk.hex(theme.colors.critical)('■')} ${chalk.hex(theme.colors.warning)('■')} ${chalk.hex(theme.colors.info)('■')} ${chalk.hex(theme.colors.success)('■')} ${chalk.hex(theme.colors.primary)('■')} ${chalk.hex(theme.colors.secondary)('■')}`);
      console.log();
    });
  }
}
