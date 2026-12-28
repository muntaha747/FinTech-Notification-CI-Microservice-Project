// Shared sender for HTTP-based providers (SMS gateway, push gateway).
// Without a URL configured, the message is logged and treated as sent (local development).
import { randomUUID } from 'node:crypto';

export function createHttpChannel({ name, url, token, logger, timeoutMs = 5000, buildPayload }) {
  return {
    name,
    async send(message) {
      if (!url) {
        logger.info({ channel: name }, `${name} provider not configured, message logged only`);
        return { providerMessageId: `local-${randomUUID()}` };
      }

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(buildPayload(message)),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!response.ok) {
        const error = new Error(`${name} provider responded ${response.status}`);
        // 4xx (except 429) means our request is wrong, so retrying will not help.
        error.retryable = response.status >= 500 || response.status === 429;
        throw error;
      }

      const result = await response.json().catch(() => ({}));
      return { providerMessageId: result.id ?? result.messageId ?? `${name.toLowerCase()}-${randomUUID()}` };
    },
  };
}
