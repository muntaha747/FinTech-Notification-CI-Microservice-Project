import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';
import { createInMemoryStore } from '../src/services/store.js';
import { testApp, testConfig, transactionRequest } from './helpers.js';

let app;
afterEach(async () => app?.close());

describe('production config safety', () => {
  it('requires a real API key in production', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/API_KEY/);
    expect(() => loadConfig({ NODE_ENV: 'production', API_KEY: 'short' })).toThrow(/API_KEY/);
    expect(loadConfig({ NODE_ENV: 'production', API_KEY: 'a-long-enough-secret-key' }).API_KEY).toBeTruthy();
  });

  it('rejects malformed provider URLs', () => {
    expect(() => loadConfig({ SMS_PROVIDER_URL: 'not a url' })).toThrow(/SMS_PROVIDER_URL/);
    expect(loadConfig({ SMS_PROVIDER_URL: 'https://sms.example/send' }).SMS_PROVIDER_URL).toContain('https://');
  });
});

describe('request id and HTTP metrics', () => {
  it('echoes x-request-id and records http_requests_total', async () => {
    ({ app } = await testApp());
    const res = await app.inject({
      method: 'POST',
      url: '/v1/notifications',
      headers: { 'idempotency-key': 'metrics-1', 'x-request-id': 'req-abc-123' },
      payload: transactionRequest,
    });
    expect(res.statusCode).toBe(201);
    expect(res.headers['x-request-id']).toBe('req-abc-123');

    const metrics = await app.inject({ url: '/metrics' });
    expect(metrics.body).toContain('http_requests_total{method="POST",route="/v1/notifications",status="201"');
    expect(metrics.body).toContain('http_request_duration_seconds');
  });
});

describe('template data validation', () => {
  it('returns 422 for bad amount, currency or direction instead of crashing', async () => {
    ({ app } = await testApp());
    for (const [key, data] of [
      ['bad-amount', { ...transactionRequest.data, amountMinor: '125050' }],
      ['bad-currency', { ...transactionRequest.data, currency: 'XXX' }],
      ['bad-direction', { ...transactionRequest.data, direction: 'SIDEWAYS' }],
    ]) {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/notifications',
        headers: { 'idempotency-key': key },
        payload: { ...transactionRequest, data },
      });
      expect(res.statusCode).toBe(422);
      expect(res.json().detail).toContain('Invalid fields');
    }
  });
});

describe('concurrent idempotency', () => {
  it('sends only once when the same key arrives at the same moment', async () => {
    let sends = 0;
    const slowChannel = {
      name: 'EMAIL',
      async send() {
        sends += 1;
        await new Promise((resolve) => setTimeout(resolve, 50));
        return { providerMessageId: 'slow-1' };
      },
    };
    app = await buildApp(testConfig(), {
      channels: { EMAIL: slowChannel, SMS: slowChannel, PUSH: slowChannel },
    });

    const request = {
      method: 'POST',
      url: '/v1/notifications',
      headers: { 'idempotency-key': 'race-key' },
      payload: { ...transactionRequest, channels: ['EMAIL'] },
    };
    const [first, second] = await Promise.all([app.inject(request), app.inject(request)]);

    expect(sends).toBe(1);
    expect([first.statusCode, second.statusCode].sort()).toEqual([200, 201]);
    expect(first.json().id).toBe(second.json().id);
  });
});

describe('bounded in-memory store', () => {
  it('evicts the oldest notifications beyond the cap', () => {
    const store = createInMemoryStore({ maxNotifications: 2 });
    for (const id of ['n1', 'n2', 'n3']) {
      store.saveNotification({
        id,
        idempotencyKey: `key-${id}`,
        userId: 'u1',
        createdAt: `2026-01-01T00:00:0${id.slice(1)}.000Z`,
      });
    }
    expect(store.getNotification('n1')).toBeNull();
    expect(store.findByIdempotencyKey('key-n1')).toBeNull();
    expect(store.getNotification('n3')).toBeTruthy();
  });
});
