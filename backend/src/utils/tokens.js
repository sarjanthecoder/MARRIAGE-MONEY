import crypto from 'crypto';

export function generateSecureToken(bytes = 24) {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export function generateEventId(date = new Date()) {
  const year = date.getFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `EVT-${year}-${suffix}`;
}

export function generateUniqueMemberId(serialNumber = null, date = new Date()) {
  const year = date.getFullYear();
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  const seqPart = serialNumber ? String(serialNumber).padStart(4, '0') : crypto.randomBytes(2).toString('hex').toUpperCase();
  return `MEM-${year}-${seqPart}-${rand}`;
}

export function formatISTDateAndTime(dateInput = new Date()) {
  const d = new Date(dateInput);
  const paymentDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d); // YYYY-MM-DD in IST
  const paymentTimestampDisplay = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(d);
  return {
    paymentDate,
    paymentTimestamp: d.toISOString(),
    paymentTimestampDisplay,
  };
}

export function generatePrefixedId(prefix, bytes = 6) {
  return `${prefix}-${crypto.randomBytes(bytes).toString('hex').toUpperCase()}`;
}

export function formatReceiptNumber(serialNumber) {
  return `RCP-${String(serialNumber).padStart(6, '0')}`;
}

export function timingSafeEqualHex(a, b) {
  if (!a || !b) return false;
  const bufA = Buffer.from(String(a), 'utf8');
  const bufB = Buffer.from(String(b), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
