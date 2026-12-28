// Health and metrics endpoints, used by Kubernetes probes and Prometheus.
//   GET /health/live   is the process running?        (liveness probe)
//   GET /health/ready  can it serve traffic right now? (readiness probe)
//   GET /metrics       Prometheus metrics

export async function healthRoutes(app, { store, metrics, isKafkaReady, isReady = () => true }) {
  app.get('/health/live', async () => ({ status: 'UP' }));

  app.get('/health/ready', async (request, reply) => {
    const checks = {
      // Goes DOWN as soon as shutdown starts, so Kubernetes stops sending traffic.
      app: isReady() ? 'UP' : 'DOWN',
      store: (await store.ping().catch(() => false)) ? 'UP' : 'DOWN',
      kafka: isKafkaReady() ? 'UP' : 'DOWN',
    };
    const ready = Object.values(checks).every((value) => value === 'UP');
    return reply.code(ready ? 200 : 503).send({ status: ready ? 'UP' : 'DOWN', checks });
  });

  app.get('/metrics', async (request, reply) => {
    reply.header('content-type', metrics.registry.contentType);
    return metrics.registry.metrics();
  });
}
