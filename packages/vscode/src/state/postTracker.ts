/**
 * Post Tracker
 *
 * Tracks which Argus issues have been posted to GitHub to prevent duplicates.
 * Stores state in workspace .vscode directory.
 */

import * as fs from 'fs';
import * as path from 'path';
import { promisify } from 'util';
import { ArgusIssue } from '../models/types';
import { hashComment } from '../formatters/commentFormatter';

const readFile = promisify(fs.readFile);
const writeFile = promisify(fs.writeFile);
const mkdir = promisify(fs.mkdir);
const exists = promisify(fs.exists);

export interface PostedComment {
  issueId: string;
  githubCommentId: number;
  postedAt: string;
  commentHash: string;
}

interface PostTrackerData {
  version: string;
  comments: PostedComment[];
}

const TRACKER_VERSION = '1.0.0';
const TRACKER_FILENAME = 'argus-posted.json';

/**
 * Post Tracker manages posted comment state
 */
export class PostTracker {
  private workspaceRoot: string;
  private trackerPath: string;
  private data: PostTrackerData;
  private loaded: boolean = false;

  constructor(workspaceRoot: string) {
    this.workspaceRoot = workspaceRoot;
    this.trackerPath = path.join(workspaceRoot, '.vscode', TRACKER_FILENAME);
    this.data = {
      version: TRACKER_VERSION,
      comments: [],
    };
  }

  /**
   * Loads tracker data from disk
   */
  async load(): Promise<void> {
    try {
      // Ensure .vscode directory exists
      const vscodeDir = path.join(this.workspaceRoot, '.vscode');
      if (!await exists(vscodeDir)) {
        await mkdir(vscodeDir, { recursive: true });
      }

      // Load tracker file if it exists
      if (await exists(this.trackerPath)) {
        const content = await readFile(this.trackerPath, 'utf-8');
        this.data = JSON.parse(content);
      }

      this.loaded = true;
    } catch (error: any) {
      // If loading fails, start with empty data
      console.error(`Failed to load post tracker: ${error.message}`);
      this.data = {
        version: TRACKER_VERSION,
        comments: [],
      };
      this.loaded = true;
    }
  }

  /**
   * Saves tracker data to disk
   */
  async save(): Promise<void> {
    try {
      const content = JSON.stringify(this.data, null, 2);
      await writeFile(this.trackerPath, content, 'utf-8');
    } catch (error: any) {
      throw new Error(`Failed to save post tracker: ${error.message}`);
    }
  }

  /**
   * Marks an issue as posted
   *
   * @param issueId Issue ID
   * @param commentId GitHub comment ID
   * @param commentContent Comment content for hash
   */
  async markAsPosted(
    issueId: string,
    commentId: number,
    commentContent: string
  ): Promise<void> {
    if (!this.loaded) {
      await this.load();
    }

    // Remove any existing entry for this issue
    this.data.comments = this.data.comments.filter(
      c => c.issueId !== issueId
    );

    // Add new entry
    this.data.comments.push({
      issueId,
      githubCommentId: commentId,
      postedAt: new Date().toISOString(),
      commentHash: hashComment(commentContent),
    });

    await this.save();
  }

  /**
   * Checks if an issue has already been posted
   *
   * @param issueId Issue ID
   * @returns true if already posted
   */
  async isAlreadyPosted(issueId: string): Promise<boolean> {
    if (!this.loaded) {
      await this.load();
    }

    return this.data.comments.some(c => c.issueId === issueId);
  }

  /**
   * Gets the GitHub comment ID for a posted issue
   *
   * @param issueId Issue ID
   * @returns Comment ID or null if not posted
   */
  async getPostedCommentId(issueId: string): Promise<number | null> {
    if (!this.loaded) {
      await this.load();
    }

    const entry = this.data.comments.find(c => c.issueId === issueId);
    return entry ? entry.githubCommentId : null;
  }

  /**
   * Gets all posted comments
   *
   * @returns Array of posted comments
   */
  async getAllPostedComments(): Promise<PostedComment[]> {
    if (!this.loaded) {
      await this.load();
    }

    return [...this.data.comments];
  }

  /**
   * Checks if a comment has been modified (different hash)
   *
   * @param issueId Issue ID
   * @param newContent New comment content
   * @returns true if content has changed
   */
  async hasCommentChanged(
    issueId: string,
    newContent: string
  ): Promise<boolean> {
    if (!this.loaded) {
      await this.load();
    }

    const entry = this.data.comments.find(c => c.issueId === issueId);
    if (!entry) {
      return false; // Not posted yet
    }

    const newHash = hashComment(newContent);
    return entry.commentHash !== newHash;
  }

  /**
   * Removes a posted comment entry
   *
   * @param issueId Issue ID
   */
  async removePostedComment(issueId: string): Promise<void> {
    if (!this.loaded) {
      await this.load();
    }

    this.data.comments = this.data.comments.filter(
      c => c.issueId !== issueId
    );

    await this.save();
  }

  /**
   * Clears all tracked comments
   */
  async clear(): Promise<void> {
    this.data = {
      version: TRACKER_VERSION,
      comments: [],
    };

    await this.save();
  }

  /**
   * Gets statistics about posted comments
   */
  async getStats(): Promise<PostTrackerStats> {
    if (!this.loaded) {
      await this.load();
    }

    const now = Date.now();
    const last24h = this.data.comments.filter(
      c => now - new Date(c.postedAt).getTime() < 24 * 60 * 60 * 1000
    );
    const last7d = this.data.comments.filter(
      c => now - new Date(c.postedAt).getTime() < 7 * 24 * 60 * 60 * 1000
    );

    return {
      total: this.data.comments.length,
      last24Hours: last24h.length,
      last7Days: last7d.length,
      oldestPost: this.data.comments.length > 0
        ? this.data.comments
            .map(c => new Date(c.postedAt))
            .sort((a, b) => a.getTime() - b.getTime())[0]
        : null,
      newestPost: this.data.comments.length > 0
        ? this.data.comments
            .map(c => new Date(c.postedAt))
            .sort((a, b) => b.getTime() - a.getTime())[0]
        : null,
    };
  }
}

export interface PostTrackerStats {
  total: number;
  last24Hours: number;
  last7Days: number;
  oldestPost: Date | null;
  newestPost: Date | null;
}

/**
 * Creates a unique ID for an issue based on its location and title
 *
 * @param issue Argus issue
 * @returns Unique ID
 */
export function createIssueId(issue: ArgusIssue): string {
  // Create a stable ID based on file, line, and title
  // This ensures the same issue in the same location gets the same ID
  return `${issue.file}:${issue.line}:${issue.title}`.replace(/\s+/g, '_');
}

/**
 * Filters issues to only those not yet posted
 *
 * @param issues Array of issues
 * @param tracker Post tracker instance
 * @returns Array of unposted issues
 */
export async function filterUnpostedIssues(
  issues: ArgusIssue[],
  tracker: PostTracker
): Promise<ArgusIssue[]> {
  const unposted: ArgusIssue[] = [];

  for (const issue of issues) {
    const issueId = createIssueId(issue);
    const alreadyPosted = await tracker.isAlreadyPosted(issueId);

    if (!alreadyPosted) {
      unposted.push(issue);
    }
  }

  return unposted;
}
