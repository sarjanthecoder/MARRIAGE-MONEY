import QRCode from 'qrcode';
import { getRazorpayClient, razorpayRestRequest } from './client.js';
import { ensurePositivePaise } from '../../utils/money.js';

/**
 * Creates a single-use, fixed-amount Razorpay Dynamic UPI QR Code (QR Type B).
 * Uses documented Razorpay QR Codes API (`POST /v1/payments/qr_codes`).
 * Note: Razorpay's documented minimum native `close_by` is at least 2 minutes (120s)
 * from current Unix time (and some merchant configs require >= 15 min). If Razorpay rejects
 * short native `close_by`, we gracefully enforce application expiry and invoke `closeDynamicQR`.
 */
export async function createDynamicUpiQR({
  amountPaise,
  organizationId,
  eventId,
  contributionId,
  eventName,
  guestName,
  nativePlace,
  validitySeconds = 300,
}) {
  const amount = ensurePositivePaise(amountPaise);
  const nowSec = Math.floor(Date.now() / 1000);
  const appExpiresAtMs = Date.now() + validitySeconds * 1000;
  const requestedCloseBy = nowSec + Math.max(120, validitySeconds);

  const payload = {
    type: 'upi_qr',
    name: String(eventName || 'MandapamPro Event').slice(0, 80),
    usage: 'single_use',
    fixed_amount: true,
    payment_amount: amount,
    description: `Moi by ${String(guestName).slice(0, 50)} (${String(nativePlace).slice(0, 40)})`,
    close_by: requestedCloseBy,
    notes: {
      organizationId,
      eventId,
      contributionId,
      guestName: String(guestName || '').slice(0, 80),
      nativePlace: String(nativePlace || '').slice(0, 80),
    },
  };

  let qrResp;
  let nativeCloseByApplied = true;

  try {
    const client = getRazorpayClient();
    if (client.qrCode && typeof client.qrCode.create === 'function') {
      qrResp = await client.qrCode.create(payload);
    } else {
      qrResp = await razorpayRestRequest('POST', '/v1/payments/qr_codes', payload);
    }
  } catch (err) {
    // If provider rejects short close_by duration, retry without short close_by and enforce app-side expiry + close API
    const msg = String(err?.message || '').toLowerCase();
    if (msg.includes('close_by')) {
      nativeCloseByApplied = false;
      const fallbackPayload = { ...payload };
      delete fallbackPayload.close_by;
      qrResp = await razorpayRestRequest('POST', '/v1/payments/qr_codes', fallbackPayload);
    } else {
      throw err;
    }
  }

  return {
    providerQr: qrResp,
    razorpayQrId: qrResp.id,
    imageUrl: qrResp.image_url || null,
    upiString: qrResp.image_content || qrResp.upi_uri || null,
    status: qrResp.status || 'active',
    nativeCloseByApplied,
    appExpiresAt: new Date(appExpiresAtMs).toISOString(),
  };
}

/**
 * Invokes documented Razorpay QR Closure API (`POST /v1/payments/qr_codes/:id/close`).
 * Never marks provider closure confirmed unless API returns closed state.
 */
export async function closeDynamicUpiQR(razorpayQrId) {
  const client = getRazorpayClient();
  let resp;
  if (client.qrCode && typeof client.qrCode.close === 'function') {
    resp = await client.qrCode.close(razorpayQrId);
  } else {
    resp = await razorpayRestRequest('POST', `/v1/payments/qr_codes/${razorpayQrId}/close`);
  }
  return {
    razorpayQrId,
    providerClosed: resp?.status === 'closed',
    providerStatus: resp?.status || 'unknown',
    closedAt: resp?.closed_at ? new Date(resp.closed_at * 1000).toISOString() : new Date().toISOString(),
    raw: resp,
  };
}

export async function fetchDynamicUpiQR(razorpayQrId) {
  const client = getRazorpayClient();
  if (client.qrCode && typeof client.qrCode.fetch === 'function') {
    return client.qrCode.fetch(razorpayQrId);
  }
  return razorpayRestRequest('GET', `/v1/payments/qr_codes/${razorpayQrId}`);
}

export async function fetchQRPayments(razorpayQrId) {
  const client = getRazorpayClient();
  if (client.qrCode && typeof client.qrCode.fetchAllPayments === 'function') {
    return client.qrCode.fetchAllPayments(razorpayQrId);
  }
  return razorpayRestRequest('GET', `/v1/payments/qr_codes/${razorpayQrId}/payments`);
}

/**
 * Generates QR Type A (Event Website URL QR code — NOT a UPI URI).
 */
export async function generateEventWebsiteQRDataUrl(eventPublicUrl) {
  return QRCode.toDataURL(eventPublicUrl, {
    errorCorrectionLevel: 'H',
    width: 600,
    margin: 2,
    color: {
      dark: '#650019',
      light: '#FFFFFF',
    },
  });
}
