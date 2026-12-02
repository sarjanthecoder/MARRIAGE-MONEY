import { assertRouteAllowed, razorpayRestRequest } from './client.js';

/**
 * Razorpay Route Linked Account boundary (`POST /v2/accounts`).
 * Requires explicit Razorpay Route product activation (`RAZORPAY_ROUTE_ENABLED=true`).
 * Never stores raw bank account numbers in Firestore after onboarding — stores only
 * Razorpay Linked Account ID + masked bank account digits.
 */
export async function createRouteLinkedAccount({
  email,
  phone,
  legalBusinessName,
  businessType = 'individual',
  accountHolderName,
  bankAccountNumber,
  ifscCode,
  referenceId,
  kycPan = '',
}) {
  assertRouteAllowed();

  // Documented Razorpay Route v2 Create Account payload
  const payload = {
    email,
    phone,
    type: 'route',
    reference_id: referenceId,
    legal_business_name: legalBusinessName,
    business_type: businessType,
    contact_name: accountHolderName,
    profile: {
      category: 'services',
      subcategory: 'event_planning',
      description: 'MandapamPro family function contribution beneficiary',
    },
    ...(kycPan ? { legal_info: { pan: kycPan } } : {}),
  };

  const account = await razorpayRestRequest('POST', '/v2/accounts', payload);

  // Note: Bank settlement details are added through Razorpay Route Product Configuration API
  // after account creation & stakeholder KYC approval.
  let productConfig = null;
  if (account?.id && bankAccountNumber && ifscCode) {
    try {
      productConfig = await razorpayRestRequest('POST', `/v2/accounts/${account.id}/products`, {
        product_name: 'route',
        tnc_accepted: true,
        settlements: {
          account_number: bankAccountNumber,
          ifsc_code: ifscCode,
          beneficiary_name: accountHolderName,
        },
      });
    } catch (err) {
      productConfig = {
        status: 'pending_kyc_configuration',
        error: err.message,
      };
    }
  }

  return {
    razorpayLinkedAccountId: account.id,
    status: account.status || 'created',
    productConfig,
    raw: account,
  };
}

export async function fetchRouteLinkedAccount(linkedAccountId) {
  assertRouteAllowed();
  return razorpayRestRequest('GET', `/v2/accounts/${linkedAccountId}`);
}
