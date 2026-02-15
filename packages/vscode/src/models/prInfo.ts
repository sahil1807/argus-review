/**
 * PR Information Parser
 *
 * Parses GitHub PR URLs and extracts repository and PR information.
 * Also provides utilities for getting git commit information from workspace.
 */

import { exec, execFile } from 'child_process';
import { promisify } from 'util';
import * as path from 'path';

const execAsync = promisify(exec);
const execFileAsync = promisify(execFile);

export interface PRInfo {
  owner: string;
  repo: string;
  pullNumber: number;
  url: string;
  commitSha: string;
}

/**
 * Parses a GitHub PR URL and extracts owner, repo, and PR number
 *
 * Supports formats:
 * - Full URL: https://github.com/owner/repo/pull/123
 * - Short format: owner/repo#123
 *
 * @param prUrl PR URL or identifier
 * @param workspaceRoot Optional workspace root to get commit SHA
 * @returns Parsed PR information
 * @throws Error if URL format is invalid
 */
export async function parsePRUrl(
  prUrl: string,
  workspaceRoot?: string
): Promise<PRInfo> {
  let owner: string;
  let repo: string;
  let pullNumber: number;
  let url: string;

  // Try to match full GitHub URL
  const fullUrlMatch = prUrl.match(
    /github\.com\/([^\/]+)\/([^\/]+)\/pull\/(\d+)/
  );

  if (fullUrlMatch) {
    owner = fullUrlMatch[1];
    repo = fullUrlMatch[2];
    pullNumber = parseInt(fullUrlMatch[3], 10);
    url = prUrl;
  } else {
    // Try to match short format: owner/repo#123
    const shortMatch = prUrl.match(/^([^\/]+)\/([^#]+)#(\d+)$/);

    if (shortMatch) {
      owner = shortMatch[1];
      repo = shortMatch[2];
      pullNumber = parseInt(shortMatch[3], 10);
      url = `https://github.com/${owner}/${repo}/pull/${pullNumber}`;
    } else {
      throw new Error(
        'Invalid PR URL format. Expected: https://github.com/owner/repo/pull/123 or owner/repo#123'
      );
    }
  }

  // Get commit SHA from workspace if provided
  let commitSha: string;
  if (workspaceRoot) {
    try {
      commitSha = await getCurrentCommitSha(workspaceRoot);
    } catch (error: any) {
      throw new Error(
        `Failed to get commit SHA from workspace: ${error.message}`
      );
    }
  } else {
    // If no workspace, we'll need to get it from the PR
    commitSha = await getLatestCommitFromPR(owner, repo, pullNumber);
  }

  return {
    owner,
    repo,
    pullNumber,
    url,
    commitSha,
  };
}

/**
 * Gets the current commit SHA from a git repository
 *
 * @param workspaceRoot Path to the git repository
 * @returns Current commit SHA
 * @throws Error if not a git repository or git command fails
 */
export async function getCurrentCommitSha(
  workspaceRoot: string
): Promise<string> {
  try {
    const { stdout, stderr } = await execAsync('git rev-parse HEAD', {
      cwd: workspaceRoot,
    });

    if (stderr) {
      throw new Error(`Git error: ${stderr}`);
    }

    const sha = stdout.trim();

    if (!sha || sha.length !== 40) {
      throw new Error('Invalid commit SHA format');
    }

    return sha;
  } catch (error: any) {
    if (error.message.includes('not a git repository')) {
      throw new Error(
        'Not a git repository. Please open a git repository to post comments.'
      );
    }

    throw new Error(`Failed to get commit SHA: ${error.message}`);
  }
}

/**
 * Gets the branch name for the current commit
 *
 * @param workspaceRoot Path to the git repository
 * @returns Current branch name
 */
export async function getCurrentBranch(
  workspaceRoot: string
): Promise<string> {
  try {
    const { stdout } = await execAsync('git rev-parse --abbrev-ref HEAD', {
      cwd: workspaceRoot,
    });

    return stdout.trim();
  } catch (error: any) {
    throw new Error(`Failed to get branch name: ${error.message}`);
  }
}

/**
 * Gets the latest commit SHA from a PR using GitHub API
 *
 * @param owner Repository owner
 * @param repo Repository name
 * @param pullNumber PR number
 * @returns Latest commit SHA from the PR
 */
export async function getLatestCommitFromPR(
  owner: string,
  repo: string,
  pullNumber: number
): Promise<string> {
  try {
    // Use gh CLI to get PR info
    const { stdout } = await execFileAsync('gh', [
      'pr',
      'view',
      String(pullNumber),
      '--repo',
      `${owner}/${repo}`,
      '--json',
      'commits',
      '--jq',
      '.commits[-1].oid',
    ]);

    const sha = stdout.trim();

    if (!sha || sha.length !== 40) {
      throw new Error('Failed to get commit SHA from PR');
    }

    return sha;
  } catch (error: any) {
    throw new Error(
      `Failed to get latest commit from PR: ${error.message}`
    );
  }
}

/**
 * Converts an absolute file path to a repository-relative path
 *
 * @param absolutePath Absolute file path
 * @param workspaceRoot Workspace root path
 * @returns Repository-relative path
 */
export function getRelativePath(
  absolutePath: string,
  workspaceRoot: string
): string {
  const relative = path.relative(workspaceRoot, absolutePath);

  // Normalize path separators to forward slashes (GitHub expects this)
  return relative.replace(/\\/g, '/');
}

/**
 * Validates if a path is within the workspace
 *
 * @param filePath File path to check
 * @param workspaceRoot Workspace root path
 * @returns true if path is within workspace
 */
export function isPathInWorkspace(
  filePath: string,
  workspaceRoot: string
): boolean {
  const relative = path.relative(workspaceRoot, filePath);
  return !relative.startsWith('..') && !path.isAbsolute(relative);
}

/**
 * Gets the repository root from a workspace path
 *
 * @param workspaceRoot Workspace path
 * @returns Git repository root path
 */
export async function getRepositoryRoot(
  workspaceRoot: string
): Promise<string> {
  try {
    const { stdout } = await execAsync('git rev-parse --show-toplevel', {
      cwd: workspaceRoot,
    });

    return stdout.trim();
  } catch (error: any) {
    throw new Error(
      `Failed to get repository root: ${error.message}`
    );
  }
}
