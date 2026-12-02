import paths from './firestore/paths.js';
import { hashToken } from '../utils/tokens.js';
import { badRequest, forbidden, notFound } from '../utils/errors.js';

function toMillis(ts) {
  if (!ts) return 0;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  return new Date(ts).getTime();
}

/**
 * Enforces ALL 11 backend validation rules (Section 9) using authoritative server clock
 * before creating any Razorpay Order or Dynamic UPI QR code.
 */
export async function validateEventPaymentEligibility({
  organizationId = null,
  eventId = null,
  publicToken = null,
  amountPaise = null,
  requireUpi = true,
  requireSelfService = false,
  requireKiosk = false,
  nowMs = Date.now(),
}) {
  let resolvedOrgId = organizationId;
  let resolvedEventId = eventId;

  if (publicToken) {
    const tokenHash = hashToken(publicToken);
    const tokenSnap = await paths.publicEventToken(tokenHash).get();
    if (!tokenSnap.exists) {
      throw notFound('Invalid or unknown event QR token', 'INVALID_EVENT_TOKEN');
    }
    const tokenData = tokenSnap.data();
    if (tokenData.revoked) {
      throw forbidden('This event link has been deactivated', 'EVENT_TOKEN_REVOKED');
    }
    resolvedOrgId = tokenData.organizationId;
    resolvedEventId = tokenData.eventId;
  }

  if (!resolvedOrgId || !resolvedEventId) {
    throw badRequest('Organization ID and Event ID are required', 'MISSING_EVENT_CONTEXT');
  }

  const [orgSnap, eventSnap] = await Promise.all([
    paths.organization(resolvedOrgId).get(),
    paths.event(resolvedOrgId, resolvedEventId).get(),
  ]);

  if (!orgSnap.exists) {
    throw notFound('Mandapam organization not found', 'ORG_NOT_FOUND');
  }
  const org = orgSnap.data();

  // 1 & 2. Organization is approved and active
  if (org.status !== 'approved') {
    throw forbidden(
      org.status === 'suspended'
        ? 'This mandapam account is currently suspended.'
        : 'This mandapam account is pending platform approval and cannot accept live payments.',
      'ORG_NOT_APPROVED'
    );
  }

  // 3. Event exists and belongs to the correct organization
  if (!eventSnap.exists) {
    throw notFound('Event not found', 'EVENT_NOT_FOUND');
  }
  const event = eventSnap.data();
  if (event.organizationId !== resolvedOrgId) {
    throw forbidden('Event organization mismatch', 'TENANT_MISMATCH');
  }

  // 4. Event status checks
  if (event.status === 'ended' || event.status === 'archived') {
    throw forbidden('This event has ended. Contributions are no longer accepted.', 'EVENT_ENDED');
  }
  if (event.status === 'cancelled') {
    throw forbidden('This event has been cancelled. Contributions are no longer accepted.', 'EVENT_CANCELLED');
  }
  if (event.status === 'paused') {
    throw forbidden('Contributions for this event are temporarily paused.', 'EVENT_PAUSED');
  }
  if (event.status !== 'active') {
    throw forbidden('This event is not currently accepting contributions.', 'EVENT_NOT_ACTIVE');
  }

  // 5. Server-timestamp payment window checks (never rely on client clock or scheduled function alone!)
  const qrActiveMs = toMillis(event.qrActiveAt || event.startAt);
  const qrExpiresMs = toMillis(event.qrExpiresAt || event.endAt);
  const endMs = toMillis(event.endAt);

  if (qrActiveMs && nowMs < qrActiveMs) {
    throw forbidden('Event contributions have not opened yet.', 'QR_NOT_YET_ACTIVE');
  }
  if ((qrExpiresMs && nowMs > qrExpiresMs) || (endMs && nowMs > endMs)) {
    throw forbidden('This event has ended. Contributions are no longer accepted.', 'QR_EXPIRED');
  }

  // 6. Contribution settings checks
  const settings = event.contributionSettings || {};
  if (requireUpi && settings.upiEnabled === false) {
    throw forbidden('UPI payments are disabled for this event.', 'UPI_DISABLED');
  }
  if (requireSelfService && settings.selfServiceGuestPayment === false) {
    throw forbidden('Self-service guest website payment is disabled for this event.', 'SELF_SERVICE_DISABLED');
  }
  if (requireKiosk && settings.kioskModeEnabled === false) {
    throw forbidden('Self-service kiosk mode is disabled for this event.', 'KIOSK_DISABLED');
  }

  // 7. Verified beneficiary check for online payments
  let beneficiary = null;
  if (requireUpi) {
    if (!event.beneficiaryId) {
      throw forbidden('No verified bank beneficiary is configured for this event.', 'BENEFICIARY_MISSING');
    }
    const benSnap = await paths.beneficiary(resolvedOrgId, event.beneficiaryId).get();
    if (!benSnap.exists || benSnap.data().status !== 'verified') {
      throw forbidden('Event bank beneficiary is not verified.', 'BENEFICIARY_NOT_VERIFIED');
    }
    beneficiary = benSnap.data();
  }

  // 8. Payment amount validation
  if (amountPaise !== null && amountPaise !== undefined) {
    const num = Number(amountPaise);
    if (!Number.isInteger(num) || num < 100 || num > 500000000) {
      throw badRequest('Payment amount must be between ₹1 and ₹50,00,000', 'INVALID_AMOUNT');
    }
  }

  return { org, event, beneficiary, organizationId: resolvedOrgId, eventId: resolvedEventId };
}
