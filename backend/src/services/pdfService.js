import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import PDFDocument from 'pdfkit';
import { formatINRAscii, formatINR } from '../utils/money.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Resolves a Unicode Indic + Latin font for Tamil / Hindi / Regional A4 PDF rendering.
 * Priority:
 *  1. Bundled backend/fonts/NotoSansTamil-Regular.ttf or NotoSans-Regular.ttf
 *  2. Windows Pan-Indic font C:\Windows\Fonts\Nirmala.ttc (supports Tamil, Devanagari, Telugu, Kannada, Malayalam & Latin)
 *  3. Linux Noto fonts if deployed on Ubuntu/Alpine
 *  4. Built-in Helvetica fallback for pure English reports
 */
function resolveUnicodeFont() {
  const candidates = [
    { path: path.resolve(__dirname, '../../fonts/NotoSansTamil-Regular.ttf'), family: null },
    { path: path.resolve(__dirname, '../../fonts/Nirmala.ttf'), family: null },
    { path: 'C:\\Windows\\Fonts\\Nirmala.ttc', family: 'NirmalaUI' },
    { path: '/usr/share/fonts/truetype/noto/NotoSansTamil-Regular.ttf', family: null },
    { path: '/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf', family: null },
  ];
  for (const c of candidates) {
    if (fs.existsSync(c.path)) {
      return c;
    }
  }
  return null;
}

const REPORT_LABELS = {
  en: {
    traditionalTitle: 'TRADITIONAL MOI CONTRIBUTION REPORT',
    detailedTitle: 'DETAILED EVENT CONTRIBUTION REPORT',
    event: 'Event',
    host: 'Host',
    date: 'Date',
    eventId: 'Event ID',
    serial: 'S.No',
    name: 'Guest Name',
    place: 'Native Place',
    amount: 'Amount',
    cash: 'Cash',
    upi: 'UPI',
    gifts: 'Gifts',
    time: 'Time',
    summaryTitle: 'Financial & Contribution Summary',
    totalEntries: 'Total Contribution Entries',
    cashTotal: 'Confirmed Cash Total',
    verifiedUpi: 'Razorpay Verified UPI Total',
    externalUpi: 'External Manual UPI Total',
    totalMoney: 'Total Monetary Contributions',
    giftsSummary: 'Gifts & Seer Varisai (Separate from Money)',
    expensesSummary: 'Sponsored Event Expenses',
    pendingSummary: 'Pending / Failed Payments',
  },
  ta: {
    traditionalTitle: 'பாரம்பரிய மொய் விவர அறிக்கை',
    detailedTitle: 'விரிவான நிகழ்ச்சி மொய் & பரிசு அறிக்கை',
    event: 'நிகழ்ச்சி',
    host: 'நிகழ்ச்சி நடத்துபவர்',
    date: 'தேதி',
    eventId: 'நிகழ்ச்சி எண்',
    serial: 'வ.எண்',
    name: 'பெயர்',
    place: 'ஊர்',
    amount: 'தொகை',
    cash: 'ரொக்கம்',
    upi: 'யூபிஐ (UPI)',
    gifts: 'பரிசுகள்',
    time: 'நேரம்',
    summaryTitle: 'நிதி மற்றும் மொய் சுருக்கம்',
    totalEntries: 'மொத்த பதிவுகள்',
    cashTotal: 'உறுதிசெய்யப்பட்ட ரொக்கம்',
    verifiedUpi: 'Razorpay உறுதிசெய்யப்பட்ட UPI',
    externalUpi: 'வெளிப்புற UPI பதிவுகள்',
    totalMoney: 'மொத்த பண வசூல்',
    giftsSummary: 'பரிசுகள் & சீர்வரிசை (பணத்தில் சேர்க்கப்படவில்லை)',
    expensesSummary: 'நிகழ்ச்சி செலவு உதவிகள்',
    pendingSummary: 'நிலுவை / தோல்வி கட்டணங்கள்',
  },
  bilingual: {
    traditionalTitle: 'TRADITIONAL MOI REPORT / பாரம்பரிய மொய் அறிக்கை',
    detailedTitle: 'DETAILED MOI REPORT / விரிவான மொய் அறிக்கை',
    event: 'Event / நிகழ்ச்சி',
    host: 'Host / நடத்துபவர்',
    date: 'Date / தேதி',
    eventId: 'Event ID',
    serial: 'S.No',
    name: 'Name / பெயர்',
    place: 'Place / ஊர்',
    amount: 'Amount / தொகை',
    cash: 'Cash / ரொக்கம்',
    upi: 'UPI',
    gifts: 'Gifts / பரிசு',
    time: 'Time',
    summaryTitle: 'Financial Summary / நிதி சுருக்கம்',
    totalEntries: 'Total Entries / மொத்த பதிவுகள்',
    cashTotal: 'Confirmed Cash / ரொக்கம்',
    verifiedUpi: 'Verified UPI (Razorpay)',
    externalUpi: 'Manual External UPI',
    totalMoney: 'Total Money / மொத்த பணம்',
    giftsSummary: 'Gifts & Seer Varisai (Est. Value Separate)',
    expensesSummary: 'Sponsored Expenses',
    pendingSummary: 'Pending / Failed Payments',
  },
};

/**
 * Generates an A4 PDF Buffer on-demand with proper page breaks, repeated headers,
 * embedded Indic font support (Tamil/Hindi/Bilingual), page numbers, and accurate totals.
 */
export async function generateEventPdfBuffer({
  organization,
  event,
  summary,
  contributions = [],
  expenses = [],
  settlementOverview = null,
  reportType = 'detailed', // traditional | detailed | cash_only | upi_only | gifts_only | expenses | settlement
  language = 'en', // en | ta | bilingual
}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 40,
      bufferPages: true,
      info: {
        Title: `${event.eventName} - MandapamPro Report`,
        Author: 'MandapamPro by Innovation Hacks',
      },
    });

    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const unicodeFont = resolveUnicodeFont();
    let baseFont = 'Helvetica';
    let boldFont = 'Helvetica-Bold';
    let useAsciiCurrency = true;

    if (unicodeFont) {
      try {
        if (unicodeFont.family) {
          doc.registerFont('MandapamUnicode', unicodeFont.path, unicodeFont.family);
        } else {
          doc.registerFont('MandapamUnicode', unicodeFont.path);
        }
        baseFont = 'MandapamUnicode';
        boldFont = 'MandapamUnicode';
        useAsciiCurrency = false;
      } catch {
        // fallback cleanly to Helvetica
      }
    }

    const fmtMoney = (paise) => (useAsciiCurrency ? formatINRAscii(paise) : formatINR(paise));
    const labels = REPORT_LABELS[language] || REPORT_LABELS.en;
    const isTraditional = reportType === 'traditional';

    // Filter rows by reportType
    let rows = contributions.filter((c) => c.paymentStatus !== 'failed' && c.paymentStatus !== 'expired');
    if (reportType === 'cash_only') {
      rows = rows.filter((c) => Number(c.cashAmountPaise || 0) > 0);
    } else if (reportType === 'upi_only') {
      rows = rows.filter(
        (c) =>
          (Number(c.onlineAmountPaise || 0) > 0 && c.paymentStatus === 'captured') ||
          Number(c.externalUpiAmountPaise || 0) > 0
      );
    } else if (reportType === 'gifts_only') {
      rows = rows.filter((c) => Array.isArray(c.gifts) && c.gifts.length > 0);
    }

    const PAGE_WIDTH = doc.page.width - 80;

    // -------------------------------------------------------------------------
    // Header Band (Royal Maroon + Gold Identity)
    // -------------------------------------------------------------------------
    doc.rect(40, 32, PAGE_WIDTH, 76).fill('#79091D');
    doc.rect(40, 108, PAGE_WIDTH, 4).fill('#F4B942');

    doc.fillColor('#F4B942').font(boldFont).fontSize(10).text('MANDAPAMPRO — TRADITION MEETS TECHNOLOGY', 56, 44);
    doc.fillColor('#FFFFFF').font(boldFont).fontSize(17).text(organization.mandapamName || 'Mandapam', 56, 60);
    doc
      .fillColor('#FFF0C7')
      .font(baseFont)
      .fontSize(9.5)
      .text(
        `${organization.district || ''}${organization.state ? `, ${organization.state}` : ''}  |  ${
          isTraditional ? labels.traditionalTitle : labels.detailedTitle
        }`,
        56,
        84
      );

    // Event Meta Block
    doc.y = 124;
    doc.rect(40, 122, PAGE_WIDTH, 60).fillAndStroke('#FFF9EF', '#E8DED1');
    doc.fillColor('#241B1B').font(boldFont).fontSize(11).text(`${labels.event}: ${event.eventName}`, 52, 132);
    doc
      .font(baseFont)
      .fontSize(9.5)
      .fillColor('#554C47')
      .text(`${labels.host}: ${event.hostName || '-'}`, 52, 150)
      .text(`${labels.eventId}: ${event.eventId}`, 320, 132)
      .text(
        `${labels.date}: ${
          event.eventDate ? new Date(event.eventDate).toLocaleDateString('en-IN') : '-'
        }  |  Status: ${String(event.status || '').toUpperCase()}`,
        320,
        150
      );

    doc.y = 196;

    // -------------------------------------------------------------------------
    // Table Renderer with Automatic A4 Page Breaks & Repeated Headers
    // -------------------------------------------------------------------------
    const columns = isTraditional
      ? [
          { key: 'serial', label: labels.serial, x: 40, w: 50, align: 'left' },
          { key: 'name', label: labels.name, x: 90, w: 205, align: 'left' },
          { key: 'place', label: labels.place, x: 295, w: 150, align: 'left' },
          { key: 'amount', label: labels.amount, x: 445, w: 110, align: 'right' },
        ]
      : [
          { key: 'serial', label: labels.serial, x: 40, w: 38, align: 'left' },
          { key: 'name', label: labels.name, x: 78, w: 112, align: 'left' },
          { key: 'place', label: labels.place, x: 190, w: 85, align: 'left' },
          { key: 'cash', label: labels.cash, x: 275, w: 68, align: 'right' },
          { key: 'upi', label: labels.upi, x: 343, w: 68, align: 'right' },
          { key: 'gifts', label: labels.gifts, x: 411, w: 94, align: 'left' },
          { key: 'time', label: labels.time, x: 505, w: 50, align: 'right' },
        ];

    const drawTableHeader = (yPos) => {
      doc.rect(40, yPos, PAGE_WIDTH, 24).fill('#800020');
      doc.fillColor('#FFFFFF').font(boldFont).fontSize(8.8);
      for (const col of columns) {
        doc.text(col.label, col.x + 4, yPos + 7, { width: col.w - 8, align: col.align });
      }
      return yPos + 24;
    };

    let y = drawTableHeader(doc.y);

    rows.forEach((c, idx) => {
      if (y > doc.page.height - 90) {
        doc.addPage();
        y = drawTableHeader(48);
      }
      const rowBg = idx % 2 === 0 ? '#FFFFFF' : '#FAF7F2';
      doc.rect(40, y, PAGE_WIDTH, 22).fill(rowBg);
      doc.moveTo(40, y + 22).lineTo(40 + PAGE_WIDTH, y + 22).strokeColor('#E8DED1').lineWidth(0.5).stroke();

      const cash = Number(c.cashAmountPaise || 0);
      const upi =
        (c.paymentStatus === 'captured' ? Number(c.onlineAmountPaise || 0) : 0) +
        Number(c.externalUpiAmountPaise || 0);
      const total = cash + upi;
      const giftText =
        Array.isArray(c.gifts) && c.gifts.length > 0
          ? c.gifts.map((g) => `${g.name} x${g.quantity || 1}`).join(', ')
          : '-';
      const timeStr = c.createdAt
        ? new Date(c.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
        : '-';

      doc.fillColor('#241B1B').font(baseFont).fontSize(8.5);
      const values = {
        serial: String(c.serialNumber || idx + 1),
        name: String(c.guestName || '-'),
        place: String(c.nativePlace || '-'),
        amount: fmtMoney(total),
        cash: cash > 0 ? fmtMoney(cash) : '-',
        upi: upi > 0 ? fmtMoney(upi) : '-',
        gifts: giftText.slice(0, 32),
        time: timeStr,
      };

      for (const col of columns) {
        doc.text(values[col.key], col.x + 4, y + 6, {
          width: col.w - 8,
          align: col.align,
          lineBreak: false,
          ellipsis: true,
        });
      }
      y += 22;
    });

    if (rows.length === 0) {
      doc.fillColor('#746A65').font(baseFont).fontSize(10).text('No contribution records found for this filter.', 52, y + 12);
      y += 34;
    }

    // -------------------------------------------------------------------------
    // Financial Summary Section (Monetary Strictly Separate From Gift Estimates)
    // -------------------------------------------------------------------------
    if (y > doc.page.height - 230) {
      doc.addPage();
      y = 48;
    } else {
      y += 20;
    }

    const totalCash = Number(summary?.totalCashPaise || 0);
    const totalVerifiedUpi = Number(summary?.totalVerifiedUpiPaise || 0);
    const totalExternalUpi = Number(summary?.totalExternalUpiPaise || 0);
    const totalMoney = totalCash + totalVerifiedUpi + totalExternalUpi;

    doc.rect(40, y, PAGE_WIDTH, 24).fill('#FFF0C7');
    doc.fillColor('#650019').font(boldFont).fontSize(10.5).text(labels.summaryTitle, 50, y + 6);
    y += 28;

    const summaryLines = [
      [labels.totalEntries, String(summary?.totalContributionEntries || rows.length)],
      [labels.cashTotal, fmtMoney(totalCash)],
      [labels.verifiedUpi, fmtMoney(totalVerifiedUpi)],
      [labels.externalUpi, fmtMoney(totalExternalUpi)],
      [labels.totalMoney, fmtMoney(totalMoney)],
      [
        labels.giftsSummary,
        `${summary?.totalGiftItems || 0} items (Est. ${fmtMoney(summary?.estimatedGiftValuePaise || 0)})`,
      ],
      [labels.expensesSummary, fmtMoney(summary?.sponsoredExpensesPaise || 0)],
      [
        labels.pendingSummary,
        `Pending: ${summary?.pendingPaymentCount || 0}  |  Failed: ${summary?.failedPaymentCount || 0}`,
      ],
    ];

    if (settlementOverview?.breakdown) {
      summaryLines.push([
        'Online Net Settlement (Razorpay Route)',
        `${fmtMoney(settlementOverview.breakdown.netSettlementPaise)} (Settled: ${fmtMoney(
          settlementOverview.settledAmountPaise
        )})`,
      ]);
    }

    for (const [label, val] of summaryLines) {
      doc.fillColor('#554C47').font(baseFont).fontSize(9.2).text(label, 50, y, { width: 290 });
      doc.fillColor('#241B1B').font(boldFont).fontSize(9.5).text(val, 345, y, { width: 200, align: 'right' });
      y += 18;
    }

    // Sponsored Expenses Appendix if present
    if (expenses.length > 0 && (reportType === 'detailed' || reportType === 'expenses')) {
      if (y > doc.page.height - 120) {
        doc.addPage();
        y = 48;
      } else {
        y += 12;
      }
      doc.fillColor('#800020').font(boldFont).fontSize(10).text('Sponsored Event Expenses', 40, y);
      y += 16;
      for (const exp of expenses) {
        if (y > doc.page.height - 60) {
          doc.addPage();
          y = 48;
        }
        doc
          .fillColor('#241B1B')
          .font(baseFont)
          .fontSize(8.8)
          .text(
            `• ${exp.category} — ${exp.sponsorName || 'Sponsor'} (${exp.paymentRecipient === 'vendor' ? 'Paid to Vendor' : 'Received by Host'})`,
            48,
            y,
            { width: 380 }
          )
          .text(fmtMoney(exp.amountPaise || 0), 430, y, { width: 120, align: 'right' });
        y += 16;
      }
    }

    // -------------------------------------------------------------------------
    // Page Numbers & Footer on Every Page
    // -------------------------------------------------------------------------
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      doc
        .fillColor('#746A65')
        .font(baseFont)
        .fontSize(8)
        .text(
          `Generated by MandapamPro (Innovation Hacks)  •  ${new Date().toLocaleString('en-IN')}`,
          40,
          doc.page.height - 32,
          { width: 360 }
        )
        .text(`Page ${i + 1} of ${range.count}`, 410, doc.page.height - 32, {
          width: 145,
          align: 'right',
        });
    }

    doc.end();
  });
}
