/**
 * ESC/POS Thermal Printer Command Builder (58mm = 32 chars, 80mm = 48 chars).
 * Produces raw ESC/POS bytes for USB/Network thermal receipt printers, plus
 * UTF-8 / rasterization hint flags for Tamil & Indian regional scripts.
 */

const ESC = 0x1b;
const GS = 0x1d;

const CMD = {
  INIT: Buffer.from([ESC, 0x40]),
  ALIGN_LEFT: Buffer.from([ESC, 0x61, 0x00]),
  ALIGN_CENTER: Buffer.from([ESC, 0x61, 0x01]),
  BOLD_ON: Buffer.from([ESC, 0x45, 0x01]),
  BOLD_OFF: Buffer.from([ESC, 0x45, 0x00]),
  DOUBLE_SIZE_ON: Buffer.from([GS, 0x21, 0x11]),
  NORMAL_SIZE: Buffer.from([GS, 0x21, 0x00]),
  FEED_AND_CUT: Buffer.from([ESC, 0x64, 0x04, GS, 0x56, 0x42, 0x00]),
};

function separator(width) {
  return '-'.repeat(width) + '\n';
}

export function buildEscPosBuffer(receiptPayload) {
  const widthMm = Number(receiptPayload?.paperWidthMm || 80);
  const cols = widthMm === 58 ? 32 : 48;
  const parts = [CMD.INIT, CMD.ALIGN_CENTER, CMD.BOLD_ON, CMD.DOUBLE_SIZE_ON];

  parts.push(Buffer.from('MANDAPAMPRO\n', 'utf8'));
  parts.push(CMD.NORMAL_SIZE);
  parts.push(Buffer.from(`${receiptPayload?.header?.mandapamName || 'Mandapam'}\n`, 'utf8'));
  parts.push(CMD.BOLD_OFF);

  if (receiptPayload?.isDuplicate) {
    parts.push(CMD.BOLD_ON);
    parts.push(Buffer.from('*** DUPLICATE COPY ***\n', 'utf8'));
    parts.push(CMD.BOLD_OFF);
  }

  parts.push(Buffer.from(separator(cols), 'utf8'));
  parts.push(CMD.BOLD_ON);
  parts.push(Buffer.from(`${String(receiptPayload?.header?.eventName || 'EVENT').toUpperCase()}\n`, 'utf8'));
  parts.push(CMD.BOLD_OFF);
  parts.push(Buffer.from(separator(cols), 'utf8'));

  parts.push(CMD.ALIGN_LEFT);
  const lines = receiptPayload?.lines || [];
  // Skip first 2 header lines already printed centered
  for (const line of lines.slice(2)) {
    parts.push(Buffer.from(`${line}\n`, 'utf8'));
  }

  parts.push(Buffer.from(separator(cols), 'utf8'));
  parts.push(CMD.ALIGN_CENTER);
  parts.push(Buffer.from('Powered by MandapamPro (Innovation Hacks)\n', 'utf8'));
  parts.push(CMD.FEED_AND_CUT);

  return Buffer.concat(parts);
}
