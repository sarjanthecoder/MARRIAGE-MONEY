import { db, FieldValue } from '../../config/firebase.js';
import paths from './paths.js';

export function initialEventSummary(organizationId, eventId) {
  return {
    organizationId,
    eventId,
    lastSerialNumber: 0,
    totalContributionEntries: 0,
    totalCashPaise: 0,
    totalVerifiedUpiPaise: 0,
    totalExternalUpiPaise: 0,
    totalRefundPaise: 0,
    totalGiftItems: 0,
    estimatedGiftValuePaise: 0,
    sponsoredExpensesPaise: 0,
    pendingPaymentCount: 0,
    failedPaymentCount: 0,
    settledAmountPaise: 0,
    pendingSettlementPaise: 0,
    updatedAt: FieldValue.serverTimestamp(),
  };
}

/**
 * Computes gift aggregate metrics cleanly separated from monetary collections.
 */
export function summarizeGifts(gifts = []) {
  let totalGiftItems = 0;
  let estimatedGiftValuePaise = 0;
  for (const g of gifts) {
    totalGiftItems += Math.max(1, Number(g.quantity || 1));
    estimatedGiftValuePaise += Math.max(0, Math.round(Number(g.estimatedValuePaise || 0)));
  }
  return { totalGiftItems, estimatedGiftValuePaise };
}

/**
 * Atomically allocates the next sequential serialNumber for an event and applies
 * summary counter increments inside the same Firestore transaction.
 */
export async function runEventSummaryTransaction(organizationId, eventId, callback) {
  return db.runTransaction(async (tx) => {
    const summaryRef = paths.eventStatsSummary(organizationId, eventId);
    const summarySnap = await tx.get(summaryRef);
    const currentSummary = summarySnap.exists
      ? summarySnap.data()
      : {
          lastSerialNumber: 0,
          totalContributionEntries: 0,
          totalCashPaise: 0,
          totalVerifiedUpiPaise: 0,
          totalExternalUpiPaise: 0,
          totalRefundPaise: 0,
          totalGiftItems: 0,
          estimatedGiftValuePaise: 0,
          sponsoredExpensesPaise: 0,
          pendingPaymentCount: 0,
          failedPaymentCount: 0,
          settledAmountPaise: 0,
          pendingSettlementPaise: 0,
        };

    return callback({ tx, summaryRef, currentSummary, summaryExists: summarySnap.exists });
  });
}
