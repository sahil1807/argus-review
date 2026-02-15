import { exec, execFile } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';
import chalk from 'chalk';

const execAsync = promisify(exec);
const execFileAsync = promisify(execFile);

export interface WorktreeInfo {
  path: string;
  branch: string;
  prNumber: number;
  repoPath: string;
}

export class WorktreeManager {
  /**
   * Parse PR URL to extract owner, repo, and PR number
   */
  static parseUrl(prUrl: string): { owner: string; repo: string; prNumber: number } {
    const match = prUrl.match(/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/);
    if (!match) {
      throw new Error(`Invalid PR URL: ${prUrl}`);
    }
    return {
      owner: match[1],
      repo: match[2],
      prNumber: parseInt(match[3], 10),
    };
  }

  /**
   * Create a git worktree for the PR branch
   * This allows reviewing the PR code without changing the current working directory
   */
  static async createForPR(prUrl: string, repoPath?: string): Promise<WorktreeInfo> {
    const { owner, repo, prNumber } = this.parseUrl(prUrl);
    const branchName = `pr-${prNumber}`;
    const worktreePath = path.join(os.tmpdir(), `pr-review-${prNumber}`);

    // Use provided repo path, find git root, or clone the repo
    let gitRoot: string;

    if (repoPath) {
      gitRoot = repoPath;
    } else {
      gitRoot = await this.findOrCloneRepo(owner, repo);
    }

    // Check if worktree already exists
    if (await this.exists(worktreePath)) {
      console.log(chalk.yellow(`Worktree already exists at ${worktreePath}, reusing...`));
      return {
        path: worktreePath,
        branch: branchName,
        prNumber,
        repoPath: gitRoot,
      };
    }

    try {
      // Fetch the PR branch from origin
      console.log(chalk.gray(`Fetching PR #${prNumber}...`));
      await execAsync(`git fetch origin pull/${prNumber}/head:${branchName}`, { cwd: gitRoot });

      // Create worktree (doesn't change current branch!)
      console.log(chalk.gray(`Creating worktree at ${worktreePath}...`));
      await execAsync(`git worktree add "${worktreePath}" ${branchName}`, { cwd: gitRoot });

      return {
        path: worktreePath,
        branch: branchName,
        prNumber,
        repoPath: gitRoot,
      };
    } catch (error: any) {
      // If branch already exists, try to update it
      if (error.message.includes('already exists')) {
        try {
          // Delete existing branch and retry
          await execAsync(`git branch -D ${branchName}`, { cwd: gitRoot });
          await execAsync(`git fetch origin pull/${prNumber}/head:${branchName}`, { cwd: gitRoot });
          await execAsync(`git worktree add "${worktreePath}" ${branchName}`, { cwd: gitRoot });

          return {
            path: worktreePath,
            branch: branchName,
            prNumber,
            repoPath: gitRoot,
          };
        } catch (retryError: any) {
          throw new Error(`Failed to create worktree: ${retryError.message}`);
        }
      }
      throw new Error(`Failed to create worktree: ${error.message}`);
    }
  }

  /**
   * Find the correct repo or clone it if not available
   */
  static async findOrCloneRepo(owner: string, repo: string): Promise<string> {
    // First, try to find the git root from current directory
    try {
      const currentGitRoot = await this.findGitRoot();

      // Check if this is the right repo by comparing remote URL
      try {
        const { stdout } = await execAsync('git remote get-url origin', { cwd: currentGitRoot });
        const remoteUrl = stdout.trim().toLowerCase();
        const expectedRepo = `${owner}/${repo}`.toLowerCase();

        if (remoteUrl.includes(expectedRepo)) {
          // We're in the right repo
          return currentGitRoot;
        }
      } catch {
        // Remote check failed, continue to clone
      }
    } catch {
      // Not in a git repo, continue to clone
    }

    // Clone the repo to a temp directory
    const clonePath = path.join(os.tmpdir(), 'argus-repos', `${owner}-${repo}`);

    // Check if already cloned
    if (await this.isValidGitRepo(clonePath)) {
      // Update the existing clone
      console.log(chalk.gray(`Updating existing repo clone...`));
      try {
        await execAsync('git fetch origin', { cwd: clonePath });
      } catch {
        // Fetch failed, but repo exists
      }
      return clonePath;
    }

    // Clone the repository
    console.log(chalk.gray(`Cloning ${owner}/${repo}...`));
    await fs.mkdir(path.dirname(clonePath), { recursive: true });

    try {
      await execFileAsync('gh', ['repo', 'clone', `${owner}/${repo}`, clonePath]);
    } catch (error: any) {
      throw new Error(`Failed to clone repository. Make sure 'gh' is installed and authenticated.\n${error.message}`);
    }

    return clonePath;
  }

  /**
   * Check if a path is a valid git repository
   */
  static async isValidGitRepo(repoPath: string): Promise<boolean> {
    try {
      await fs.access(path.join(repoPath, '.git'));
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Find the git root directory from current working directory
   */
  static async findGitRoot(): Promise<string> {
    try {
      const { stdout } = await execAsync('git rev-parse --show-toplevel');
      return stdout.trim();
    } catch (error) {
      throw new Error('Not in a git repository. Please run from within the repository.');
    }
  }

  /**
   * Check if a worktree exists at the given path
   */
  static async exists(worktreePath: string): Promise<boolean> {
    try {
      await fs.access(worktreePath);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Cleanup worktree and branch after review
   */
  static async cleanup(worktreeInfo: WorktreeInfo): Promise<void> {
    try {
      // Remove the worktree
      console.log(chalk.gray(`Removing worktree at ${worktreeInfo.path}...`));
      await execAsync(`git worktree remove "${worktreeInfo.path}" --force`, { cwd: worktreeInfo.repoPath });

      // Delete the temporary branch
      console.log(chalk.gray(`Deleting branch ${worktreeInfo.branch}...`));
      await execAsync(`git branch -D ${worktreeInfo.branch}`, { cwd: worktreeInfo.repoPath });

      console.log(chalk.green('Cleanup complete!'));
    } catch (error: any) {
      // Non-fatal - just warn
      console.log(chalk.yellow(`Warning: Cleanup failed: ${error.message}`));
      console.log(chalk.gray(`You may need to manually run:`));
      console.log(chalk.gray(`  git worktree remove "${worktreeInfo.path}"`));
      console.log(chalk.gray(`  git branch -D ${worktreeInfo.branch}`));
    }
  }

  /**
   * List all active worktrees for the repository
   */
  static async listWorktrees(repoPath?: string): Promise<string[]> {
    const gitRoot = repoPath || (await this.findGitRoot());
    try {
      const { stdout } = await execAsync('git worktree list --porcelain', { cwd: gitRoot });
      const worktrees: string[] = [];

      for (const line of stdout.split('\n')) {
        if (line.startsWith('worktree ')) {
          worktrees.push(line.replace('worktree ', ''));
        }
      }

      return worktrees;
    } catch {
      return [];
    }
  }
}
