import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';

describe('loadConfig', () => {
  it('uses safe defaults', () => {
    const config = loadConfig({});
    expect(config.PORT).toBe(8080);
    expect(config.KAFKA_ENABLED).toBe(false);
    expect(config.KAFKA_TOPICS).toEqual(['ledger.transactions', 'payments.events', 'fraud.alerts']);
  });

  it('reads and converts values', () => {
    const config = loadConfig({ PORT: '9000', KAFKA_ENABLED: 'true', KAFKA_BROKERS: 'b1:9092, b2:9092' });
    expect(config.PORT).toBe(9000);
    expect(config.KAFKA_ENABLED).toBe(true);
    expect(config.KAFKA_BROKERS).toEqual(['b1:9092', 'b2:9092']);
  });

  it('rejects bad values with a clear message', () => {
    expect(() => loadConfig({ PORT: 'abc' })).toThrow(/Invalid configuration[\s\S]*PORT/);
    expect(() => loadConfig({ NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
  });
});
