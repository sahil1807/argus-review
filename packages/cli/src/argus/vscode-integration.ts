import { exec } from 'child_process';
import { promisify } from 'util';
import prompts from 'prompts';
import chalk from 'chalk';
import ora from 'ora';

const execAsync = promisify(exec);

/**
 * VSCode Extension Integration
 *
 * Handles detection, installation, and launching of VSCode
 * with Argus extension support for enhanced PR review workflow
 */
export class VSCodeIntegration {
  private static readonly ARGUS_EXTENSION_ID = 'argus.argus-pr-review';
  private static readonly SARIF_VIEWER_EXTENSION_ID = 'ms-sarif.sarif-viewer';

  /**
   * Check if VSCode is installed on the system
   */
  static async isVSCodeInstalled(): Promise<boolean> {
    try {
      await execAsync('code --version');
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Check if Argus VSCode extension is installed
   */
  static async isArgusExtensionInstalled(): Promise<boolean> {
    try {
      const { stdout } = await execAsync('code --list-extensions');
      return stdout.includes(this.ARGUS_EXTENSION_ID);
    } catch {
      return false;
    }
  }

  /**
   * Check if SARIF Viewer extension is installed
   */
  static async isSARIFViewerInstalled(): Promise<boolean> {
    try {
      const { stdout } = await execAsync('code --list-extensions');
      return stdout.includes(this.SARIF_VIEWER_EXTENSION_ID);
    } catch {
      return false;
    }
  }

  /**
   * Install Argus VSCode extension
   * Returns true if successful, false otherwise
   */
  static async installArgusExtension(): Promise<boolean> {
    const spinner = ora('Installing Argus VSCode extension...').start();
    try {
      // Use --force to skip confirmations and add timeout
      await execAsync(`code --install-extension ${this.ARGUS_EXTENSION_ID} --force`, {
        timeout: 60000, // 60 second timeout
      });
      spinner.succeed(chalk.green('Argus extension installed'));
      return true;
    } catch (error) {
      spinner.stop();
      console.log(chalk.yellow('\n  ⚠️  Could not install Argus extension automatically'));
      console.log(chalk.dim(`  Install manually: code --install-extension ${this.ARGUS_EXTENSION_ID}`));
      return false;
    }
  }

  /**
   * Install SARIF Viewer extension
   * Returns true if successful, false otherwise
   */
  static async installSARIFViewer(): Promise<boolean> {
    const spinner = ora('Installing SARIF Viewer extension...').start();
    try {
      // Use --force to skip confirmations and add timeout
      await execAsync(`code --install-extension ${this.SARIF_VIEWER_EXTENSION_ID} --force`, {
        timeout: 60000, // 60 second timeout
      });
      spinner.succeed(chalk.green('SARIF Viewer installed'));
      return true;
    } catch (error) {
      spinner.stop();
      console.log(chalk.yellow('\n  ⚠️  Could not install SARIF Viewer automatically'));
      console.log(chalk.dim(`  Install manually: code --install-extension ${this.SARIF_VIEWER_EXTENSION_ID}`));
      return false;
    }
  }

  /**
   * Open VSCode with the specified SARIF file
   * Opens both the workspace folder and the SARIF file
   */
  static async openInVSCode(sarifPath: string, workspacePath?: string): Promise<void> {
    try {
      // Open workspace first if provided
      if (workspacePath) {
        await execAsync(`code "${workspacePath}"`);
      }

      // Then open the SARIF file (this will activate SARIF Viewer)
      await execAsync(`code "${sarifPath}"`);

      console.log(chalk.green('\n  ✓ VSCode opened with SARIF file'));
      console.log(chalk.dim(`  File: ${sarifPath}`));
    } catch (error) {
      throw new Error(`Failed to open VSCode: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Ensure the VSCode extension is installed, prompting user if needed
   * Returns true if extension is available, false otherwise
   */
  static async ensureExtensionInstalled(): Promise<boolean> {
    // Check if VSCode is installed
    const hasVSCode = await this.isVSCodeInstalled();
    if (!hasVSCode) {
      console.log();
      console.log(chalk.yellow('  ⚠️  VSCode not found'));
      console.log(chalk.dim('  Install VSCode from: https://code.visualstudio.com/'));
      console.log();
      return false;
    }

    // Check if SARIF Viewer is installed
    const hasSARIFViewer = await this.isSARIFViewerInstalled();
    if (!hasSARIFViewer) {
      console.log();
      console.log(chalk.yellow('  SARIF Viewer extension not found'));
      console.log();

      const response = await prompts({
        type: 'confirm',
        name: 'install',
        message: 'Install SARIF Viewer extension now?',
        initial: true,
      });

      if (response.install) {
        const installed = await this.installSARIFViewer();
        if (!installed) {
          return false;
        }
      } else {
        console.log(chalk.dim('  You can install it later with:'));
        console.log(chalk.dim(`    code --install-extension ${this.SARIF_VIEWER_EXTENSION_ID}`));
        console.log();
      }
    }

    // Check if Argus extension is installed
    const hasArgusExtension = await this.isArgusExtensionInstalled();
    if (!hasArgusExtension) {
      console.log();
      console.log(chalk.cyan('  💡 Argus VSCode Extension'));
      console.log();
      console.log(chalk.white('  The Argus extension adds:'));
      console.log(chalk.dim('    • Post comments to GitHub from VSCode'));
      console.log(chalk.dim('    • Edit and preview comments inline'));
      console.log(chalk.dim('    • Bulk comment operations'));
      console.log(chalk.dim('    • One-click navigation to issues'));
      console.log();

      const response = await prompts({
        type: 'confirm',
        name: 'install',
        message: 'Install Argus extension now?',
        initial: false,
      });

      if (response.install) {
        const installed = await this.installArgusExtension();
        if (!installed) {
          console.log(chalk.dim('  Continuing without Argus extension...'));
          console.log();
        }
      } else {
        console.log(chalk.dim('  You can install it later with:'));
        console.log(chalk.dim(`    code --install-extension ${this.ARGUS_EXTENSION_ID}`));
        console.log();
      }
    }

    return true;
  }

  /**
   * Get status of all VSCode-related tools
   */
  static async getStatus(): Promise<{
    vscode: boolean;
    sarifViewer: boolean;
    argusExtension: boolean;
  }> {
    const vscode = await this.isVSCodeInstalled();
    const sarifViewer = vscode ? await this.isSARIFViewerInstalled() : false;
    const argusExtension = vscode ? await this.isArgusExtensionInstalled() : false;

    return {
      vscode,
      sarifViewer,
      argusExtension,
    };
  }

  /**
   * Display status of VSCode integration
   */
  static async displayStatus(): Promise<void> {
    const status = await this.getStatus();

    console.log();
    console.log(chalk.bold.cyan('  VSCode Integration Status'));
    console.log(chalk.dim('  ─────────────────────────────────────────'));
    console.log();

    if (status.vscode) {
      console.log(chalk.green('  ✓ VSCode') + chalk.dim(' - installed'));
    } else {
      console.log(chalk.red('  ✗ VSCode') + chalk.dim(' - not found'));
      console.log(chalk.dim('    Install from: https://code.visualstudio.com/'));
    }

    if (status.vscode) {
      if (status.sarifViewer) {
        console.log(chalk.green('  ✓ SARIF Viewer') + chalk.dim(' - installed'));
      } else {
        console.log(chalk.yellow('  ⚠ SARIF Viewer') + chalk.dim(' - not installed'));
        console.log(chalk.dim(`    Install: code --install-extension ${this.SARIF_VIEWER_EXTENSION_ID}`));
      }

      if (status.argusExtension) {
        console.log(chalk.green('  ✓ Argus Extension') + chalk.dim(' - installed'));
      } else {
        console.log(chalk.dim('  ○ Argus Extension') + chalk.dim(' - optional'));
        console.log(chalk.dim(`    Install: code --install-extension ${this.ARGUS_EXTENSION_ID}`));
      }
    }

    console.log();
  }
}
