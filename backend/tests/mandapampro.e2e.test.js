import './_env.js';
import crypto from 'crypto';
import assert from 'node:assert/strict';
import { describe, it, before, after } from 'node:test';
import request from 'supertest';

// Configure deterministic test secrets before importing app
process.env.NODE_ENV = 'test';
process.env.USE_LOCAL_FIRESTORE_FALLBACK = 'true';
process.env.RAZORPAY_MODE = 'test';
process.env.RAZORPAY_KEY_ID = 'rzp_test_mandapampro';
process.env.RAZORPAY_KEY_SECRET = 'test_key_secret_mandapampro_123';
process.env.RAZORPAY_WEBHOOK_SECRET = 'test_webhook_secret_mandapampro_456';
process.env.RAZORPAY_ROUTE_ENABLED = 'true';
process.env.LIVE_PAYMENTS_ENABLED = 'false';
process.env.ENABLE_PROVIDER_MANAGED_MOI = 'true';

import app from '../src/app.js';
import { resetDbForTests, FieldValue } from '../src/config/firebase.js';
import paths from '../src/services/firestore/paths.js';
import { issueDevSessionToken } from '../src/middleware/auth.js';
import { setRazorpayProviderOverride } from '../src/services/razorpay/client.js';

function signWebhook(bodyString) {
  return crypto
    .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET)
    .update(bodyString)
    .digest('hex');
}

function signCheckout(orderId, paymentId) {
  return crypto
    .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
}

describe('MandapamPro — Complete End-to-End Automated Test Suite (Section 32)', () => {
  let superAdminToken;
  let ownerAToken;
  let ownerBToken;

  let orgAId;
  let orgBId;
  let benAId;
  let benA2Id;
  let eventAId;
  let eventAPublicToken;
  let kiosk1Id;
  let kiosk1Token;
  let kiosk2Id;
  let kiosk2Token;
  let capturedContribId;
  let cashReceiptId;

  const mockProviderState = {
    orders: new Map(),
    qrs: new Map(),
    payments: new Map(),
    closedQrs: new Set(),
    failNextTransfer: false,
  };

  before(async () => {
    resetDbForTests();

    await paths.user('USR-TEST-ADMIN').set({
      uid: 'USR-TEST-ADMIN',
      name: 'Innovation Hacks Admin',
      email: 'admin@innovationhacks.in',
      platformRole: 'super_admin',
      organizationIds: [],
      createdAt: FieldValue.serverTimestamp(),
    });
    superAdminToken = issueDevSessionToken({
      uid: 'USR-TEST-ADMIN',
      email: 'admin@innovationhacks.in',
      name: 'Innovation Hacks Admin',
      platformRole: 'super_admin',
    });

    let seq = 1;
    setRazorpayProviderOverride({
      allowRoute: true,
      orders: {
        create: async (payload) => {
          const id = `order_test_${seq++}`;
          const rec = { id, ...payload, status: 'created' };
          mockProviderState.orders.set(id, rec);
          return rec;
        },
        fetch: async (id) => mockProviderState.orders.get(id),
        fetchPayments: async (orderId) => ({
          items: Array.from(mockProviderState.payments.values()).filter((p) => p.order_id === orderId),
        }),
      },
      qrCode: {
        create: async (payload) => {
          const id = `qr_test_${seq++}`;
          const rec = {
            id,
            status: 'active',
            image_url: `https://rzp.io/test/${id}.png`,
            image_content: `upi://pay?pa=mandapampro@icici&am=${payload.payment_amount / 100}&tr=${id}`,
            ...payload,
          };
          mockProviderState.qrs.set(id, rec);
          return rec;
        },
        close: async (id) => {
          mockProviderState.closedQrs.add(id);
          return { id, status: 'closed', closed_at: Math.floor(Date.now() / 1000) };
        },
        fetch: async (id) => mockProviderState.qrs.get(id),
        fetchAllPayments: async (qrId) => ({
          items: Array.from(mockProviderState.payments.values()).filter((p) => p.qr_id === qrId),
        }),
      },
      payments: {
        fetch: async (paymentId) => mockProviderState.payments.get(paymentId),
        refund: async (paymentId, opts) => ({
          id: `rfnd_test_${seq++}`,
          payment_id: paymentId,
          amount: opts.amount,
          status: 'processed',
        }),
        transfer: async (paymentId, opts) => {
          if (mockProviderState.failNextTransfer) {
            mockProviderState.failNextTransfer = false;
            throw new Error('Provider Route transfer failed: linked account on hold');
          }
          return {
            items: [
              {
                id: `trf_test_${seq++}`,
                source: paymentId,
                recipient: opts.transfers[0].account,
                amount: opts.transfers[0].amount,
                status: 'processed',
                on_hold: opts.transfers[0].on_hold,
              },
            ],
          };
        },
      },
      transfers: {
        fetch: async (id) => ({ id, status: 'processed', settlement_status: 'settled', recipient_settlement_id: 'setl_test_01' }),
      },
      restRequest: async (method, apiPath, body) => {
        if (method === 'POST' && apiPath === '/v2/accounts') {
          return { id: `acc_test_${seq++}`, status: 'created', ...body };
        }
        if (method === 'POST' && apiPath.endsWith('/products')) {
          return { id: `acc_prd_${seq++}`, activation_status: 'activated' };
        }
        return { ok: true };
      },
    });
  });

  after(() => {
    setRazorpayProviderOverride(null);
  });

  it('1. Registers Mandapam A & B (pending status), blocks unapproved event creation, and approves via Super Admin', async () => {
    const regA = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Owner A', email: 'ownera@lakshmi.in', password: 'Password@123', phone: '+919842211111' });
    assert.equal(regA.status, 201);
    ownerAToken = regA.body.token;

    const orgA = await request(app)
      .post('/api/organizations/create')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        ownerName: 'Owner A',
        mandapamName: 'Sri Lakshmi Mahal',
        email: 'ownera@lakshmi.in',
        mobileNumber: '+919842211111',
        businessAddress: 'Avinashi Road',
        state: 'Tamil Nadu',
        district: 'Coimbatore',
        pinCode: '641004',
        numberOfHalls: 3,
        preferredLanguage: 'ta',
      });
    assert.equal(orgA.status, 201);
    assert.equal(orgA.body.organization.status, 'pending');
    orgAId = orgA.body.organization.organizationId;

    const blockedEvent = await request(app)
      .post('/api/events/create')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        organizationId: orgAId,
        eventName: 'Blocked Wedding',
        eventCategory: 'Wedding',
        hostName: 'Host',
        hostPhone: '+919842211112',
        eventDate: '2026-12-15',
        branchId: orgA.body.defaultBranchId,
        hallId: orgA.body.defaultHallId,
        startAt: new Date(Date.now() - 3600000).toISOString(),
        endAt: new Date(Date.now() + 86400000).toISOString(),
        qrActiveAt: new Date(Date.now() - 3600000).toISOString(),
        qrExpiresAt: new Date(Date.now() + 86400000).toISOString(),
      });
    assert.equal(blockedEvent.status, 403);
    assert.equal(blockedEvent.body.error.code, 'ORG_NOT_APPROVED');

    const approveRes = await request(app)
      .post(`/api/admin/organizations/${orgAId}/status`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ status: 'approved', reason: 'KYC Verified' });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.body.organization.status, 'approved');

    const regB = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Owner B', email: 'ownerb@royal.in', password: 'Password@123' });
    ownerBToken = regB.body.token;
    const orgB = await request(app)
      .post('/api/organizations/create')
      .set('Authorization', `Bearer ${ownerBToken}`)
      .send({
        ownerName: 'Owner B',
        mandapamName: 'Royal Mahal',
        email: 'ownerb@royal.in',
        mobileNumber: '+919840122222',
        businessAddress: 'Anna Salai',
        state: 'Tamil Nadu',
        district: 'Chennai',
        pinCode: '600032',
        numberOfHalls: 2,
      });
    orgBId = orgB.body.organization.organizationId;
    await request(app)
      .post(`/api/admin/organizations/${orgBId}/status`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ status: 'approved' });
  });

  it('2. Creates verified masked Razorpay Route beneficiaries (never storing raw account number)', async () => {
    const ben1 = await request(app)
      .post('/api/beneficiaries/create')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        organizationId: orgAId,
        accountHolderName: 'Sarjan Father',
        bankAccountNumber: '50100234894821',
        confirmAccountNumber: '50100234894821',
        ifscCode: 'HDFC0001234',
        bankName: 'HDFC Bank',
        relationship: 'Father',
      });
    assert.equal(ben1.status, 201);
    assert.equal(ben1.body.beneficiary.maskedAccountNumber, 'XXXXXXXXXX4821');
    assert.equal(ben1.body.beneficiary.bankAccountNumber, undefined);
    assert.match(ben1.body.beneficiary.razorpayLinkedAccountId, /^acc_test_/);
    benAId = ben1.body.beneficiary.beneficiaryId;

    const ver1 = await request(app)
      .post('/api/beneficiaries/verify')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ organizationId: orgAId, beneficiaryId: benAId });
    assert.equal(ver1.status, 200);
    assert.equal(ver1.body.beneficiary.status, 'verified');

    const ben2 = await request(app)
      .post('/api/beneficiaries/create')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        organizationId: orgAId,
        accountHolderName: 'Alternate Beneficiary',
        bankAccountNumber: '30981122337745',
        confirmAccountNumber: '30981122337745',
        ifscCode: 'SBIN0004567',
        bankName: 'SBI',
        relationship: 'Mother',
      });
    benA2Id = ben2.body.beneficiary.beneficiaryId;
  });

  it('3. Creates concurrent events with unique website QR codes, enforces QR windows & blocks cross-org access', async () => {
    const now = Date.now();
    const ev1 = await request(app)
      .post('/api/events/create')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        organizationId: orgAId,
        eventName: 'Sarjan Wedding',
        eventCategory: 'Wedding',
        hostName: 'Rajendran',
        hostPhone: '+919842299001',
        eventDate: '2026-12-15',
        branchId: 'BRN-1',
        hallId: 'HLL-1',
        startAt: new Date(now - 3600000).toISOString(),
        endAt: new Date(now + 86400000).toISOString(),
        qrActiveAt: new Date(now - 3600000).toISOString(),
        qrExpiresAt: new Date(now + 86400000).toISOString(),
        beneficiaryId: benAId,
        commissionOptIn: true,
        activateImmediately: true,
      });
    assert.equal(ev1.status, 201);
    assert.match(ev1.body.event.eventId, /^EVT-2026-/);
    assert.match(ev1.body.qrDataUrl, /^data:image\/png;base64,/);
    eventAId = ev1.body.event.eventId;
    eventAPublicToken = ev1.body.event.publicToken;

    const ev2 = await request(app)
      .post('/api/events/create')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        organizationId: orgAId,
        eventName: 'Karthik Reception',
        eventCategory: 'Reception',
        hostName: 'Subramanian',
        hostPhone: '+919842299002',
        eventDate: '2026-12-15',
        branchId: 'BRN-1',
        hallId: 'HLL-2',
        startAt: new Date(now + 7200000).toISOString(),
        endAt: new Date(now + 86400000).toISOString(),
        qrActiveAt: new Date(now + 7200000).toISOString(),
        qrExpiresAt: new Date(now + 86400000).toISOString(),
        beneficiaryId: benAId,
        activateImmediately: true,
      });
    assert.equal(ev2.status, 201);
    assert.notEqual(ev2.body.event.publicToken, eventAPublicToken);

    // Cross-organization access prevention
    const crossRead = await request(app)
      .get(`/api/events/${eventAId}?organizationId=${orgAId}`)
      .set('Authorization', `Bearer ${ownerBToken}`);
    assert.equal(crossRead.status, 403);
    assert.equal(crossRead.body.error.code, 'CROSS_ORG_DENIED');

    // QR activation window validation
    const earlyOrder = await request(app).post('/api/payments/create-order').send({
      publicToken: ev2.body.event.publicToken,
      guestName: 'Early Guest',
      nativePlace: 'Erode',
      amountPaise: 50100,
    });
    assert.equal(earlyOrder.status, 403);
    assert.equal(earlyOrder.body.error.code, 'QR_NOT_YET_ACTIVE');

    // Expired QR window validation via server clock
    const evExpired = await request(app)
      .post('/api/events/create')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        organizationId: orgAId,
        eventName: 'Already Expired Window',
        eventCategory: 'Birthday',
        hostName: 'Host',
        hostPhone: '+919842299009',
        eventDate: '2026-12-15',
        branchId: 'BRN-1',
        hallId: 'HLL-1',
        startAt: new Date(now - 7200000).toISOString(),
        endAt: new Date(now - 3600000).toISOString(),
        qrActiveAt: new Date(now - 7200000).toISOString(),
        qrExpiresAt: new Date(now - 3600000).toISOString(),
        beneficiaryId: benAId,
        activateImmediately: true,
      });
    const expOrder = await request(app).post('/api/payments/create-order').send({
      publicToken: evExpired.body.event.publicToken,
      guestName: 'Expired Guest',
      nativePlace: 'Erode',
      amountPaise: 50100,
    });
    assert.equal(expOrder.status, 403);
    assert.equal(expOrder.body.error.code, 'QR_EXPIRED');
  });

  it('4. Handles Guest Checkout Order, HMAC signature checks, duplicate webhook idempotency & beneficiary locking', async () => {
    const orderRes = await request(app).post('/api/payments/create-order').send({
      publicToken: eventAPublicToken,
      guestName: 'Lakshmi Narasimhan',
      nativePlace: 'Coimbatore',
      amountPaise: 100100,
    });
    assert.equal(orderRes.status, 201);
    const { razorpayOrderId, publicPaymentToken, contributionId } = orderRes.body;
    capturedContribId = contributionId;

    // Beneficiary locked after first payment initiation
    const changeBenBlocked = await request(app)
      .post('/api/beneficiaries/assign-event')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ organizationId: orgAId, eventId: eventAId, beneficiaryId: benA2Id });
    assert.equal(changeBenBlocked.status, 403);
    assert.equal(changeBenBlocked.body.error.code, 'BENEFICIARY_LOCKED');

    const paymentId = 'pay_test_captured_001';
    mockProviderState.payments.set(paymentId, {
      id: paymentId,
      order_id: razorpayOrderId,
      amount: 100100,
      currency: 'INR',
      status: 'captured',
      method: 'upi',
      vpa: 'lakshmi@okicici',
      acquirer_data: { rrn: 'RRN123456789' },
    });

    // Reject forged checkout signature
    const badVerify = await request(app).post('/api/payments/verify').send({
      publicPaymentToken,
      razorpay_order_id: razorpayOrderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: 'forged_signature_123456789',
    });
    assert.equal(badVerify.status, 401);

    // Reject forged webhook signature
    const webhookBody = JSON.stringify({
      id: 'whevt_001',
      event: 'payment.captured',
      payload: { payment: { entity: mockProviderState.payments.get(paymentId) } },
    });
    const badWh = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', 'invalid_sig')
      .send(webhookBody);
    assert.equal(badWh.status, 401);

    // Valid webhook processes exactly once
    const validSig = signWebhook(webhookBody);
    const wh1 = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', validSig)
      .set('X-Razorpay-Event-Id', 'whevt_001')
      .send(webhookBody);
    assert.equal(wh1.status, 200);
    assert.equal(wh1.body.duplicate, false);

    // Duplicate webhook MUST NOT double-count
    const wh2 = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', validSig)
      .set('X-Razorpay-Event-Id', 'whevt_001')
      .send(webhookBody);
    assert.equal(wh2.status, 200);
    assert.equal(wh2.body.duplicate, true);

    // Checkout server verification is safely idempotent
    const okVerify = await request(app).post('/api/payments/verify').send({
      publicPaymentToken,
      razorpay_order_id: razorpayOrderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: signCheckout(razorpayOrderId, paymentId),
    });
    assert.equal(okVerify.status, 200);
    assert.equal(okVerify.body.verified, true);

    const summarySnap = await paths.eventStatsSummary(orgAId, eventAId).get();
    assert.equal(summarySnap.data().totalVerifiedUpiPaise, 100100);
    assert.equal(summarySnap.data().totalContributionEntries, 1);
  });

  it('5. Flags incorrect Razorpay payment amount mismatch without corrupting event totals', async () => {
    const orderRes = await request(app).post('/api/payments/create-order').send({
      publicToken: eventAPublicToken,
      guestName: 'Mismatch Guest',
      nativePlace: 'Salem',
      amountPaise: 500000,
    });
    const body = JSON.stringify({
      id: 'whevt_mismatch_002',
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_test_mismatch_002',
            order_id: orderRes.body.razorpayOrderId,
            amount: 10000,
            currency: 'INR',
            status: 'captured',
            method: 'upi',
          },
        },
      },
    });
    const wh = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(body))
      .send(body);
    assert.equal(wh.status, 200);
    assert.equal(wh.body.outcome.amountMismatch, true);

    const summarySnap = await paths.eventStatsSummary(orgAId, eventAId).get();
    assert.equal(summarySnap.data().totalVerifiedUpiPaise, 100100);
  });

  it('6. Records Cash + Multi-Item Gifts + Expense Sponsorship, Concurrent Operator Entries & Offline Idempotent Sync', async () => {
    const unconfirmed = await request(app)
      .post('/api/contributions/cash')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        organizationId: orgAId,
        eventId: eventAId,
        guestName: 'Unconfirmed',
        nativePlace: 'Erode',
        cashAmountPaise: 50100,
        cashConfirmedReceived: false,
      });
    assert.equal(unconfirmed.status, 400);
    assert.equal(unconfirmed.body.error.code, 'CASH_CONFIRMATION_REQUIRED');

    const cashGiftRes = await request(app)
      .post('/api/contributions/cash')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        organizationId: orgAId,
        eventId: eventAId,
        guestName: 'Murugan',
        nativePlace: 'Erode',
        contributionType: 'cash_plus_gifts',
        cashAmountPaise: 500100,
        cashConfirmedReceived: true,
        gifts: [
          { name: 'Silk Saree', category: 'Silk Saree', quantity: 2, unit: 'pcs', estimatedValuePaise: 3000000 },
          { name: 'Thamboolam Plate', category: 'Thamboolam Plate', quantity: 5, unit: 'plates', estimatedValuePaise: 500000 },
          { name: 'Vessel Set', category: 'Vessels', quantity: 1, unit: 'set', estimatedValuePaise: 700000 },
        ],
        autoPrint: false,
        language: 'ta',
      });
    assert.equal(cashGiftRes.status, 201);
    cashReceiptId = cashGiftRes.body.contribution.receiptId;

    const expRes = await request(app)
      .post('/api/contributions/expenses')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        organizationId: orgAId,
        eventId: eventAId,
        category: 'Food and Catering',
        sponsorName: 'Maternal Uncle',
        nativePlace: 'Erode',
        amountPaise: 5000000,
        paymentRecipient: 'vendor',
        vendorName: 'Annapoorna Caterers',
      });
    assert.equal(expRes.status, 201);

    const concurrent = await Promise.all(
      [1, 2, 3, 4].map((n) =>
        request(app)
          .post('/api/contributions/cash')
          .set('Authorization', `Bearer ${ownerAToken}`)
          .send({
            organizationId: orgAId,
            eventId: eventAId,
            guestName: `Concurrent Guest ${n}`,
            nativePlace: 'Tiruppur',
            cashAmountPaise: 10000 * n,
            cashConfirmedReceived: true,
            autoPrint: false,
          })
      )
    );
    const serials = concurrent.map((r) => r.body.contribution.serialNumber);
    assert.equal(new Set(serials).size, 4);

    const offlineEntry = {
      eventId: eventAId,
      clientEntryId: 'OFF-UNIQUE-991',
      guestName: 'Offline Cash Guest',
      nativePlace: 'Pollachi',
      cashAmountPaise: 20100,
      cashConfirmedReceived: true,
      autoPrint: false,
    };
    const sync1 = await request(app)
      .post('/api/contributions/offline-sync')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ organizationId: orgAId, entries: [offlineEntry] });
    assert.equal(sync1.status, 200);
    assert.equal(sync1.body.synced[0].duplicate, false);

    const sync2 = await request(app)
      .post('/api/contributions/offline-sync')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ organizationId: orgAId, entries: [offlineEntry] });
    assert.equal(sync2.status, 200);
    assert.equal(sync2.body.synced[0].duplicate, true);
  });

  it('7. Runs concurrent Smart Moi Kiosk Dynamic UPI QR sessions, QR closure, printer failure resilience & duplicate reprints', async () => {
    const k1 = await request(app)
      .post('/api/kiosks/register')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ organizationId: orgAId, eventId: eventAId, deviceName: 'Kiosk 1', assignedLocation: 'Gate A' });
    const k2 = await request(app)
      .post('/api/kiosks/register')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ organizationId: orgAId, eventId: eventAId, deviceName: 'Kiosk 2', assignedLocation: 'Gate B' });
    kiosk1Id = k1.body.kiosk.deviceId;
    kiosk1Token = k1.body.deviceToken;
    kiosk2Id = k2.body.kiosk.deviceId;
    kiosk2Token = k2.body.deviceToken;

    const [qr1, qr2] = await Promise.all([
      request(app)
        .post('/api/payments/create-qr')
        .set('X-Kiosk-Device-Id', kiosk1Id)
        .set('X-Kiosk-Token', kiosk1Token)
        .send({ deviceId: kiosk1Id, guestName: 'Kiosk Guest 1', nativePlace: 'Erode', amountPaise: 50100 }),
      request(app)
        .post('/api/payments/create-qr')
        .set('X-Kiosk-Device-Id', kiosk2Id)
        .set('X-Kiosk-Token', kiosk2Token)
        .send({ deviceId: kiosk2Id, guestName: 'Kiosk Guest 2', nativePlace: 'Coimbatore', amountPaise: 20100 }),
    ]);
    assert.equal(qr1.status, 201);
    assert.equal(qr2.status, 201);

    const qrWebhookBody = JSON.stringify({
      id: 'whevt_qr_001',
      event: 'qr_code.credited',
      payload: {
        qr_code: { entity: { id: qr1.body.razorpayQrId } },
        payment: {
          entity: {
            id: 'pay_test_qr_001',
            order_id: null,
            amount: 50100,
            currency: 'INR',
            status: 'captured',
            method: 'upi',
          },
        },
      },
    });
    const qrWh = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(qrWebhookBody))
      .send(qrWebhookBody);
    assert.equal(qrWh.status, 200);

    const closeRes = await request(app)
      .post('/api/payments/close-qr')
      .send({ razorpayQrId: qr2.body.razorpayQrId, reason: 'timeout' });
    assert.equal(closeRes.status, 200);
    assert.equal(closeRes.body.providerClosed, true);
    assert.equal(mockProviderState.closedQrs.has(qr2.body.razorpayQrId), true);

    const printRes = await request(app)
      .post('/api/receipts/print')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        organizationId: orgAId,
        eventId: eventAId,
        receiptId: cashReceiptId,
        bridgeUrl: 'http://127.0.0.1:19999',
      });
    assert.equal(printRes.status, 201);
    assert.equal(printRes.body.printJob.status, 'failed');

    const reprintRes = await request(app)
      .post('/api/receipts/reprint')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        organizationId: orgAId,
        eventId: eventAId,
        receiptId: cashReceiptId,
        language: 'ta',
        bridgeUrl: 'http://127.0.0.1:19999',
      });
    assert.equal(reprintRes.status, 201);
    assert.equal(reprintRes.body.printJob.isDuplicate, true);
    assert.ok(reprintRes.body.printJob.payload.plainText.includes('DUPLICATE COPY'));
    assert.ok(reprintRes.body.printJob.payload.plainText.includes('உங்கள் அன்பான மொய் பெறப்பட்டது'));
  });

  it('8. Executes Razorpay Route Transfer, Transfer Failure handling, Settlement Calculation (excluding Cash/Gifts), and Refund', async () => {
    mockProviderState.failNextTransfer = true;
    const failedTrf = await request(app)
      .post('/api/transfers/create')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ organizationId: orgAId, eventId: eventAId, contributionId: capturedContribId });
    assert.equal(failedTrf.status, 500);

    const okTrf = await request(app)
      .post('/api/transfers/create')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ organizationId: orgAId, eventId: eventAId, contributionId: capturedContribId });
    assert.equal(okTrf.status, 201);
    assert.match(okTrf.body.transfer.transferId, /^trf_test_/);

    const settleRes = await request(app)
      .get(`/api/settlements/${eventAId}?organizationId=${orgAId}`)
      .set('Authorization', `Bearer ${ownerAToken}`);
    assert.equal(settleRes.status, 200);
    assert.equal(settleRes.body.settlement.breakdown.grossOnlinePaise, 150200);
    assert.ok(settleRes.body.settlement.excludedFromOnlineSettlement.cashPaise > 500000);
    assert.equal(settleRes.body.settlement.excludedFromOnlineSettlement.estimatedGiftValuePaise, 4200000);

    const refundRes = await request(app)
      .post('/api/refunds/create')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        organizationId: orgAId,
        eventId: eventAId,
        contributionId: capturedContribId,
        amountPaise: 50000,
        reason: 'Partial test refund',
      });
    assert.equal(refundRes.status, 201);
    assert.equal(refundRes.body.refund.amountPaise, 50000);
  });

  it('9. Generates Tamil A4 PDF & Multi-Sheet Excel reports, Ends Event, blocks post-closure orders, yet reconciles late payments & preserves History', async () => {
    const pdfRes = await request(app)
      .get(`/api/reports/pdf/${eventAId}?organizationId=${orgAId}&type=traditional&lang=ta`)
      .set('Authorization', `Bearer ${ownerAToken}`);
    assert.equal(pdfRes.status, 200);
    assert.ok(pdfRes.headers['content-type'].includes('application/pdf'));
    assert.equal(pdfRes.body.slice(0, 5).toString(), '%PDF-');

    const xlsxRes = await request(app)
      .get(`/api/reports/excel/${eventAId}?organizationId=${orgAId}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    assert.equal(xlsxRes.status, 200);
    assert.equal(xlsxRes.body.slice(0, 2).toString(), 'PK');

    const preEndOrder = await request(app).post('/api/payments/create-order').send({
      publicToken: eventAPublicToken,
      guestName: 'Late Arriving Guest',
      nativePlace: 'Madurai',
      amountPaise: 30100,
    });
    assert.equal(preEndOrder.status, 201);

    const endRes = await request(app)
      .post('/api/events/end')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ organizationId: orgAId, eventId: eventAId });
    assert.equal(endRes.status, 200);
    assert.equal(endRes.body.event.status, 'ended');

    const pubClosed = await request(app).get(`/api/public/events/${eventAPublicToken}`);
    assert.equal(pubClosed.status, 200);
    assert.equal(pubClosed.body.event.acceptingContributions, false);
    assert.equal(pubClosed.body.event.statusMessage, 'This event has ended. Contributions are no longer accepted.');

    const postEndOrder = await request(app).post('/api/payments/create-order').send({
      publicToken: eventAPublicToken,
      guestName: 'Rejected After Close',
      nativePlace: 'Erode',
      amountPaise: 50100,
    });
    assert.equal(postEndOrder.status, 403);
    assert.equal(postEndOrder.body.error.code, 'EVENT_ENDED');

    const lateWhBody = JSON.stringify({
      id: 'whevt_late_009',
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_test_late_009',
            order_id: preEndOrder.body.razorpayOrderId,
            amount: 30100,
            currency: 'INR',
            status: 'captured',
            method: 'upi',
          },
        },
      },
    });
    const lateWh = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(lateWhBody))
      .send(lateWhBody);
    assert.equal(lateWh.status, 200);
    assert.equal(lateWh.body.outcome.lateArrival, true);

    const historyRes = await request(app)
      .get(`/api/events?organizationId=${orgAId}&historyOnly=true`)
      .set('Authorization', `Bearer ${ownerAToken}`);
    assert.equal(historyRes.status, 200);
    assert.equal(historyRes.body.events.some((e) => e.eventId === eventAId), true);
  });

  it('10. Supports Quick Event Create with sequential S.NO, Search by Exact Date, Unique Member ID, UTR & Timestamp in DB', async () => {
    const qRes = await request(app)
      .post('/api/events/quick-create')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        organizationId: orgAId,
        eventName: 'Notebook Quick Wedding',
        eventDate: '2026-12-25',
      });
    assert.equal(qRes.status, 201);
    assert.ok(qRes.body.event.eventSerialNo >= 1);

    // Search by exact date
    const byDate = await request(app)
      .get(`/api/events?organizationId=${orgAId}&date=2026-12-25`)
      .set('Authorization', `Bearer ${ownerAToken}`);
    assert.equal(byDate.status, 200);
    assert.equal(byDate.body.events.some((e) => e.eventId === qRes.body.event.eventId), true);

    // Record paid member with explicit UTR, Unique Member ID, Date & Timestamp
    const memberRes = await request(app)
      .post('/api/contributions/cash')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        organizationId: orgAId,
        eventId: qRes.body.event.eventId,
        guestName: 'Karthik Raj',
        nativePlace: 'Coimbatore',
        contributionType: 'upi_only',
        externalUpiAmountPaise: 500100,
        externalUpiReference: 'UTR634599001122',
        autoPrint: false,
      });
    assert.equal(memberRes.status, 201);
    assert.match(memberRes.body.contribution.uniqueMemberId, /^MEM-/);
    assert.equal(memberRes.body.contribution.utrNumber, 'UTR634599001122');
    assert.ok(memberRes.body.contribution.paymentDate);
    assert.ok(memberRes.body.contribution.paymentTimestampDisplay);
  });
});
