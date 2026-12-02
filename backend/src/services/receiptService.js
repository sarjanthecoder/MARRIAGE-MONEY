import env from '../config/env.js';
import { FieldValue } from '../config/firebase.js';
import paths from './firestore/paths.js';
import { generatePrefixedId } from '../utils/tokens.js';
import { formatINRAscii } from '../utils/money.js';

export const THANK_YOU_MESSAGES = {
  en: 'Thank you for your contribution!',
  ta: 'உங்கள் அன்பான மொய் பெறப்பட்டது. மிக்க நன்றி!',
  hi: 'आपके स्नेहपूर्ण योगदान के लिए धन्यवाद!',
  te: 'మీ ఆత్మీయ కానుకకు హృదయపూర్வక ధన్యవాదాలు!',
  kn: 'ನಿಮ್ಮ ಪ್ರೀತಿಯ ಕಾಣಿಕೆಗೆ ಹೃತ್ಪೂರ್ವಕ ಧನ್ಯವಾದಗಳು!',
  ml: 'നിങ്ങളുടെ സ്നേഹപൂർണ്ണമായ സംഭാവനയ്ക്ക് നന്ദി!',
};

/**
 * Formats the exact thermal receipt text structure (Section 16) for 58mm/80mm ESC/POS printers.
 */
export function buildReceiptPayload({
  mandapamName,
  eventName,
  eventDate,
  receiptNumber,
  serialNumber,
  guestName,
  nativePlace,
  cashAmountPaise = 0,
  onlineAmountPaise = 0,
  externalUpiAmountPaise = 0,
  gifts = [],
  paymentStatus = 'CONFIRMED',
  providerReference = 'CASH-COUNTER',
  language = 'en',
  isDuplicate = false,
  paperWidthMm = 80,
}) {
  const totalMoneyPaise =
    Number(cashAmountPaise || 0) +
    Number(onlineAmountPaise || 0) +
    Number(externalUpiAmountPaise || 0);
  const upiTotalPaise = Number(onlineAmountPaise || 0) + Number(externalUpiAmountPaise || 0);

  const lines = [
    'MANDAPAMPRO',
    mandapamName || 'Mandapam',
    ...(isDuplicate ? ['*** DUPLICATE COPY ***'] : []),
    '',
    String(eventName || 'EVENT').toUpperCase(),
    `Date: ${eventDate ? new Date(eventDate).toLocaleDateString('en-IN') : new Date().toLocaleDateString('en-IN')}`,
    '',
    `Receipt No: ${receiptNumber}`,
    `Serial No: ${serialNumber}`,
    '',
    `Name: ${guestName}`,
    `Place: ${nativePlace}`,
    '',
  ];

  if (cashAmountPaise > 0) lines.push(`Cash: ${formatINRAscii(cashAmountPaise)}`);
  if (upiTotalPaise > 0) lines.push(`UPI: ${formatINRAscii(upiTotalPaise)}`);

  if (gifts && gifts.length > 0) {
    lines.push('');
    lines.push('Gifts:');
    for (const g of gifts) {
      lines.push(`${g.name} x ${g.quantity || 1}`);
    }
  }

  lines.push('');
  lines.push(`Total Money: ${formatINRAscii(totalMoneyPaise)}`);
  lines.push('');
  lines.push(`Payment Status: ${paymentStatus}`);
  lines.push(`Reference: ${providerReference || 'N/A'}`);
  lines.push('');
  lines.push(THANK_YOU_MESSAGES[language] || THANK_YOU_MESSAGES.en);
  if (language !== 'en') {
    lines.push(THANK_YOU_MESSAGES.en);
  }

  return {
    paperWidthMm,
    language,
    isDuplicate,
    requiresRasterizedUnicode: language !== 'en',
    header: {
      brand: 'MANDAPAMPRO',
      mandapamName,
      eventName,
      eventDate,
    },
    fields: {
      receiptNumber,
      serialNumber,
      guestName,
      nativePlace,
      cashAmountPaise,
      upiAmountPaise: upiTotalPaise,
      totalMoneyPaise,
      gifts,
      paymentStatus,
      providerReference,
    },
    thankYouMessage: THANK_YOU_MESSAGES[language] || THANK_YOU_MESSAGES.en,
    lines,
    plainText: lines.join('\n'),
  };
}

/**
 * Writes Receipt document + optional automatic Print Job inside an active Firestore transaction.
 */
export function createReceiptAndPrintJobInTx(tx, params) {
  const {
    organizationId,
    eventId,
    receiptId,
    receiptNumber,
    serialNumber,
    contributionId,
    autoPrint = true,
    isDuplicate = false,
    deviceId = null,
  } = params;

  const receiptPayload = buildReceiptPayload({ ...params, isDuplicate });

  const receiptDoc = {
    receiptId,
    receiptNumber,
    serialNumber,
    uniqueMemberId: params.uniqueMemberId || null,
    utrNumber: params.utrNumber || params.providerReference || 'CASH-COUNTER',
    paymentDate: params.paymentDate || new Date().toISOString().slice(0, 10),
    paymentTimestamp: params.paymentTimestamp || new Date().toISOString(),
    paymentTimestampDisplay: params.paymentTimestampDisplay || new Date().toLocaleString('en-IN'),
    organizationId,
    eventId,
    contributionId,
    guestName: params.guestName,
    nativePlace: params.nativePlace,
    cashAmountPaise: Number(params.cashAmountPaise || 0),
    onlineAmountPaise: Number(params.onlineAmountPaise || 0),
    externalUpiAmountPaise: Number(params.externalUpiAmountPaise || 0),
    totalMoneyPaise: receiptPayload.fields.totalMoneyPaise,
    gifts: params.gifts || [],
    paymentStatus: params.paymentStatus || 'CONFIRMED',
    providerReference: params.providerReference || 'CASH-COUNTER',
    language: params.language || 'en',
    printCount: autoPrint ? 1 : 0,
    payload: receiptPayload,
    createdAt: FieldValue.serverTimestamp(),
  };

  tx.set(paths.receipt(organizationId, eventId, receiptId), receiptDoc);

  let printJob = null;
  if (autoPrint) {
    const jobId = generatePrefixedId('PRJ');
    printJob = {
      jobId,
      organizationId,
      eventId,
      receiptId,
      receiptNumber,
      contributionId,
      deviceId,
      isDuplicate,
      status: 'queued',
      attempts: 0,
      payload: receiptPayload,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };
    tx.set(paths.printJob(organizationId, eventId, jobId), printJob);
  }

  return { receiptDoc, printJob };
}

/**
 * Dispatches a print job to the local ESC/POS printer bridge.
 * Printer bridge failures NEVER affect or duplicate financial records — the job is simply
 * marked `failed` with the error message and stays retryable in the Print Queue.
 */
export async function dispatchPrintJobToBridge(organizationId, eventId, printJob, { bridgeUrlOverride = null } = {}) {
  const jobRef = paths.printJob(organizationId, eventId, printJob.jobId);
  const targetUrl = bridgeUrlOverride || env.printerBridge.url;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(`${targetUrl.replace(/\/$/, '')}/print`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Bridge-Token': env.printerBridge.token,
      },
      body: JSON.stringify({
        jobId: printJob.jobId,
        receiptNumber: printJob.receiptNumber,
        payload: printJob.payload,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Printer bridge responded with HTTP ${res.status}`);
    }

    await jobRef.set(
      {
        status: 'printed',
        attempts: FieldValue.increment(1),
        printedAt: FieldValue.serverTimestamp(),
        bridgeResponse: data,
        lastError: null,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    return { printed: true, jobId: printJob.jobId, bridgeResponse: data };
  } catch (err) {
    await jobRef.set(
      {
        status: 'failed',
        attempts: FieldValue.increment(1),
        lastError: err.message || 'Thermal printer bridge unreachable',
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    return { printed: false, jobId: printJob.jobId, error: err.message };
  }
}
