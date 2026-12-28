# Notification Service: API and code guide

Node.js service that sends customer alerts for the FinTech platform: transaction alerts, payments received or failed, low balance, one-time passcodes (OTP) and fraud alerts. It delivers by **email, SMS and push**, either when another service calls its API or when it reads an event from Kafka (Amazon MSK).

## Tech stack

| Part | Library | Why |
|---|---|---|
| Runtime | Node.js 24 LTS | current long-term-support release |
| Web framework | Fastify 5 | fast, built-in JSON logging (pino) |
| Validation | Zod 4 | checks config and request bodies |
| Security | @fastify/helmet, @fastify/rate-limit | security headers, request limits |
| Email | Nodemailer 10 | SMTP, works with Amazon SES |
| Kafka | @platformatic/kafka | maintained Kafka client (supports Kafka 4) |
| Metrics | prom-client | Prometheus `/metrics` |
| Tests | Vitest 5 + V8 coverage | `coverage/lcov.info` for SonarCloud |
| Lint | ESLint 10 | flat config |

## Run it locally

```bash
npm ci                       # install exact versions from package-lock.json
npm test                     # run tests
npm test -- --coverage       # tests + coverage report (coverage/lcov.info)
npm run lint                 # code style checks
cp .env.example .env         # local settings
node --env-file=.env src/server.js
```

With no SMTP, SMS or push provider configured, messages are **logged instead of sent**, so it runs on a laptop with nothing else installed.

## API

All `/v1` routes need the `x-api-key` header when `API_KEY` is set. `API_KEY` (min 16 characters) is **required** when `NODE_ENV=production` — the service refuses to start without it. Every response carries an `x-request-id` header (send your own or one is generated); quote it to find the log lines for a request.

### Send a notification

`POST /v1/notifications` (header `Idempotency-Key` is required)

```bash
curl -X POST localhost:8080/v1/notifications \
  -H 'content-type: application/json' \
  -H 'x-api-key: change-me' \
  -H 'idempotency-key: txn-98431' \
  -d '{
    "userId": "cust-1001",
    "type": "TRANSACTION_ALERT",
    "recipient": { "email": "jane@example.com", "phone": "+14165550123" },
    "data": { "amountMinor": 125050, "currency": "CAD", "accountNumber": "1234567890", "direction": "DEBIT", "merchant": "Metro" }
  }'
```

- `201`: sent. The body shows the result per channel.
- `200`: same `Idempotency-Key` seen before. Returns the first result and sends nothing again.
- `400`: bad request (field errors listed). `422`: the `data` is missing fields for that type, or a field has a bad value (amounts must be non-negative integer minor units, `currency` an ISO 4217 code, `direction` `DEBIT`/`CREDIT`).

Amounts are in **minor units** (cents): `125050` = $1,250.50. Account numbers are always masked in messages (`****7890`).

| `type` | Required `data` fields |
|---|---|
| `TRANSACTION_ALERT` | amountMinor, currency, accountNumber, direction (`DEBIT`/`CREDIT`) |
| `PAYMENT_RECEIVED` | amountMinor, currency, accountNumber |
| `PAYMENT_FAILED` | amountMinor, currency |
| `LOW_BALANCE` | balanceMinor, thresholdMinor, currency, accountNumber |
| `OTP` | code |
| `FRAUD_ALERT` | amountMinor, currency, accountNumber |

### Other endpoints

| Method | Path | What it does |
|---|---|---|
| GET | `/v1/notifications/:id` | one notification and its delivery results |
| GET | `/v1/notifications?userId=cust-1001` | a customer's recent notifications |
| GET | `/v1/users/:userId/preferences` | which channels the customer allows |
| PUT | `/v1/users/:userId/preferences` | update them: `{"channels":{"EMAIL":true,"SMS":false,"PUSH":true}}` |
| GET | `/health/live` | liveness probe |
| GET | `/health/ready` | readiness probe (store + Kafka) |
| GET | `/metrics` | Prometheus metrics |

## How a notification is processed

1. **Idempotency:** a repeated `Idempotency-Key` (or a Kafka event redelivered) returns the first result.
2. **Template:** the message is built from the type and data, with the account number masked.
3. **Channels:** only channels the recipient has an address for and the customer allows. **OTP and fraud alerts ignore opt-out.**
4. **Delivery:** each channel is sent separately, with up to 3 attempts and exponential backoff. A provider `4xx` is not retried. One channel failing does not stop the others.
5. **Status:** `SENT`, `PARTIALLY_SENT`, `FAILED` or `SKIPPED` (customer opted out of everything).

## Kafka events (`KAFKA_ENABLED=true`)

| Topic (default) | `eventType` | Notification |
|---|---|---|
| `ledger.transactions` | `TRANSACTION_POSTED` | TRANSACTION_ALERT |
| `ledger.transactions` | `BALANCE_BELOW_THRESHOLD` | LOW_BALANCE |
| `payments.events` | `PAYMENT_RECEIVED` / `PAYMENT_FAILED` | PAYMENT_RECEIVED / PAYMENT_FAILED |
| `fraud.alerts` | `FRAUD_SUSPECTED` | FRAUD_ALERT |

Example event:

```json
{
  "eventId": "evt-7781",
  "eventType": "TRANSACTION_POSTED",
  "customer": { "id": "cust-1001", "contact": { "email": "jane@example.com", "phone": "+14165550123" } },
  "amountMinor": 2500, "currency": "CAD", "accountNumber": "1234567890", "direction": "DEBIT"
}
```

## Code layout

```
src/
  server.js                 start HTTP server + Kafka consumer, clean shutdown on SIGTERM
  app.js                    builds the Fastify app (plugins, auth, routes)
  config.js                 reads and checks environment variables
  metrics.js                Prometheus counters and timers
  domain/templates.js       message text per notification type
  domain/masking.js         masks account numbers, emails, phones; formats money
  channels/                 email (SMTP), SMS and push (HTTP providers)
  services/notification-service.js   core logic
  services/retry.js         retry with exponential backoff
  services/store.js         in-memory storage (swap for a database later)
  events/event-mapper.js    Kafka event -> notification request
  events/kafka-consumer.js  reads Kafka topics
  routes/                   API endpoints and request validation
test/                       Vitest tests
```

## Metrics worth alerting on

- `http_requests_total{method,route,status}` and `http_request_duration_seconds` — traffic, errors, latency per route.
- `notifications_total{type,status}`, `notification_deliveries_total{channel,outcome}`, `notification_send_duration_seconds{channel}` — delivery health per channel.
- `notification_duplicates_total`, `kafka_events_consumed_total{topic,result}` — dedupe and event intake.
- Default Node.js process metrics (event loop lag, heap, GC) are included.

Example PromQL: 5xx rate `sum(rate(http_requests_total{status=~"5.."}[5m]))`, p95 latency `histogram_quantile(0.95, sum by (le, route) (rate(http_request_duration_seconds_bucket[5m])))`.
Logs are JSON (pino) with `reqId`; in Loki: `{app="notification-service"} | json | reqId="..."`.

## CI notes

- `npm test -- --coverage` writes `coverage/lcov.info`, which SonarCloud reads with `sonar.javascript.lcov.reportPaths=coverage/lcov.info`.
- Coverage below 80% lines fails the test run (set in `vitest.config.js`).
- The Dockerfile builds a distroless, non-root image that listens on port 8080.
