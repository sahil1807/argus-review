import { exec } from 'child_process';
import { promisify } from 'util';
import { writeFile, unlink, readFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { withRetry } from './utils/retry';

const execAsync = promisify(exec);

export type AITool = 'claude' | 'codex';
export type ClaudeModel = 'claude-opus-4.5' | 'claude-sonnet-4.5' | 'claude-haiku-3.5';

export interface AIInvokerConfig {
  tool: AITool;
  model?: ClaudeModel; // Optional: specific Claude model to use
  timeout?: number;
}

/**
 * Map internal model names to Claude CLI model aliases
 */
function getClaudeModelAlias(model: ClaudeModel): string {
  const mapping: Record<ClaudeModel, string> = {
    'claude-opus-4.5': 'opus',
    'claude-sonnet-4.5': 'sonnet',
    'claude-haiku-3.5': 'haiku',
  };
  return mapping[model];
}

/**
 * Get appropriate timeout based on model (Opus needs more time for large reviews)
 */
function getModelTimeout(model?: ClaudeModel): number {
  if (model === 'claude-opus-4.5') return 900000; // 15 minutes
  if (model === 'claude-sonnet-4.5') return 600000; // 10 minutes
  return 300000; // 5 minutes default (haiku / codex)
}

/**
 * Limits for Claude CLI when piping prompts
 * Conservative limits to prevent excessive token usage and ensure reliable reviews
 */
const CLI_PROMPT_LIMITS = {
  maxPromptSizeBytes: 500 * 1024, // 500KB
  maxPromptLines: 15000,
  maxFilesChanged: 40,
  maxLinesChanged: 8000,
};

/**
 * Check if a prompt is too large for the Claude CLI
 */
export function isPromptTooLarge(prompt: string): boolean {
  const sizeBytes = Buffer.byteLength(prompt, 'utf-8');
  const lineCount = prompt.split('\n').length;

  return (
    sizeBytes > CLI_PROMPT_LIMITS.maxPromptSizeBytes ||
    lineCount > CLI_PROMPT_LIMITS.maxPromptLines
  );
}

export class AIInvoker {
  private config: AIInvokerConfig;

  constructor(config: AIInvokerConfig) {
    this.config = {
      ...config,
      timeout: config.timeout || getModelTimeout(config.model),
    };
  }

  /**
   * Invoke AI tool with prompt and expect JSON response
   */
  async invoke(prompt: string): Promise<string> {
    const tool = this.config.tool;

    // Check if prompt is too large for CLI piping
    if (tool === 'claude' && isPromptTooLarge(prompt)) {
      const sizeKB = Math.round(Buffer.byteLength(prompt, 'utf-8') / 1024);
      const lineCount = prompt.split('\n').length;
      throw new Error(
        `Prompt is too large for Claude CLI (${sizeKB}KB, ${lineCount} lines).\n` +
          `The Claude CLI has input limits when piping prompts.\n` +
          `\n` +
          `Suggestions:\n` +
          `  1. Review a smaller PR (< ${CLI_PROMPT_LIMITS.maxFilesChanged} files, < ${CLI_PROMPT_LIMITS.maxLinesChanged} lines changed)\n` +
          `  2. Split this PR into smaller, focused PRs\n` +
          `  3. Use the Anthropic API directly instead of the CLI (requires API key)`
      );
    }

    // Write prompt to temporary file
    const tmpFile = join(tmpdir(), `pr-review-${Date.now()}.md`);
    await writeFile(tmpFile, prompt, 'utf-8');
    const codexLastMessageFile = join(tmpdir(), `pr-review-codex-last-${Date.now()}.txt`);

    let success = false;
    try {
      let command: string;

      if (tool === 'claude') {
        // Claude Code CLI - use --print for non-interactive output and pipe prompt
        // --permission-mode dontAsk to avoid permission prompts
        const modelFlag = this.config.model ? `--model ${getClaudeModelAlias(this.config.model)}` : '';
        command = `cat "${tmpFile}" | claude --print --permission-mode dontAsk ${modelFlag}`.trim();
      } else if (tool === 'codex') {
        const codexModel = process.env.ARGUS_CODEX_MODEL?.trim() || 'gpt-5-codex';
        // Codex non-interactive mode.
        // --output-last-message writes the final assistant response to a file so we can
        // ignore startup/status logs and reliably parse JSON output.
        command =
          `cat "${tmpFile}" | codex exec ` +
          `--skip-git-repo-check ` +
          `--color never ` +
          `-m "${codexModel}" ` +
          `--output-last-message "${codexLastMessageFile}" -`;
      } else {
        throw new Error(`Unknown AI tool: ${tool}`);
      }

      // Execute with retry logic for transient failures
      // Output validation is inside the retry so empty responses are retried
      try {
        const output = await withRetry(
          async () => {
            const { stdout, stderr } = await execAsync(command, {
              maxBuffer: 10 * 1024 * 1024, // 10MB buffer
              timeout: this.config.timeout,
            });

            if (tool === 'codex') {
              const lastMessage = await readFile(codexLastMessageFile, 'utf-8').catch(() => '');
              if (lastMessage.trim()) {
                return lastMessage;
              }
              const combined = `${stderr || ''}\n${stdout || ''}`.trim();
              const outputPreview = combined ? combined.slice(0, 2000) : 'No output received';
              throw new Error(`Codex did not produce a final response.\nCLI output:\n${outputPreview}`);
            }

            // Claude CLI may output to both stdout and stderr, but stdout is the actual response.
            if (!stdout || !stdout.trim()) {
              throw new Error(`Empty response from CLI${stderr ? `: ${stderr}` : ' (no output received)'}`);
            }

            return stdout;
          },
          {
            maxRetries: 2, // AI calls are expensive, limit retries
            initialDelay: 2000, // 2 seconds
            maxDelay: 5000, // 5 seconds
            retryableErrors: ['empty response from cli'],
          }
        );

        success = true;
        return output;
      } catch (error: any) {
        // Provide more detailed error information
        const errorMsg = error.message || String(error);
        const errorCode = error.code || 'unknown';
        const errorSignal = error.signal || '';
        const stderr = error.stderr || '';
        const stdout = error.stdout || '';

        // Detect timeout kills (process killed by SIGTERM with no output)
        const timeoutMs = this.config.timeout || 300000;
        const isTimeout = errorSignal === 'SIGTERM' || (error.killed && !stderr && !stdout);
        const timeoutHint = isTimeout
          ? `\n\nThis looks like a timeout (limit: ${Math.round(timeoutMs / 60000)} min). ` +
            `The AI model may need more time for large reviews.\n` +
            `Try: use a faster model (Sonnet/Haiku) or split the PR into smaller pieces.`
          : '';

        const codexHint =
          tool === 'codex'
            ? `\nTroubleshooting Codex:\n` +
              `  1. Verify auth: codex login\n` +
              `  2. Verify model access (default used by Argus: ${process.env.ARGUS_CODEX_MODEL?.trim() || 'gpt-5-codex'})\n` +
              `  3. Override model for Argus: export ARGUS_CODEX_MODEL=gpt-5-codex-mini\n` +
              `  4. Run manually: cat "${tmpFile}" | codex exec --skip-git-repo-check -`
            : '';
        throw new Error(
          `Failed to invoke ${tool} CLI: ${errorMsg}\nError code: ${errorCode}${errorSignal ? `\nSignal: ${errorSignal}` : ''}\nStderr: ${stderr}\nStdout: ${stdout}\nCommand: ${command}\nPrompt file (preserved for inspection): ${tmpFile}${timeoutHint}${codexHint}`
        );
      }
    } finally {
      // Clean up temp file only on success
      if (success) {
        await unlink(tmpFile).catch(() => {
          /* ignore */
        });
        await unlink(codexLastMessageFile).catch(() => {
          /* ignore */
        });
      }
    }
  }

  /**
   * Check if the AI tool is available
   */
  static async checkAvailability(tool: AITool): Promise<boolean> {
    try {
      const command = tool === 'claude' ? 'claude --version' : 'codex --version';
      await execAsync(command);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Detect which AI tools are available
   */
  static async detectAvailableTools(): Promise<AITool[]> {
    const tools: AITool[] = [];

    if (await this.checkAvailability('claude')) {
      tools.push('claude');
    }

    if (await this.checkAvailability('codex')) {
      tools.push('codex');
    }

    return tools;
  }
}
