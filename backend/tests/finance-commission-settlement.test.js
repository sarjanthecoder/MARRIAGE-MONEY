import './_env.js';
import crypto from 'crypto';
import assert from 'node:assert/strict';
import { describe, it, before, after } from 'node:test';
import request from 'supertest';
import ExcelJS from 'exceljs';

process.env.NODE_ENV = 'test';
process.env.USE_LOCAL_FIRESTORE_FALLBACK = 'true';
process.env.PAYMENT_PROVIDER_MODE = 'test';
process.env.RAZORPAY_KEY_ID = 'rzp_test_mandapampro';
process.env.RAZORPAY_KEY_SECRET = 'test_key_secret_mandapampro_123';
process.env.RAZORPAY_WEBHOOK_SECRET = 'test_webhook_secret_mandapampro_456';
process.env.RAZORPAY_ROUTE_ENABLED = 'true';
process.env.LIVE_PAYMENTS_ENABLED = 'false';
process.env.ENABLE_PROVIDER_MANAGED_MOI = 'false';
process.env.ENABLE_AUTOMATIC_PAYOUTS = 'false';

import app from '../src/app.js';
import { resetDbForTests, FieldValue } from '../src/config/firebase.js';
import paths from '../src/services/firestore/paths.js';
import { issueDevSessionToken } from '../src/middleware/auth.js';
import { hashPassword } from '../src/routes/auth.js';
import { setRazorpayProviderOverride } from '../src/services/razorpay/client.js';
import {
  calculateCommission,
  calculateAvailablePayoutBalance,
  splitAmountAcrossBeneficiaries,
  DEFAULT_FINANCE_CONFIG,
} from '../src/services/finance/commissionEngine.js';

const sign = (raw) => crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(raw).digest('hex');
const binary = (res, cb) => {
  const d = [];
  res.on('data', (c) => d.push(c));
  res.on('end', () => cb(null, Buffer.concat(d)));
};
const RAW_ACCOUNT_A = '50100234894821';

describe('Digital Moi — Payment, 60:40 Commission & Settlement Suite (Section 19)', () => {
  let adminToken;
  let ownerA;
  let ownerB;
  let orgA;
  let orgB;
  let evA; // cash + direct UPI only
  let evB; // critical acceptance example (multi beneficiary, provider-managed)
  let evD; // refunds / reversal
  let seq = 1;
  let evtSeq = 1;
  const provider = { orders: new Map(), failQueue: [] };

  const auth = (t) => ({ Authorization: `Bearer ${t}` });
  const webhook = (body, id = `evt_${evtSeq++}`) => {
    const raw = JSON.stringify(body);
    return request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', sign(raw))
      .set('X-Razorpay-Event-Id', id)
      .send(raw);
  };
  const bank = (name, acct, pct, primary = false, extra = {}) => ({
    destinationType: 'bank_account',
    beneficiaryName: name,
    accountHolderName: name,
    bankName: 'HDFC Bank',
    accountNumber: acct,
    confirmAccountNumber: acct,
    ifscCode: 'HDFC0001234',
    registeredMobileNumber: '9842299100',
    allocationPercentage: pct,
    isPrimary: primary,
    ...extra,
  });
  async function createEvent(token, orgId, name, beneficiaries, extra = {}) {
    const now = Date.now();
    return request(app)
      .post('/api/events/create')
      .set(auth(token))
      .send({
        organizationId: orgId,
        eventName: name,
        eventCategory: 'Wedding',
        hostName: 'Host Family',
        hostPhone: '+919842299001',
        eventDate: '2026-12-15',
        branchId: 'BRN-1',
        hallId: 'HLL-1',
        startAt: new Date(now - 3600000).toISOString(),
        endAt: new Date(now + 86400000).toISOString(),
        qrActiveAt: new Date(now - 3600000).toISOString(),
        qrExpiresAt: new Date(now + 86400000).toISOString(),
        activateImmediately: true,
        clientName: 'Event Client',
        clientMobile: '9842299100',
        eventBeneficiaries: beneficiaries,
        ...extra,
      });
  }
  async function verifyAllBeneficiaries(token, orgId, eventId) {
    const list = await request(app).get(`/api/finance/events/${eventId}/beneficiaries?organizationId=${orgId}`).set(auth(token));
    for (const b of list.body.beneficiaries) {
      const r = await request(app)
        .post(`/api/finance/events/${eventId}/beneficiaries/${b.beneficiaryId}/verify?organizationId=${orgId}`)
        .set(auth(token))
        .send({ status: 'verified', providerVerificationRef: `pvr_${b.beneficiaryId}` });
      assert.equal(r.status, 200);
    }
  }
  async function payServiceCharge(token, orgId, eventId, paymentId) {
    const order = await request(app)
      .post(`/api/finance/events/${eventId}/service-charge/create-order?organizationId=${orgId}`)
      .set(auth(token))
      .send({});
    assert.equal(order.status, 201, JSON.stringify(order.body));
    const sc = order.body.serviceChargePayment;
    const wh = await webhook({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: { id: paymentId, order_id: sc.providerOrderId, amount: 40000, currency: 'INR', method: 'upi', notes: { purpose: 'event_service_charge' } },
        },
      },
    });
    assert.equal(wh.status, 200, JSON.stringify(wh.body));
    return sc;
  }
  const dashboard = async (token, orgId, eventId) => {
    const r = await request(app).get(`/api/finance/events/${eventId}/settlement-dashboard?organizationId=${orgId}`).set(auth(token));
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body;
  };
  const seedContribution = (orgId, eventId, id, c) =>
    paths.contribution(orgId, eventId, id).set({
      contributionId: id,
      organizationId: orgId,
      eventId,
      guestName: 'Guest',
      nativePlace: 'Erode',
      cashAmountPaise: 0,
      onlineAmountPaise: 0,
      externalUpiAmountPaise: 0,
      gifts: [],
      createdAt: new Date().toISOString(),
      ...c,
    });

  before(async () => {
    resetDbForTests();
    await paths.user('USR-TEST-ADMIN').set({
      uid: 'USR-TEST-ADMIN',
      name: 'Innovation Hacks Admin',
      email: 'admin@innovationhacks.in',
      platformRole: 'super_admin',
      passwordHash: hashPassword('AdminPass@123'),
      organizationIds: [],
      createdAt: FieldValue.serverTimestamp(),
    });
    adminToken = issueDevSessionToken({ uid: 'USR-TEST-ADMIN', email: 'admin@innovationhacks.in', name: 'Admin', platformRole: 'super_admin' });

    setRazorpayProviderOverride({
      allowRoute: true,
      orders: {
        create: async (payload) => {
          const rec = { id: `order_t_${seq++}`, ...payload, status: 'created' };
          provider.orders.set(rec.id, rec);
          return rec;
        },
      },
      qrCode: {
        create: async (payload) => ({
          id: `qr_t_${seq++}`,
          status: 'active',
          image_url: 'https://rzp.io/test/qr.png',
          image_content: 'upi://pay?pa=test@icici',
          ...payload,
        }),
      },
      payments: {
        transfer: async (paymentId, opts) => {
          const shouldFail = provider.failQueue.length ? provider.failQueue.shift() : false;
          if (shouldFail) throw new Error('Provider Route transfer failed: linked account on hold');
          return { items: [{ id: `trf_t_${seq++}`, source: paymentId, amount: opts.transfers[0].amount, status: 'processed' }] };
        },
      },
      restRequest: async (method, apiPath, body) => {
        if (method === 'POST' && apiPath === '/v2/accounts') return { id: `acc_t_${seq++}`, status: 'created', ...body };
        return { ok: true };
      },
    });
  });

  after(() => setRazorpayProviderOverride(null));

  // -------------------------------------------------------------------------------------------
  it('1. Commission math: ₹400 → ₹360.13 net → ₹216.08 / ₹144.05, exact paise reconciliation, rounding & GST', () => {
    const c = calculateCommission({ grossServiceChargePaise: 40000, config: DEFAULT_FINANCE_CONFIG });
    assert.equal(c.gatewayFeePaise, 800);
    assert.equal(c.gatewayGstPaise, 144);
    assert.equal(c.netDistributablePaise, 36013);
    assert.equal(c.innovationHacksSharePaise, 21608);
    assert.equal(c.mandapamOwnerSharePaise, 14405);
    assert.equal(c.reconciled, true);
    assert.equal(c.innovationHacksSharePaise + c.mandapamOwnerSharePaise + c.totalDeductionsPaise, 40000);
    assert.equal(Number.isInteger(c.innovationHacksSharePaise), true);

    // Odd net → deterministic rounding, mandapam gets exact remainder, never loses a paisa
    const odd = calculateCommission({ grossServiceChargePaise: 40000, config: { ...DEFAULT_FINANCE_CONFIG, operationalCostPaise: 3001 } });
    assert.equal(odd.innovationHacksSharePaise + odd.mandapamOwnerSharePaise, odd.netDistributablePaise);
    assert.equal(odd.reconciled, true);

    // Software GST inclusive extraction (18% included in ₹400)
    const gst = calculateCommission({ grossServiceChargePaise: 40000, config: { ...DEFAULT_FINANCE_CONFIG, softwareGstBps: 1800, softwareGstInclusive: true } });
    assert.equal(gst.softwareGstPaise, 40000 - Math.round((40000 * 10000) / 11800));
    assert.equal(gst.reconciled, true);

    // Actual provider fees override illustrative rates
    const actual = calculateCommission({ grossServiceChargePaise: 40000, actualGatewayFeePaise: 944 - 144, actualGatewayGstPaise: 144, config: DEFAULT_FINANCE_CONFIG });
    assert.equal(actual.calculationMode, 'reconciled_actual');

    // Negative distributable → halt & flag
    const neg = calculateCommission({ grossServiceChargePaise: 40000, config: { ...DEFAULT_FINANCE_CONFIG, operationalCostPaise: 40000 } });
    assert.equal(neg.requiresManualReview, true);
    assert.equal(neg.innovationHacksSharePaise, 0);
    assert.equal(neg.mandapamOwnerSharePaise, 0);
  });

  it('2. Payout balance NEVER includes Cash or Direct UPI (₹5,00,000 recorded → only ₹1,00,000 provider-managed eligible)', () => {
    const bal = calculateAvailablePayoutBalance({ providerManagedMoiPaise: 10000000 });
    assert.equal(bal.availableDigitalPayoutBalancePaise, 10000000 - 200000 - 36000);
    assert.ok(bal.availableDigitalPayoutBalancePaise < 10000000);
    assert.notEqual(bal.availableDigitalPayoutBalancePaise, 50000000);
    assert.match(bal.feeDisclosureNote, /2\.00%/);

    const none = calculateAvailablePayoutBalance({ providerManagedMoiPaise: 0 });
    assert.equal(none.availableDigitalPayoutBalancePaise, 0);

    const settled = calculateAvailablePayoutBalance({ providerManagedMoiPaise: 10000000, settledClientPayoutPaise: 9764000 });
    assert.equal(settled.availableDigitalPayoutBalancePaise, 0);

    const short = calculateAvailablePayoutBalance({ providerManagedMoiPaise: 10000000, settledClientPayoutPaise: 9764000, refundPaise: 10000000 });
    assert.equal(short.availableDigitalPayoutBalancePaise, 0);

    const split = splitAmountAcrossBeneficiaries(9764001, [
      { beneficiaryId: 'a', allocationPercentage: 60, isPrimary: true },
      { beneficiaryId: 'b', allocationPercentage: 40 },
    ]);
    assert.equal(split.reduce((s, x) => s + x.amountPaise, 0), 9764001);
    assert.throws(() => splitAmountAcrossBeneficiaries(100, [{ allocationPercentage: 60 }, { allocationPercentage: 30 }]));
  });

  it('3. Super Admin platform settlement account: reauth required, audit logged, masked, no raw account stored/returned', async () => {
    const payload = {
      companyLegalName: 'Innovation Hacks Pvt Ltd',
      accountHolderName: 'Innovation Hacks Pvt Ltd',
      bankName: 'ICICI Bank',
      accountNumber: '123456789012',
      confirmAccountNumber: '123456789012',
      ifscCode: 'ICIC0001234',
      registeredMobileNumber: '9840000001',
      businessEmail: 'finance@innovationhacks.in',
      providerMerchantAccountRef: 'acc_platform_ref',
    };
    const noReauth = await request(app).put('/api/admin/finance/platform-account').set(auth(adminToken)).send(payload);
    assert.equal(noReauth.status, 401);
    assert.equal(noReauth.body.error.code, 'REAUTH_REQUIRED');
    const bad = await request(app).put('/api/admin/finance/platform-account').set(auth(adminToken)).send({ ...payload, reauthPassword: 'wrong' });
    assert.equal(bad.status, 401);

    const mismatch = await request(app).put('/api/admin/finance/platform-account').set(auth(adminToken))
      .send({ ...payload, confirmAccountNumber: '999999999999', reauthPassword: 'AdminPass@123' });
    assert.equal(mismatch.status, 400);

    const ok = await request(app).put('/api/admin/finance/platform-account').set(auth(adminToken)).send({ ...payload, reauthPassword: 'AdminPass@123' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.platformAccount.maskedAccountNumber, 'XXXXXXXX9012');
    assert.equal(JSON.stringify(ok.body).includes('123456789012'), false);
    assert.match(ok.body.platformAccount.providerNotice, /Razorpay/);

    const stored = (await paths.platformSettlementAccount().get()).data();
    assert.equal(JSON.stringify(stored).includes('123456789012'), false);
    const logs = await paths.platformAuditLogs().get();
    assert.ok(logs.docs.some((d) => d.data().action === 'PLATFORM_SETTLEMENT_ACCOUNT_UPDATED'));

    const ownerTry = await request(app).get('/api/admin/finance/config').set(auth('mpdev.bad.token'));
    assert.equal(ownerTry.status, 401);
  });

  it('4. Mandapam registration with mandatory commission bank onboarding: verification pending, masked, unverified until approved', async () => {
    const mk = async (email, name, withBank, label) => {
      const reg = await request(app).post('/api/auth/register').send({ name, email, password: 'Password@123' });
      const token = reg.body.token;
      const body = {
        ownerName: name,
        mandapamName: label,
        email,
        mobileNumber: '+919842211111',
        businessAddress: 'Avinashi Road',
        state: 'Tamil Nadu',
        district: 'Coimbatore',
        pinCode: '641004',
        numberOfHalls: 2,
      };
      if (withBank) {
        body.payoutBank = {
          accountHolderName: label,
          bankName: 'Indian Bank',
          accountNumber: '6540211987',
          confirmAccountNumber: '6540211987',
          ifscCode: 'IDIB000P123',
          upiId: 'mandapam@okicici',
        };
      }
      const org = await request(app).post('/api/organizations/create').set(auth(token)).send(body);
      assert.equal(org.status, 201, JSON.stringify(org.body));
      return { token, org: org.body };
    };

    const a = await mk('ownera@lakshmi.in', 'Owner A', true, 'Sri Lakshmi Mahal');
    ownerA = a.token;
    orgA = a.org.organization.organizationId;
    assert.equal(a.org.organization.payoutBankStatus, 'verification_pending');
    assert.equal(a.org.payoutAccount.maskedAccountNumber, 'XXXXXX1987');
    assert.equal(JSON.stringify(a.org).includes('6540211987'), false);
    assert.match(a.org.payoutAccount.providerLinkedAccountId, /^acc_t_/);

    const b = await mk('ownerb@royal.in', 'Owner B', true, 'Royal Mahal');
    ownerB = b.token;
    orgB = b.org.organization.organizationId;

    const mismatch = await request(app).post(`/api/organizations/${orgA}/payout-account`).set(auth(ownerA)).send({
      accountHolderName: 'Sri Lakshmi Mahal', bankName: 'Indian Bank', accountNumber: '6540211987', confirmAccountNumber: '6540211988', ifscCode: 'IDIB000P123',
      ownerLegalName: 'Owner A', registeredMobileNumber: '9842211111', email: 'ownera@lakshmi.in',
    });
    assert.equal(mismatch.status, 400);
    assert.equal(mismatch.body.error.code, 'ACCOUNT_NUMBER_MISMATCH');

    for (const id of [orgA, orgB]) {
      const r = await request(app).post(`/api/admin/organizations/${id}/status`).set(auth(adminToken)).send({ status: 'approved' });
      assert.equal(r.status, 200);
    }
    // Only Mandapam A gets bank verification; B remains verification_pending
    const ver = await request(app).post(`/api/admin/organizations/${orgA}/payout-account/verify`).set(auth(adminToken)).send({ status: 'verified' });
    assert.equal(ver.status, 200);
    assert.equal(ver.body.payoutAccount.verificationStatus, 'verified');
    const badStatus = await request(app).post(`/api/admin/organizations/${orgA}/payout-account/verify`).set(auth(adminToken)).send({ status: 'bogus' });
    assert.equal(badStatus.status, 400);
    const ownerSelfVerify = await request(app).post(`/api/admin/organizations/${orgA}/payout-account/verify`).set(auth(ownerA)).send({ status: 'verified' });
    assert.equal(ownerSelfVerify.status, 403);
  });

  it('5. Event creation: beneficiary validation, 100% allocation, mobile-only rejection, unique /event/{token} QR', async () => {
    const wrongSplit = await createEvent(ownerA, orgA, 'Bad Split', [bank('A', RAW_ACCOUNT_A, 60, true), bank('B', '30981122337745', 30)]);
    assert.equal(wrongSplit.status, 400);
    assert.equal(wrongSplit.body.error.code, 'ALLOCATION_MUST_EQUAL_100');

    const mobileOnly = await createEvent(ownerA, orgA, 'Mobile Only', [{ destinationType: 'upi_mobile', beneficiaryName: 'X', registeredMobileNumber: '9842299100', allocationPercentage: 100 }]);
    assert.equal(mobileOnly.status, 400);
    assert.equal(mobileOnly.body.error.code, 'MOBILE_NUMBER_NOT_VERIFIED_PAYOUT_DESTINATION');

    const badIfsc = await createEvent(ownerA, orgA, 'Bad IFSC', [{ ...bank('A', RAW_ACCOUNT_A, 100, true), ifscCode: 'BADIFSC' }]);
    assert.equal(badIfsc.status, 400);
    const mismatchAcct = await createEvent(ownerA, orgA, 'Mismatch', [{ ...bank('A', RAW_ACCOUNT_A, 100, true), confirmAccountNumber: '1' }]);
    assert.equal(mismatchAcct.status, 400);

    // Single beneficiary defaults to 100%
    const single = { ...bank('Karthik', RAW_ACCOUNT_A, undefined, true, { upiId: 'karthik@okhdfcbank' }) };
    delete single.allocationPercentage;
    const a = await createEvent(ownerA, orgA, 'Event A Cash+Direct', [single], { clientEmail: 'client@karthik.in' });
    assert.equal(a.status, 201, JSON.stringify(a.body));
    evA = a.body.event.eventId;
    assert.equal(a.body.beneficiaries[0].allocationPercentage, 100);
    assert.equal(a.body.beneficiaries[0].verificationStatus, 'verification_pending');
    assert.equal(JSON.stringify(a.body).includes(RAW_ACCOUNT_A), false);
    assert.match(a.body.event.publicUrl, /\/event\/[A-Za-z0-9_-]+$/);
    assert.match(a.body.qrDataUrl, /^data:image\/png;base64,/);
    assert.equal(a.body.event.publicUrl.includes('50100'), false);

    const b = await createEvent(ownerA, orgA, 'Event B Critical', [bank('Karthik', RAW_ACCOUNT_A, 60, true), bank('Ranjith', '30981122337745', 40)], { clientEmail: 'clientb@karthik.in' });
    assert.equal(b.status, 201, JSON.stringify(b.body));
    evB = b.body.event.eventId;
    assert.notEqual(a.body.event.publicToken, b.body.event.publicToken);
    assert.equal(b.body.beneficiaries.length, 2);
    assert.equal(b.body.beneficiaries.reduce((s, x) => s + x.allocationPercentage, 0), 100);
    const stored = JSON.stringify((await paths.eventBeneficiaries(orgA, evB).get()).docs.map((d) => d.data()));
    assert.equal(stored.includes('30981122337745'), false);

    // Independent beneficiary config per event
    const listA = await request(app).get(`/api/finance/events/${evA}/beneficiaries?organizationId=${orgA}`).set(auth(ownerA));
    assert.equal(listA.body.beneficiaries.length, 1);

    // Counter operators / other-mandapam owners cannot touch beneficiaries
    const cross = await request(app).get(`/api/finance/events/${evA}/beneficiaries?organizationId=${orgA}`).set(auth(ownerB));
    assert.equal(cross.status, 403);
    assert.equal(cross.body.error.code, 'CROSS_ORG_DENIED');
  });

  it('6. Public event page: Direct UPI vs Provider-Managed (disabled w/ reason), guest Direct UPI pending, no bank data leaked', async () => {
    await verifyAllBeneficiaries(ownerA, orgA, evA);
    const token = (await paths.event(orgA, evA).get()).data().publicToken;

    const pub = await request(app).get(`/api/public/events/${token}`);
    assert.equal(pub.status, 200);
    assert.equal(pub.body.event.directUpiEnabled, true);
    assert.equal(pub.body.event.directUpiDetails.upiId, 'karthik@okhdfcbank');
    assert.equal(pub.body.event.providerManagedMoiEnabled, false);
    assert.match(pub.body.event.providerManagedDisabledReason, /disabled/i);
    assert.equal(JSON.stringify(pub.body).includes(RAW_ACCOUNT_A), false);
    assert.equal(JSON.stringify(pub.body).includes('XXXX'), false);
    assert.equal(JSON.stringify(pub.body).includes('HDFC0001234'), false);

    const gated = await request(app).post('/api/payments/create-order').send({ publicToken: token, guestName: 'G', nativePlace: 'Erode', amountPaise: 50100 });
    assert.equal(gated.status, 503);
    assert.equal(gated.body.error.code, 'PROVIDER_MANAGED_MOI_DISABLED');

    const guest = await request(app).post(`/api/public/events/${token}/direct-upi`).send({ guestName: 'Murugan', nativePlace: 'Erode', amountPaise: 500100 });
    assert.equal(guest.status, 201);
    assert.equal(guest.body.status, 'pending_verification');
    const sum = (await paths.eventStatsSummary(orgA, evA).get()).data();
    assert.equal(Number(sum.totalExternalUpiPaise || 0), 0); // not counted until verified

    const dash = await dashboard(ownerA, orgA, evA);
    assert.equal(dash.metrics.pendingVerificationAmountPaise, 500100);
    assert.equal(dash.metrics.totalMoiCollectedPaise, 0);

    // reject the pending guest entry; proves authorized rejection path
    const rej = await request(app).post(`/api/contributions/direct-upi/${guest.body.contributionId}/confirm`).set(auth(ownerA)).send({ organizationId: orgA, eventId: evA, reject: true });
    assert.equal(rej.status, 200);
  });

  it('7. Cash Moi & Direct UPI Moi: cash is accounting-only; Direct UPI needs UTR confirmation; neither enters payout balance', async () => {
    const cash = await request(app).post('/api/contributions/cash').set(auth(ownerA)).send({
      organizationId: orgA, eventId: evA, guestName: 'Cash Guests', nativePlace: 'Salem', contributionType: 'cash_only', cashAmountPaise: 30000000, cashConfirmedReceived: true,
    });
    assert.equal(cash.status, 201, JSON.stringify(cash.body));

    const direct = await request(app).post('/api/contributions/direct-upi').set(auth(ownerA)).send({ organizationId: orgA, eventId: evA, guestName: 'UPI Guests', nativePlace: 'Madurai', amountPaise: 10000000 });
    assert.equal(direct.status, 201);
    const cid = direct.body.contribution.contributionId;
    assert.equal(direct.body.contribution.directUpiVerificationStatus, 'pending_verification');

    const noUtr = await request(app).post(`/api/contributions/direct-upi/${cid}/confirm`).set(auth(ownerA)).send({ organizationId: orgA, eventId: evA });
    assert.equal(noUtr.status, 400);
    assert.equal(noUtr.body.error.code, 'BANK_REFERENCE_REQUIRED');

    const ok = await request(app).post(`/api/contributions/direct-upi/${cid}/confirm`).set(auth(ownerA)).send({ organizationId: orgA, eventId: evA, bankReference: 'UTR998877665544' });
    assert.equal(ok.status, 200);
    const again = await request(app).post(`/api/contributions/direct-upi/${cid}/confirm`).set(auth(ownerA)).send({ organizationId: orgA, eventId: evA, bankReference: 'UTR998877665544' });
    assert.equal(again.status, 409);

    const dash = await dashboard(ownerA, orgA, evA);
    assert.equal(dash.metrics.cashMoiPaise, 30000000);
    assert.equal(dash.metrics.directToClientUpiMoiPaise, 10000000);
    assert.equal(dash.metrics.providerManagedDigitalMoiPaise, 0);
    assert.equal(dash.metrics.totalMoiCollectedPaise, 40000000);
    assert.equal(dash.metrics.availableDigitalPayoutBalancePaise, 0);
  });

  it('8. Payout gating: open event, unpaid service charge, unauthorized roles, event closure revokes QR', async () => {
    const early = await request(app).post(`/api/finance/events/${evA}/request-payout?organizationId=${orgA}`).set(auth(ownerA)).send({});
    assert.equal(early.status, 400);
    assert.equal(early.body.error.code, 'EVENT_MUST_BE_CLOSED');

    const token = (await paths.event(orgA, evA).get()).data().publicToken;
    const end = await request(app).post('/api/events/end').set(auth(ownerA)).send({ organizationId: orgA, eventId: evA });
    assert.equal(end.status, 200);

    // QR inactive & payments blocked once closed
    const closedPub = await request(app).get(`/api/public/events/${token}`);
    assert.equal(closedPub.body.event.acceptingContributions, false);
    assert.equal(closedPub.body.event.directUpiEnabled, false);
    const closedDirect = await request(app).post(`/api/public/events/${token}/direct-upi`).send({ guestName: 'Late', nativePlace: 'X', amountPaise: 10000 });
    assert.equal(closedDirect.status, 403);
    const closedManual = await request(app).post('/api/contributions/direct-upi').set(auth(ownerA)).send({ organizationId: orgA, eventId: evA, guestName: 'L', nativePlace: 'X', amountPaise: 10000 });
    assert.equal(closedManual.status, 403);

    const noSc = await request(app).post(`/api/finance/events/${evA}/request-payout?organizationId=${orgA}`).set(auth(ownerA)).send({});
    assert.equal(noSc.status, 400);
    assert.equal(noSc.body.error.code, 'SERVICE_CHARGE_REQUIRED');
    assert.equal(noSc.body.error.details.feeBreakdown.netDistributablePaise, 36013);

    // Unauthorized payout requests
    const opReg = await request(app).post(`/api/organizations/${orgA}/staff`).set(auth(ownerA)).send({ name: 'Counter', email: 'counter@lakshmi.in', role: 'operator' });
    assert.equal(opReg.status, 201);
    const opLogin = await request(app).post('/api/auth/login').send({ email: 'counter@lakshmi.in', password: 'Mandapam@123' });
    const opBlocked = await request(app).post(`/api/finance/events/${evA}/request-payout?organizationId=${orgA}`).set(auth(opLogin.body.token)).send({});
    assert.equal(opBlocked.status, 403);
    assert.equal(opBlocked.body.error.code, 'UNAUTHORIZED_PAYOUT_REQUEST');
    const crossBlocked = await request(app).post(`/api/finance/events/${evA}/request-payout?organizationId=${orgA}`).set(auth(ownerB)).send({});
    assert.equal(crossBlocked.status, 403);
    const crossDash = await request(app).get(`/api/finance/events/${evA}/settlement-dashboard?organizationId=${orgA}`).set(auth(ownerB));
    assert.equal(crossDash.status, 403);
    const anon = await request(app).post(`/api/finance/events/${evA}/request-payout?organizationId=${orgA}`).send({});
    assert.equal(anon.status, 401);
  });

  it('9. ₹400 service charge: separate QR, duplicate/webhook idempotency, exact 60:40, cash+direct-only completes without payout', async () => {
    // QR flow is a provider QR separate from the event website QR
    const qr = await request(app).post(`/api/finance/events/${evA}/service-charge/create-qr?organizationId=${orgA}`).set(auth(ownerA)).send({});
    assert.equal(qr.status, 201);
    assert.equal(qr.body.serviceChargePayment.qrDetails.qrPurpose, 'event_service_charge');
    assert.match(qr.body.serviceChargePayment.qrDetails.providerQrId, /^qr_t_/);
    assert.equal(qr.body.serviceChargePayment.amountInPaise, 40000);
    const evDoc = (await paths.event(orgA, evA).get()).data();
    assert.equal(evDoc.publicUrl.includes(qr.body.serviceChargePayment.qrDetails.providerQrId), false);

    // Pay through the QR (qr_code.credited webhook)
    const qrWh = await webhook({
      event: 'qr_code.credited',
      payload: {
        qr_code: { entity: { id: qr.body.serviceChargePayment.qrDetails.providerQrId } },
        payment: { entity: { id: 'pay_sc_A', amount: 40000, currency: 'INR', method: 'upi', notes: {} } },
      },
    }, 'evt_sc_A_1');
    assert.equal(qrWh.status, 200, JSON.stringify(qrWh.body));
    assert.equal(qrWh.body.outcome.alreadyProcessed, false);

    // Duplicate webhook delivery → handled once
    const dup = await webhook({
      event: 'qr_code.credited',
      payload: {
        qr_code: { entity: { id: qr.body.serviceChargePayment.qrDetails.providerQrId } },
        payment: { entity: { id: 'pay_sc_A', amount: 40000, currency: 'INR', method: 'upi', notes: {} } },
      },
    }, 'evt_sc_A_1');
    assert.equal(dup.body.duplicate, true);

    // Replay with different event id for same payment → idempotent via payment reference
    const replay = await webhook({
      event: 'qr_code.credited',
      payload: {
        qr_code: { entity: { id: qr.body.serviceChargePayment.qrDetails.providerQrId } },
        payment: { entity: { id: 'pay_sc_A', amount: 40000, currency: 'INR', method: 'upi', notes: {} } },
      },
    });
    assert.equal(replay.body.outcome.alreadyProcessed, true);

    // Second ₹400 order blocked
    const second = await request(app).post(`/api/finance/events/${evA}/service-charge/create-order?organizationId=${orgA}`).set(auth(ownerA)).send({});
    assert.equal(second.status, 409);
    assert.equal(second.body.error.code, 'SERVICE_CHARGE_ALREADY_PAID');

    const comSnap = await paths.commissionLedger().where('eventId', '==', evA).get();
    assert.equal(comSnap.size, 1);
    const com = comSnap.docs[0].data();
    assert.equal(com.netDistributablePaise, 36013);
    assert.equal(com.innovationHacksSharePaise, 21608);
    assert.equal(com.mandapamOwnerSharePaise, 14405);
    assert.equal(com.reconciled, true);
    // Automatic payouts disabled → no transfer attempted, no fake settlement
    assert.equal(com.mandapamTransferStatus, 'awaiting_provider_approval');
    assert.equal(com.providerTransferId, null);

    // Wrong amount never credited
    const mm = await request(app).post(`/api/finance/events/${evB}/service-charge/create-order?organizationId=${orgA}`).set(auth(ownerA)).send({});
    const bad = await webhook({
      event: 'payment.captured',
      payload: { payment: { entity: { id: 'pay_short', order_id: mm.body.serviceChargePayment.providerOrderId, amount: 100, currency: 'INR', notes: {} } } },
    });
    assert.equal(bad.body.outcome.amountMismatch, true);
    const evBDoc = (await paths.event(orgA, evB).get()).data();
    assert.notEqual(evBDoc.serviceChargeStatus, 'paid');

    // Cash + Direct UPI only: event workflow completes, NO client transfer
    const payout = await request(app).post(`/api/finance/events/${evA}/request-payout?organizationId=${orgA}`).set(auth(ownerA)).send({});
    assert.equal(payout.status, 200, JSON.stringify(payout.body));
    assert.equal(payout.body.completedWithoutTransfer, true);
    const payoutsSnap = await paths.payouts().where('eventId', '==', evA).get();
    assert.equal(payoutsSnap.size, 0);

    const dash = await dashboard(ownerA, orgA, evA);
    assert.equal(dash.workflow.state, 'completed');
    assert.equal(dash.metrics.serviceChargeStatus, 'paid');
    assert.equal(dash.metrics.serviceChargePaymentReference, 'pay_sc_A');
    assert.equal(dash.metrics.clientPayoutStatus, 'not_required_direct_or_cash');
    assert.equal(dash.metrics.innovationHacksCommissionPaise, 21608);
    assert.equal(dash.metrics.mandapamOwnerCommissionPaise, 14405);
    assert.equal(dash.workflow.allowedActions.payServiceCharge, false);
    assert.equal(dash.configVersion ?? dash.financeConfig.version, 1);
  });

  it('10. Reports: settlement PDF/Excel + Tamil Moi ledger separate; account numbers never exposed; client & role access', async () => {
    const pdf = await request(app).get(`/api/finance/events/${evA}/report/pdf?organizationId=${orgA}`).set(auth(ownerA)).buffer(true).parse(binary);
    assert.equal(pdf.status, 200);
    assert.equal(pdf.body.slice(0, 4).toString(), '%PDF');
    assert.equal(pdf.body.toString('latin1').includes(RAW_ACCOUNT_A), false);

    const xl = await request(app).get(`/api/finance/events/${evA}/report/excel?organizationId=${orgA}`).set(auth(ownerA)).buffer(true).parse(binary);
    assert.equal(xl.status, 200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xl.body);
    assert.ok(wb.getWorksheet('Settlement & 60-40 Commission'));
    let dump = '';
    wb.eachSheet((ws) => ws.eachRow((r) => r.eachCell((c) => { dump += `${c.value}|`; })));
    assert.equal(dump.includes(RAW_ACCOUNT_A), false);
    assert.ok(dump.includes('216.08') && dump.includes('144.05'));

    const moi = await request(app).get(`/api/finance/events/${evA}/report/moi-pdf?organizationId=${orgA}`).set(auth(ownerA)).buffer(true).parse(binary);
    assert.equal(moi.body.slice(0, 4).toString(), '%PDF');

    // Event Client access: grant, authenticate, see ONLY their own events
    const grant = await request(app).post(`/api/finance/events/${evA}/client-access?organizationId=${orgA}`).set(auth(ownerA)).send({ clientName: 'Karthik Family', clientEmail: 'client@karthik.in', clientMobile: '9842299100' });
    assert.equal(grant.status, 200);
    const login = await request(app).post('/api/auth/login').send({ email: 'client@karthik.in', password: 'Mandapam@123' });
    assert.equal(login.status, 200);
    const clientToken = login.body.token;
    const mine = await request(app).get('/api/finance/client/my-events').set(auth(clientToken));
    assert.equal(mine.status, 200);
    assert.deepEqual(mine.body.events.map((e) => e.eventId), [evA]);
    assert.equal(mine.body.events[0].metrics.cashMoiPaise, 30000000);
    assert.equal(mine.body.events[0].metrics.directToClientUpiMoiPaise, 10000000);
    const clientDash = await request(app).get(`/api/finance/events/${evA}/settlement-dashboard`).set(auth(clientToken));
    assert.equal(clientDash.status, 200);
    assert.equal(clientDash.body.viewerRole, 'event_client');
    const clientReport = await request(app).get(`/api/finance/events/${evA}/report/pdf`).set(auth(clientToken)).buffer(true).parse(binary);
    assert.equal(clientReport.status, 200);
    const clientOtherEvent = await request(app).get(`/api/finance/events/${evB}/settlement-dashboard`).set(auth(clientToken));
    assert.equal(clientOtherEvent.status, 403);
    // Event client cannot self-verify own beneficiary
    const ben = (await paths.eventBeneficiaries(orgA, evA).get()).docs[0].data();
    const selfVerify = await request(app).post(`/api/finance/events/${evA}/beneficiaries/${ben.beneficiaryId}/verify`).set(auth(clientToken)).send({});
    assert.equal(selfVerify.status, 403);
  });

  it('11. CRITICAL EXAMPLE: ₹3L cash + ₹1L direct UPI + ₹1L provider-managed — client payout is ONLY the provider balance; failed commission never blocks it; partial, retry, duplicate, settlement', async () => {
    process.env.ENABLE_AUTOMATIC_PAYOUTS = 'true';
    await verifyAllBeneficiaries(ownerA, orgA, evB);

    await seedContribution(orgA, evB, 'CNT-B-PM', { onlineAmountPaise: 10000000, paymentStatus: 'captured', razorpayPaymentId: 'pay_pm_1', serialNumber: 1, utrNumber: 'UTRPM1' });
    await paths.eventStatsSummary(orgA, evB).set({ organizationId: orgA, eventId: evB, totalProviderManagedMoiPaise: 10000000, totalVerifiedUpiPaise: 10000000, pendingPaymentCount: 0 }, { merge: true });
    await request(app).post('/api/contributions/cash').set(auth(ownerA)).send({ organizationId: orgA, eventId: evB, guestName: 'Cash', nativePlace: 'Salem', contributionType: 'cash_only', cashAmountPaise: 30000000, cashConfirmedReceived: true });
    const d = await request(app).post('/api/contributions/direct-upi').set(auth(ownerA)).send({ organizationId: orgA, eventId: evB, guestName: 'Direct', nativePlace: 'Erode', amountPaise: 10000000 });
    await request(app).post(`/api/contributions/direct-upi/${d.body.contribution.contributionId}/confirm`).set(auth(ownerA)).send({ organizationId: orgA, eventId: evB, bankReference: 'UTRDIRECT0001' });

    // Beneficiary locked once digital funds collected
    const locked = await request(app).post(`/api/finance/events/${evB}/beneficiaries?organizationId=${orgA}`).set(auth(ownerA)).send({ beneficiaries: [bank('Hacker', '11112222333344', 100, true)] });
    assert.equal(locked.status, 409);
    assert.equal(locked.body.error.code, 'BENEFICIARY_LOCKED_AFTER_COLLECTION');

    let dash = await dashboard(ownerA, orgA, evB);
    assert.equal(dash.metrics.totalMoiCollectedPaise, 50000000);
    assert.equal(dash.metrics.availableDigitalPayoutBalancePaise, 9764000);
    assert.equal(dash.workflow.allowedActions.requestEligiblePayout, false);

    await request(app).post('/api/events/end').set(auth(ownerA)).send({ organizationId: orgA, eventId: evB });

    // Commission transfer FAILS at provider
    provider.failQueue = [true];
    await payServiceCharge(ownerA, orgA, evB, 'pay_sc_B');
    let com = (await paths.commissionLedgerDoc(`COM-${evB}`).get()).data();
    assert.equal(com.mandapamTransferStatus, 'failed');
    assert.equal(com.innovationHacksSharePaise, 21608);
    assert.equal(com.mandapamOwnerSharePaise, 14405);
    assert.notEqual(com.settlementStatus, 'settled');

    // ...but client payout still proceeds independently. 2nd beneficiary transfer fails → partial
    provider.failQueue = [false, true];
    const pay = await request(app).post(`/api/finance/events/${evB}/request-payout?organizationId=${orgA}`).set(auth(ownerA)).send({});
    assert.equal(pay.status, 200, JSON.stringify(pay.body));
    assert.equal(pay.body.totalPayoutPaise, 9764000);
    assert.notEqual(pay.body.totalPayoutPaise, 50000000);
    assert.equal(pay.body.payouts.reduce((s, p) => s + p.amountInPaise, 0), 9764000);
    assert.deepEqual(pay.body.payouts.map((p) => p.amountInPaise).sort((a, b) => b - a), [5858400, 3905600]);
    assert.equal(pay.body.successCount, 1);
    assert.equal(pay.body.failureCount, 1);
    assert.equal(pay.body.workflowState, 'payout_partially_completed');
    assert.ok(pay.body.payouts.every((p) => p.settlementStatus !== 'settled')); // initiation ≠ bank credit

    // Duplicate payout prevention while one is in flight
    const dupPayout = await request(app).post(`/api/finance/events/${evB}/request-payout?organizationId=${orgA}`).set(auth(ownerA)).send({});
    assert.equal(dupPayout.status, 409);
    assert.equal(dupPayout.body.error.code, 'DUPLICATE_PAYOUT_PREVENTED');

    // Retry only the failed payout
    const failed = pay.body.payouts.find((p) => p.settlementStatus === 'failed');
    const retry = await request(app).post(`/api/finance/events/${evB}/retry-transfer?organizationId=${orgA}`).set(auth(ownerA)).send({ type: 'client_payout', targetId: failed.payoutId });
    assert.equal(retry.status, 200, JSON.stringify(retry.body));
    assert.equal(retry.body.result.settlementStatus, 'initiated');
    const retryAgain = await request(app).post(`/api/finance/events/${evB}/retry-transfer?organizationId=${orgA}`).set(auth(ownerA)).send({ type: 'client_payout', targetId: failed.payoutId });
    assert.equal(retryAgain.status, 400); // no longer failed → not eligible

    // Retry failed commission transfer
    const comRetry = await request(app).post(`/api/finance/events/${evB}/retry-transfer?organizationId=${orgA}`).set(auth(ownerA)).send({ type: 'commission', targetId: `COM-${evB}` });
    assert.equal(comRetry.status, 200);
    assert.equal(comRetry.body.result.mandapamTransferStatus, 'initiated');
    const comDup = await request(app).post(`/api/finance/events/${evB}/retry-transfer?organizationId=${orgA}`).set(auth(ownerA)).send({ type: 'commission', targetId: `COM-${evB}` });
    assert.equal(comDup.status, 400);

    // Provider settlement webhooks: first one payout settled → partial; all settled → completed
    const payoutDocs = (await paths.payouts().where('eventId', '==', evB).get()).docs.map((x) => x.data());
    assert.equal(payoutDocs.length, 2);
    await webhook({ event: 'transfer.settled', payload: { transfer: { entity: { id: payoutDocs[0].providerTransferId, recipient_settlement_id: 'setl_A' } } } });
    dash = await dashboard(ownerA, orgA, evB);
    assert.equal(dash.workflow.state, 'payout_partially_completed');
    const refreshed = (await paths.payouts().where('eventId', '==', evB).get()).docs.map((x) => x.data());
    const other = refreshed.find((p) => p.settlementStatus !== 'settled');
    await webhook({ event: 'transfer.settled', payload: { transfer: { entity: { id: other.providerTransferId, recipient_settlement_id: 'setl_B' } } } });
    const comNow = (await paths.commissionLedgerDoc(`COM-${evB}`).get()).data();
    await webhook({ event: 'transfer.settled', payload: { transfer: { entity: { id: comNow.providerTransferId, recipient_settlement_id: 'setl_COM' } } } });

    dash = await dashboard(ownerA, orgA, evB);
    assert.equal(dash.workflow.state, 'completed');
    assert.equal(dash.metrics.alreadySettledAmountPaise, 9764000);
    assert.equal(dash.metrics.availableDigitalPayoutBalancePaise, 0);
    assert.equal(dash.metrics.commissionSettlementStatus, 'settled');
    assert.ok(dash.metrics.allSettlementReferences.includes('setl_COM'));
    assert.ok(dash.financialLedger.length >= 6);
    assert.ok(dash.financialLedger.every((l) => l.immutable === true && l.currency === 'INR' && 'eventId' in l && 'providerPaymentId' in l));

    const noMore = await request(app).post(`/api/finance/events/${evB}/request-payout?organizationId=${orgA}`).set(auth(ownerA)).send({});
    assert.equal(noMore.status, 400);
    assert.equal(noMore.body.error.code, 'PAYOUT_ALREADY_COMPLETED');
  });

  it('12. Refunds & reversals reduce the available balance; insufficient balance reported', async () => {
    const d = await createEvent(ownerA, orgA, 'Event D Refunds', [bank('Karthik', RAW_ACCOUNT_A, 100, true)]);
    evD = d.body.event.eventId;
    for (const [id, pay, amt] of [['CNT-D1', 'pay_pm_d1', 5000000], ['CNT-D2', 'pay_pm_d2', 1000000]]) {
      await seedContribution(orgA, evD, id, { onlineAmountPaise: amt, paymentStatus: 'captured', razorpayPaymentId: pay, serialNumber: 1 });
      await paths.razorpayPaymentReference(pay).set({ razorpayPaymentId: pay, organizationId: orgA, eventId: evD, contributionId: id, amountPaise: amt, processed: true });
    }
    await paths.eventStatsSummary(orgA, evD).set({ organizationId: orgA, eventId: evD, totalProviderManagedMoiPaise: 6000000, pendingPaymentCount: 0 }, { merge: true });

    await webhook({ event: 'refund.processed', payload: { refund: { entity: { id: 'rfnd_d1', payment_id: 'pay_pm_d1', amount: 100000, status: 'processed' } } } });
    await webhook({ event: 'payment.reversed', payload: { payment: { entity: { id: 'pay_pm_d2', amount: 1000000 } } } });

    const dash = await dashboard(ownerA, orgA, evD);
    assert.equal(dash.metrics.refundAmountPaise, 100000);
    assert.equal(dash.metrics.reversedAmountPaise, 1000000);
    assert.equal(dash.metrics.availableDigitalPayoutBalancePaise, 4784360);

    // Duplicate refund webhook never double-counts
    await webhook({ event: 'refund.processed', payload: { refund: { entity: { id: 'rfnd_d1', payment_id: 'pay_pm_d1', amount: 100000, status: 'processed' } } } });
    assert.equal((await dashboard(ownerA, orgA, evD)).metrics.refundAmountPaise, 100000);

    // Fully refunded → insufficient
    const insufficient = calculateAvailablePayoutBalance({ providerManagedMoiPaise: 6000000, refundPaise: 6000000 });
    assert.equal(insufficient.availableDigitalPayoutBalancePaise, 0);
  });

  it('13. Unverified mandapam bank never receives commission; invalid webhook signature rejected', async () => {
    const e = await createEvent(ownerB, orgB, 'Royal Event', [bank('Client', '77778888999900', 100, true)]);
    assert.equal(e.status, 201, JSON.stringify(e.body));
    const evId = e.body.event.eventId;
    await request(app).post('/api/events/end').set(auth(ownerB)).send({ organizationId: orgB, eventId: evId });
    await payServiceCharge(ownerB, orgB, evId, 'pay_sc_royal');
    const com = (await paths.commissionLedgerDoc(`COM-${evId}`).get()).data();
    assert.equal(com.mandapamTransferStatus, 'blocked_unverified_bank');
    assert.equal(com.providerTransferId, null);
    assert.equal(com.mandapamOwnerSharePaise, 14405); // still allocated internally, never transferred
    const retry = await request(app).post(`/api/finance/events/${evId}/retry-transfer?organizationId=${orgB}`).set(auth(ownerB)).send({ type: 'commission', targetId: `COM-${evId}` });
    assert.equal(retry.status, 400);
    assert.equal(retry.body.error.code, 'MANDAPAM_BANK_NOT_VERIFIED');

    // Restricted/disabled bank statuses also blocked
    await request(app).post(`/api/admin/organizations/${orgB}/payout-account/verify`).set(auth(adminToken)).send({ status: 'restricted' });
    const retry2 = await request(app).post(`/api/finance/events/${evId}/retry-transfer?organizationId=${orgB}`).set(auth(ownerB)).send({ type: 'commission', targetId: `COM-${evId}` });
    assert.equal(retry2.status, 400);

    const body = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_x', amount: 40000 } } } });
    const forged = await request(app).post('/api/webhooks/razorpay').set('Content-Type', 'application/json').set('X-Razorpay-Signature', 'deadbeef').send(body);
    assert.equal(forged.status, 401);
    assert.equal(forged.body.error.code, 'INVALID_WEBHOOK_SIGNATURE');

    // Owner earned commissions view
    const mine = await request(app).get(`/api/organizations/${orgB}/commissions`).set(auth(ownerB));
    assert.equal(mine.status, 200);
    assert.equal(mine.body.summary.totalEarnedPaise, 14405);
    const crossComm = await request(app).get(`/api/organizations/${orgB}/commissions`).set(auth(ownerA));
    assert.equal(crossComm.status, 403);
  });

  it('14. Versioned finance config: snapshot protects history; invalid split rejected; negative distributable → manual review, no transfer', async () => {
    const owner = await request(app).put('/api/admin/finance/config').set(auth(ownerA)).send({ serviceChargePaise: 1 });
    assert.equal(owner.status, 403);
    const invalid = await request(app).put('/api/admin/finance/config').set(auth(adminToken)).send({ companySharePct: 70, mandapamSharePct: 40 });
    assert.equal(invalid.status, 400);

    const v2 = await request(app).put('/api/admin/finance/config').set(auth(adminToken)).send({ operationalCostPaise: 40000 });
    assert.equal(v2.status, 200);
    assert.equal(v2.body.config.version, 2);

    // Historical event A snapshot & commission unchanged
    const scA = (await paths.serviceChargePayments().where('eventId', '==', evA).get()).docs[0].data();
    assert.equal(scA.configVersion, 1);
    assert.equal((await paths.commissionLedgerDoc(`COM-${evA}`).get()).data().mandapamOwnerSharePaise, 14405);

    const f = await createEvent(ownerA, orgA, 'Event F Negative', [bank('Karthik', RAW_ACCOUNT_A, 100, true)]);
    const evF = f.body.event.eventId;
    const sc = await payServiceCharge(ownerA, orgA, evF, 'pay_sc_F');
    assert.equal(sc.configVersion, 2);
    const com = (await paths.commissionLedgerDoc(`COM-${evF}`).get()).data();
    assert.equal(com.requiresManualReview, true);
    assert.equal(com.mandapamTransferStatus, 'manual_review_required');
    assert.equal(com.providerTransferId, null);
    const dash = await dashboard(ownerA, orgA, evF);
    assert.equal(dash.workflow.state, 'manual_review_required');

    const restore = await request(app).put('/api/admin/finance/config').set(auth(adminToken)).send({ operationalCostPaise: 3000 });
    assert.equal(restore.body.config.version, 3);

    const overview = await request(app).get('/api/admin/finance/overview').set(auth(adminToken));
    assert.equal(overview.status, 200);
    assert.ok(overview.body.summary.paidServiceChargeCount >= 4);
    assert.ok(overview.body.summary.manualReviewCount >= 1);
    assert.equal(JSON.stringify(overview.body).includes('6540211987'), false);
  });

  it('15. Reconciliation report & capabilities flags default to safe values', async () => {
    const rec = await request(app).post(`/api/finance/events/${evA}/reconcile?organizationId=${orgA}`).set(auth(ownerA)).send({});
    assert.equal(rec.status, 200);
    assert.equal(rec.body.report.status, 'reconciled');
    const caps = await request(app).get('/api/finance/capabilities');
    assert.equal(caps.body.capabilities.providerManagedMoiEnabled, false);
    assert.equal(caps.body.financeConfig.serviceChargePaise, 40000);
  });

  it('16. Razorpay Standard Checkout: POST /api/create-order & POST /api/verify-payment validation + HMAC-SHA256', async () => {
    const tooSmall = await request(app).post('/api/create-order').send({ amount: 50, currency: 'INR' });
    assert.equal(tooSmall.status, 400);
    assert.equal(tooSmall.body.error.code, 'INVALID_AMOUNT');

    const created = await request(app).post('/api/create-order').send({ amount: 40000, currency: 'INR', receipt: 'std_rcpt_1' });
    assert.equal(created.status, 201);
    assert.match(created.body.order_id, /^order_t_/);
    assert.equal(created.body.amount, 40000);
    assert.equal(created.body.currency, 'INR');

    const missing = await request(app).post('/api/verify-payment').send({ razorpay_order_id: created.body.order_id });
    assert.equal(missing.status, 400);
    assert.equal(missing.body.verified, false);

    const badSig = await request(app).post('/api/verify-payment').send({
      razorpay_order_id: created.body.order_id,
      razorpay_payment_id: 'pay_std_1',
      razorpay_signature: 'tampered_signature_hex',
    });
    assert.equal(badSig.status, 400);
    assert.equal(badSig.body.verified, false);

    const validSig = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${created.body.order_id}|pay_std_1`)
      .digest('hex');
    const ok = await request(app).post('/api/verify-payment').send({
      razorpay_order_id: created.body.order_id,
      razorpay_payment_id: 'pay_std_1',
      razorpay_signature: validSig,
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.verified, true);
  });
});
