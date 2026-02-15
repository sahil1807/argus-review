import chalk from 'chalk';

/**
 * Base error class for all Argus errors
 */
export class ArgusError extends Error {
  constructor(
    message: string,
    public code: string,
    public recoverable: boolean = false,
    public userMessage?: string,
    public solution?: string
  ) {
    super(message);
    this.name = 'ArgusError';
    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * GitHub-related errors (API, CLI, authentication)
 */
export class GitHubError extends ArgusError {
  constructor(message: string, solution?: string) {
    super(
      message,
      'ERR_GITHUB',
      true, // Usually recoverable with retry
      `GitHub error: ${message}`,
      solution
    );
    this.name = 'GitHubError';
  }

  static notAuthenticated(): GitHubError {
    return new GitHubError(
      'GitHub CLI not authenticated',
      'Run: gh auth login'
    );
  }

  static cliNotFound(): GitHubError {
    return new GitHubError(
      'GitHub CLI (gh) not found',
      'Install from: https://cli.github.com/\n' +
      '  macOS:   brew install gh\n' +
      '  Ubuntu:  sudo apt install gh\n' +
      '  Windows: winget install GitHub.cli'
    );
  }

  static prNotFound(prRef: string): GitHubError {
    return new GitHubError(
      `PR not found: ${prRef}`,
      'Check that the PR number is correct and you have access to the repository'
    );
  }

  static rateLimited(): GitHubError {
    return new GitHubError(
      'GitHub API rate limit exceeded',
      'Wait a few minutes and try again, or authenticate with: gh auth login'
    );
  }
}

/**
 * AI invocation errors (Claude, Codex)
 */
export class AIError extends ArgusError {
  constructor(message: string, solution?: string) {
    super(
      message,
      'ERR_AI',
      true, // May be recoverable
      `AI error: ${message}`,
      solution
    );
    this.name = 'AIError';
  }

  static toolNotFound(tool: string): AIError {
    const solutions: Record<string, string> = {
      claude: 'Install Claude Code from: https://claude.com/claude-code',
      codex: 'Install Codex or check your PATH configuration',
    };

    return new AIError(
      `AI tool '${tool}' not found`,
      solutions[tool] || 'Install the required AI tool'
    );
  }

  static timeout(duration: number): AIError {
    return new AIError(
      `AI request timed out after ${duration / 1000}s`,
      'Try again or use a faster model (Haiku instead of Opus)'
    );
  }

  static invalidResponse(): AIError {
    return new AIError(
      'AI returned invalid response format',
      'The AI response could not be parsed. This may be a temporary issue - please try again.'
    );
  }
}

/**
 * Cache-related errors
 */
export class CacheError extends ArgusError {
  constructor(message: string) {
    super(
      message,
      'ERR_CACHE',
      true, // Always recoverable - cache is optional
      `Cache error: ${message}`
    );
    this.name = 'CacheError';
  }
}

/**
 * Configuration errors
 */
export class ConfigError extends ArgusError {
  constructor(message: string, solution?: string) {
    super(
      message,
      'ERR_CONFIG',
      false, // Usually not recoverable without user action
      `Configuration error: ${message}`,
      solution
    );
    this.name = 'ConfigError';
  }

  static invalidRulesFile(path: string, details: string): ConfigError {
    return new ConfigError(
      `Invalid .argusrules file at ${path}: ${details}`,
      'Check the file syntax and ensure it follows the correct format'
    );
  }

  static invalidDefaults(details: string): ConfigError {
    return new ConfigError(
      `Invalid saved defaults: ${details}`,
      'Clear saved defaults with: argus defaults clear'
    );
  }
}

/**
 * Validation errors (user input)
 */
export class ValidationError extends ArgusError {
  constructor(message: string, solution?: string) {
    super(
      message,
      'ERR_VALIDATION',
      false,
      `Invalid input: ${message}`,
      solution
    );
    this.name = 'ValidationError';
  }

  static invalidPRUrl(input: string): ValidationError {
    return new ValidationError(
      `Invalid PR reference: ${input}`,
      'Supported formats:\n' +
      '  - https://github.com/org/repo/pull/123\n' +
      '  - org/repo#123\n' +
      '  - #123 (when in git repo)\n' +
      '  - 123 (when in git repo)'
    );
  }
}

/**
 * File system errors
 */
export class FileSystemError extends ArgusError {
  constructor(message: string, solution?: string) {
    super(
      message,
      'ERR_FILESYSTEM',
      false,
      `File system error: ${message}`,
      solution
    );
    this.name = 'FileSystemError';
  }

  static notInGitRepo(): FileSystemError {
    return new FileSystemError(
      'Not in a git repository',
      'Navigate to a git repository or use the full PR URL format'
    );
  }

  static permissionDenied(path: string): FileSystemError {
    return new FileSystemError(
      `Permission denied: ${path}`,
      'Check file permissions and try again'
    );
  }
}

/**
 * Network errors
 */
export class NetworkError extends ArgusError {
  constructor(message: string, solution?: string) {
    super(
      message,
      'ERR_NETWORK',
      true, // Recoverable with retry
      `Network error: ${message}`,
      solution
    );
    this.name = 'NetworkError';
  }

  static timeout(): NetworkError {
    return new NetworkError(
      'Network request timed out',
      'Check your internet connection and try again'
    );
  }

  static connectionFailed(): NetworkError {
    return new NetworkError(
      'Connection failed',
      'Check your internet connection and firewall settings'
    );
  }
}
