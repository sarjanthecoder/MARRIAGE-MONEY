export function maskBankAccount(accountNumber) {
  const digits = String(accountNumber || '').replace(/\s+/g, '');
  if (digits.length <= 4) return 'XXXX';
  return `${'X'.repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

export function maskPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 4) return 'XXXX';
  return `${digits.slice(0, 2)}${'X'.repeat(Math.max(4, digits.length - 4))}${digits.slice(-2)}`;
}

export function normalizeText(text) {
  return String(text || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}
