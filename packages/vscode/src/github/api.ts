/**
 * GitHub REST API Client
 *
 * Provides typed interface for posting review comments to GitHub PRs.
 * Includes retry logic and error handling for rate limiting and network issues.
 */

import { getGitHubToken } from './auth';

export interface CommentRequest {
  owner: string;
  repo: string;
  pullNumber: number;
  body: string;
  commitId: string;
  path: string;
  line: number;
}

export interface GitHubComment {
  id: number;
  url: string;
  html_url: string;
  body: string;
  path: string;
  line: number;
  commit_id: string;
  created_at: string;
}

export interface GitHubError {
  message: string;
  documentation_url?: string;
  errors?: Array<{
    resource: string;
    code: string;
    field: string;
    message: string;
  }>;
}

export interface RateLimitInfo {
  limit: number;
  remaining: number;
  reset: number; // Unix timestamp
}

/**
 * Posts a review comment to a GitHub PR
 *
 * @param request Comment request details
 * @param retries Number of retry attempts (default: 3)
 * @returns Comment ID on success
 * @throws Error on failure after all retries
 */
export async function postComment(
  request: CommentRequest,
  retries: number = 3
): Promise<number> {
  const token = await getGitHubToken();
  const url = `https://api.github.com/repos/${request.owner}/${request.repo}/pulls/${request.pullNumber}/comments`;

  const payload = {
    body: request.body,
    commit_id: request.commitId,
    path: request.path,
    line: request.line,
  };

  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Accept': 'application/vnd.github+json',
          'Authorization': `Bearer ${token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      // Handle rate limiting
      if (response.status === 403) {
        const rateLimitRemaining = response.headers.get('x-ratelimit-remaining');
        const rateLimitReset = response.headers.get('x-ratelimit-reset');

        if (rateLimitRemaining === '0' && rateLimitReset) {
          const resetTime = parseInt(rateLimitReset, 10) * 1000;
          const waitTime = resetTime - Date.now();

          if (waitTime > 0 && waitTime < 60000 && attempt < retries) {
            // Wait if reset is within 1 minute
            await sleep(waitTime + 1000);
            continue;
          }

          throw new Error(
            `GitHub API rate limit exceeded. Resets at ${new Date(resetTime).toLocaleTimeString()}`
          );
        }
      }

      // Handle other HTTP errors
      if (!response.ok) {
        const errorBody = await response.json().catch(() => ({})) as GitHubError;
        const errorMessage = errorBody.message || response.statusText;

        // Don't retry on client errors (except rate limiting)
        if (response.status >= 400 && response.status < 500 && response.status !== 429) {
          throw new Error(`GitHub API error (${response.status}): ${errorMessage}`);
        }

        // Retry on server errors and 429
        if (attempt < retries) {
          const backoffMs = Math.min(1000 * Math.pow(2, attempt - 1), 10000);
          await sleep(backoffMs);
          continue;
        }

        throw new Error(`GitHub API error (${response.status}): ${errorMessage}`);
      }

      // Success
      const comment = await response.json() as GitHubComment;
      return comment.id;

    } catch (error: any) {
      lastError = error;

      // Don't retry on non-network errors
      if (error.message.includes('GitHub API error') && !error.message.includes('500')) {
        throw error;
      }

      // Retry on network errors
      if (attempt < retries) {
        const backoffMs = Math.min(1000 * Math.pow(2, attempt - 1), 10000);
        await sleep(backoffMs);
        continue;
      }
    }
  }

  throw lastError || new Error('Failed to post comment after all retries');
}

/**
 * Updates an existing review comment
 *
 * @param owner Repository owner
 * @param repo Repository name
 * @param commentId Comment ID to update
 * @param body New comment body
 * @returns Comment ID on success
 */
export async function updateComment(
  owner: string,
  repo: string,
  commentId: number,
  body: string
): Promise<number> {
  const token = await getGitHubToken();
  const url = `https://api.github.com/repos/${owner}/${repo}/pulls/comments/${commentId}`;

  const response = await fetch(url, {
    method: 'PATCH',
    headers: {
      'Accept': 'application/vnd.github+json',
      'Authorization': `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ body }),
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({})) as GitHubError;
    const errorMessage = errorBody.message || response.statusText;
    throw new Error(`Failed to update comment: ${errorMessage}`);
  }

  const comment = await response.json() as GitHubComment;
  return comment.id;
}

/**
 * Gets current rate limit information
 *
 * @returns Rate limit info
 */
export async function getRateLimit(): Promise<RateLimitInfo> {
  const token = await getGitHubToken();
  const url = 'https://api.github.com/rate_limit';

  const response = await fetch(url, {
    method: 'GET',
    headers: {
      'Accept': 'application/vnd.github+json',
      'Authorization': `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to get rate limit: ${response.statusText}`);
  }

  const data = await response.json();
  return (data as any).resources.core as RateLimitInfo;
}

/**
 * Validates if a comment can be posted to a specific file and line
 *
 * @param owner Repository owner
 * @param repo Repository name
 * @param pullNumber PR number
 * @param path File path
 * @param line Line number
 * @returns true if comment position is valid
 */
export async function validateCommentPosition(
  owner: string,
  repo: string,
  pullNumber: number,
  path: string,
  line: number
): Promise<boolean> {
  const token = await getGitHubToken();
  const url = `https://api.github.com/repos/${owner}/${repo}/pulls/${pullNumber}/files`;

  const response = await fetch(url, {
    method: 'GET',
    headers: {
      'Accept': 'application/vnd.github+json',
      'Authorization': `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });

  if (!response.ok) {
    return false;
  }

  const files = await response.json();
  const file = (files as any[]).find((f: any) => f.filename === path);

  if (!file) {
    return false;
  }

  // Check if line is within the changed range
  // This is a simplified check - GitHub's actual validation is more complex
  return line > 0;
}

/**
 * Sleep utility for retry backoff
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
