import { db } from '../../config/firebase.js';

// Exact Firestore Collection Hierarchy matching Section 19 specification
export const paths = {
  users: () => db.collection('users'),
  user: (uid) => db.collection('users').doc(uid),

  organizations: () => db.collection('organizations'),
  organization: (orgId) => db.collection('organizations').doc(orgId),

  members: (orgId) => db.collection(`organizations/${orgId}/members`),
  member: (orgId, memberId) => db.collection(`organizations/${orgId}/members`).doc(memberId),

  branches: (orgId) => db.collection(`organizations/${orgId}/branches`),
  branch: (orgId, branchId) => db.collection(`organizations/${orgId}/branches`).doc(branchId),

  halls: (orgId) => db.collection(`organizations/${orgId}/halls`),
  hall: (orgId, hallId) => db.collection(`organizations/${orgId}/halls`).doc(hallId),

  beneficiaries: (orgId) => db.collection(`organizations/${orgId}/beneficiaries`),
  beneficiary: (orgId, benId) => db.collection(`organizations/${orgId}/beneficiaries`).doc(benId),

  kiosks: (orgId) => db.collection(`organizations/${orgId}/kiosks`),
  kiosk: (orgId, deviceId) => db.collection(`organizations/${orgId}/kiosks`).doc(deviceId),

  subscriptions: (orgId) => db.collection(`organizations/${orgId}/subscriptions`),
  billing: (orgId) => db.collection(`organizations/${orgId}/billing`),
  auditLogs: (orgId) => db.collection(`organizations/${orgId}/auditLogs`),
  familyLedgers: (orgId) => db.collection(`organizations/${orgId}/familyLedgers`),

  events: (orgId) => db.collection(`organizations/${orgId}/events`),
  event: (orgId, eventId) => db.collection(`organizations/${orgId}/events`).doc(eventId),

  contributions: (orgId, eventId) =>
    db.collection(`organizations/${orgId}/events/${eventId}/contributions`),
  contribution: (orgId, eventId, id) =>
    db.collection(`organizations/${orgId}/events/${eventId}/contributions`).doc(id),

  paymentOrders: (orgId, eventId) =>
    db.collection(`organizations/${orgId}/events/${eventId}/paymentOrders`),
  paymentOrder: (orgId, eventId, id) =>
    db.collection(`organizations/${orgId}/events/${eventId}/paymentOrders`).doc(id),

  paymentQRCodes: (orgId, eventId) =>
    db.collection(`organizations/${orgId}/events/${eventId}/paymentQRCodes`),
  paymentQRCode: (orgId, eventId, id) =>
    db.collection(`organizations/${orgId}/events/${eventId}/paymentQRCodes`).doc(id),

  transactions: (orgId, eventId) =>
    db.collection(`organizations/${orgId}/events/${eventId}/transactions`),
  receipts: (orgId, eventId) =>
    db.collection(`organizations/${orgId}/events/${eventId}/receipts`),
  receipt: (orgId, eventId, id) =>
    db.collection(`organizations/${orgId}/events/${eventId}/receipts`).doc(id),

  transfers: (orgId, eventId) =>
    db.collection(`organizations/${orgId}/events/${eventId}/transfers`),
  transfer: (orgId, eventId, id) =>
    db.collection(`organizations/${orgId}/events/${eventId}/transfers`).doc(id),

  settlements: (orgId, eventId) =>
    db.collection(`organizations/${orgId}/events/${eventId}/settlements`),
  settlement: (orgId, eventId, id) =>
    db.collection(`organizations/${orgId}/events/${eventId}/settlements`).doc(id),

  expenses: (orgId, eventId) =>
    db.collection(`organizations/${orgId}/events/${eventId}/expenses`),
  adjustments: (orgId, eventId) =>
    db.collection(`organizations/${orgId}/events/${eventId}/adjustments`),
  printJobs: (orgId, eventId) =>
    db.collection(`organizations/${orgId}/events/${eventId}/printJobs`),
  printJob: (orgId, eventId, id) =>
    db.collection(`organizations/${orgId}/events/${eventId}/printJobs`).doc(id),

  eventStatsSummary: (orgId, eventId) =>
    db.collection(`organizations/${orgId}/events/${eventId}/stats`).doc('summary'),

  // Production-Grade Digital Moi Finance, Commission & Payout Collections (Section 13)
  eventBeneficiaries: (orgId, eventId) =>
    db.collection(`organizations/${orgId}/events/${eventId}/eventBeneficiaries`),
  eventBeneficiary: (orgId, eventId, id) =>
    db.collection(`organizations/${orgId}/events/${eventId}/eventBeneficiaries`).doc(id),

  serviceChargePayments: () => db.collection('serviceChargePayments'),
  serviceChargePayment: (id) => db.collection('serviceChargePayments').doc(id),

  commissionLedger: () => db.collection('commissionLedger'),
  commissionLedgerDoc: (id) => db.collection('commissionLedger').doc(id),

  payouts: () => db.collection('payouts'),
  payout: (id) => db.collection('payouts').doc(id),

  financialLedger: () => db.collection('financialLedger'),
  financialLedgerEntry: (id) => db.collection('financialLedger').doc(id),

  reconciliationReports: () => db.collection('reconciliationReports'),
  reconciliationReport: (id) => db.collection('reconciliationReports').doc(id),

  platformSettingsFinance: () => db.collection('platformSettings').doc('finance'),
  platformSettlementAccount: () => db.collection('platformSettings').doc('platformSettlementAccount'),

  publicEventTokens: () => db.collection('publicEventTokens'),
  publicEventToken: (tokenHash) => db.collection('publicEventTokens').doc(tokenHash),

  publicPaymentTokens: () => db.collection('publicPaymentTokens'),
  publicPaymentToken: (tokenHash) => db.collection('publicPaymentTokens').doc(tokenHash),

  publicReceiptTokens: () => db.collection('publicReceiptTokens'),
  publicReceiptToken: (tokenHash) => db.collection('publicReceiptTokens').doc(tokenHash),

  razorpayWebhookEvents: () => db.collection('razorpayWebhookEvents'),
  razorpayWebhookEvent: (eventId) => db.collection('razorpayWebhookEvents').doc(eventId),

  razorpayPaymentReferences: () => db.collection('razorpayPaymentReferences'),
  razorpayPaymentReference: (paymentId) => db.collection('razorpayPaymentReferences').doc(paymentId),

  razorpayOrderReferences: () => db.collection('razorpayOrderReferences'),
  razorpayOrderReference: (orderId) => db.collection('razorpayOrderReferences').doc(orderId),

  razorpayQRReferences: () => db.collection('razorpayQRReferences'),
  razorpayQRReference: (qrId) => db.collection('razorpayQRReferences').doc(qrId),

  razorpayTransferReferences: () => db.collection('razorpayTransferReferences'),
  razorpayTransferReference: (transferId) => db.collection('razorpayTransferReferences').doc(transferId),

  pricingPlans: () => db.collection('pricingPlans'),
  pricingPlan: (planId) => db.collection('pricingPlans').doc(planId),

  platformSettingsGeneral: () => db.collection('platformSettings').doc('general'),
  supportTickets: () => db.collection('supportTickets'),
  supportTicket: (ticketId) => db.collection('supportTickets').doc(ticketId),
  platformAuditLogs: () => db.collection('platformAuditLogs'),
};

export default paths;
