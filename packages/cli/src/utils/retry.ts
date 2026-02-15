import chalk from 'chalk';

/**
 * Retry configuration options
 */
export interface RetryOptions {
  maxRetries: number;
  initialDelay: number; // milliseconds
  maxDelay: number; // milliseconds
  backoffFactor: number; // exponential backoff multiplier
  retryableErrors?: string[]; // error messages that should trigger retry
}

/**
 * Default retry configuration
 */
const DEFAULT_RETRY_OPTIONS: RetryOptions = {
  maxRetries: 3,
  initialDelay: 1000, // 1 second
  maxDelay: 10000, // 10 seconds
  backoffFactor: 2, // double delay each time
  retryableErrors: [
    'ECONNREFUSED',
    'ETIMEDOUT',
    'ENOTFOUND',
    'ECONNRESET',
    'network',
    'timeout',
    'rate limit',
    'too many requests',
    '503',
    '502',
    '504',
  ],
};

/**
 * Sleep for specified milliseconds
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Check if an error is retryable
 */
function isRetryableError(error: Error, retryableErrors: string[]): boolean {
  const errorMessage = error.message.toLowerCase();
  const errorCode = String((error as any).code || '').toLowerCase();

  return retryableErrors.some((pattern) => {
    const p = pattern.toLowerCase();
    return errorMessage.includes(p) || errorCode.includes(p);
  });
}

/**
 * Execute an async operation with exponential backoff retry
 *
 * @example
 * const data = await withRetry(
 *   () => fetchFromAPI(),
 *   { maxRetries: 3 }
 * );
 */
export async function withRetry<T>(
  operation: () => Promise<T>,
  options: Partial<RetryOptions> = {}
): Promise<T> {
  const config = { ...DEFAULT_RETRY_OPTIONS, ...options };
  let lastError: Error | null = null;
  let delay = config.initialDelay;

  for (let attempt = 1; attempt <= config.maxRetries + 1; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error as Error;

      // If this was the last attempt, throw the error
      if (attempt > config.maxRetries) {
        throw lastError;
      }

      // Check if error is retryable
      if (!isRetryableError(lastError, config.retryableErrors || [])) {
        // Non-retryable error - throw immediately
        throw lastError;
      }

      // Calculate next delay with exponential backoff
      const nextDelay = Math.min(delay, config.maxDelay);

      console.log(
        chalk.yellow(
          `\n  ⚠️  ${lastError.message}\n` +
            `  Retrying in ${nextDelay / 1000}s... (Attempt ${attempt}/${config.maxRetries})\n`
        )
      );

      await sleep(nextDelay);

      // Exponential backoff
      delay = Math.min(delay * config.backoffFactor, config.maxDelay);
    }
  }

  // This should never be reached, but TypeScript requires it
  throw lastError || new Error('Retry failed for unknown reason');
}

/**
 * Execute an async operation with retry and a spinner
 *
 * @example
 * import ora from 'ora';
 * const spinner = ora('Fetching data...').start();
 * const data = await withRetryAndSpinner(
 *   () => fetchFromAPI(),
 *   spinner,
 *   'Fetching data'
 * );
 */
export async function withRetryAndSpinner<T>(
  operation: () => Promise<T>,
  spinner: any, // ora.Ora type
  operationName: string,
  options: Partial<RetryOptions> = {}
): Promise<T> {
  const config = { ...DEFAULT_RETRY_OPTIONS, ...options };
  let lastError: Error | null = null;
  let delay = config.initialDelay;

  for (let attempt = 1; attempt <= config.maxRetries + 1; attempt++) {
    try {
      if (attempt > 1) {
        spinner.start(`${operationName}... (retry ${attempt - 1})`);
      }
      return await operation();
    } catch (error) {
      lastError = error as Error;

      // If this was the last attempt, fail the spinner and throw
      if (attempt > config.maxRetries) {
        spinner.fail(chalk.red(`${operationName} failed`));
        throw lastError;
      }

      // Check if error is retryable
      if (!isRetryableError(lastError, config.retryableErrors || [])) {
        spinner.fail(chalk.red(`${operationName} failed`));
        throw lastError;
      }

      // Calculate next delay
      const nextDelay = Math.min(delay, config.maxDelay);

      spinner.warn(
        chalk.yellow(
          `${operationName} failed: ${lastError.message}\n` +
            `  Retrying in ${nextDelay / 1000}s... (${attempt}/${config.maxRetries})`
        )
      );

      await sleep(nextDelay);

      // Exponential backoff
      delay = Math.min(delay * config.backoffFactor, config.maxDelay);
    }
  }

  // This should never be reached
  throw lastError || new Error('Retry failed for unknown reason');
}

/**
 * Create a retryable version of a function
 *
 * @example
 * const fetchWithRetry = retryable(
 *   fetchFromAPI,
 *   { maxRetries: 5 }
 * );
 * const data = await fetchWithRetry();
 */
export function retryable<T extends (...args: any[]) => Promise<any>>(
  fn: T,
  options: Partial<RetryOptions> = {}
): T {
  return ((...args: any[]) => {
    return withRetry(() => fn(...args), options);
  }) as T;
}
