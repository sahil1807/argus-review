/**
 * GitHub Authentication Module
 *
 * Retrieves GitHub authentication token from gh CLI and caches it in memory.
 */

import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

let cachedToken: string | null = null;

/**
 * Retrieves GitHub authentication token from gh CLI
 *
 * @returns GitHub token
 * @throws Error if gh CLI is not authenticated or not installed
 */
export async function getGitHubToken(): Promise<string> {
  // Return cached token if available
  if (cachedToken) {
    return cachedToken;
  }

  try {
    // Execute gh auth token command
    const { stdout, stderr } = await execAsync('gh auth token');

    if (stderr) {
      throw new Error(`gh CLI error: ${stderr}`);
    }

    const token = stdout.trim();

    if (!token) {
      throw new Error('gh CLI returned empty token. Please run: gh auth login');
    }

    // Cache the token for the session
    cachedToken = token;

    return token;
  } catch (error: any) {
    if (error.message.includes('command not found') || error.message.includes('not recognized')) {
      throw new Error(
        'GitHub CLI (gh) is not installed. Please install it from https://cli.github.com/ and run: gh auth login'
      );
    }

    if (error.message.includes('not logged in') || error.message.includes('No credentials')) {
      throw new Error(
        'Not authenticated with GitHub CLI. Please run: gh auth login'
      );
    }

    throw new Error(`Failed to get GitHub token: ${error.message}`);
  }
}

/**
 * Clears the cached token (useful for testing or re-authentication)
 */
export function clearTokenCache(): void {
  cachedToken = null;
}

/**
 * Checks if GitHub CLI is authenticated without throwing errors
 *
 * @returns true if authenticated, false otherwise
 */
export async function isAuthenticated(): Promise<boolean> {
  try {
    await getGitHubToken();
    return true;
  } catch {
    return false;
  }
}
