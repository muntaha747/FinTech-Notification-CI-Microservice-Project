import { describe, expect, it } from 'vitest';
import { formatMoney, maskAccount, maskEmail, maskPhone } from '../src/domain/masking.js';

describe('masking', () => {
  it('shows only the last 4 digits of an account', () => {
    expect(maskAccount('1234567890')).toBe('****7890');
    expect(maskAccount('12')).toBe('****');
    expect(maskAccount(undefined)).toBe('****');
  });

  it('masks emails and phone numbers', () => {
    expect(maskEmail('jane.doe@example.com')).toBe('j***@example.com');
    expect(maskEmail('not-an-email')).toBe('***');
    expect(maskPhone('+1 416 555 0123')).toBe('***0123');
    expect(maskPhone('12')).toBe('***');
  });

  it('formats minor units as money', () => {
    expect(formatMoney(125050, 'CAD')).toBe('$1,250.50');
    expect(formatMoney(999, 'USD', 'en-US')).toBe('$9.99');
  });
});
