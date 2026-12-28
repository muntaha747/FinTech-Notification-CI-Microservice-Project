import { describe, expect, it } from 'vitest';
import { mapEventToNotification } from '../src/events/event-mapper.js';

const customer = { id: 'cust-1001', contact: { email: 'jane@example.com', phone: '+14165550123' } };

describe('mapEventToNotification', () => {
  it('maps a posted transaction to a transaction alert', () => {
    const request = mapEventToNotification('ledger.transactions', {
      eventId: 'evt-1', eventType: 'TRANSACTION_POSTED', customer,
      amountMinor: 2500, currency: 'CAD', accountNumber: '1234567890', direction: 'DEBIT', internalNote: 'x',
    });
    expect(request).toMatchObject({
      userId: 'cust-1001',
      type: 'TRANSACTION_ALERT',
      idempotencyKey: 'ledger.transactions:evt-1',
      data: { amountMinor: 2500, direction: 'DEBIT' },
    });
    expect(request.data.internalNote).toBeUndefined();
  });

  it('maps payment, balance and fraud events', () => {
    const types = {
      BALANCE_BELOW_THRESHOLD: 'LOW_BALANCE',
      PAYMENT_RECEIVED: 'PAYMENT_RECEIVED',
      PAYMENT_FAILED: 'PAYMENT_FAILED',
      FRAUD_SUSPECTED: 'FRAUD_ALERT',
    };
    for (const [eventType, type] of Object.entries(types)) {
      expect(mapEventToNotification('t', { eventId: 'e', eventType, customer }).type).toBe(type);
    }
    expect(mapEventToNotification('t', { eventId: 'e', eventType: 'FRAUD_SUSPECTED', customer }).channels)
      .toEqual(['SMS', 'PUSH', 'EMAIL']);
  });

  it('ignores unknown or incomplete events', () => {
    expect(mapEventToNotification('t', { eventId: 'e', eventType: 'ACCOUNT_OPENED', customer })).toBeNull();
    expect(mapEventToNotification('t', { eventType: 'TRANSACTION_POSTED', customer })).toBeNull();
    expect(mapEventToNotification('t', { eventId: 'e', eventType: 'TRANSACTION_POSTED' })).toBeNull();
  });
});
