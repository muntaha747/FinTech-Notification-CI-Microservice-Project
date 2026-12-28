// Retries a failing call with exponential backoff and jitter: wait 200ms, ~400ms, ~800ms...
// Errors marked retryable = false (for example a 400 from the provider) stop at once.

export async function withRetry(fn, { maxAttempts = 3, baseDelayMs = 200, onRetry, sleep = defaultSleep } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return { result: await fn(attempt), attempts: attempt };
    } catch (error) {
      if (error.retryable === false || attempt >= maxAttempts) {
        error.attempts = attempt;
        throw error;
      }
      const delay = baseDelayMs * 2 ** (attempt - 1) * (0.5 + Math.random() / 2);
      onRetry?.(error, attempt, delay);
      await sleep(delay);
    }
  }
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
