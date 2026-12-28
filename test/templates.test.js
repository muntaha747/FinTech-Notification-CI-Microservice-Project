import { describe, expect, it } from 'vitest';
import { NotificationType, renderTemplate } from '../src/domain/templates.js';

describe('templates', () => {
  it('renders a transaction alert without the full account number', () => {
    const msg = renderTemplate(NotificationType.TRANSACTION_ALERT, {
      amountMinor: 125050, currency: 'CAD', accountNumber: '1234567890', direction: 'DEBIT', merchant: 'Metro',
    });
    expect(msg.subject).toBe('New transaction on your account');
    expect(msg.body).toContain('debit of $1,250.50');
    expect(msg.body).toContain('****7890');
    expect(msg.body).not.toContain('1234567890');
  });

  it('renders every type', () => {
    const samples = {
      PAYMENT_RECEIVED: { amountMinor: 5000, currency: 'CAD', accountNumber: '111122223333', payerName: 'Bob' },
      PAYMENT_FAILED: { amountMinor: 5000, currency: 'CAD', payeeName: 'Hydro', reason: 'insufficient funds' },
      LOW_BALANCE: { balanceMinor: 1000, thresholdMinor: 5000, currency: 'CAD', accountNumber: '111122223333' },
      OTP: { code: '482913' },
      FRAUD_ALERT: { amountMinor: 99900, currency: 'CAD', accountNumber: '111122223333', merchant: 'Unknown' },
    };
    for (const [type, data] of Object.entries(samples)) {
      const msg = renderTemplate(type, data);
      expect(msg.subject).toBeTruthy();
      expect(msg.body).toBeTruthy();
    }
    expect(renderTemplate('OTP', { code: '1' }).body).toContain('5 minutes');
  });

  it('fails clearly on missing fields or unknown types', () => {
    expect(() => renderTemplate('OTP', {})).toThrow('Missing fields for OTP: code');
    expect(() => renderTemplate('NOPE', {})).toThrow('Unknown notification type');
  });
});
