import chalk from 'chalk';

export class Help {
  /**
   * Display full help content
   */
  static display(): void {
    console.clear();

    // Header
    console.log();
    console.log(chalk.cyan('     ARGUS HELP'));
    console.log(chalk.dim('     ─────────────────────────────────────────'));
    console.log();

    // Commands
    console.log(chalk.bold('     Commands'));
    console.log();
    console.log(
      chalk.white('       argus') +
        chalk.dim('                    Interactive review mode')
    );
    console.log(
      chalk.white('       argus <PR_URL>') +
        chalk.dim('           Review specific PR')
    );
    console.log(
      chalk.white('       argus --quick <PR_URL>') +
        chalk.dim('   Non-interactive CI mode')
    );
    console.log(
      chalk.white('       argus stats') +
        chalk.dim('              View review statistics')
    );
    console.log(
      chalk.white('       argus init') +
        chalk.dim('               Create .argusrules file')
    );
    console.log(
      chalk.white('       argus config') +
        chalk.dim('             Configure settings')
    );
    console.log(
      chalk.white('       argus cache clear') +
        chalk.dim('        Clear review cache')
    );
    console.log(
      chalk.white('       argus history') +
        chalk.dim('            View review history')
    );
    console.log(
      chalk.white('       argus defaults show') +
        chalk.dim('       Show saved wizard defaults')
    );
    console.log(
      chalk.white('       argus defaults clear') +
        chalk.dim('      Clear saved defaults')
    );
    console.log(
      chalk.white('       argus vscode') +
        chalk.dim('             Check VSCode integration status')
    );
    console.log();

    // Quick mode flags
    console.log(chalk.bold('     Quick Mode Flags'));
    console.log();
    console.log(
      chalk.white('       --quick, -q') +
        chalk.dim('          Non-interactive mode')
    );
    console.log(
      chalk.white('       --output, -o <path>') +
        chalk.dim('  Export to file (.md or .json)')
    );
    console.log(
      chalk.white('       --fail-on <level>') +
        chalk.dim('    Exit 1 if issues found')
    );
    console.log(
      chalk.dim('                            (critical, warning, info)')
    );
    console.log(
      chalk.white('       --no-cache') +
        chalk.dim('           Force fresh analysis')
    );
    console.log(
      chalk.white('       --slack') +
        chalk.dim('              Send Slack notification')
    );
    console.log(
      chalk.white('       --json') +
        chalk.dim('               Output as JSON')
    );
    console.log(
      chalk.white('       --use-defaults') +
        chalk.dim('        Skip wizard, use saved defaults')
    );
    console.log(
      chalk.white('       --open-vscode') +
        chalk.dim('         Open results in VSCode after analysis')
    );
    console.log(
      chalk.white('       --install-vscode-ext') +
        chalk.dim('  Install Argus VSCode extension')
    );
    console.log();

    // VSCode Integration
    console.log(chalk.bold('     VSCode Integration'));
    console.log();
    console.log(
      chalk.white('       argus <PR_URL> --open-vscode')
    );
    console.log(
      chalk.dim('                            Opens results in VSCode after analysis')
    );
    console.log();
    console.log(
      chalk.white('       argus --install-vscode-ext')
    );
    console.log(
      chalk.dim('                            Install VSCode extensions:')
    );
    console.log(
      chalk.dim('                            • SARIF Viewer (Microsoft)')
    );
    console.log(
      chalk.dim('                            • Argus PR Review (optional)')
    );
    console.log();
    console.log(
      chalk.dim('       Benefits:')
    );
    console.log(
      chalk.dim('         • View issues with inline annotations')
    );
    console.log(
      chalk.dim('         • Navigate to code with one click')
    );
    console.log(
      chalk.dim('         • Post comments directly from editor')
    );
    console.log(
      chalk.dim('         • AI-powered fix suggestions')
    );
    console.log();

    // Shortcuts
    console.log(chalk.bold('     Shortcuts'));
    console.log();
    console.log(
      chalk.white('       Ctrl+C') +
        chalk.dim('               Exit Argus')
    );
    console.log(
      chalk.white('       ↑/↓') +
        chalk.dim('                  Navigate menus')
    );
    console.log(
      chalk.white('       Enter') +
        chalk.dim('                Select option')
    );
    console.log(
      chalk.white('       Space') +
        chalk.dim('                Toggle checkbox')
    );
    console.log();

    // Configuration
    console.log(chalk.bold('     Configuration Files'));
    console.log();
    console.log(
      chalk.white('       ~/.argus/config.json') +
        chalk.dim('     Global settings')
    );
    console.log(
      chalk.white('       ~/.argus/defaults.json') +
        chalk.dim('   Saved wizard defaults')
    );
    console.log(
      chalk.white('       .argusrules') +
        chalk.dim('              Project-specific rules')
    );
    console.log(
      chalk.white('       .codereview.json') +
        chalk.dim('         Repository config')
    );
    console.log();

    // Rigor levels
    console.log(chalk.bold('     Review Rigor Levels'));
    console.log();
    console.log(
      chalk.white('       Quick') +
        chalk.dim('                Critical issues only, fast')
    );
    console.log(
      chalk.white('       Standard') +
        chalk.dim('             Balanced review (default)')
    );
    console.log(
      chalk.white('       Thorough') +
        chalk.dim('             Deep analysis, all issues')
    );
    console.log();

    // Footer
    console.log(chalk.dim('     ─────────────────────────────────────────'));
    console.log();
    console.log(
      chalk.dim('     Documentation: ') +
        chalk.cyan('https://github.com/sahil1807/argus-review')
    );
    console.log();
  }

  /**
   * Display quick reference (compact)
   */
  static showQuickReference(): void {
    console.log();
    console.log(chalk.dim('     Quick Reference'));
    console.log(chalk.dim('     ─────────────────────────────────────────'));
    console.log(chalk.dim('     Ctrl+C') + chalk.dim(' Exit  ') + chalk.dim('↑/↓') + chalk.dim(' Navigate  ') + chalk.dim('Enter') + chalk.dim(' Select'));
    console.log();
  }

  /**
   * Display example usage
   */
  static showExamples(): void {
    console.log();
    console.log(chalk.bold('     Examples'));
    console.log(chalk.dim('     ─────────────────────────────────────────'));
    console.log();
    console.log(chalk.dim('     # Interactive review'));
    console.log(chalk.white('     argus'));
    console.log();
    console.log(chalk.dim('     # Review specific PR'));
    console.log(chalk.white('     argus https://github.com/org/repo/pull/123'));
    console.log();
    console.log(chalk.dim('     # Quick review with saved defaults'));
    console.log(chalk.white('     argus https://github.com/org/repo/pull/123 --use-defaults'));
    console.log();
    console.log(chalk.dim('     # CI/CD usage'));
    console.log(chalk.white('     argus PR_URL --quick --fail-on critical'));
    console.log();
    console.log(chalk.dim('     # Export review'));
    console.log(chalk.white('     argus PR_URL --quick --output review.md'));
    console.log();
    console.log(chalk.dim('     # Open results in VSCode'));
    console.log(chalk.white('     argus PR_URL --quick --open-vscode'));
    console.log();
    console.log(chalk.dim('     # Install VSCode extensions'));
    console.log(chalk.white('     argus --install-vscode-ext'));
    console.log();
  }
}
