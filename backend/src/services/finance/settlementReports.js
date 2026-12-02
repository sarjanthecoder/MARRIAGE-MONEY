import fs from 'fs';
import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import { formatINR, formatINRAscii, paiseToRupees } from '../../utils/money.js';

function pickFont() {
  const p = 'C:\\Windows\\Fonts\\Nirmala.ttc';
  return fs.existsSync(p) ? { path: p, family: 'NirmalaUI' } : null;
}

/**
 * Administrative Settlement & 60:40 Commission report (Section 18).
 * Kept SEPARATE from guest-facing receipts and the traditional Tamil Moi ledger.
 * Never prints full bank account numbers (masked only).
 */
export function buildSettlementLines(d) {
  const m = d.metrics;
  const c = d.commissionRecord || d.provisionalCommission || {};
  return [
    ['Event', `${d.event.eventName} (${d.event.eventId})`],
    ['Event Date', d.event.eventDate || '-'],
    ['Mandapam', d.organization.mandapamName || '-'],
    ['Client', d.event.clientName || '-'],
    ['Total Cash Moi', m.cashMoiPaise],
    ['Total Direct UPI Moi (received directly by client)', m.directToClientUpiMoiPaise],
    ['Total Provider-Managed Digital Moi', m.providerManagedDigitalMoiPaise],
    ['Total Recorded Moi', m.totalMoiCollectedPaise],
    ['Pending Verification', m.pendingVerificationAmountPaise],
    ['Event Service Charge', m.serviceChargeAmountPaise],
    ['Service Charge Status', m.serviceChargeStatus],
    ['Service Charge Payment Ref', m.serviceChargePaymentReference || '-'],
    ['Taxes (GST)', m.applicableTaxesPaise],
    ['Gateway / Provider Fees', (c.gatewayFeePaise || 0) + (c.routeTransferFeePaise || 0) + (c.otherSettlementChargesPaise || 0)],
    ['Operational Cost Allocation', m.operationalCostPaise],
    [`Innovation Hacks Commission (${c.companySharePct ?? 60}%)`, m.innovationHacksCommissionPaise],
    [`Mandapam Commission (${c.mandapamSharePct ?? 40}%)`, m.mandapamOwnerCommissionPaise],
    ['Commission Settlement Status', m.commissionSettlementStatus],
    ['Available Digital Payout Balance', m.availableDigitalPayoutBalancePaise],
    ['Already Settled to Client', m.alreadySettledAmountPaise],
    ['Client Payout Amount', m.clientPayoutAmountPaise],
    ['Client Payout Status', m.clientPayoutStatus],
    ['Settlement References / UTR', (m.allSettlementReferences || []).join(', ') || '-'],
  ];
}

const MONEY_KEYS = /Moi|Verification|Charge$|Taxes|Fees|Cost|Commission \(|Balance|Settled to|Payout Amount/;
const isMoneyRow = (label, v) => typeof v === 'number' && MONEY_KEYS.test(label);

export async function generateSettlementPdfBuffer(d) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, bufferPages: true });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    let base = 'Helvetica';
    let bold = 'Helvetica-Bold';
    let ascii = true;
    const f = pickFont();
    if (f) {
      try {
        doc.registerFont('U', f.path, f.family);
        doc.registerFont('UB', f.path, `${f.family}-Bold`);
        base = 'U';
        bold = 'UB';
        ascii = false;
      } catch {
        /* fallback */
      }
    }
    const fmt = (p) => (ascii ? formatINRAscii(p) : formatINR(p, { includePaise: true }));
    const W = doc.page.width - 80;

    doc.rect(40, 32, W, 64).fill('#79091D');
    doc.rect(40, 96, W, 4).fill('#F4B942');
    doc.fillColor('#F4B942').font(bold).fontSize(10).text('MANDAPAMPRO - INNOVATION HACKS (ADMINISTRATIVE REPORT)', 56, 44);
    doc.fillColor('#FFFFFF').font(bold).fontSize(16).text('Settlement & 60:40 Commission Report', 56, 62);

    let y = 118;
    const rows = buildSettlementLines(d);
    rows.forEach(([label, value], i) => {
      if (y > doc.page.height - 120) {
        doc.addPage();
        y = 48;
      }
      doc.rect(40, y, W, 22).fill(i % 2 ? '#FAF7F2' : '#FFFFFF');
      doc.fillColor('#554C47').font(base).fontSize(9.2).text(label, 50, y + 6, { width: 300, lineBreak: false });
      doc.fillColor('#241B1B').font(bold).fontSize(9.2).text(isMoneyRow(label, value) ? fmt(value) : String(value), 330, y + 6, {
        width: 215,
        align: 'right',
        lineBreak: false,
        ellipsis: true,
      });
      y += 22;
    });

    y += 14;
    doc.fillColor('#800020').font(bold).fontSize(10).text('Beneficiaries (masked)', 40, y);
    y += 16;
    for (const b of d.beneficiaries || []) {
      doc.fillColor('#241B1B').font(base).fontSize(8.8).text(
        `${b.beneficiaryName} - ${b.allocationPercentage}% - ${b.destinationType} - ${b.maskedAccountNumber || b.upiId || '-'} - ${b.verificationStatus}`,
        48,
        y,
        { width: W - 16, lineBreak: false, ellipsis: true }
      );
      y += 15;
    }

    y += 10;
    doc.fillColor('#746A65').font(base).fontSize(8).text(
      'Note: Commission settlement is shown as settled only after payment-provider confirmation. Payout initiation is not a bank credit. Full bank account numbers are never included in this report.',
      40,
      y,
      { width: W }
    );

    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      const prev = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      doc.fillColor('#746A65').font(base).fontSize(8).text(
        `Generated by MandapamPro (Innovation Hacks) - ${new Date().toLocaleString('en-IN')} - Page ${i + 1} of ${range.count}`,
        40,
        doc.page.height - 30,
        { width: W, lineBreak: false }
      );
      doc.page.margins.bottom = prev;
    }
    doc.end();
  });
}

export async function generateSettlementExcelBuffer(d) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'MandapamPro by Innovation Hacks';
  const head = {
    font: { bold: true, color: { argb: 'FFFFFFFF' } },
    fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF800020' } },
  };
  const s = wb.addWorksheet('Settlement & 60-40 Commission');
  s.columns = [
    { header: 'Item', key: 'k', width: 52 },
    { header: 'Value', key: 'v', width: 38 },
  ];
  s.getRow(1).eachCell((c) => Object.assign(c, head));
  for (const [label, value] of buildSettlementLines(d)) {
    s.addRow({ k: label, v: isMoneyRow(label, value) ? paiseToRupees(value) : value });
  }

  const g = wb.addWorksheet('Moi Entries');
  g.columns = [
    { header: 'S.No', key: 'sn', width: 8 },
    { header: 'Guest Name', key: 'name', width: 24 },
    { header: 'Village / Town', key: 'place', width: 20 },
    { header: 'Method', key: 'method', width: 22 },
    { header: 'Amount (INR)', key: 'amt', width: 16 },
    { header: 'Status', key: 'status', width: 22 },
    { header: 'UTR / Reference', key: 'utr', width: 26 },
  ];
  g.getRow(1).eachCell((c) => Object.assign(c, head));
  for (const c of d.contributions || []) {
    const cash = Number(c.cashAmountPaise || 0);
    const direct = Number(c.externalUpiAmountPaise || 0);
    const prov = c.paymentStatus === 'captured' ? Number(c.onlineAmountPaise || 0) : 0;
    const method = prov ? 'Provider-Managed Digital' : direct ? 'Direct UPI' : cash ? 'Cash' : 'Gift';
    g.addRow({
      sn: c.serialNumber || '',
      name: c.guestName,
      place: c.nativePlace,
      method,
      amt: paiseToRupees(cash + direct + prov),
      status: c.paymentStatus,
      utr: c.utrNumber || c.providerReference || '',
    });
  }

  const p = wb.addWorksheet('Payouts');
  p.columns = [
    { header: 'Payout ID', key: 'id', width: 22 },
    { header: 'Beneficiary', key: 'b', width: 24 },
    { header: 'Destination (masked)', key: 'd', width: 24 },
    { header: 'Allocation %', key: 'a', width: 12 },
    { header: 'Amount (INR)', key: 'amt', width: 16 },
    { header: 'Status', key: 's', width: 18 },
    { header: 'Provider Transfer ID', key: 't', width: 24 },
    { header: 'UTR', key: 'u', width: 22 },
  ];
  p.getRow(1).eachCell((c) => Object.assign(c, head));
  for (const x of d.payouts || []) {
    p.addRow({
      id: x.payoutId,
      b: x.beneficiaryName,
      d: x.maskedAccountNumber || x.upiId || '',
      a: x.allocationPercentage,
      amt: paiseToRupees(x.amountInPaise),
      s: x.settlementStatus,
      t: x.providerTransferId || '',
      u: x.utr || '',
    });
  }
  return wb.xlsx.writeBuffer();
}
