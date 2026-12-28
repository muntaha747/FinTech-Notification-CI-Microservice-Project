// Builds all delivery channels from config.
import { createEmailChannel } from './email.js';
import { createHttpChannel } from './http-channel.js';

export const Channel = Object.freeze({ EMAIL: 'EMAIL', SMS: 'SMS', PUSH: 'PUSH' });

export function createChannels(config, logger) {
  return {
    [Channel.EMAIL]: createEmailChannel(config, logger),
    [Channel.SMS]: createHttpChannel({
      name: Channel.SMS,
      url: config.SMS_PROVIDER_URL,
      token: config.SMS_PROVIDER_TOKEN,
      logger,
      buildPayload: ({ to, body }) => ({ to, text: body }),
    }),
    [Channel.PUSH]: createHttpChannel({
      name: Channel.PUSH,
      url: config.PUSH_GATEWAY_URL,
      logger,
      buildPayload: ({ to, subject, body }) => ({ deviceToken: to, title: subject, body }),
    }),
  };
}
