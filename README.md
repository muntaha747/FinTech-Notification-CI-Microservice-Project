<div align="center">

# 🔔 FinTech Notification Service — CI

### Node.js Fastify notification platform delivering email, SMS and push — event-driven via Kafka, persisted in MySQL, shipped through a security-gated pipeline.

![Node.js](https://img.shields.io/badge/Node.js-Fastify-339933?style=for-the-badge&logo=nodedotjs) ![Kafka](https://img.shields.io/badge/Kafka-consumer-231F20?style=for-the-badge&logo=apachekafka) ![MySQL](https://img.shields.io/badge/MySQL-RDS-4479A1?style=for-the-badge&logo=mysql) ![CI](https://img.shields.io/badge/CI-GitHub%20Actions-2088FF?style=for-the-badge&logo=githubactions)

</div>

---

## 📖 Overview

The Notification Service keeps customers informed across email, SMS and push. It accepts API requests and Kafka events (ledger transactions, payment events, fraud alerts), renders templates, respects per-user channel preferences, retries failed deliveries with backoff, and records every outcome in MySQL (`notificationdb`). Idempotency keys guarantee customers never get the same alert twice.

## 🏗️ Architecture

![Architecture](docs/diagrams/notification-service-architecture.svg)

## 🔄 How It Works

1. A request or Kafka event arrives with an idempotency key.
2. Duplicate keys return the original result — nothing is sent twice.
3. The template is rendered and the user's channel preferences are checked (critical alerts always go through).
4. Email, SMS and push deliveries run in parallel with retries; one channel failing never blocks the others.
5. The notification and per-channel delivery results are saved to MySQL.
6. Metrics and structured logs record every outcome.

## 🧰 Tech Stack

| Component | Technology |
|---|---|
| Runtime | Node.js + Fastify |
| Database | MySQL on RDS (`notificationdb`) |
| Events | Kafka consumer (MSK, TLS) |
| Channels | Email (SMTP), SMS, Push gateways |
| Image | Distroless Node runtime |
| Registry | Amazon ECR `fintech-notifications` |

## 📁 Repository Structure

```text
src/server.js            entrypoint + graceful shutdown
src/app.js               Fastify app factory
src/services/            notification service, memory + MySQL stores
src/channels/            email / SMS / push providers
src/events/              Kafka consumer
.github/workflows/       notification-ci.yaml caller workflow
```

## ⚙️ Environments & Configuration

| Item | Value | Notes |
|---|---|---|
| `PORT` | 8080 | HTTP listen port |
| `API_KEY` | Vault secret | Required in production (min 16 chars) |
| `DB_HOST` | mysql-svc | MySQL host; empty = in-memory |
| `DB_NAME` | notificationdb | Database name |
| `KAFKA_ENABLED` | false | Enable Kafka consumer |

## 🚀 CI/CD & GitOps Flow

![Flow](docs/diagrams/notification-ci-cd-pipeline.svg)

The caller workflow runs **build** on every PR (reusable `node-build`: Gitleaks, `npm ci`, tests with coverage, npm audit, Trivy, SonarCloud), then **image-build** and **deploy** only for feature pushes, manual runs, or merged PRs — unreviewed code never becomes an image.

## 🔐 Security

API-key authentication on `/v1` routes with constant-time comparison, Helmet headers, rate limiting, secret redaction in logs, Gitleaks + Trivy + SonarCloud gates, OIDC AWS auth.

## 📊 Observability

`/health/live`, `/health/ready`, `/metrics`, JSON logs with request IDs and PII redaction.

## 🏁 Getting Started

```bash
npm ci && npm test
node src/server.js
```

## 🏆 Project Highlights

- ⭐ Multi-channel delivery with per-user preferences
- ⭐ Kafka event-driven + REST API in one service
- ⭐ Idempotent sends — no duplicate customer alerts
- ⭐ Distroless production image, ephemeral-container debugging

---

<div align="center">

**Part of the FinTech Enterprise Platform** — microservices, GitOps delivery, and a full Kubernetes platform, built end to end.

</div>
