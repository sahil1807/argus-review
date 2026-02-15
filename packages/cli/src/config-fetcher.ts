import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export interface RepoInfo {
  owner: string;
  repo: string;
}

export class ConfigFetcher {
  /**
   * Parse GitHub PR URL to extract owner and repo
   */
  static parseRepoFromPRUrl(prUrl: string): RepoInfo | null {
    // GitHub PR URL pattern: https://github.com/owner/repo/pull/123
    const match = prUrl.match(/github\.com\/([^/]+)\/([^/]+)\/pull\/\d+/);
    if (match) {
      return {
        owner: match[1],
        repo: match[2],
      };
    }
    return null;
  }

  /**
   * Fetch .codereview.json from GitHub repository
   * Returns null if file doesn't exist
   */
  static async fetchConfigFromGitHub(owner: string, repo: string): Promise<any | null> {
    try {
      // Use gh CLI to fetch file content from default branch
      const { stdout } = await execFileAsync('gh', ['api', `repos/${owner}/${repo}/contents/.codereview.json`], {
        maxBuffer: 5 * 1024 * 1024,
      });

      if (!stdout || stdout.trim() === '') {
        return null;
      }

      const response = JSON.parse(stdout);

      // Check if file exists and has content
      if (!response.content) {
        return null;
      }

      // Decode base64 content
      const content = Buffer.from(response.content, 'base64').toString('utf-8');

      // Parse the config JSON
      const config = JSON.parse(content);
      return config;
    } catch (error: any) {
      // File doesn't exist or other error
      if (error.message?.includes('Not Found') || error.message?.includes('404') || error.stderr?.includes('404')) {
        return null;
      }

      // Log the error but don't crash - just return null
      console.warn(`Could not fetch .codereview.json from ${owner}/${repo}:`, error.message);
      return null;
    }
  }

  /**
   * Fetch config for a PR
   * Combines repo-specific config with global defaults
   */
  static async fetchConfigForPR(prUrl: string, globalDefaults: any): Promise<any> {
    const repoInfo = this.parseRepoFromPRUrl(prUrl);

    if (!repoInfo) {
      console.warn('Could not parse repo from PR URL, using global defaults only');
      return globalDefaults;
    }

    const repoConfig = await this.fetchConfigFromGitHub(repoInfo.owner, repoInfo.repo);

    if (!repoConfig) {
      console.warn(`Using global defaults for ${repoInfo.owner}/${repoInfo.repo}`);
      return globalDefaults;
    }

    // Merge repo config with global defaults (repo config takes precedence)
    return this.mergeConfigs(globalDefaults, repoConfig);
  }

  /**
   * Merge two configs with precedence to override
   */
  private static mergeConfigs(defaults: any, override: any): any {
    return {
      ...defaults,
      ...override,
      rules: {
        always: override.rules?.always || defaults.rules?.always || [],
        contextual: {
          ...(defaults.rules?.contextual || {}),
          ...(override.rules?.contextual || {}),
        },
      },
      focusAreas: override.focusAreas || defaults.focusAreas,
      standardsSource: override.standardsSource || defaults.standardsSource,
    };
  }
}
