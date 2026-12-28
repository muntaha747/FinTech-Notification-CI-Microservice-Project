import { afterEach, describe, expect, it } from 'vitest';
import { testApp, transactionRequest } from './helpers.js';

let app;
afterEach(async () => app?.close());

function post(body, key = 'key-1', headers = {}) {
  return app.inject({
    method: 'POST',
    url: '/v1/notifications',
    headers: { 'idempotency-key': key, ...headers },
    payload: body,
  });
}

describe('POST /v1/notifications', () => {
  it('sends on every channel the recipient has', async () => {
    let sent;
    ({ app, sent } = await testApp());
    const res = await post(transactionRequest);

    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.status).toBe('SENT');
    expect(body.deliveries.map((d) => d.channel).sort()).toEqual(['EMAIL', 'PUSH', 'SMS']);
    expect(sent).toHaveLength(3);
    expect(sent[0].body).toContain('****7890');
  });

  it('returns the same notification for a repeated idempotency key', async () => {
    let sent;
    ({ app, sent } = await testApp());
    const first = await post(transactionRequest, 'same-key');
    const second = await post(transactionRequest, 'same-key');

    expect(second.statusCode).toBe(200);
    expect(second.json().id).toBe(first.json().id);
    expect(sent).toHaveLength(3);
  });

  it('requires an Idempotency-Key header', async () => {
    ({ app } = await testApp());
    const res = await app.inject({ method: 'POST', url: '/v1/notifications', payload: transactionRequest });
    expect(res.statusCode).toBe(400);
    expect(res.json().detail).toContain('Idempotency-Key');
  });

  it('rejects an invalid body with field errors', async () => {
    ({ app } = await testApp());
    const res = await post({ ...transactionRequest, type: 'NOPE', recipient: { phone: '4165550123' } });
    expect(res.statusCode).toBe(400);
    const fields = res.json().errors.map((e) => e.field);
    expect(fields).toContain('type');
    expect(fields).toContain('recipient.phone');
  });

  it('returns 422 when the event data is incomplete', async () => {
    ({ app } = await testApp());
    const res = await post({ ...transactionRequest, data: { amountMinor: 1 } });
    expect(res.statusCode).toBe(422);
  });

  it('marks PARTIALLY_SENT when one channel keeps failing', async () => {
    ({ app } = await testApp({ failing: { SMS: 'temporary' } }));
    const body = (await post(transactionRequest)).json();
    expect(body.status).toBe('PARTIALLY_SENT');
    const sms = body.deliveries.find((d) => d.channel === 'SMS');
    expect(sms).toMatchObject({ status: 'FAILED', attempts: 3 });
  });

  it('marks FAILED and does not retry a permanent error', async () => {
    ({ app } = await testApp({ failing: { EMAIL: 'permanent' } }));
    const body = (await post({ ...transactionRequest, channels: ['EMAIL'] })).json();
    expect(body.status).toBe('FAILED');
    expect(body.deliveries[0].attempts).toBe(1);
  });

  it('respects opt-out, but always sends security alerts', async () => {
    let sent;
    ({ app, sent } = await testApp());
    await app.inject({
      method: 'PUT',
      url: '/v1/users/cust-1001/preferences',
      payload: { channels: { EMAIL: true, SMS: false, PUSH: false } },
    });

    const normal = (await post(transactionRequest, 'k-normal')).json();
    expect(normal.deliveries.map((d) => d.channel)).toEqual(['EMAIL']);

    const otp = (await post({ ...transactionRequest, type: 'OTP', data: { code: '123456' } }, 'k-otp')).json();
    expect(otp.deliveries).toHaveLength(3);
    expect(sent).toHaveLength(4);
  });

  it('skips when the customer opted out of every channel', async () => {
    ({ app } = await testApp());
    await app.inject({
      method: 'PUT',
      url: '/v1/users/cust-1001/preferences',
      payload: { channels: { EMAIL: false, SMS: false, PUSH: false } },
    });
    expect((await post(transactionRequest)).json().status).toBe('SKIPPED');
  });
});

describe('GET notifications', () => {
  it('gets one by id and lists by user', async () => {
    ({ app } = await testApp());
    const created = (await post(transactionRequest)).json();

    const one = await app.inject({ url: `/v1/notifications/${created.id}` });
    expect(one.json().id).toBe(created.id);

    const list = await app.inject({ url: '/v1/notifications?userId=cust-1001' });
    expect(list.json().items).toHaveLength(1);
  });

  it('returns 404 and 400 for bad lookups', async () => {
    ({ app } = await testApp());
    expect((await app.inject({ url: '/v1/notifications/unknown' })).statusCode).toBe(404);
    expect((await app.inject({ url: '/v1/notifications' })).statusCode).toBe(400);
  });
});

describe('preferences', () => {
  it('returns defaults, then saved values, and validates input', async () => {
    ({ app } = await testApp());
    const defaults = await app.inject({ url: '/v1/users/u1/preferences' });
    expect(defaults.json().channels).toEqual({ EMAIL: true, SMS: true, PUSH: true });

    const bad = await app.inject({ method: 'PUT', url: '/v1/users/u1/preferences', payload: { channels: {} } });
    expect(bad.statusCode).toBe(400);
  });
});

describe('security', () => {
  it('requires the API key on /v1 routes when configured', async () => {
    ({ app } = await testApp({ config: { API_KEY: 'secret-key' } }));
    expect((await post(transactionRequest)).statusCode).toBe(401);
    expect((await post(transactionRequest, 'k2', { 'x-api-key': 'wrong-key!' })).statusCode).toBe(401);
    expect((await post(transactionRequest, 'k3', { 'x-api-key': 'secret-key' })).statusCode).toBe(201);
    expect((await app.inject({ url: '/health/live' })).statusCode).toBe(200);
  });

  it('adds security headers', async () => {
    ({ app } = await testApp());
    const res = await app.inject({ url: '/health/live' });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});

describe('health and metrics', () => {
  it('reports live, ready and metrics', async () => {
    ({ app } = await testApp());
    await post(transactionRequest);
    expect((await app.inject({ url: '/health/live' })).json()).toEqual({ status: 'UP' });
    expect((await app.inject({ url: '/health/ready' })).json().status).toBe('UP');

    const metrics = await app.inject({ url: '/metrics' });
    expect(metrics.body).toContain('notifications_total{type="TRANSACTION_ALERT",status="SENT"');
  });
});
