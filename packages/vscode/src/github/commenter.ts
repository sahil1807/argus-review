/**
 * Comment Orchestrator
 *
 * High-level interface for posting Argus issues as GitHub PR comments.
 * Handles PR parsing, commit resolution, and comment formatting.
 */

import { ArgusIssue } from '../models/types';
import { parsePRUrl, getRelativePath } from '../models/prInfo';
import { postComment, CommentRequest } from './api';
import { formatComment } from '../formatters/commentFormatter';

export interface PostCommentOptions {
  workspaceRoot: string;
  prUrl: string;
  customMessage?: string;
}

/**
 * Posts an Argus issue as a GitHub PR review comment
 *
 * @param issue Argus issue to post
 * @param prUrl GitHub PR URL
 * @param workspaceRoot Workspace root path
 * @returns GitHub comment ID
 * @throws Error if posting fails
 */
export async function postIssueComment(
  issue: ArgusIssue,
  prUrl: string,
  workspaceRoot: string
): Promise<number> {
  // Parse PR URL and get commit SHA
  const prInfo = await parsePRUrl(prUrl, workspaceRoot);

  // Convert file path to repository-relative path
  const relativePath = getRelativePath(issue.file, workspaceRoot);

  // Format comment body
  const commentBody = formatComment(issue, workspaceRoot);

  // Create comment request
  const request: CommentRequest = {
    owner: prInfo.owner,
    repo: prInfo.repo,
    pullNumber: prInfo.pullNumber,
    body: commentBody,
    commitId: prInfo.commitSha,
    path: relativePath,
    line: issue.line,
  };

  // Post comment with retries
  try {
    const commentId = await postComment(request);
    return commentId;
  } catch (error: any) {
    // Enhance error message with context
    throw new Error(
      `Failed to post comment for ${issue.title} at ${relativePath}:${issue.line}: ${error.message}`
    );
  }
}

/**
 * Posts multiple issues as GitHub PR review comments
 *
 * @param issues Array of Argus issues
 * @param prUrl GitHub PR URL
 * @param workspaceRoot Workspace root path
 * @param onProgress Optional progress callback
 * @returns Array of results with comment IDs or errors
 */
export async function postMultipleComments(
  issues: ArgusIssue[],
  prUrl: string,
  workspaceRoot: string,
  onProgress?: (current: number, total: number, issue: ArgusIssue) => void
): Promise<Array<{ issue: ArgusIssue; commentId?: number; error?: string }>> {
  const results: Array<{ issue: ArgusIssue; commentId?: number; error?: string }> = [];

  for (let i = 0; i < issues.length; i++) {
    const issue = issues[i];

    if (onProgress) {
      onProgress(i + 1, issues.length, issue);
    }

    try {
      const commentId = await postIssueComment(issue, prUrl, workspaceRoot);
      results.push({ issue, commentId });
    } catch (error: any) {
      results.push({ issue, error: error.message });
    }

    // Add a small delay between comments to avoid rate limiting
    if (i < issues.length - 1) {
      await sleep(500);
    }
  }

  return results;
}

/**
 * Posts a batch of issues with better error handling and reporting
 *
 * @param issues Array of Argus issues
 * @param options Post options
 * @returns Summary of results
 */
export async function postBatchComments(
  issues: ArgusIssue[],
  options: PostCommentOptions
): Promise<PostBatchResult> {
  const startTime = Date.now();
  const results = await postMultipleComments(
    issues,
    options.prUrl,
    options.workspaceRoot
  );

  const successful = results.filter(r => r.commentId !== undefined);
  const failed = results.filter(r => r.error !== undefined);

  return {
    total: issues.length,
    successful: successful.length,
    failed: failed.length,
    results,
    duration: Date.now() - startTime,
  };
}

export interface PostBatchResult {
  total: number;
  successful: number;
  failed: number;
  results: Array<{ issue: ArgusIssue; commentId?: number; error?: string }>;
  duration: number;
}

/**
 * Validates that issues can be posted to the PR
 *
 * @param issues Array of issues to validate
 * @param prUrl PR URL
 * @param workspaceRoot Workspace root
 * @returns Validation result with any errors
 */
export async function validateIssuesForPosting(
  issues: ArgusIssue[],
  prUrl: string,
  workspaceRoot: string
): Promise<ValidationResult> {
  const errors: string[] = [];

  // Validate PR URL
  try {
    await parsePRUrl(prUrl, workspaceRoot);
  } catch (error: any) {
    errors.push(`Invalid PR URL: ${error.message}`);
    return { valid: false, errors };
  }

  // Validate issues
  for (const issue of issues) {
    // Check file path is valid
    if (!issue.file) {
      errors.push(`Issue "${issue.title}" has no file path`);
      continue;
    }

    // Check line number is valid
    if (!issue.line || issue.line < 1) {
      errors.push(`Issue "${issue.title}" has invalid line number: ${issue.line}`);
      continue;
    }

    // Check file is in workspace
    try {
      const relativePath = getRelativePath(issue.file, workspaceRoot);
      if (relativePath.startsWith('..')) {
        errors.push(`Issue file "${issue.file}" is outside workspace`);
      }
    } catch (error: any) {
      errors.push(`Invalid file path for issue "${issue.title}": ${error.message}`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Gets a preview of what will be posted without actually posting
 *
 * @param issue Issue to preview
 * @param workspaceRoot Workspace root
 * @returns Preview information
 */
export function previewComment(
  issue: ArgusIssue,
  workspaceRoot: string
): CommentPreview {
  const commentBody = formatComment(issue, workspaceRoot);
  const relativePath = getRelativePath(issue.file, workspaceRoot);

  return {
    title: issue.title,
    severity: issue.level,
    file: relativePath,
    line: issue.line,
    body: commentBody,
    bodyLength: commentBody.length,
  };
}

export interface CommentPreview {
  title: string;
  severity: string;
  file: string;
  line: number;
  body: string;
  bodyLength: number;
}

/**
 * Sleep utility
 */
function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}
