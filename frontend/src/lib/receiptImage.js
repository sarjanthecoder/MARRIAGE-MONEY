import { formatINR } from './format.js';

const THANK_YOU = {
  en: 'Thank you for your warm contribution!',
  ta: 'உங்கள் அன்பான மொய் பெறப்பட்டது. மிக்க நன்றி!',
  hi: 'आपके स्नेहपूर्ण योगदान के लिए धन्यवाद!',
  te: 'మీ ఆత్మీయ కానుకకు హృదయపూర్வక ధన్యవాదాలు!',
  kn: 'ನಿಮ್ಮ ಪ್ರೀತಿಯ ಕಾಣಿಕೆಗೆ ಹೃತ್ಪೂರ್ವಕ ಧನ್ಯವಾದಗಳು!',
  ml: 'നിങ്ങളുടെ സ്നേഹപൂർണ്ണമായ സംഭാവനയ്ക്ക് നന്ദി!',
};

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapText(ctx, text, maxWidth) {
  const words = String(text || '').split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Renders a high-resolution (1080px wide) royal MandapamPro Invoice/Receipt PNG
 * directly onto an HTML5 Canvas — supports Tamil, Hindi, Telugu, Kannada, Malayalam & English
 * with zero external printer or server dependency (works offline too!).
 */
export function renderReceiptToCanvas({
  mandapamName = 'MandapamPro',
  mandapamLocation = '',
  eventName = 'Family Function',
  eventDate = '',
  receiptNumber = 'RCP-000001',
  serialNumber = 1,
  uniqueMemberId = '',
  utrNumber = '',
  paymentDate = '',
  paymentTimestampDisplay = '',
  guestName = 'Guest',
  nativePlace = '',
  cashAmountPaise = 0,
  onlineAmountPaise = 0,
  externalUpiAmountPaise = 0,
  gifts = [],
  expenseSponsorship = null,
  paymentStatus = 'CONFIRMED',
  providerReference = 'CASH-CONFIRMED',
  language = 'ta',
  isDuplicate = false,
  createdAt = null,
}) {
  const giftsList = Array.isArray(gifts) ? gifts : [];
  const extraGiftHeight = giftsList.length > 0 ? 75 + giftsList.length * 42 : 0;
  const extraExpenseHeight = expenseSponsorship ? 90 : 0;

  const W = 1080;
  const H = 1440 + extraGiftHeight + extraExpenseHeight;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // 1. Warm Ivory Canvas Background
  ctx.fillStyle = '#FAF7F2';
  ctx.fillRect(0, 0, W, H);

  // Outer Royal Gold Double Frame
  ctx.strokeStyle = '#800020';
  ctx.lineWidth = 10;
  drawRoundedRect(ctx, 28, 28, W - 56, H - 56, 30);
  ctx.stroke();

  ctx.strokeStyle = '#D4A437';
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, 44, 44, W - 88, H - 88, 22);
  ctx.stroke();

  // 2. Royal Maroon Header Band
  const headerGrad = ctx.createLinearGradient(0, 56, W, 315);
  headerGrad.addColorStop(0, '#79091D');
  headerGrad.addColorStop(0.55, '#800020');
  headerGrad.addColorStop(1, '#650019');
  ctx.fillStyle = headerGrad;
  drawRoundedRect(ctx, 56, 56, W - 112, 265, 18);
  ctx.fill();

  // Golden Accent Bottom Strip under Header
  ctx.fillStyle = '#F4B942';
  ctx.fillRect(56, 309, W - 112, 12);

  // Ornamental Gold Mandapam Crown Icon (Center Top)
  ctx.fillStyle = '#F4B942';
  ctx.beginPath();
  ctx.moveTo(W / 2, 76);
  ctx.lineTo(W / 2 + 12, 95);
  ctx.lineTo(W / 2 - 12, 95);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(W / 2 - 44, 98, 88, 5);

  // Brand Tagline
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFF0C7';
  ctx.font = '700 22px "Plus Jakarta Sans", "Segoe UI", sans-serif';
  ctx.fillText('MANDAPAMPRO®  •  TRADITION MEETS TECHNOLOGY', W / 2, 138);

  // Mandapam Hall Name
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 44px "Playfair Display", Georgia, serif';
  ctx.fillText(String(mandapamName || 'MandapamPro').slice(0, 36), W / 2, 198);

  if (mandapamLocation) {
    ctx.fillStyle = '#FFF0C7';
    ctx.font = '500 22px Manrope, "Segoe UI", sans-serif';
    ctx.fillText(mandapamLocation, W / 2, 234);
  }

  // Verified Pill Badge
  drawRoundedRect(ctx, W / 2 - 220, 250, 440, 44, 22);
  ctx.fillStyle = isDuplicate ? '#B91C1C' : '#F4B942';
  ctx.fill();
  ctx.fillStyle = isDuplicate ? '#FFFFFF' : '#650019';
  ctx.font = '800 20px "Plus Jakarta Sans", "Segoe UI", sans-serif';
  ctx.fillText(
    isDuplicate ? 'DUPLICATE INVOICE COPY' : 'VERIFIED MOI & CONTRIBUTION INVOICE',
    W / 2,
    279
  );

  // 3. Event Details Card
  let y = 358;
  ctx.fillStyle = '#FFF9EF';
  drawRoundedRect(ctx, 76, y, W - 152, 162, 18);
  ctx.fill();
  ctx.strokeStyle = '#E8DED1';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#746A65';
  ctx.font = '700 17px Manrope, "Segoe UI", sans-serif';
  ctx.fillText('EVENT / FUNCTION NAME', W / 2, y + 30);

  ctx.fillStyle = '#650019';
  ctx.font = '800 34px "Plus Jakarta Sans", "Noto Sans Tamil", "Segoe UI", sans-serif';
  ctx.fillText(String(eventName || 'Event').slice(0, 42), W / 2, y + 68);

  const displayStamp =
    paymentTimestampDisplay ||
    new Date(createdAt || Date.now()).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    });

  ctx.fillStyle = '#554C47';
  ctx.font = '600 21px Manrope, "Segoe UI", sans-serif';
  ctx.fillText(`Date & Timestamp: ${displayStamp}`, W / 2, y + 106);

  const memberIdStr = uniqueMemberId || `MEM-${receiptNumber}`;
  ctx.fillStyle = '#800020';
  ctx.font = '700 20px Consolas, monospace';
  ctx.fillText(`Unique ID: ${memberIdStr}  |  S.No: #${serialNumber}  |  ${receiptNumber}`, W / 2, y + 142);

  // 4. Guest Information Box
  y += 186;
  ctx.fillStyle = '#FFFFFF';
  drawRoundedRect(ctx, 76, y, W - 152, 232, 18);
  ctx.fill();
  ctx.strokeStyle = '#E8DED1';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#746A65';
  ctx.font = '700 17px Manrope, "Segoe UI", sans-serif';
  ctx.fillText('GUEST NAME', 112, y + 38);
  ctx.fillStyle = '#241B1B';
  ctx.font = '800 33px "Plus Jakarta Sans", "Noto Sans Tamil", "Segoe UI", sans-serif';
  ctx.fillText(String(guestName || 'Guest').slice(0, 34), 112, y + 78);

  ctx.fillStyle = '#746A65';
  ctx.font = '700 17px Manrope, "Segoe UI", sans-serif';
  ctx.fillText('NATIVE PLACE / OOR', 112, y + 116);
  ctx.fillStyle = '#800020';
  ctx.font = '700 26px Manrope, "Noto Sans Tamil", "Segoe UI", sans-serif';
  ctx.fillText(String(nativePlace || '—').slice(0, 40), 112, y + 148);

  // Dedicated UTR Number Strip inside Guest/Payment Card
  const displayUtr = utrNumber || providerReference || 'CASH-CONFIRMED';
  ctx.fillStyle = '#FFF9EF';
  drawRoundedRect(ctx, 108, y + 166, W - 216, 48, 12);
  ctx.fill();
  ctx.strokeStyle = '#D4A437';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#746A65';
  ctx.font = '700 18px Manrope, "Segoe UI", sans-serif';
  ctx.fillText('UTR / TRANSACTION REF:', 126, y + 196);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#650019';
  ctx.font = '800 22px Consolas, monospace';
  ctx.fillText(String(displayUtr).slice(0, 30), W - 126, y + 197);

  // 5. Monetary Breakdown Box
  y += 256;
  const cash = Number(cashAmountPaise || 0);
  const verifiedUpi = Number(onlineAmountPaise || 0);
  const extUpi = Number(externalUpiAmountPaise || 0);
  const totalMoney = cash + verifiedUpi + extUpi;

  ctx.fillStyle = '#FFFFFF';
  drawRoundedRect(ctx, 76, y, W - 152, 230, 18);
  ctx.fill();
  ctx.strokeStyle = '#D4A437';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  let rowY = y + 48;
  const drawRow = (label, value, highlight = false) => {
    ctx.textAlign = 'left';
    ctx.fillStyle = highlight ? '#650019' : '#554C47';
    ctx.font = highlight
      ? '800 28px "Plus Jakarta Sans", "Segoe UI", sans-serif'
      : '600 24px Manrope, "Segoe UI", sans-serif';
    ctx.fillText(label, 112, rowY);

    ctx.textAlign = 'right';
    ctx.fillStyle = highlight ? '#15803D' : '#241B1B';
    ctx.font = highlight
      ? '800 38px "Plus Jakarta Sans", "Segoe UI", sans-serif'
      : '700 26px Manrope, "Segoe UI", sans-serif';
    ctx.fillText(value, W - 112, rowY);
    rowY += highlight ? 48 : 42;
  };

  if (cash > 0) drawRow('Confirmed Cash Contribution', formatINR(cash));
  if (verifiedUpi > 0) drawRow('Verified UPI (Razorpay)', formatINR(verifiedUpi));
  if (extUpi > 0) drawRow('UPI Contribution (Recorded)', formatINR(extUpi));
  if (totalMoney === 0) drawRow('Monetary Contribution', '₹0 (Gifts / Sponsorship)');

  // Divider
  ctx.strokeStyle = '#E8DED1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(112, y + 148);
  ctx.lineTo(W - 112, y + 148);
  ctx.stroke();

  rowY = y + 202;
  drawRow('TOTAL MONETARY MOI', formatINR(totalMoney), true);
  y += 256;

  // 6. Optional Gifts & Seer Varisai Card
  if (giftsList.length > 0) {
    const gh = 68 + giftsList.length * 40;
    ctx.fillStyle = '#F7F5FF';
    drawRoundedRect(ctx, 76, y, W - 152, gh, 16);
    ctx.fill();
    ctx.strokeStyle = '#DDD6FE';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#4338CA';
    ctx.font = '800 20px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText('GIFTS & SEER VARISAI (TRACKED SEPARATELY)', 112, y + 38);

    let gy = y + 76;
    ctx.fillStyle = '#241B1B';
    ctx.font = '600 22px Manrope, "Noto Sans Tamil", "Segoe UI", sans-serif';
    for (const g of giftsList) {
      ctx.fillText(`• ${g.name} (${g.category || 'Gift'}) × ${g.quantity || 1} ${g.unit || ''}`, 112, gy);
      gy += 40;
    }
    y += gh + 24;
  }

  // 7. Optional Expense Sponsorship Card
  if (expenseSponsorship) {
    ctx.fillStyle = '#EFF6FF';
    drawRoundedRect(ctx, 76, y, W - 152, 82, 16);
    ctx.fill();
    ctx.strokeStyle = '#BFDBFE';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#1D4ED8';
    ctx.font = '700 22px Manrope, "Segoe UI", sans-serif';
    ctx.fillText(
      `Sponsored Expense: ${expenseSponsorship.category} — ${formatINR(expenseSponsorship.amountPaise)}`,
      112,
      y + 50
    );
    y += 106;
  }

  // 8. Status & Reference Bar
  ctx.fillStyle = '#E7F6EC';
  drawRoundedRect(ctx, 76, y, W - 152, 74, 14);
  ctx.fill();
  ctx.strokeStyle = '#BBF7D0';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#15803D';
  ctx.font = '800 22px "Plus Jakarta Sans", "Segoe UI", sans-serif';
  ctx.fillText(`✓ STATUS: ${String(paymentStatus || 'CONFIRMED').toUpperCase()}`, 112, y + 45);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#3F6212';
  ctx.font = '600 20px Consolas, monospace';
  ctx.fillText(`Ref: ${String(providerReference || 'CASH').slice(0, 26)}`, W - 112, y + 45);

  // 9. Cultural Thank-You Blessing (Tamil + English)
  y += 124;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#800020';
  ctx.font = '700 27px "Noto Sans Tamil", "Segoe UI", sans-serif';
  const primaryMsg = THANK_YOU[language] || THANK_YOU.ta;
  const wrapped = wrapText(ctx, primaryMsg, W - 160);
  wrapped.forEach((ln, i) => ctx.fillText(ln, W / 2, y + i * 36));

  if (language !== 'en') {
    ctx.fillStyle = '#746A65';
    ctx.font = '600 22px Manrope, "Segoe UI", sans-serif';
    ctx.fillText(THANK_YOU.en, W / 2, y + wrapped.length * 36 + 10);
  }

  // 10. Footer Branding
  ctx.fillStyle = '#746A65';
  ctx.font = '600 18px Manrope, "Segoe UI", sans-serif';
  ctx.fillText(
    'Digital Invoice Generated by MandapamPro® (Innovation Hacks) • Paperless Eco-Receipt',
    W / 2,
    H - 72
  );

  return canvas;
}

export function generateReceiptPngDataUrl(receiptData) {
  const canvas = renderReceiptToCanvas(receiptData);
  return canvas.toDataURL('image/png');
}

export function buildReceiptFilename(receiptData) {
  const safeGuest = String(receiptData.guestName || 'Guest')
    .replace(/[^a-zA-Z0-9\u0B80-\u0BFF]+/g, '_')
    .slice(0, 24);
  const dup = receiptData.isDuplicate ? '_COPY' : '';
  return `MandapamPro_${receiptData.receiptNumber || 'INV'}_${safeGuest}${dup}.png`;
}

/**
 * Automatically downloads the rendered PNG Invoice Photo to the user's device.
 */
export function downloadReceiptImage(receiptData) {
  const dataUrl = generateReceiptPngDataUrl(receiptData);
  const filename = buildReceiptFilename(receiptData);
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  return { dataUrl, filename };
}

/**
 * Shares the PNG Invoice Photo directly on mobile (Web Share API) or opens WhatsApp with receipt summary.
 */
export async function shareReceiptImage(receiptData) {
  const canvas = renderReceiptToCanvas(receiptData);
  const filename = buildReceiptFilename(receiptData);

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  const file = blob ? new File([blob], filename, { type: 'image/png' }) : null;

  const totalPaise =
    Number(receiptData.cashAmountPaise || 0) +
    Number(receiptData.onlineAmountPaise || 0) +
    Number(receiptData.externalUpiAmountPaise || 0);

  const caption = `*${receiptData.mandapamName || 'MandapamPro'}* — ${receiptData.eventName || 'Event'}\nReceipt No: ${receiptData.receiptNumber}\nGuest: ${receiptData.guestName} (${receiptData.nativePlace})\nTotal Moi: ${formatINR(totalPaise)}\nஉங்கள் அன்பான மொய் பெறப்பட்டது. மிக்க நன்றி!`;

  if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
    await navigator.share({
      title: `MandapamPro Invoice ${receiptData.receiptNumber}`,
      text: caption,
      files: [file],
    });
    return { sharedNative: true };
  }

  // Fallback: Download the PNG photo AND open WhatsApp web/app message
  downloadReceiptImage(receiptData);
  const phone = String(receiptData.guestPhone || '').replace(/\D/g, '');
  const waUrl = phone
    ? `https://wa.me/${phone.length === 10 ? `91${phone}` : phone}?text=${encodeURIComponent(caption)}`
    : `https://wa.me/?text=${encodeURIComponent(caption)}`;
  window.open(waUrl, '_blank', 'noopener,noreferrer');
  return { sharedNative: false, openedWhatsApp: true };
}
