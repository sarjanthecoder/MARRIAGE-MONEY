import Razorpay from 'razorpay';
import env from '../../config/env.js';
import { serviceUnavailable } from '../../utils/errors.js';

let _sdkInstance = null;
let _sdkCacheKey = '';
let _testProviderOverride = null;

export function setRazorpayProviderOverride(provider) {
  _testProviderOverride = provider;
}

function dynamicBool(key, fallback) {
  const v = process.env[key];
  if (v === undefined || v === null || v === '') return Boolean(fallback);
  return String(v).toLowerCase() === 'true';
}

export function getRazorpayCapabilityStatus() {
  const keyId = process.env.RAZORPAY_KEY_ID || env.razorpay.keyId;
  const keySecret = process.env.RAZORPAY_KEY_SECRET || env.razorpay.keySecret;
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || env.razorpay.webhookSecret;
  const mode = process.env.PAYMENT_PROVIDER_MODE || process.env.RAZORPAY_MODE || env.razorpay.mode;
  const livePaymentsEnabled = dynamicBool('LIVE_PAYMENTS_ENABLED', env.razorpay.livePaymentsEnabled);
  const routeEnabled = dynamicBool('RAZORPAY_ROUTE_ENABLED', env.razorpay.routeEnabled);
  const providerManagedMoiEnabled = dynamicBool(
    'ENABLE_PROVIDER_MANAGED_MOI',
    env.razorpay.enableProviderManagedMoi
  );
  const automaticPayoutsEnabled = dynamicBool(
    'ENABLE_AUTOMATIC_PAYOUTS',
    env.razorpay.enableAutomaticPayouts
  );
  const configured = Boolean(_testProviderOverride || (keyId && keySecret));
  return {
    configured,
    mode,
    livePaymentsEnabled,
    routeEnabled,
    providerManagedMoiEnabled,
    automaticPayoutsEnabled,
    webhookSecretConfigured: Boolean(webhookSecret),
    publicKeyId: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || keyId || null,
    productionApprovalNote: livePaymentsEnabled
      ? 'Live payments flag enabled'
      : 'Live payments disabled until explicit Razorpay production & Route compliance approval is obtained.',
  };
}

export function assertPaymentCollectionAllowed() {
  const mode = process.env.PAYMENT_PROVIDER_MODE || process.env.RAZORPAY_MODE || env.razorpay.mode;
  const livePaymentsEnabled = dynamicBool('LIVE_PAYMENTS_ENABLED', env.razorpay.livePaymentsEnabled);
  if (mode === 'live' && !livePaymentsEnabled) {
    throw serviceUnavailable(
      'Live payment collection is disabled until explicit Razorpay production approval is granted (LIVE_PAYMENTS_ENABLED=false).',
      'LIVE_PAYMENTS_DISABLED'
    );
  }
}

export function assertRouteAllowed() {
  const routeEnabled = dynamicBool('RAZORPAY_ROUTE_ENABLED', env.razorpay.routeEnabled);
  if (!routeEnabled && !_testProviderOverride?.allowRoute) {
    throw serviceUnavailable(
      'Razorpay Route linked accounts & transfers require explicit Razorpay Route product activation (RAZORPAY_ROUTE_ENABLED=false).',
      'RAZORPAY_ROUTE_NOT_ENABLED',
      {
        requiredFlag: 'RAZORPAY_ROUTE_ENABLED=true',
        requiresRazorpayApproval: true,
      }
    );
  }
}

export function getRazorpayClient() {
  if (_testProviderOverride) return _testProviderOverride;
  assertPaymentCollectionAllowed();

  const keyId = process.env.RAZORPAY_KEY_ID || env.razorpay.keyId;
  const keySecret = process.env.RAZORPAY_KEY_SECRET || env.razorpay.keySecret;

  if (!keyId || !keySecret) {
    throw serviceUnavailable(
      'Razorpay API credentials are not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in backend/.env to use Razorpay Test Mode.',
      'RAZORPAY_NOT_CONFIGURED'
    );
  }

  const cacheKey = `${keyId}:${keySecret}`;
  if (!_sdkInstance || _sdkCacheKey !== cacheKey) {
    _sdkInstance = new Razorpay({
      key_id: keyId,
      key_secret: keySecret,
    });
    _sdkCacheKey = cacheKey;
  }
  return _sdkInstance;
}

/**
 * Direct documented Razorpay REST API call (v1 / v2) using HTTP Basic Auth
 * for endpoints where direct REST control is clearest (e.g., QR Codes, Route v2 Accounts).
 */
export async function razorpayRestRequest(method, apiPath, body = null) {
  if (_testProviderOverride?.restRequest) {
    return _testProviderOverride.restRequest(method, apiPath, body);
  }
  assertPaymentCollectionAllowed();

  const keyId = process.env.RAZORPAY_KEY_ID || env.razorpay.keyId;
  const keySecret = process.env.RAZORPAY_KEY_SECRET || env.razorpay.keySecret;

  if (!keyId || !keySecret) {
    throw serviceUnavailable(
      'Razorpay API credentials are not configured. Configure RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.',
      'RAZORPAY_NOT_CONFIGURED'
    );
  }

  const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const url = `https://api.razorpay.com${apiPath.startsWith('/') ? apiPath : `/${apiPath}`}`;
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const desc = data?.error?.description || `Razorpay API error (${res.status})`;
    throw serviceUnavailable(desc, data?.error?.code || 'RAZORPAY_API_ERROR', {
      status: res.status,
      providerError: data?.error || null,
    });
  }
  return data;
}
