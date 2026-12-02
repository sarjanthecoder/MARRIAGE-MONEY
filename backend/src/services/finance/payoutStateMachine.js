/**
 * Authoritative Event Payout State Machine (Section 11)
 * Keeps backend state validation and frontend action button gating strictly aligned.
 */

export const PAYOUT_STATES = Object.freeze({
  EVENT_ACTIVE: 'event_active',
  EVENT_CLOSED: 'event_closed',
  RECONCILIATION: 'reconciliation',
  SERVICE_CHARGE_REQUIRED: 'service_charge_required',
  SERVICE_CHARGE_PAYMENT_PENDING: 'service_charge_payment_pending',
  SERVICE_CHARGE_PAID: 'service_charge_paid',
  COMMISSION_ALLOCATED: 'commission_allocated',
  PAYOUT_ELIGIBILITY_CHECK: 'payout_eligibility_check',
  PAYOUT_INITIATED: 'payout_initiated',
  SETTLEMENT_PROCESSING: 'settlement_processing',
  COMPLETED: 'completed',
  // Additional states (Section 11)
  VERIFICATION_REQUIRED: 'verification_required',
  INSUFFICIENT_AVAILABLE_BALANCE: 'insufficient_available_balance',
  PAYOUT_FAILED: 'payout_failed',
  PAYOUT_PARTIALLY_COMPLETED: 'payout_partially_completed',
  SETTLEMENT_ON_HOLD: 'settlement_on_hold',
  MANUAL_REVIEW_REQUIRED: 'manual_review_required',
  REFUNDED: 'refunded',
  REVERSED: 'reversed',
});

export const BANK_ACCOUNT_STATUSES = Object.freeze({
  NOT_CONFIGURED: 'not_configured',
  VERIFICATION_PENDING: 'verification_pending',
  VERIFIED: 'verified',
  VERIFICATION_FAILED: 'verification_failed',
  RESTRICTED: 'restricted',
  DISABLED: 'disabled',
});

export const PAYOUT_WORKFLOW_STEPS = [
  { key: PAYOUT_STATES.EVENT_ACTIVE, label: 'Event Active' },
  { key: PAYOUT_STATES.EVENT_CLOSED, label: 'Event Closed' },
  { key: PAYOUT_STATES.RECONCILIATION, label: 'Reconciliation' },
  { key: PAYOUT_STATES.SERVICE_CHARGE_REQUIRED, label: '₹400 Service Charge' },
  { key: PAYOUT_STATES.SERVICE_CHARGE_PAID, label: 'Service Charge Paid' },
  { key: PAYOUT_STATES.COMMISSION_ALLOCATED, label: '60:40 Commission' },
  { key: PAYOUT_STATES.PAYOUT_INITIATED, label: 'Payout Initiated' },
  { key: PAYOUT_STATES.SETTLEMENT_PROCESSING, label: 'Settlement Processing' },
  { key: PAYOUT_STATES.COMPLETED, label: 'Completed' },
];

/**
 * Derives the authoritative workflow state and allowed actions for an event
 * strictly from server-verified Firestore records.
 */
export function deriveEventPayoutState({
  event = {},
  summary = {},
  beneficiaries = [],
  serviceChargePayment = null,
  commissionRecord = null,
  payouts = [],
  payoutBalance = {},
  reconciliationIssues = [],
  pendingDirectUpiCount = 0,
}) {
  const isEventClosed = ['ended', 'closed', 'archived'].includes(String(event.status || '').toLowerCase());
  const activeBeneficiaries = (beneficiaries || []).filter((b) => b.status !== 'disabled');
  const allocationTotal = activeBeneficiaries.reduce((acc, b) => acc + Math.round(Number(b.allocationPercentage || 0) * 100), 0);
  const allBeneficiariesVerified =
    activeBeneficiaries.length > 0 &&
    allocationTotal === 10000 &&
    activeBeneficiaries.every((b) => b.verificationStatus === BANK_ACCOUNT_STATUSES.VERIFIED);

  const hasProviderManagedFunds = Number(payoutBalance.providerManagedMoiPaise || 0) > 0;
  const availablePayoutPaise = Number(payoutBalance.availableDigitalPayoutBalancePaise || 0);
  const refundedPaise = Number(payoutBalance.refundPaise || 0);
  const reversedPaise = Number(payoutBalance.reversedPaise || 0);
  const hasReconciliationBlockers =
    Number(summary.pendingPaymentCount || 0) > 0 ||
    Number(pendingDirectUpiCount || 0) > 0 ||
    (reconciliationIssues || []).some((i) => i.severity === 'blocker' && !i.resolved);

  const scStatus = serviceChargePayment?.paymentStatus || event.serviceChargeStatus || 'unpaid';
  const scPaid = scStatus === 'paid' || scStatus === 'captured';
  const scPending = scStatus === 'pending' || scStatus === 'created';

  const latestPayouts = (payouts || []).filter((p) => p.type !== 'commission');
  const hasFailedPayout = latestPayouts.some((p) => p.settlementStatus === 'failed');
  const hasSettledPayout = latestPayouts.some((p) => p.settlementStatus === 'settled');
  const hasProcessingPayout = latestPayouts.some((p) => ['processing', 'settlement_processing'].includes(p.settlementStatus));
  const hasInitiatedPayout = latestPayouts.some((p) => ['initiated', 'queued'].includes(p.settlementStatus));
  const hasOnHoldPayout = latestPayouts.some((p) => p.settlementStatus === 'on_hold') || event.settlementOnHold === true;

  const hasFailedCommission = commissionRecord?.mandapamTransferStatus === 'failed';
  const commissionManualReview = Boolean(commissionRecord?.requiresManualReview);

  let state = PAYOUT_STATES.EVENT_ACTIVE;
  let stateDescription = 'Event is active and accepting Moi collections.';

  if (event.payoutWorkflowStatus === PAYOUT_STATES.MANUAL_REVIEW_REQUIRED || commissionManualReview) {
    state = PAYOUT_STATES.MANUAL_REVIEW_REQUIRED;
    stateDescription =
      commissionRecord?.reviewReason ||
      'Financial anomaly or negative net distributable amount detected. Super Admin review required.';
  } else if (hasOnHoldPayout) {
    state = PAYOUT_STATES.SETTLEMENT_ON_HOLD;
    stateDescription = 'Settlement is currently on hold pending compliance or dispute resolution.';
  } else if (hasProviderManagedFunds && reversedPaise >= Number(payoutBalance.providerManagedMoiPaise || 0) && reversedPaise > 0) {
    state = PAYOUT_STATES.REVERSED;
    stateDescription = 'All provider-managed digital Moi payments were reversed or disputed.';
  } else if (hasProviderManagedFunds && refundedPaise >= Number(payoutBalance.providerManagedMoiPaise || 0) && refundedPaise > 0) {
    state = PAYOUT_STATES.REFUNDED;
    stateDescription = 'All provider-managed digital Moi payments were refunded to guests.';
  } else if (!isEventClosed) {
    state = PAYOUT_STATES.EVENT_ACTIVE;
    stateDescription = 'Event is active. Close the event when Moi collection finishes to start service charge & payout settlement.';
  } else if (hasReconciliationBlockers && !scPaid) {
    state = PAYOUT_STATES.RECONCILIATION;
    stateDescription = 'Reconcile pending UPI verifications or unsettled payment intents before finalizing payout.';
  } else if (hasProviderManagedFunds && !allBeneficiariesVerified && !scPaid) {
    state = PAYOUT_STATES.VERIFICATION_REQUIRED;
    stateDescription = 'At least one verified event beneficiary (totaling 100% allocation) is required before digital payout.';
  } else if (!scPaid && scPending) {
    state = PAYOUT_STATES.SERVICE_CHARGE_PAYMENT_PENDING;
    stateDescription = 'Event service charge order/QR is awaiting verified Razorpay confirmation.';
  } else if (!scPaid) {
    state = PAYOUT_STATES.SERVICE_CHARGE_REQUIRED;
    stateDescription = 'Pay the one-time event service charge to finalize event accounting and unlock eligible payout.';
  } else if (hasSettledPayout && (hasFailedPayout || hasInitiatedPayout || hasProcessingPayout || availablePayoutPaise > 0)) {
    state = PAYOUT_STATES.PAYOUT_PARTIALLY_COMPLETED;
    stateDescription = 'Some beneficiary payout transfers settled while others failed or remain available.';
  } else if (hasFailedPayout) {
    state = PAYOUT_STATES.PAYOUT_FAILED;
    stateDescription = 'Client payout transfer failed at provider. Verify beneficiary details and retry.';
  } else if (hasProcessingPayout) {
    state = PAYOUT_STATES.SETTLEMENT_PROCESSING;
    stateDescription = 'Client payout is processing with the payment provider. Awaiting bank UTR confirmation.';
  } else if (hasInitiatedPayout) {
    state = PAYOUT_STATES.PAYOUT_INITIATED;
    stateDescription = 'Client payout has been initiated with the provider (not yet bank-settled).';
  } else if (
    event.payoutWorkflowStatus === PAYOUT_STATES.COMPLETED ||
    (scPaid && !hasProviderManagedFunds) ||
    (scPaid && hasSettledPayout && availablePayoutPaise === 0)
  ) {
    state = PAYOUT_STATES.COMPLETED;
    stateDescription = hasProviderManagedFunds
      ? 'Service charge verified, 60:40 commission allocated, and all eligible provider-managed digital Moi settled.'
      : 'Service charge verified and 60:40 commission allocated. No platform payout needed (all Moi received via Cash / Direct UPI).';
  } else if (scPaid && hasProviderManagedFunds && !allBeneficiariesVerified) {
    state = PAYOUT_STATES.VERIFICATION_REQUIRED;
    stateDescription = 'Service charge is paid, but event beneficiary verification (100% allocation) is required before initiating client payout.';
  } else if (scPaid && hasProviderManagedFunds && availablePayoutPaise <= 0) {
    state = PAYOUT_STATES.INSUFFICIENT_AVAILABLE_BALANCE;
    stateDescription = 'No positive available provider-managed digital balance remains after fees, refunds, or prior payouts.';
  } else if (scPaid && commissionRecord) {
    state = PAYOUT_STATES.COMMISSION_ALLOCATED;
    stateDescription = 'Service charge paid and 60:40 commission allocated. Eligible digital Moi is ready for payout.';
  } else if (scPaid) {
    state = PAYOUT_STATES.SERVICE_CHARGE_PAID;
    stateDescription = 'Service charge verified. Ready for commission allocation and payout eligibility check.';
  } else {
    state = PAYOUT_STATES.EVENT_CLOSED;
  }

  // Action gating with human-readable disabled explanations
  const disabledReasons = {};
  const canCloseEvent = !isEventClosed;
  if (!canCloseEvent) disabledReasons.closeEvent = 'Event is already closed.';

  const canVerifyBeneficiary = activeBeneficiaries.some(
    (b) => b.verificationStatus !== BANK_ACCOUNT_STATUSES.VERIFIED
  );
  if (!canVerifyBeneficiary) {
    disabledReasons.verifyBeneficiary =
      activeBeneficiaries.length === 0
        ? 'Add an event beneficiary first.'
        : 'All active beneficiaries are already verified.';
  }

  const canPayServiceCharge = !scPaid && state !== PAYOUT_STATES.MANUAL_REVIEW_REQUIRED;
  if (!canPayServiceCharge) {
    disabledReasons.payServiceCharge = scPaid
      ? 'Event service charge is already paid (duplicate charges are blocked).'
      : 'Resolve financial review before paying service charge.';
  }

  const canShowServiceChargeQR = canPayServiceCharge;
  if (!canShowServiceChargeQR) {
    disabledReasons.showServiceChargeQR = disabledReasons.payServiceCharge;
  }

  const canRequestEligiblePayout =
    isEventClosed &&
    scPaid &&
    !hasReconciliationBlockers &&
    !hasOnHoldPayout &&
    !hasInitiatedPayout &&
    !hasProcessingPayout &&
    state !== PAYOUT_STATES.MANUAL_REVIEW_REQUIRED &&
    (!hasProviderManagedFunds ? state !== PAYOUT_STATES.COMPLETED : allBeneficiariesVerified && availablePayoutPaise > 0);

  if (!canRequestEligiblePayout) {
    if (!isEventClosed) disabledReasons.requestEligiblePayout = 'Close the event before requesting payout.';
    else if (!scPaid) disabledReasons.requestEligiblePayout = 'Pay the ₹400 event service charge first.';
    else if (hasReconciliationBlockers) disabledReasons.requestEligiblePayout = 'Resolve pending UPI verifications/reconciliation items first.';
    else if (hasOnHoldPayout) disabledReasons.requestEligiblePayout = 'Settlement is currently on hold.';
    else if (hasInitiatedPayout || hasProcessingPayout) disabledReasons.requestEligiblePayout = 'A client payout is already in progress.';
    else if (state === PAYOUT_STATES.COMPLETED) disabledReasons.requestEligiblePayout = 'All eligible payouts for this event are already completed.';
    else if (hasProviderManagedFunds && !allBeneficiariesVerified)
      disabledReasons.requestEligiblePayout = 'Verify all event beneficiaries (100% allocation) first.';
    else if (hasProviderManagedFunds && availablePayoutPaise <= 0)
      disabledReasons.requestEligiblePayout = 'No available provider-managed digital balance remains for payout.';
    else disabledReasons.requestEligiblePayout = 'Payout cannot be requested in the current state.';
  }

  const canRetryFailedOperation = hasFailedPayout || hasFailedCommission;
  if (!canRetryFailedOperation) {
    disabledReasons.retryFailedOperation = 'No failed payout or commission transfers to retry.';
  }

  return {
    state,
    stateDescription,
    isEventClosed,
    allBeneficiariesVerified,
    allocationTotalPct: allocationTotal / 100,
    hasReconciliationBlockers,
    hasProviderManagedFunds,
    serviceChargePaid: scPaid,
    hasFailedPayout,
    hasFailedCommission,
    allowedActions: {
      verifyBeneficiary: canVerifyBeneficiary,
      closeEvent: canCloseEvent,
      payServiceCharge: canPayServiceCharge,
      showServiceChargeQR: canShowServiceChargeQR,
      requestEligiblePayout: canRequestEligiblePayout,
      viewSettlementDetails: true,
      downloadReport: true,
      retryFailedOperation: canRetryFailedOperation,
    },
    disabledReasons,
    workflowSteps: PAYOUT_WORKFLOW_STEPS,
  };
}

export default {
  PAYOUT_STATES,
  BANK_ACCOUNT_STATUSES,
  PAYOUT_WORKFLOW_STEPS,
  deriveEventPayoutState,
};
