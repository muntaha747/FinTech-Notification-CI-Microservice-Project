// Prometheus metrics, served at GET /metrics.
import { Counter, Histogram, Registry, collectDefaultMetrics } from 'prom-client';

export function createMetrics() {
  const registry = new Registry();
  registry.setDefaultLabels({ service: 'notification-service' });
  collectDefaultMetrics({ register: registry });

  return {
    registry,
    notifications: new Counter({
      name: 'notifications_total',
      help: 'Notifications processed, by type and final status',
      labelNames: ['type', 'status'],
      registers: [registry],
    }),
    deliveries: new Counter({
      name: 'notification_deliveries_total',
      help: 'Channel deliveries, by channel and outcome',
      labelNames: ['channel', 'outcome'],
      registers: [registry],
    }),
    duplicates: new Counter({
      name: 'notification_duplicates_total',
      help: 'Requests ignored because the idempotency key was already used',
      registers: [registry],
    }),
    eventsConsumed: new Counter({
      name: 'kafka_events_consumed_total',
      help: 'Kafka events consumed, by topic and result',
      labelNames: ['topic', 'result'],
      registers: [registry],
    }),
    httpRequests: new Counter({
      name: 'http_requests_total',
      help: 'HTTP requests, by method, route pattern and status code',
      labelNames: ['method', 'route', 'status'],
      registers: [registry],
    }),
    httpDuration: new Histogram({
      name: 'http_request_duration_seconds',
      help: 'HTTP request duration, by method and route pattern',
      labelNames: ['method', 'route'],
      buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
      registers: [registry],
    }),
    sendDuration: new Histogram({
      name: 'notification_send_duration_seconds',
      help: 'Time to deliver on one channel, including retries',
      labelNames: ['channel'],
      buckets: [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
      registers: [registry],
    }),
  };
}
