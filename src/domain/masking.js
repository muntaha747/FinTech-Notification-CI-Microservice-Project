// Masks personal and financial data before it goes into a message or a log.
// A notification must never show a full account number.

export function maskAccount(account) {
  const digits = String(account ?? '').replace(/\s+/g, '');
  if (digits.length <= 4) return '****';
  return `****${digits.slice(-4)}`;
}

export function maskEmail(email) {
  const [user, domain] = String(email ?? '').split('@');
  if (!user || !domain) return '***';
  return `${user[0]}***@${domain}`;
}

export function maskPhone(phone) {
  const digits = String(phone ?? '').replace(/\D/g, '');
  if (digits.length < 4) return '***';
  return `***${digits.slice(-4)}`;
}

// Formats an amount in minor units (cents) as money, e.g. 125050 CAD -> "$1,250.50".
export function formatMoney(amountMinor, currency = 'CAD', locale = 'en-CA') {
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(amountMinor / 100);
}
