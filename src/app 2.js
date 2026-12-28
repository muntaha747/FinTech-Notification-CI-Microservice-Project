// Builds the Fastify app. Kept separate from server.js so tests can create it
// without opening a port.
import { timingSafeEqual } from 'node:crypto';
import Fastify from 'fastify';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { createChannels } from './channels/index.js';
import { createMetrics } from './metrics.js';
import { createInMemoryStore } from './services/store.js';
import { createMySQLStore } from './services/mysql-store.js';
import { createNotificationService } from './services/notification-service.js';
import { healthRoutes } from './routes/health.js';
import { notificationRoutes, problem } from './routes/notifications.js';
import { preferenceRoutes } from './routes/preferences.js';

export async function buildApp(config, overrides = {}) {
  const app = Fastify({
    logger: {
      level: config.LOG_LEVEL,
      // Never write secrets or personal data to the logs.
      redact: ['req.headers["x-api-key"]', 'req.headers.authorization', '*.recipient', '*.email', '*.phone'],
    },
    requestIdHeader: 'x-request-id',
    trustProxy: config.TRUST_PROXY ?? false,
    // Notification payloads are small; reject anything huge early.
    bodyLimit: 64 * 1024,
  });

  const metrics = overrides.metrics ?? createMetrics();
  // DB_HOST set (Kubernetes/RDS) = MySQL store. Empty = in-memory (local/tests).
  const store =
    overrides.store ??
    (config.DB_HOST
      ? await createMySQLStore(config)
      : createInMemoryStore({ maxNotifications: config.STORE_MAX_NOTIFICATIONS }));
  if (store.close) app.addHook('onClose', async () => store.close());
  const channels = overrides.channels ?? createChannels(config, app.log);
  const notificationService = createNotificationService({ store, channels, metrics, logger: app.log, config });
  const isKafkaReady = overrides.isKafkaReady ?? (() => true);

  await app.register(helmet);
  await app.register(rateLimit, {
    max: config.RATE_LIMIT_MAX,
    timeWindow: config.RATE_LIMIT_WINDOW,
    allowList: (request) => request.url.startsWith('/health') || request.url === '/metrics',
  });

  // Echo the request id so callers can quote it when asking about a log line.
  app.addHook('onRequest', async (request, reply) => {
    reply.header('x-request-id', request.id);
  });

  // HTTP metrics by route pattern (never the raw URL, to keep label count low).
  app.addHook('onResponse', async (request, reply) => {
    const route = request.routeOptions?.url ?? 'unmatched';
    metrics.httpRequests?.inc({ method: request.method, route, status: reply.statusCode });
    metrics.httpDuration?.observe({ method: request.method, route }, reply.elapsedTime / 1000);
  });

  // API key check for every /v1 route (service-to-service auth).
  app.addHook('onRequest', async (request, reply) => {
    if (!config.API_KEY || !request.url.startsWith('/v1/')) return;
    if (!safeEqual(request.headers['x-api-key'], config.API_KEY)) {
      return reply.code(401).send(problem(401, 'Missing or invalid API key', undefined, request.id));
    }
  });

  app.setErrorHandler((error, request, reply) => {
    const status = error.statusCode ?? 500;
    if (status >= 500) request.log.error({ err: error }, 'unhandled error');
    reply
      .code(status)
      .send(problem(status, status >= 500 ? 'Something went wrong' : error.message, undefined, request.id));
  });

  await app.register(healthRoutes, { store, metrics, isKafkaReady, isReady: overrides.isReady });
  await app.register(notificationRoutes, { notificationService });
  await app.register(preferenceRoutes, { store });

  app.decorate('notificationService', notificationService);
  app.decorate('metrics', metrics);
  return app;
}

// Compares in constant time so the key can't be guessed from response timing.
function safeEqual(given, expected) {
  if (typeof given !== 'string') return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
