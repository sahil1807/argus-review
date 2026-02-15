import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';
import * as crypto from 'crypto';
import { ReviewResult } from '../types';

const CACHE_DIR = path.join(os.homedir(), '.argus', 'cache');
const CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours

export interface CachedReview {
  prUrl: string;
  prNumber: number;
  result: ReviewResult;
  timestamp: number;
  hash: string;
}

export class ReviewCache {
  /**
   * Initialize cache directory
   */
  static async init(): Promise<void> {
    await fs.mkdir(CACHE_DIR, { recursive: true });
  }

  /**
   * Generate cache key from PR URL and diff hash
   */
  static generateKey(prUrl: string, diffHash?: string): string {
    const input = `${prUrl}:${diffHash || 'no-diff'}`;
    return crypto.createHash('md5').update(input).digest('hex');
  }

  /**
   * Get cached review if exists and not expired
   */
  static async get(prUrl: string, diffHash?: string): Promise<ReviewResult | null> {
    try {
      await this.init();
      const key = this.generateKey(prUrl, diffHash);
      const cachePath = path.join(CACHE_DIR, `${key}.json`);

      const data = await fs.readFile(cachePath, 'utf-8');
      const cached: CachedReview = JSON.parse(data);

      // Check if expired
      if (Date.now() - cached.timestamp > CACHE_TTL) {
        await fs.unlink(cachePath);
        return null;
      }

      // Check if diff changed (if diffHash provided)
      if (diffHash && cached.hash !== diffHash) {
        return null;
      }

      return cached.result;
    } catch {
      return null;
    }
  }

  /**
   * Save review to cache
   */
  static async set(prUrl: string, prNumber: number, result: ReviewResult, diffHash?: string): Promise<void> {
    try {
      await this.init();
      const key = this.generateKey(prUrl, diffHash);
      const cachePath = path.join(CACHE_DIR, `${key}.json`);

      const cached: CachedReview = {
        prUrl,
        prNumber,
        result,
        timestamp: Date.now(),
        hash: diffHash || '',
      };

      await fs.writeFile(cachePath, JSON.stringify(cached, null, 2));
    } catch {
      // Silently fail - cache is optional
    }
  }

  /**
   * Clear all cached reviews
   */
  static async clear(): Promise<number> {
    try {
      await this.init();
      const files = await fs.readdir(CACHE_DIR);
      let count = 0;

      for (const file of files) {
        if (file.endsWith('.json')) {
          await fs.unlink(path.join(CACHE_DIR, file));
          count++;
        }
      }

      return count;
    } catch {
      return 0;
    }
  }

  /**
   * Clear expired entries
   */
  static async clearExpired(): Promise<number> {
    try {
      await this.init();
      const files = await fs.readdir(CACHE_DIR);
      let count = 0;

      for (const file of files) {
        if (file.endsWith('.json')) {
          const cachePath = path.join(CACHE_DIR, file);
          const data = await fs.readFile(cachePath, 'utf-8');
          const cached: CachedReview = JSON.parse(data);

          if (Date.now() - cached.timestamp > CACHE_TTL) {
            await fs.unlink(cachePath);
            count++;
          }
        }
      }

      return count;
    } catch {
      return 0;
    }
  }

  /**
   * Find any cached review for a PR URL (ignoring diff hash)
   * Returns the most recent cache entry for this PR
   */
  static async findForPR(prUrl: string): Promise<{ cached: CachedReview; age: string } | null> {
    try {
      await this.init();
      const files = await fs.readdir(CACHE_DIR);
      let latestCache: CachedReview | null = null;

      for (const file of files) {
        if (file.endsWith('.json')) {
          const cachePath = path.join(CACHE_DIR, file);
          const data = await fs.readFile(cachePath, 'utf-8');
          const cached: CachedReview = JSON.parse(data);

          // Check if this is for the same PR
          if (cached.prUrl === prUrl || cached.prUrl.includes(prUrl) || prUrl.includes(cached.prUrl)) {
            // Check if expired
            if (Date.now() - cached.timestamp <= CACHE_TTL) {
              if (!latestCache || cached.timestamp > latestCache.timestamp) {
                latestCache = cached;
              }
            }
          }
        }
      }

      if (!latestCache) return null;

      // Calculate age
      const ageMs = Date.now() - latestCache.timestamp;
      const ageMinutes = Math.floor(ageMs / 60000);
      const ageHours = Math.floor(ageMinutes / 60);
      const age = ageHours > 0
        ? `${ageHours} hour${ageHours > 1 ? 's' : ''} ago`
        : `${ageMinutes} minute${ageMinutes > 1 ? 's' : ''} ago`;

      return { cached: latestCache, age };
    } catch {
      return null;
    }
  }

  /**
   * Get cache stats
   */
  static async getStats(): Promise<{ count: number; size: number; oldest: Date | null }> {
    try {
      await this.init();
      const files = await fs.readdir(CACHE_DIR);
      let count = 0;
      let size = 0;
      let oldest: number | null = null;

      for (const file of files) {
        if (file.endsWith('.json')) {
          const cachePath = path.join(CACHE_DIR, file);
          const stat = await fs.stat(cachePath);
          const data = await fs.readFile(cachePath, 'utf-8');
          const cached: CachedReview = JSON.parse(data);

          count++;
          size += stat.size;
          if (!oldest || cached.timestamp < oldest) {
            oldest = cached.timestamp;
          }
        }
      }

      return {
        count,
        size,
        oldest: oldest ? new Date(oldest) : null,
      };
    } catch {
      return { count: 0, size: 0, oldest: null };
    }
  }
}
