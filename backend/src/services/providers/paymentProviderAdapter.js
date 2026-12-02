/**
 * Payment & Settlement Provider Adapter Layer (Section 14)
 *
 * Encapsulates Razorpay Orders, QR Codes, Route Linked Accounts, Route Transfers,
 * and Refunds behind a provider-agnostic interface so alternative approved Indian
 * payment/banking providers can be plugged in without modifying business logic.
 */

import env from '../../config/env.js';
import {
  getRazorpayClient,
  getRazorpayCapabilityStatus,
  razorpayRestRequest,
  assertPaymentCollectionAllowed,
  assertRouteAllowed,
} from '../razorpay/client.js';
import { createRazorpayOrder, fetchRazorpayOrder, fetchOrderPayments } from '../razorpay/orders.js';
import { createDynamicUpiQR, closeDynamicUpiQR, fetchDynamicUpiQR, fetchQRPayments } from '../razorpay/qr.js';
import { createRouteLinkedAccount, fetchRouteLinkedAccount } from '../razorpay/linked-accounts.js';
import { createPaymentTransfer, fetchTransfer } from '../razorpay/transfers.js';
import { verifyCheckoutSignature, verifyWebhookSignature, fetchAndVerifyPayment } from '../razorpay/verification.js';
import { serviceUnavailable } from '../../utils/errors.js';

let _customProviderAdapter = null;

export function setPaymentProviderAdapter(adapter) {
  _customProviderAdapter = adapter;
}

function readDynamicBool(envKey, fallback) {
  const val = process.env[envKey];
  if (val === undefined || val === null || val === '') return Boolean(fallback);
  return String(val).toLowerCase() === 'true';
}

export function isProviderManagedMoiEnabled() {
  if (_customProviderAdapter?.capabilities?.providerManagedMoiEnabled !== undefined) {
    return Boolean(_customProviderAdapter.capabilities.providerManagedMoiEnabled);
  }
  return readDynamicBool('ENABLE_PROVIDER_MANAGED_MOI', env.razorpay.enableProviderManagedMoi);
}

export function isAutomaticPayoutsEnabled() {
  if (_customProviderAdapter?.capabilities?.automaticPayoutsEnabled !== undefined) {
    return Boolean(_customProviderAdapter.capabilities.automaticPayoutsEnabled);
  }
  return readDynamicBool('ENABLE_AUTOMATIC_PAYOUTS', env.razorpay.enableAutomaticPayouts);
}

export function isRouteEnabled() {
  if (_customProviderAdapter?.capabilities?.routeEnabled !== undefined) {
    return Boolean(_customProviderAdapter.capabilities.routeEnabled);
  }
  return readDynamicBool('RAZORPAY_ROUTE_ENABLED', env.razorpay.routeEnabled);
}

export function getProviderCapabilities() {
  const base = getRazorpayCapabilityStatus();
  const providerManagedMoiEnabled = isProviderManagedMoiEnabled();
  const automaticPayoutsEnabled = isAutomaticPayoutsEnabled();
  const routeEnabled = isRouteEnabled();

  return {
    providerName: _customProviderAdapter?.providerName || 'razorpay',
    ...base,
    mode: process.env.PAYMENT_PROVIDER_MODE || process.env.RAZORPAY_MODE || base.mode,
    routeEnabled,
    providerManagedMoiEnabled,
    automaticPayoutsEnabled,
    providerManagedDisabledReason: providerManagedMoiEnabled
      ? null
      : 'Provider-Managed Digital Moi is currently disabled pending explicit payment provider compliance approval for ceremonial gift collection and third-party beneficiary settlement (ENABLE_PROVIDER_MANAGED_MOI=false). Use Cash Moi or Direct-to-Client UPI Moi.',
    automaticPayoutsDisabledReason: automaticPayoutsEnabled
      ? null
      : 'Automated transfers/payouts are disabled until Razorpay Route / payout production approval and verified linked accounts are enabled (ENABLE_AUTOMATIC_PAYOUTS=false).',
  };
}

/**
 * Default Razorpay-backed provider adapter using strictly documented APIs.
 */
const defaultRazorpayAdapter = {
  providerName: 'razorpay',

  getCapabilities: getProviderCapabilities,

  async createOrder({ amountPaise, receipt, organizationId, eventId, referenceId, notes = {} }) {
    assertPaymentCollectionAllowed();
    return createRazorpayOrder({
      amountPaise,
      receipt,
      organizationId,
      eventId,
      contributionId: referenceId,
      guestName: notes.guestName || notes.clientName || 'Event Client',
      nativePlace: notes.nativePlace || 'Service Charge',
      notes,
    });
  },

  async createQRCode({
    amountPaise,
    organizationId,
    eventId,
    referenceId,
    name,
    description,
    validitySeconds = 900,
    notes = {},
  }) {
    assertPaymentCollectionAllowed();
    const client = getRazorpayClient();
    const nowSec = Math.floor(Date.now() / 1000);
    const appExpiresAtMs = Date.now() + validitySeconds * 1000;
    const requestedCloseBy = nowSec + Math.max(120, validitySeconds);

    const payload = {
      type: 'upi_qr',
      name: String(name || 'Digital Moi Service Charge').slice(0, 80),
      usage: 'single_use',
      fixed_amount: true,
      payment_amount: Math.round(Number(amountPaise)),
      description: String(description || 'Fixed Event Service Charge').slice(0, 120),
      close_by: requestedCloseBy,
      notes: {
        organizationId,
        eventId,
        referenceId,
        ...notes,
      },
    };

    let qrResp;
    let nativeCloseByApplied = true;
    try {
      if (client.qrCode && typeof client.qrCode.create === 'function') {
        qrResp = await client.qrCode.create(payload);
      } else {
        qrResp = await razorpayRestRequest('POST', '/v1/payments/qr_codes', payload);
      }
    } catch (err) {
      const providerMsg = String(err?.error?.description || err?.message || '');
      if (providerMsg.toLowerCase().includes('close_by')) {
        nativeCloseByApplied = false;
        const fallback = { ...payload };
        delete fallback.close_by;
        qrResp = await razorpayRestRequest('POST', '/v1/payments/qr_codes', fallback);
      } else if (/url was not found|not enabled|not activated/i.test(providerMsg)) {
        throw serviceUnavailable(
          'Razorpay QR Codes API is not activated on this Razorpay account yet. Enable "QR Codes" in Razorpay Dashboard, or use "Pay with Razorpay Checkout" (UPI QR is supported inside Checkout).',
          'RAZORPAY_QR_NOT_ENABLED',
          { providerError: err?.error || null }
        );
      } else {
        throw serviceUnavailable(
          providerMsg || 'Unable to create Razorpay QR Code.',
          err?.error?.code || err?.code || 'RAZORPAY_QR_ERROR',
          { providerError: err?.error || null }
        );
      }
    }

    return {
      providerQr: qrResp,
      providerQrId: qrResp.id,
      imageUrl: qrResp.image_url || null,
      upiString: qrResp.image_content || qrResp.upi_uri || null,
      status: qrResp.status || 'active',
      nativeCloseByApplied,
      appExpiresAt: new Date(appExpiresAtMs).toISOString(),
    };
  },

  closeQRCode: closeDynamicUpiQR,
  fetchQRCode: fetchDynamicUpiQR,
  fetchQRPayments,
  fetchOrder: fetchRazorpayOrder,
  fetchOrderPayments,
  verifyCheckoutSignature,
  verifyWebhookSignature,
  fetchAndVerifyPayment,

  async createLinkedAccount(params) {
    assertRouteAllowed();
    return createRouteLinkedAccount(params);
  },

  async fetchLinkedAccount(linkedAccountId) {
    assertRouteAllowed();
    return fetchRouteLinkedAccount(linkedAccountId);
  },

  async createCommissionTransfer({
    providerPaymentId,
    linkedAccountId,
    amountPaise,
    notes = {},
    idempotencyKey = null,
  }) {
    if (!(isAutomaticPayoutsEnabled() && isRouteEnabled())) {
      throw serviceUnavailable(
        'Automatic commission transfers are disabled until ENABLE_AUTOMATIC_PAYOUTS=true and RAZORPAY_ROUTE_ENABLED=true are approved.',
        'AUTOMATIC_PAYOUTS_DISABLED'
      );
    }
    return createPaymentTransfer({
      razorpayPaymentId: providerPaymentId,
      linkedAccountId,
      amountPaise,
      onHold: false,
      notes: { ...notes, ...(idempotencyKey ? { idempotencyKey } : {}) },
    });
  },

  async createClientPayout({
    providerPaymentId = null,
    linkedAccountId,
    amountPaise,
    notes = {},
    idempotencyKey = null,
    beneficiary = {},
  }) {
    if (!isAutomaticPayoutsEnabled()) {
      throw serviceUnavailable(
        'Automated client payouts are disabled until official payment provider approval is enabled (ENABLE_AUTOMATIC_PAYOUTS=false).',
        'AUTOMATIC_PAYOUTS_DISABLED'
      );
    }

    // Use documented Razorpay Route payment transfer when linked to a captured payment,
    // or documented direct Route account transfer (`POST /v1/transfers`).
    assertRouteAllowed();
    if (providerPaymentId) {
      return createPaymentTransfer({
        razorpayPaymentId: providerPaymentId,
        linkedAccountId,
        amountPaise,
        onHold: false,
        notes: { ...notes, ...(idempotencyKey ? { idempotencyKey } : {}) },
      });
    }

    const client = getRazorpayClient();
    const payload = {
      account: linkedAccountId,
      amount: Math.round(Number(amountPaise)),
      currency: 'INR',
      notes: {
        ...notes,
        beneficiaryName: String(beneficiary.beneficiaryName || '').slice(0, 60),
        ...(idempotencyKey ? { idempotencyKey } : {}),
      },
    };
    if (client.transfers && typeof client.transfers.create === 'function') {
      return client.transfers.create(payload);
    }
    return razorpayRestRequest('POST', '/v1/transfers', payload);
  },

  fetchTransfer,
  createDynamicUpiQR,
};

export function getPaymentProviderAdapter() {
  return _customProviderAdapter || defaultRazorpayAdapter;
}

export default {
  setPaymentProviderAdapter,
  getPaymentProviderAdapter,
  getProviderCapabilities,
  isProviderManagedMoiEnabled,
  isAutomaticPayoutsEnabled,
  isRouteEnabled,
};
