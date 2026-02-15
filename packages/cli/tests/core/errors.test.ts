import {
  ArgusError,
  GitHubError,
  AIError,
  ValidationError,
  FileSystemError,
  NetworkError,
  ConfigError,
  CacheError,
} from '../../src/core/errors';

describe('Error Classes', () => {
  describe('ArgusError', () => {
    it('should create error with all properties', () => {
      const error = new ArgusError(
        'Test error',
        'ERR_TEST',
        true,
        'User message',
        'Solution text'
      );

      expect(error.message).toBe('Test error');
      expect(error.code).toBe('ERR_TEST');
      expect(error.recoverable).toBe(true);
      expect(error.userMessage).toBe('User message');
      expect(error.solution).toBe('Solution text');
      expect(error.name).toBe('ArgusError');
    });

    it('should default recoverable to false', () => {
      const error = new ArgusError('Test', 'ERR_TEST');

      expect(error.recoverable).toBe(false);
    });
  });

  describe('GitHubError', () => {
    describe('cliNotFound', () => {
      it('should create error with installation instructions', () => {
        const error = GitHubError.cliNotFound();

        expect(error.message).toContain('GitHub CLI');
        expect(error.solution).toContain('brew install gh');
        expect(error.solution).toContain('sudo apt install gh');
        expect(error.solution).toContain('winget install GitHub.cli');
        expect(error.code).toBe('ERR_GITHUB');
      });
    });

    describe('notAuthenticated', () => {
      it('should create error with auth instructions', () => {
        const error = GitHubError.notAuthenticated();

        expect(error.message).toContain('not authenticated');
        expect(error.solution).toContain('gh auth login');
      });
    });

    describe('prNotFound', () => {
      it('should create error with PR reference', () => {
        const error = GitHubError.prNotFound('org/repo#123');

        expect(error.message).toContain('org/repo#123');
        expect(error.solution).toContain('correct');
        expect(error.solution).toContain('access');
      });
    });

    describe('rateLimited', () => {
      it('should create error with rate limit explanation', () => {
        const error = GitHubError.rateLimited();

        expect(error.message).toContain('rate limit');
        expect(error.solution).toContain('Wait');
        expect(error.solution).toContain('authenticate');
      });
    });
  });

  describe('AIError', () => {
    describe('toolNotFound', () => {
      it('should create error for Claude', () => {
        const error = AIError.toolNotFound('claude');

        expect(error.message).toContain('claude');
        expect(error.solution).toContain('https://claude.com/claude-code');
      });

      it('should create error for Codex', () => {
        const error = AIError.toolNotFound('codex');

        expect(error.message).toContain('codex');
        expect(error.solution).toContain('PATH');
      });
    });

    describe('timeout', () => {
      it('should create error with duration', () => {
        const error = AIError.timeout(60000);

        expect(error.message).toContain('60s');
        expect(error.solution).toContain('Haiku');
      });
    });

    describe('invalidResponse', () => {
      it('should create error with parsing explanation', () => {
        const error = AIError.invalidResponse();

        expect(error.message).toContain('invalid response');
        expect(error.solution).toContain('try again');
      });
    });
  });

  describe('ValidationError', () => {
    describe('invalidPRUrl', () => {
      it('should create error with supported formats', () => {
        const error = ValidationError.invalidPRUrl('invalid-input');

        expect(error.message).toContain('invalid-input');
        expect(error.solution).toContain('https://github.com/org/repo/pull/123');
        expect(error.solution).toContain('org/repo#123');
        expect(error.solution).toContain('#123');
        expect(error.recoverable).toBe(false);
      });
    });
  });

  describe('FileSystemError', () => {
    describe('notInGitRepo', () => {
      it('should create error with git repo explanation', () => {
        const error = FileSystemError.notInGitRepo();

        expect(error.message).toContain('git repository');
        expect(error.solution).toContain('Navigate');
        expect(error.solution).toContain('full PR URL');
      });
    });

    describe('permissionDenied', () => {
      it('should create error with file path', () => {
        const error = FileSystemError.permissionDenied('/path/to/file');

        expect(error.message).toContain('/path/to/file');
        expect(error.solution).toContain('permission');
      });
    });
  });

  describe('NetworkError', () => {
    describe('timeout', () => {
      it('should create error with network timeout message', () => {
        const error = NetworkError.timeout();

        expect(error.message).toContain('timed out');
        expect(error.solution).toContain('internet connection');
        expect(error.recoverable).toBe(true);
      });
    });

    describe('connectionFailed', () => {
      it('should create error with connection message', () => {
        const error = NetworkError.connectionFailed();

        expect(error.message).toContain('Connection failed');
        expect(error.solution).toContain('firewall');
        expect(error.recoverable).toBe(true);
      });
    });
  });

  describe('ConfigError', () => {
    describe('invalidRulesFile', () => {
      it('should create error with file path and details', () => {
        const error = ConfigError.invalidRulesFile('.argusrules', 'Invalid JSON');

        expect(error.message).toContain('.argusrules');
        expect(error.message).toContain('Invalid JSON');
        expect(error.solution).toContain('syntax');
      });
    });

    describe('invalidDefaults', () => {
      it('should create error with clear command', () => {
        const error = ConfigError.invalidDefaults('missing focusAreas');

        expect(error.message).toContain('missing focusAreas');
        expect(error.solution).toContain('argus defaults clear');
      });
    });
  });

  describe('CacheError', () => {
    it('should always be recoverable', () => {
      const error = new CacheError('Cache write failed');

      expect(error.recoverable).toBe(true);
      expect(error.code).toBe('ERR_CACHE');
    });
  });
});
