import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';

const HISTORY_FILE = path.join(os.homedir(), '.argus', 'history.json');
const MAX_HISTORY = 50;

export interface HistoryEntry {
  prUrl: string;
  prNumber: number;
  prTitle: string;
  repo: string;
  timestamp: number;
  issueCount: number;
  criticalCount: number;
  warningCount: number;
  duration: number;
}

export interface ReviewHistory {
  entries: HistoryEntry[];
  lastUpdated: number;
}

export class History {
  /**
   * Initialize history file
   */
  static async init(): Promise<void> {
    const dir = path.dirname(HISTORY_FILE);
    await fs.mkdir(dir, { recursive: true });

    try {
      await fs.access(HISTORY_FILE);
    } catch {
      await fs.writeFile(HISTORY_FILE, JSON.stringify({ entries: [], lastUpdated: Date.now() }));
    }
  }

  /**
   * Load history
   */
  static async load(): Promise<ReviewHistory> {
    try {
      await this.init();
      const data = await fs.readFile(HISTORY_FILE, 'utf-8');
      return JSON.parse(data);
    } catch {
      return { entries: [], lastUpdated: Date.now() };
    }
  }

  /**
   * Add entry to history
   */
  static async add(entry: Omit<HistoryEntry, 'timestamp'>): Promise<void> {
    try {
      const history = await this.load();

      // Remove duplicate if exists
      history.entries = history.entries.filter((e) => e.prUrl !== entry.prUrl);

      // Add new entry at the beginning
      history.entries.unshift({
        ...entry,
        timestamp: Date.now(),
      });

      // Trim to max size
      if (history.entries.length > MAX_HISTORY) {
        history.entries = history.entries.slice(0, MAX_HISTORY);
      }

      history.lastUpdated = Date.now();
      await fs.writeFile(HISTORY_FILE, JSON.stringify(history, null, 2));
    } catch {
      // Silently fail
    }
  }

  /**
   * Get recent entries
   */
  static async getRecent(count: number = 10): Promise<HistoryEntry[]> {
    const history = await this.load();
    return history.entries.slice(0, count);
  }

  /**
   * Get entry by PR URL
   */
  static async getByUrl(prUrl: string): Promise<HistoryEntry | null> {
    const history = await this.load();
    return history.entries.find((e) => e.prUrl === prUrl) || null;
  }

  /**
   * Get stats from history
   */
  static async getStats(): Promise<{
    totalReviews: number;
    totalIssues: number;
    avgIssuesPerReview: number;
    avgDuration: number;
    mostReviewedRepos: { repo: string; count: number }[];
  }> {
    const history = await this.load();
    const entries = history.entries;

    if (entries.length === 0) {
      return {
        totalReviews: 0,
        totalIssues: 0,
        avgIssuesPerReview: 0,
        avgDuration: 0,
        mostReviewedRepos: [],
      };
    }

    const totalIssues = entries.reduce((sum, e) => sum + e.issueCount, 0);
    const totalDuration = entries.reduce((sum, e) => sum + e.duration, 0);

    // Count repos
    const repoCount: Record<string, number> = {};
    for (const entry of entries) {
      repoCount[entry.repo] = (repoCount[entry.repo] || 0) + 1;
    }

    const mostReviewedRepos = Object.entries(repoCount)
      .map(([repo, count]) => ({ repo, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    return {
      totalReviews: entries.length,
      totalIssues,
      avgIssuesPerReview: Math.round(totalIssues / entries.length),
      avgDuration: Math.round(totalDuration / entries.length / 1000),
      mostReviewedRepos,
    };
  }

  /**
   * Clear all history
   */
  static async clear(): Promise<void> {
    await this.init();
    await fs.writeFile(HISTORY_FILE, JSON.stringify({ entries: [], lastUpdated: Date.now() }));
  }

  /**
   * Format entry for display
   */
  static formatEntry(entry: HistoryEntry): string {
    const date = new Date(entry.timestamp).toLocaleDateString();
    const time = new Date(entry.timestamp).toLocaleTimeString();
    return `PR #${entry.prNumber} - ${entry.prTitle} (${date} ${time})`;
  }
}
