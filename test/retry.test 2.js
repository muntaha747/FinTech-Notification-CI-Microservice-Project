import { describe, expect, it, vi } from 'vitest';
import { withRetry } from '../src/services/retry.js';

const noSleep = () => Promise.resolve();

describe('withRetry', () => {
  it('retries until it succeeds', async () => {
    const fn = vi.fn().mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce('ok');
    const onRetry = vi.fn();
    const { result, attempts } = await withRetry(fn, { maxAttempts: 3, sleep: noSleep, onRetry });
    expect(result).toBe('ok');
    expect(attempts).toBe(2);
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('gives up after maxAttempts', async () => {
    const fn = vi.fn().mockRejectedValue(new Error('down'));
    await expect(withRetry(fn, { maxAttempts: 3, sleep: noSleep })).rejects.toMatchObject({ attempts: 3 });
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('stops at once on a non-retryable error', async () => {
    const fn = vi.fn().mockRejectedValue(Object.assign(new Error('bad request'), { retryable: false }));
    await expect(withRetry(fn, { maxAttempts: 5, sleep: noSleep })).rejects.toThrow('bad request');
    expect(fn).toHaveBeenCalledOnce();
  });

  it('uses the real timer by default', async () => {
    const fn = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce('ok');
    const { result } = await withRetry(fn, { maxAttempts: 2, baseDelayMs: 1 });
    expect(result).toBe('ok');
  });
});
