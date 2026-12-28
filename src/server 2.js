// Entry point: load config, start the HTTP server and the Kafka consumer,
// and shut down cleanly when Kubernetes sends SIGTERM.
import { loadConfig } from './config.js';
import { buildApp } from './app.js';
import { createKafkaConsumer } from './events/kafka-consumer.js';

const config = loadConfig();

let kafka = null;
let shuttingDown = false;
const app = await buildApp(config, {
  isKafkaReady: () => (config.KAFKA_ENABLED ? kafka?.isReady() === true : true),
  // Readiness goes DOWN the moment shutdown starts, so the pod leaves the
  // Service endpoints before connections are drained.
  isReady: () => !shuttingDown,
});

// Register signal handlers before starting anything, so a SIGTERM during
// startup is still handled cleanly.
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, async () => {
    shuttingDown = true;
    app.log.info({ signal }, 'shutting down');
    // Never hang past the pod's termination grace period.
    const forceExit = setTimeout(() => {
      app.log.error('shutdown timed out, exiting');
      process.exit(1);
    }, config.SHUTDOWN_TIMEOUT_MS);
    forceExit.unref();
    try {
      await kafka?.stop();
      await app.close();
      process.exit(0);
    } catch (error) {
      app.log.error({ err: error }, 'error during shutdown');
      process.exit(1);
    }
  });
}

if (config.KAFKA_ENABLED) {
  kafka = createKafkaConsumer({
    config,
    notificationService: app.notificationService,
    metrics: app.metrics,
    logger: app.log,
  });
  await kafka.start();
}

await app.listen({ port: config.PORT, host: config.HOST });
