// Core logic: decide which channels to use, render the message, send it with retries,
// and record the result. Safe to call twice with the same idempotency key.
import { randomUUID } from 'node:crypto';
import { CRITICAL_TYPES, renderTemplate } from '../domain/templates.js';
import { Channel } from '../channels/index.js';
import { withRetry } from './retry.js';

export const Status = Object.freeze({
  SENT: 'SENT',
  PARTIALLY_SENT: 'PARTIALLY_SENT',
  FAILED: 'FAILED',
  SKIPPED: 'SKIPPED',
});

export const DEFAULT_PREFERENCES = Object.freeze({
  channels: { EMAIL: true, SMS: true, PUSH: true },
});

export function createNotificationService({ store, channels, metrics, logger, config }) {
  // Keys currently being sent. Without this, two requests with the same
  // idempotency key arriving at the same moment would both pass the
  // "already sent?" check and the customer would get the alert twice.
  const inFlight = new Map();

  return {
    async send(request) {
      const key = request.idempotencyKey;
      if (key && inFlight.has(key)) {
        const first = await inFlight.get(key);
        metrics?.duplicates.inc();
        return { notification: first.notification, duplicate: true };
      }
      const promise = sendOnce(request);
      if (key) {
        inFlight.set(key, promise);
        promise.finally(() => inFlight.delete(key)).catch(() => {});
      }
      return promise;
    },

    getById(id) {
      return store.getNotification(id);
    },

    listByUser(userId, limit) {
      return store.listByUser(userId, limit);
    },
  };

  async function sendOnce(request) {
    // 1. Same idempotency key again -> return the first result, send nothing new.
    if (request.idempotencyKey) {
      const existing = await store.findByIdempotencyKey(request.idempotencyKey);
      if (existing) {
        metrics?.duplicates.inc();
        return { notification: existing, duplicate: true };
      }
    }

    // 2. Build the message text (throws if the event data is incomplete).
    const message = renderTemplate(request.type, request.data);

    // 3. Pick channels: requested ones that have an address and the customer allows.
    const prefs = (await store.getPreferences(request.userId)) ?? DEFAULT_PREFERENCES;
    const critical = CRITICAL_TYPES.has(request.type);
    const wanted = request.channels ?? Object.values(Channel);
    const targets = wanted.filter(
      (channel) => request.recipient[addressField(channel)] && (critical || prefs.channels[channel] !== false),
    );

    // 4. Send on each channel; one channel failing does not stop the others.
    const deliveries = await Promise.all(
      targets.map((channel) => deliver(channel, request, message)),
    );

    const notification = {
      id: randomUUID(),
      idempotencyKey: request.idempotencyKey ?? null,
      userId: request.userId,
      type: request.type,
      status: overallStatus(deliveries),
      subject: message.subject,
      deliveries,
      createdAt: new Date().toISOString(),
    };
    await store.saveNotification(notification);
    metrics?.notifications.inc({ type: notification.type, status: notification.status });
    logger.info(
      { notificationId: notification.id, type: notification.type, status: notification.status },
      'notification processed',
    );
    return { notification, duplicate: false };
  }

  async function deliver(channel, request, message) {
    const to = request.recipient[addressField(channel)];
    const stopTimer = metrics?.sendDuration.startTimer({ channel });
    try {
      const { result, attempts } = await withRetry(() => channels[channel].send({ to, ...message }), {
        maxAttempts: config.SEND_MAX_ATTEMPTS,
        baseDelayMs: config.SEND_RETRY_BASE_MS,
        onRetry: (error, attempt) =>
          logger.warn({ channel, attempt, err: error.message }, 'send failed, retrying'),
      });
      metrics?.deliveries.inc({ channel, outcome: 'success' });
      return { channel, status: Status.SENT, attempts, providerMessageId: result.providerMessageId };
    } catch (error) {
      metrics?.deliveries.inc({ channel, outcome: 'failure' });
      logger.error({ channel, err: error.message }, 'send failed after all retries');
      return { channel, status: Status.FAILED, attempts: error.attempts, error: error.message };
    } finally {
      stopTimer?.();
    }
  }
}

function addressField(channel) {
  return { EMAIL: 'email', SMS: 'phone', PUSH: 'deviceToken' }[channel];
}

function overallStatus(deliveries) {
  if (deliveries.length === 0) return Status.SKIPPED;
  const sent = deliveries.filter((d) => d.status === Status.SENT).length;
  if (sent === deliveries.length) return Status.SENT;
  return sent === 0 ? Status.FAILED : Status.PARTIALLY_SENT;
}
