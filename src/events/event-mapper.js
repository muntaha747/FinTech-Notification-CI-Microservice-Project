// Turns events from other services (Ledger, Payment, Fraud) into notification requests.
// Returns null for events that should not notify anyone.
import { NotificationType } from '../domain/templates.js';

export function mapEventToNotification(topic, event) {
  const recipient = event.customer?.contact ?? {};
  const base = {
    userId: event.customer?.id,
    recipient,
    // The event id makes Kafka redeliveries safe: the same event never notifies twice.
    idempotencyKey: `${topic}:${event.eventId}`,
  };
  if (!base.userId || !event.eventId) return null;

  switch (event.eventType) {
    case 'TRANSACTION_POSTED':
      return {
        ...base,
        type: NotificationType.TRANSACTION_ALERT,
        data: pick(event, ['amountMinor', 'currency', 'accountNumber', 'direction', 'merchant']),
      };

    case 'BALANCE_BELOW_THRESHOLD':
      return {
        ...base,
        type: NotificationType.LOW_BALANCE,
        channels: ['PUSH', 'EMAIL'],
        data: pick(event, ['balanceMinor', 'thresholdMinor', 'currency', 'accountNumber']),
      };

    case 'PAYMENT_RECEIVED':
      return {
        ...base,
        type: NotificationType.PAYMENT_RECEIVED,
        data: pick(event, ['amountMinor', 'currency', 'accountNumber', 'payerName']),
      };

    case 'PAYMENT_FAILED':
      return {
        ...base,
        type: NotificationType.PAYMENT_FAILED,
        data: pick(event, ['amountMinor', 'currency', 'payeeName', 'reason']),
      };

    case 'FRAUD_SUSPECTED':
      return {
        ...base,
        type: NotificationType.FRAUD_ALERT,
        channels: ['SMS', 'PUSH', 'EMAIL'],
        data: pick(event, ['amountMinor', 'currency', 'accountNumber', 'merchant']),
      };

    default:
      return null;
  }
}

function pick(source, keys) {
  return Object.fromEntries(keys.filter((key) => source[key] !== undefined).map((key) => [key, source[key]]));
}
