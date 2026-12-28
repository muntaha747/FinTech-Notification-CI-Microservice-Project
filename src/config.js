// Reads settings from environment variables and checks them once at startup.
// A wrong or missing value stops the service straight away with a clear message.
import { z } from 'zod';

const boolFromString = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

// Empty string means "not configured"; anything else must be a real URL.
const optionalUrl = z
  .string()
  .default('')
  .refine((value) => value === '' || URL.canParse(value), 'must be a valid URL or empty');

const ConfigSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  HOST: z.string().default('0.0.0.0'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  // Service-to-service API key. Empty means auth is off (local development only).
  API_KEY: z.string().default(''),

  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),
  RATE_LIMIT_WINDOW: z.string().default('1 minute'),
  // Set true behind an ingress/load balancer so rate limiting sees the real client IP.
  TRUST_PROXY: boolFromString,
  // How long graceful shutdown may take before the process exits anyway.
  SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(10000),
  // Cap for the in-memory store so a long-running pod cannot grow without bound.
  STORE_MAX_NOTIFICATIONS: z.coerce.number().int().min(100).default(10000),

  // Email (SMTP). With no SMTP_HOST, emails are logged instead of sent.
  SMTP_HOST: z.string().default(''),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_USER: z.string().default(''),
  SMTP_PASSWORD: z.string().default(''),
  EMAIL_FROM: z.string().default('FinTech Alerts <alerts@fintech.example>'),

  // SMS provider HTTP endpoint. Empty means SMS is logged instead of sent.
  SMS_PROVIDER_URL: optionalUrl,
  SMS_PROVIDER_TOKEN: z.string().default(''),

  // Push gateway HTTP endpoint. Empty means push is logged instead of sent.
  PUSH_GATEWAY_URL: optionalUrl,

  // Retries when a provider call fails
  SEND_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
  SEND_RETRY_BASE_MS: z.coerce.number().int().min(0).default(200),

  // Kafka (Amazon MSK) consumer for ledger / payment / fraud events
  KAFKA_ENABLED: boolFromString,
  KAFKA_BROKERS: z.string().default('localhost:9092'),
  KAFKA_GROUP_ID: z.string().default('notification-service'),
  KAFKA_TOPICS: z.string().default('ledger.transactions,payments.events,fraud.alerts'),

  // MySQL (RDS). Empty DB_HOST = in-memory store (local development).
  DB_HOST: z.string().default(''),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(3306),
  DB_NAME: z.string().default('notificationdb'),
  DB_USERNAME: z.string().default(''),
  DB_PASSWORD: z.string().default(''),
}).superRefine((config, ctx) => {
  // Auth must never be silently off in production.
  if (config.NODE_ENV === 'production' && config.API_KEY.length < 16) {
    ctx.addIssue({
      code: 'custom',
      path: ['API_KEY'],
      message: 'API_KEY (min 16 characters) is required when NODE_ENV=production',
    });
  }
});

export function loadConfig(env = process.env) {
  const result = ConfigSchema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid configuration:\n${problems}`);
  }
  const config = result.data;
  return {
    ...config,
    KAFKA_BROKERS: splitList(config.KAFKA_BROKERS),
    KAFKA_TOPICS: splitList(config.KAFKA_TOPICS),
  };
}

function splitList(value) {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}
