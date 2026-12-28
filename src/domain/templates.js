// Message templates for every notification type the bank sends.
// Each template turns event data into a subject (email) and a short body (all channels).
import { formatMoney, maskAccount } from './masking.js';

export const NotificationType = Object.freeze({
  TRANSACTION_ALERT: 'TRANSACTION_ALERT',
  PAYMENT_RECEIVED: 'PAYMENT_RECEIVED',
  PAYMENT_FAILED: 'PAYMENT_FAILED',
  LOW_BALANCE: 'LOW_BALANCE',
  OTP: 'OTP',
  FRAUD_ALERT: 'FRAUD_ALERT',
});

// Security notifications are always sent, even if the customer opted out of that channel.
export const CRITICAL_TYPES = new Set([NotificationType.OTP, NotificationType.FRAUD_ALERT]);

const templates = {
  [NotificationType.TRANSACTION_ALERT]: (d) => ({
    subject: 'New transaction on your account',
    body: `A ${d.direction === 'CREDIT' ? 'credit' : 'debit'} of ${formatMoney(d.amountMinor, d.currency)} was posted to account ${maskAccount(d.accountNumber)}${d.merchant ? ` at ${d.merchant}` : ''}.`,
  }),
  [NotificationType.PAYMENT_RECEIVED]: (d) => ({
    subject: 'Payment received',
    body: `You received ${formatMoney(d.amountMinor, d.currency)} from ${d.payerName ?? 'a sender'} into account ${maskAccount(d.accountNumber)}.`,
  }),
  [NotificationType.PAYMENT_FAILED]: (d) => ({
    subject: 'Payment failed',
    body: `Your payment of ${formatMoney(d.amountMinor, d.currency)} to ${d.payeeName ?? 'the payee'} could not be completed${d.reason ? `: ${d.reason}` : ''}.`,
  }),
  [NotificationType.LOW_BALANCE]: (d) => ({
    subject: 'Low balance alert',
    body: `The balance of account ${maskAccount(d.accountNumber)} is ${formatMoney(d.balanceMinor, d.currency)}, below your alert limit of ${formatMoney(d.thresholdMinor, d.currency)}.`,
  }),
  [NotificationType.OTP]: (d) => ({
    subject: 'Your verification code',
    body: `Your verification code is ${d.code}. It expires in ${d.expiresInMinutes ?? 5} minutes. Never share this code with anyone.`,
  }),
  [NotificationType.FRAUD_ALERT]: (d) => ({
    subject: 'Suspicious activity on your account',
    body: `We blocked a ${formatMoney(d.amountMinor, d.currency)} transaction on account ${maskAccount(d.accountNumber)}${d.merchant ? ` at ${d.merchant}` : ''}. If this was not you, call us right away.`,
  }),
};

// Fields each template needs. Checked before rendering so a bad event fails clearly.
export const REQUIRED_FIELDS = {
  [NotificationType.TRANSACTION_ALERT]: ['amountMinor', 'currency', 'accountNumber', 'direction'],
  [NotificationType.PAYMENT_RECEIVED]: ['amountMinor', 'currency', 'accountNumber'],
  [NotificationType.PAYMENT_FAILED]: ['amountMinor', 'currency'],
  [NotificationType.LOW_BALANCE]: ['balanceMinor', 'thresholdMinor', 'currency', 'accountNumber'],
  [NotificationType.OTP]: ['code'],
  [NotificationType.FRAUD_ALERT]: ['amountMinor', 'currency', 'accountNumber'],
};

export function renderTemplate(type, data) {
  const template = templates[type];
  if (!template) throw new Error(`Unknown notification type: ${type}`);

  const missing = (REQUIRED_FIELDS[type] ?? []).filter((field) => data?.[field] === undefined);
  if (missing.length > 0) {
    throw new Error(`Missing fields for ${type}: ${missing.join(', ')}`);
  }
  const invalid = invalidFields(data);
  if (invalid.length > 0) {
    throw new Error(`Invalid fields for ${type}: ${invalid.join(', ')}`);
  }
  return template(data);
}

// Types are checked here because `data` arrives as free-form JSON: a string
// amount or a made-up currency must be a clean 422, not a crash or "NaN" money.
function invalidFields(data) {
  const invalid = [];
  for (const field of ['amountMinor', 'balanceMinor', 'thresholdMinor']) {
    if (data[field] !== undefined && (!Number.isSafeInteger(data[field]) || data[field] < 0)) {
      invalid.push(`${field} (non-negative integer minor units)`);
    }
  }
  if (data.currency !== undefined && !isValidCurrency(data.currency)) {
    invalid.push('currency (ISO 4217 code, e.g. CAD)');
  }
  if (data.direction !== undefined && !['DEBIT', 'CREDIT'].includes(data.direction)) {
    invalid.push('direction (DEBIT or CREDIT)');
  }
  if (
    data.accountNumber !== undefined &&
    !/^[A-Za-z0-9-]{4,34}$/.test(String(data.accountNumber))
  ) {
    invalid.push('accountNumber');
  }
  if (data.code !== undefined && !/^[A-Za-z0-9]{1,10}$/.test(String(data.code))) {
    invalid.push('code');
  }
  return invalid;
}

const SUPPORTED_CURRENCIES = new Set(Intl.supportedValuesOf('currency'));

function isValidCurrency(currency) {
  return typeof currency === 'string' && SUPPORTED_CURRENCIES.has(currency);
}
