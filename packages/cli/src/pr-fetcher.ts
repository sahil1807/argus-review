import { execFile } from 'child_process';
import { promisify } from 'util';
import { withRetry } from './utils/retry';
import { GitHubError, FileSystemError, ValidationError } from './core/errors';

const execFileAsync = promisify(execFile);

export interface PRContext {
  url: string;
  number: number;
  title: string;
  author: string;
  baseBranch: string;
  headBranch: string;
  description: string;
  diff: string;
  changedFiles: PRFile[];
  commits: PRCommit[];
  stats: {
    filesChanged: number;
    additions: number;
    deletions: number;
  };
}

export interface PRFile {
  path: string;
  status: 'added' | 'modified' | 'deleted' | 'renamed';
  additions: number;
  deletions: number;
  patch?: string;
}

export interface PRCommit {
  sha: string;
  message: string;
  author: string;
}

export class PRFetcher {
  private static async runGit(args: string[]): Promise<string> {
    const { stdout } = await execFileAsync('git', args);
    return stdout;
  }

  private static async runGh(args: string[]): Promise<string> {
    const { stdout } = await execFileAsync('gh', args, {
      maxBuffer: 10 * 1024 * 1024,
    });
    return stdout;
  }

  /**
   * Get current repository from git remote
   */
  private static async getCurrentRepo(): Promise<{ owner: string; repo: string } | null> {
    try {
      const url = (await this.runGit(['remote', 'get-url', 'origin'])).trim();

      // Match GitHub SSH URL: git@github.com:owner/repo.git
      let match = url.match(/git@github\.com:([^/]+)\/(.+?)(\.git)?$/);
      if (match) {
        return {
          owner: match[1],
          repo: match[2].replace(/\.git$/, ''),
        };
      }

      // Match GitHub HTTPS URL: https://github.com/owner/repo.git
      match = url.match(/github\.com\/([^/]+)\/(.+?)(\.git)?$/);
      if (match) {
        return {
          owner: match[1],
          repo: match[2].replace(/\.git$/, ''),
        };
      }

      return null;
    } catch {
      return null;
    }
  }

  /**
   * Extract PR number from URL
   * Supports multiple formats:
   * - Full URL: https://github.com/org/repo/pull/123
   * - Shorthand: org/repo#123
   * - Hash: #123 (requires git repo)
   * - Number: 123 (requires git repo)
   */
  static async parsePRUrl(input: string): Promise<{ owner: string; repo: string; number: number } | null> {
    // Format 1: Full GitHub PR URL
    // https://github.com/org/repo/pull/123
    let match = input.match(/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/);
    if (match) {
      return {
        owner: match[1],
        repo: match[2],
        number: parseInt(match[3], 10),
      };
    }

    // Format 2: Shorthand org/repo#123
    match = input.match(/^([^/]+)\/([^#]+)#(\d+)$/);
    if (match) {
      return {
        owner: match[1],
        repo: match[2],
        number: parseInt(match[3], 10),
      };
    }

    // Format 3: Hash #123 (requires git repo)
    match = input.match(/^#(\d+)$/);
    if (match) {
      const repo = await this.getCurrentRepo();
      if (repo) {
        return {
          ...repo,
          number: parseInt(match[1], 10),
        };
      }
      throw FileSystemError.notInGitRepo();
    }

    // Format 4: Just number 123 (requires git repo)
    if (/^\d+$/.test(input)) {
      const repo = await this.getCurrentRepo();
      if (repo) {
        return {
          ...repo,
          number: parseInt(input, 10),
        };
      }
      throw FileSystemError.notInGitRepo();
    }

    return null;
  }

  /**
   * Fetch PR details using gh CLI
   */
  static async fetchPR(url: string): Promise<PRContext> {
    const prInfo = await this.parsePRUrl(url);

    let prNumber: number;
    let repoRef = '';

    if (prInfo) {
      prNumber = prInfo.number;
      repoRef = `${prInfo.owner}/${prInfo.repo}`;
    } else {
      throw ValidationError.invalidPRUrl(url);
    }

    try {
      const repoArgs = ['--repo', repoRef];

      // Fetch PR metadata with retry
      const prJson = await withRetry(
        () =>
          this.runGh([
            'pr',
            'view',
            String(prNumber),
            ...repoArgs,
            '--json',
            'number,title,author,baseRefName,headRefName,body,url',
          ]),
        { maxRetries: 3 }
      );
      const prData = JSON.parse(prJson);

      // Fetch PR diff with retry
      const diff = await withRetry(
        () => this.runGh(['pr', 'diff', String(prNumber), ...repoArgs]),
        { maxRetries: 3 }
      );

      // Fetch PR commits with retry
      const commitsJson = await withRetry(
        () => this.runGh(['pr', 'view', String(prNumber), ...repoArgs, '--json', 'commits']),
        { maxRetries: 3 }
      );
      const commitsData = JSON.parse(commitsJson);

      // Fetch changed files with retry
      const filesJson = await withRetry(
        () => this.runGh(['pr', 'view', String(prNumber), ...repoArgs, '--json', 'files']),
        { maxRetries: 3 }
      );
      const filesData = JSON.parse(filesJson);

      // Parse changed files
      const changedFiles: PRFile[] = filesData.files.map((file: any) => ({
        path: file.path,
        status: this.mapFileStatus(file.additions, file.deletions),
        additions: file.additions,
        deletions: file.deletions,
      }));

      // Calculate stats
      const stats = changedFiles.reduce(
        (acc, file) => ({
          filesChanged: acc.filesChanged + 1,
          additions: acc.additions + file.additions,
          deletions: acc.deletions + file.deletions,
        }),
        { filesChanged: 0, additions: 0, deletions: 0 }
      );

      // Parse commits
      const commits: PRCommit[] = commitsData.commits.map((commit: any) => ({
        sha: commit.oid.substring(0, 7),
        message: commit.messageHeadline,
        author: commit.authors?.[0]?.login || 'unknown',
      }));

      return {
        url: prData.url,
        number: prData.number,
        title: prData.title,
        author: prData.author.login,
        baseBranch: prData.baseRefName,
        headBranch: prData.headRefName,
        description: prData.body || '',
        diff,
        changedFiles,
        commits,
        stats,
      };
    } catch (error: any) {
      // Handle GitHub CLI errors with helpful messages
      const message = error.message?.toLowerCase() || '';

      if (message.includes('not found') || message.includes('could not resolve')) {
        throw GitHubError.prNotFound(url);
      }

      if (message.includes('rate limit') || message.includes('403')) {
        throw GitHubError.rateLimited();
      }

      if (message.includes('authentication') || message.includes('401')) {
        throw GitHubError.notAuthenticated();
      }

      // Re-throw as GitHubError with original message
      throw new GitHubError(error.message || 'Failed to fetch PR');
    }
  }

  private static mapFileStatus(additions: number, deletions: number): PRFile['status'] {
    if (additions > 0 && deletions === 0) return 'added';
    if (additions === 0 && deletions > 0) return 'deleted';
    return 'modified';
  }

  /**
   * Check if gh CLI is installed
   */
  static async checkGhCLI(): Promise<boolean> {
    try {
      await this.runGh(['--version']);
      return true;
    } catch {
      return false;
    }
  }
}
