import { afterEach, describe, expect, it, vi } from 'vitest';
import { createChannels } from '../src/channels/index.js';
import { testConfig } from './helpers.js';

const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
afterEach(() => vi.unstubAllGlobals());

describe('channels', () => {
  it('builds an email without SMTP (logged only)', async () => {
    const { EMAIL } = createChannels(testConfig(), logger);
    const result = await EMAIL.send({ to: 'a@example.com', subject: 'Hi', body: 'Hello' });
    expect(result.providerMessageId).toBeTruthy();
  });

  it('logs SMS and push when no provider is configured', async () => {
    const { SMS, PUSH } = createChannels(testConfig(), logger);
    expect((await SMS.send({ to: '+14165550123', body: 'x' })).providerMessageId).toMatch(/^local-/);
    expect((await PUSH.send({ to: 'tok', subject: 's', body: 'x' })).providerMessageId).toMatch(/^local-/);
  });

  it('calls the SMS provider and returns its message id', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 'sms-42' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { SMS } = createChannels(testConfig({ SMS_PROVIDER_URL: 'https://sms.example/send', SMS_PROVIDER_TOKEN: 't' }), logger);

    const result = await SMS.send({ to: '+14165550123', body: 'hello' });
    expect(result.providerMessageId).toBe('sms-42');
    const [, options] = fetchMock.mock.calls[0];
    expect(options.headers.authorization).toBe('Bearer t');
    expect(JSON.parse(options.body)).toEqual({ to: '+14165550123', text: 'hello' });
  });

  it('marks 5xx as retryable and 4xx as not', async () => {
    const config = testConfig({ PUSH_GATEWAY_URL: 'https://push.example' });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 503 })));
    await expect(createChannels(config, logger).PUSH.send({ to: 't', body: 'x' })).rejects.toMatchObject({ retryable: true });

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 400 })));
    await expect(createChannels(config, logger).PUSH.send({ to: 't', body: 'x' })).rejects.toMatchObject({ retryable: false });
  });
});
