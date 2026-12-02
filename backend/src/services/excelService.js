import ExcelJS from 'exceljs';
import { paiseToRupees } from '../utils/money.js';

/**
 * Generates an enterprise multi-sheet ExcelJS workbook for an event:
 *  Sheet 1: Summary
 *  Sheet 2: Contributions (Cash, Verified UPI, External UPI)
 *  Sheet 3: Gifts & Seer Varisai (strictly separated from cash/UPI money)
 *  Sheet 4: Sponsored Expenses
 *  Sheet 5: Razorpay Route Settlements
 */
export async function generateEventExcelBuffer({
  organization,
  event,
  summary,
  contributions = [],
  expenses = [],
  settlementOverview = null,
}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'MandapamPro by Innovation Hacks';
  wb.created = new Date();

  const headerStyle = {
    font: { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 },
    fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF800020' } },
    alignment: { vertical: 'middle', horizontal: 'left' },
  };

  // Sheet 1 — Summary
  const sumSheet = wb.addWorksheet('Event Summary');
  sumSheet.columns = [
    { header: 'Metric', key: 'metric', width: 38 },
    { header: 'Value', key: 'value', width: 28 },
  ];
  sumSheet.getRow(1).eachCell((c) => Object.assign(c, headerStyle));

  const cashRupees = paiseToRupees(summary?.totalCashPaise || 0);
  const verifiedUpiRupees = paiseToRupees(summary?.totalVerifiedUpiPaise || 0);
  const externalUpiRupees = paiseToRupees(summary?.totalExternalUpiPaise || 0);

  sumSheet.addRows([
    { metric: 'Mandapam Name', value: organization?.mandapamName || '' },
    { metric: 'Event Name', value: event?.eventName || '' },
    { metric: 'Event ID', value: event?.eventId || '' },
    { metric: 'Host Name', value: event?.hostName || '' },
    { metric: 'Event Date', value: event?.eventDate || '' },
    { metric: 'Event Status', value: event?.status || '' },
    { metric: 'Total Contribution Entries', value: summary?.totalContributionEntries || 0 },
    { metric: 'Confirmed Cash Contributions (INR)', value: cashRupees },
    { metric: 'Razorpay Verified UPI Contributions (INR)', value: verifiedUpiRupees },
    { metric: 'External Manual UPI Contributions (INR)', value: externalUpiRupees },
    { metric: 'Total Monetary Contributions (INR)', value: cashRupees + verifiedUpiRupees + externalUpiRupees },
    { metric: 'Total Gift Items (Count)', value: summary?.totalGiftItems || 0 },
    { metric: 'Estimated Gift Value — Separate from Money (INR)', value: paiseToRupees(summary?.estimatedGiftValuePaise || 0) },
    { metric: 'Sponsored Expenses (INR)', value: paiseToRupees(summary?.sponsoredExpensesPaise || 0) },
    { metric: 'Total Refunds (INR)', value: paiseToRupees(summary?.totalRefundPaise || 0) },
    { metric: 'Net Online Settlement Eligible (INR)', value: paiseToRupees(settlementOverview?.breakdown?.netSettlementPaise || 0) },
  ]);

  // Sheet 2 — Contributions
  const cSheet = wb.addWorksheet('Contributions');
  cSheet.columns = [
    { header: 'Serial No.', key: 'serialNumber', width: 12 },
    { header: 'Receipt No.', key: 'receiptNumber', width: 16 },
    { header: 'Guest Name', key: 'guestName', width: 24 },
    { header: 'Native Place', key: 'nativePlace', width: 20 },
    { header: 'Type', key: 'contributionType', width: 18 },
    { header: 'Cash (INR)', key: 'cash', width: 14 },
    { header: 'Verified UPI (INR)', key: 'verifiedUpi', width: 18 },
    { header: 'External UPI (INR)', key: 'externalUpi', width: 18 },
    { header: 'Total Money (INR)', key: 'totalMoney', width: 18 },
    { header: 'Gift Count', key: 'giftCount', width: 12 },
    { header: 'Payment Status', key: 'paymentStatus', width: 16 },
    { header: 'Provider Reference', key: 'providerReference', width: 24 },
    { header: 'Source', key: 'source', width: 18 },
    { header: 'Timestamp', key: 'createdAt', width: 24 },
  ];
  cSheet.getRow(1).eachCell((c) => Object.assign(c, headerStyle));

  for (const c of contributions) {
    const cash = paiseToRupees(c.cashAmountPaise || 0);
    const vUpi = c.paymentStatus === 'captured' ? paiseToRupees(c.onlineAmountPaise || 0) : 0;
    const eUpi = paiseToRupees(c.externalUpiAmountPaise || 0);
    cSheet.addRow({
      serialNumber: c.serialNumber || '',
      receiptNumber: c.receiptNumber || '',
      guestName: c.guestName || '',
      nativePlace: c.nativePlace || '',
      contributionType: c.contributionType || '',
      cash,
      verifiedUpi: vUpi,
      externalUpi: eUpi,
      totalMoney: cash + vUpi + eUpi,
      giftCount: Array.isArray(c.gifts) ? c.gifts.reduce((a, g) => a + Number(g.quantity || 1), 0) : 0,
      paymentStatus: c.paymentStatus || '',
      providerReference: c.providerReference || c.razorpayPaymentId || '',
      source: c.source || '',
      createdAt: c.createdAt ? new Date(c.createdAt).toLocaleString('en-IN') : '',
    });
  }

  // Sheet 3 — Gifts & Seer Varisai
  const gSheet = wb.addWorksheet('Gifts & Seer Varisai');
  gSheet.columns = [
    { header: 'Serial No.', key: 'serialNumber', width: 12 },
    { header: 'Guest Name', key: 'guestName', width: 24 },
    { header: 'Native Place', key: 'nativePlace', width: 20 },
    { header: 'Gift Item', key: 'itemName', width: 24 },
    { header: 'Category', key: 'category', width: 18 },
    { header: 'Quantity', key: 'quantity', width: 12 },
    { header: 'Unit', key: 'unit', width: 12 },
    { header: 'Weight (g)', key: 'weight', width: 12 },
    { header: 'Estimated Value (INR)', key: 'estValue', width: 20 },
    { header: 'Notes', key: 'notes', width: 26 },
  ];
  gSheet.getRow(1).eachCell((c) => Object.assign(c, headerStyle));

  for (const c of contributions) {
    for (const g of c.gifts || []) {
      gSheet.addRow({
        serialNumber: c.serialNumber || '',
        guestName: c.guestName || '',
        nativePlace: c.nativePlace || '',
        itemName: g.name || '',
        category: g.category || '',
        quantity: g.quantity || 1,
        unit: g.unit || 'pcs',
        weight: g.weightGrams || '',
        estValue: paiseToRupees(g.estimatedValuePaise || 0),
        notes: g.notes || '',
      });
    }
  }

  // Sheet 4 — Sponsored Expenses
  const eSheet = wb.addWorksheet('Sponsored Expenses');
  eSheet.columns = [
    { header: 'Category', key: 'category', width: 26 },
    { header: 'Sponsor Name', key: 'sponsorName', width: 24 },
    { header: 'Native Place', key: 'nativePlace', width: 20 },
    { header: 'Amount (INR)', key: 'amount', width: 16 },
    { header: 'Paid To', key: 'recipient', width: 18 },
    { header: 'Vendor Name', key: 'vendorName', width: 22 },
    { header: 'Notes', key: 'notes', width: 28 },
  ];
  eSheet.getRow(1).eachCell((c) => Object.assign(c, headerStyle));

  for (const exp of expenses) {
    eSheet.addRow({
      category: exp.category || '',
      sponsorName: exp.sponsorName || '',
      nativePlace: exp.nativePlace || '',
      amount: paiseToRupees(exp.amountPaise || 0),
      recipient: exp.paymentRecipient || 'host',
      vendorName: exp.vendorName || '',
      notes: exp.notes || '',
    });
  }

  // Sheet 5 — Settlements
  const sSheet = wb.addWorksheet('Settlements');
  sSheet.columns = [
    { header: 'Settlement / Transfer ID', key: 'id', width: 26 },
    { header: 'Status', key: 'status', width: 16 },
    { header: 'Amount (INR)', key: 'amount', width: 18 },
    { header: 'Linked Account ID', key: 'linkedAccountId', width: 24 },
    { header: 'UTR Reference', key: 'utr', width: 24 },
    { header: 'Timestamp', key: 'createdAt', width: 24 },
  ];
  sSheet.getRow(1).eachCell((c) => Object.assign(c, headerStyle));

  for (const s of settlementOverview?.settlements || []) {
    sSheet.addRow({
      id: s.settlementId || '',
      status: s.status || '',
      amount: paiseToRupees(s.netSettlementPaise || 0),
      linkedAccountId: settlementOverview?.beneficiary?.razorpayLinkedAccountId || '',
      utr: s.utr || '',
      createdAt: s.settledAt || s.createdAt || '',
    });
  }

  return wb.xlsx.writeBuffer();
}

export function generateContributionsCsv(contributions = []) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const headers = [
    'Serial No',
    'Receipt No',
    'Guest Name',
    'Native Place',
    'Contribution Type',
    'Cash (INR)',
    'Verified UPI (INR)',
    'External UPI (INR)',
    'Total Money (INR)',
    'Gifts',
    'Payment Status',
    'Provider Ref',
    'Created At',
  ];
  const lines = [headers.map(esc).join(',')];
  for (const c of contributions) {
    const cash = paiseToRupees(c.cashAmountPaise || 0);
    const vUpi = c.paymentStatus === 'captured' ? paiseToRupees(c.onlineAmountPaise || 0) : 0;
    const eUpi = paiseToRupees(c.externalUpiAmountPaise || 0);
    const giftsStr = (c.gifts || []).map((g) => `${g.name} x${g.quantity || 1}`).join('; ');
    lines.push(
      [
        c.serialNumber || '',
        c.receiptNumber || '',
        c.guestName || '',
        c.nativePlace || '',
        c.contributionType || '',
        cash,
        vUpi,
        eUpi,
        cash + vUpi + eUpi,
        giftsStr,
        c.paymentStatus || '',
        c.providerReference || c.razorpayPaymentId || '',
        c.createdAt || '',
      ]
        .map(esc)
        .join(',')
    );
  }
  return lines.join('\n');
}
