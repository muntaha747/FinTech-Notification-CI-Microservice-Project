// Shared test setup: a quiet config and fake channels that record what was sent.
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';

export function testConfig(overrides = {}) {
  return loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent', SEND_RETRY_BASE_MS: '0', ...overrides });
}

export function fakeChannels({ failing = {} } = {}) {
  const sent = [];
  const make = (name) => ({
    name,
    async send(message) {
      const failure = failing[name];
      if (failure) throw Object.assign(new Error(`${name} down`), { retryable: failure !== 'permanent' });
      sent.push({ channel: name, ...message });
      return { providerMessageId: `${name.toLowerCase()}-123` };
    },
  });
  return { sent, channels: { EMAIL: make('EMAIL'), SMS: make('SMS'), PUSH: make('PUSH') } };
}

export async function testApp({ config = {}, failing } = {}) {
  const fake = fakeChannels({ failing });
  const app = await buildApp(testConfig(config), { channels: fake.channels });
  return { app, sent: fake.sent };
}

export const transactionRequest = {
  userId: 'cust-1001',
  type: 'TRANSACTION_ALERT',
  recipient: { email: 'jane.doe@example.com', phone: '+14165550123', deviceToken: 'device-token-abc123' },
  data: { amountMinor: 125050, currency: 'CAD', accountNumber: '1234567890', direction: 'DEBIT', merchant: 'Metro Grocery' },
};
