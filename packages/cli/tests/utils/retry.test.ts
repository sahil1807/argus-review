import { withRetry, retryable } from '../../src/utils/retry';

describe('Retry Utility', () => {
  describe('withRetry', () => {
    it('should return result on first successful attempt', async () => {
      const operation = jest.fn().mockResolvedValue('success');
      const result = await withRetry(operation);

      expect(result).toBe('success');
      expect(operation).toHaveBeenCalledTimes(1);
    });

    it('should retry on failure and eventually succeed', async () => {
      const operation = jest.fn()
        .mockRejectedValueOnce(new Error('ETIMEDOUT'))
        .mockRejectedValueOnce(new Error('ETIMEDOUT'))
        .mockResolvedValueOnce('success');

      const result = await withRetry(operation, { maxRetries: 3, initialDelay: 10 });

      expect(result).toBe('success');
      expect(operation).toHaveBeenCalledTimes(3);
    });

    it('should throw error after max retries exceeded', async () => {
      const operation = jest.fn().mockRejectedValue(new Error('ETIMEDOUT'));

      await expect(
        withRetry(operation, { maxRetries: 2, initialDelay: 10 })
      ).rejects.toThrow('ETIMEDOUT');

      expect(operation).toHaveBeenCalledTimes(3); // initial + 2 retries
    });

    it('should not retry non-retryable errors', async () => {
      const operation = jest.fn().mockRejectedValue(new Error('Invalid input'));

      await expect(
        withRetry(operation, { maxRetries: 3, initialDelay: 10 })
      ).rejects.toThrow('Invalid input');

      expect(operation).toHaveBeenCalledTimes(1); // Only initial attempt
    });

    it('should retry on network errors', async () => {
      const errors = [
        new Error('ECONNREFUSED'),
        new Error('ENOTFOUND'),
        new Error('ECONNRESET'),
      ];

      for (const error of errors) {
        const operation = jest.fn()
          .mockRejectedValueOnce(error)
          .mockResolvedValueOnce('success');

        const result = await withRetry(operation, { maxRetries: 2, initialDelay: 10 });
        expect(result).toBe('success');
      }
    });

    it('should retry on rate limit errors', async () => {
      const operation = jest.fn()
        .mockRejectedValueOnce(new Error('rate limit exceeded'))
        .mockResolvedValueOnce('success');

      const result = await withRetry(operation, { maxRetries: 2, initialDelay: 10 });
      expect(result).toBe('success');
    });
  });

  describe('retryable', () => {
    it('should create a retryable version of a function', async () => {
      const originalFn = jest.fn()
        .mockRejectedValueOnce(new Error('ETIMEDOUT'))
        .mockResolvedValueOnce('success');

      const retryableFn = retryable(originalFn, { maxRetries: 2, initialDelay: 10 });
      const result = await retryableFn();

      expect(result).toBe('success');
      expect(originalFn).toHaveBeenCalledTimes(2);
    });

    it('should pass arguments correctly', async () => {
      const originalFn = jest.fn((a: number, b: string) => Promise.resolve(`${a}-${b}`));
      const retryableFn = retryable(originalFn);

      const result = await retryableFn(42, 'test');

      expect(result).toBe('42-test');
      expect(originalFn).toHaveBeenCalledWith(42, 'test');
    });
  });
});
