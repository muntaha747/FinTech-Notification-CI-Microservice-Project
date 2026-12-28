// Reads Ledger, Payment and Fraud events from Kafka (Amazon MSK) and sends notifications.
// Only started when KAFKA_ENABLED=true.
import { Consumer, stringDeserializers } from '@platformatic/kafka';
import { mapEventToNotification } from './event-mapper.js';

export function createKafkaConsumer({ config, notificationService, metrics, logger }) {
  let consumer;
  let stream;
  let ready = false;

  return {
    isReady: () => ready,

    async start() {
      consumer = new Consumer({
        clientId: 'notification-service',
        groupId: config.KAFKA_GROUP_ID,
        bootstrapBrokers: config.KAFKA_BROKERS,
        deserializers: stringDeserializers,
      });

      stream = await consumer.consume({ topics: config.KAFKA_TOPICS, autocommit: true });
      ready = true;
      logger.info({ topics: config.KAFKA_TOPICS }, 'kafka consumer started');

      stream.on('data', (message) => {
        handleMessage(message).catch((error) =>
          logger.error({ err: error.message, topic: message.topic }, 'failed to handle kafka message'),
        );
      });
      stream.on('error', (error) => {
        ready = false;
        logger.error({ err: error.message }, 'kafka stream error');
      });
    },

    async stop() {
      ready = false;
      await stream?.close();
      await consumer?.close();
    },
  };

  async function handleMessage(message) {
    let event;
    try {
      event = JSON.parse(message.value);
    } catch {
      metrics.eventsConsumed.inc({ topic: message.topic, result: 'invalid_json' });
      return;
    }

    const request = mapEventToNotification(message.topic, event);
    if (!request) {
      metrics.eventsConsumed.inc({ topic: message.topic, result: 'ignored' });
      return;
    }

    await notificationService.send(request);
    metrics.eventsConsumed.inc({ topic: message.topic, result: 'processed' });
  }
}
