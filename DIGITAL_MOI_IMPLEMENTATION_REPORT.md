# Digital Moi — Payment, Commission & Settlement Upgrade (Innovation Hacks)

Stack: pure React JSX + Node.js/Express, Firebase Firestore. No TypeScript (0 `.ts`/`.tsx` files). Existing theme, layouts, Tamil Moi ledger, PNG invoice photo, S.NO, Member ID, UTR and IST timestamps are preserved.

## 1. Implemented features

| Area | What was built |
|---|---|
| Commission engine | Integer-paise only. ₹400 → gateway ₹8.00 + GST ₹1.44 + Route ₹0.43 + ops ₹30 = **net ₹360.13 → Innovation Hacks ₹216.08 / Mandapam ₹144.05**. Mandapam gets the exact remainder, so the sum always equals ₹400. A zero/negative net halts distribution and sets `manual_review_required`. |
| Versioned finance config | `platformSettings/finance`. Each service-charge order snapshots the config version, so later price changes never touch history. |
| Super Admin → Finance | Platform Settlement Account (13 fields, masked, **password reauth + audit log**, explicit notice that Razorpay's real settlement bank is changed only in the Razorpay dashboard). Config editor with live calculator. Mandapam bank verification queue (verify / fail / restrict / disable). Commission, payout and reconciliation alerts with retry. |
| Mandapam onboarding | Mandatory commission bank section in Register. Settings card shows 6 statuses (`not_configured`, `verification_pending`, `verified`, `verification_failed`, `restricted`, `disabled`). Owner "My Earned Commissions (40%)" table. Only masked digits and the provider reference are stored. **Commission is never transferred to an unverified account.** |
| Event creation | New **Moi Collection & Payout Details** step: client name/mobile/email, bank or UPI destinations, multi-beneficiary editor with live "exactly 100%" validator. A bare mobile number is rejected. Beneficiaries lock after digital funds are collected. |
| Event QR | `/event/{secureToken}` (`/e/…` still works). The QR is inactive once the event is closed. No private data on the public page. The service-charge QR is a completely separate provider QR. |
| Moi methods | **Cash** (accounting only). **Direct UPI** (pending until the owner confirms with a bank UTR; no commission; excluded from payout balance). **Provider-managed digital Moi**: gated by `ENABLE_PROVIDER_MANAGED_MOI` (default off) with a clear UI reason and fee disclosure. |
| ₹400 service charge | Checkout or a separate provider QR. Duplicate payment is blocked. Paid only after server-side signature, amount and currency checks or a verified webhook. Request Payout auto-opens the charge and continues after payment. |
| Payout engine | Available balance = provider-managed Moi − refunds − reversals − disclosed fees − settled − pending. **Cash and Direct UPI are never included.** Cash + Direct-UPI-only events complete without any transfer. Multi-beneficiary split in integer paise. Duplicate-payout lock. Client payout is independent of commission-transfer failure. "Initiated" is never shown as "settled". |
| Webhooks | Raw-body HMAC. Idempotent by event id and payment id. Out-of-order guard. Handles `payment.captured`, `qr_code.credited`, `transfer.*`, `settlement.processed`, `refund.*`, `payment.reversed`, `payment.dispute.created`. |
| Dashboards and reports | Event settlement dashboard (all 18 metrics, state pill bar, gated actions with disabled reasons). Event Client portal `/client/events`. Admin Settlement & Commission PDF + Excel, kept separate from the guest Tamil Moi ledger. Masked account numbers only. |
| Audit and ledger | Append-only `financialLedger` (all Section 13 reference fields), reconciliation reports, audit logs. |

## 2. Files

**New backend:** `services/finance/{commissionEngine,payoutStateMachine,serviceChargeAndPayoutService,directUpiService,settlementReports}.js`, `services/providers/paymentProviderAdapter.js`, `routes/finance.js`, `tests/finance-commission-settlement.test.js`, `tests/_env.js`.
**Modified backend:** `config/env.js`, `services/firestore/paths.js`, `services/razorpay/{client,webhooks}.js`, `routes/{index,organizations,events,admin,contributions,payments,publicEvents,auth}.js`, `utils/validation.js`, `scripts/seed.js`, `tests/mandapampro.e2e.test.js`, `firestore.rules`, `firestore.indexes.json`, `.env.example` files.
**New frontend:** `components/finance/{SettlementPanel,BeneficiaryEditor,BankAccountFields,OwnerFinanceCards}.jsx`, `pages/admin/AdminFinancePage.jsx`, `pages/ClientEventPortalPage.jsx`.
**Modified frontend:** `App.jsx`, `AdminLayout.jsx`, `ProtectedRoute.jsx`, `LoginPage.jsx`, `RegisterPage.jsx`, `CreateEventWizardPage.jsx`, `EventLiveDashboardPage.jsx`, `SettlementsHubPage.jsx`, `OrgManagementPages.jsx`, `PublicGuestPages.jsx`, `ManualEntryModal.jsx`.

## 3. Firestore schema (additions)

- `platformSettings/finance`: versioned config + `history[]`.
- `platformSettings/platformSettlementAccount`: masked metadata only.
- `organizations/{org}.payoutAccount` and `payoutBankStatus`: masked account, `providerLinkedAccountId`, status.
- `organizations/{org}/events/{ev}/eventBeneficiaries/{id}`: destination, masked account, `allocationPercentage`, `isPrimary`, `verificationStatus`.
- `events` gains: `clientUid`, `clientName`, `clientEmail`, `clientMobile`, `serviceChargeStatus`, `payoutWorkflowStatus`, `paidServiceChargePaymentId`.
- `serviceChargePayments/{SCP-…}`: `configSnapshot`, `feeBreakdown`, provider order/QR/payment ids, status.
- `commissionLedger/COM-{eventId}`: full 60:40 breakdown, `mandapamTransferStatus`, provider ids, UTR, review flags.
- `payouts/{PAYOUT-…}`: one per beneficiary, `idempotencyKey`, `settlementStatus`, transfer id, UTR.
- `financialLedger/{FLG-…}`: immutable entries.
- `reconciliationReports/{REC-…}`.
- `contributions` gains: `moiChannel: 'direct_upi'`, `directUpiVerificationStatus`.
- `stats/summary` gains: `totalDirectUpiPaise`, `totalProviderManagedMoiPaise`, `totalReversedPaise`.

## 4. Indexes and security rules

Deployed to `mandapampro-ih-2026`; `firebase_validate_security_rules` reported no errors. All new collections are backend-write-only (default deny). Reads are scoped to Super Admin, the owning organization, or `clientUid == auth.uid`. Composite indexes added: `serviceChargePayments(eventId, paymentStatus)`, `commissionLedger(mandapamId, createdAt)`, `payouts(eventId, createdAt)`, `financialLedger(eventId, createdAt)`.

## 5. Environment and secrets

```env
RAZORPAY_KEY_ID=            # secret store only
RAZORPAY_KEY_SECRET=        # secret store only
RAZORPAY_WEBHOOK_SECRET=    # secret store only
PAYMENT_PROVIDER_MODE=test
RAZORPAY_ROUTE_ENABLED=false
LIVE_PAYMENTS_ENABLED=false
ENABLE_PROVIDER_MANAGED_MOI=false
ENABLE_AUTOMATIC_PAYOUTS=false
FIREBASE_SERVICE_ACCOUNT_JSON=   # Secret Manager in production
```

Never expose the Razorpay key secret in the frontend. Only `NEXT_PUBLIC_RAZORPAY_KEY_ID` is public. Financial rates live in `platformSettings/finance`, not in env.

## 6. Razorpay dashboard steps

1. Complete business KYC and activate the merchant account.
2. Enable **QR Codes** and **Route** (needs Razorpay approval).
3. Generate test keys first.
4. Get written approval for ceremonial gift collection and third-party beneficiary settlement before enabling `ENABLE_PROVIDER_MANAGED_MOI`.
5. Confirm the actual fees on your plan (the 2% / 18% figures are illustrative only).

## 7. Platform bank account

Set the real settlement account in **Razorpay Dashboard → Settings → Bank Accounts / merchant onboarding**. Then record the masked reference in **Admin → Finance & Commission → Platform Settlement Account** (password reauthentication required). The app does not change Razorpay's settlement account.

## 8. Mandapam linked accounts

An owner submits bank details at registration or in Settings → Commission Settlement Bank Account. With `RAZORPAY_ROUTE_ENABLED=true` the backend creates a Route linked account (`POST /v2/accounts`). Super Admin marks the account **Verified** after KYC. Until then the commission is allocated internally but transferred nowhere.

## 9. Webhooks

URL: `https://<domain>/api/webhooks/razorpay`. Set the secret to `RAZORPAY_WEBHOOK_SECRET`. Events: `payment.captured`, `payment.failed`, `qr_code.credited`, `qr_code.closed`, `transfer.processed`, `transfer.settled`, `transfer.failed`, `settlement.processed`, `refund.processed`, `refund.created`, `payment.dispute.created`. The route verifies the HMAC against the raw body.

## 10. Test results

- `npm test --prefix backend`: **25 / 25 pass** (10 existing + 15 new finance tests). Tests run in-memory and never touch the dev database.
- The 15 new tests cover:
  - registration, bank verification, beneficiary validation, multi-beneficiary 100% allocation, unique event QR
  - cash and Direct UPI entries, the ₹400 charge, 60:40 math, GST and rounding
  - duplicate payment, duplicate webhook, duplicate payout, invalid webhook signature
  - failed commission transfer, failed client payout, partial settlement, refund and reversal, insufficient balance
  - unauthorized payout, cross-mandapam access, closure and QR deactivation, reports (PDF/Excel) with no raw account numbers
  - the ₹5,00,000 acceptance example: payout is exactly ₹97,640.00
- `npm run build --prefix frontend`: **success, 2,518 modules.**
- **Mobile responsiveness was not tested in a browser.** The browser tool could not attach to Chrome. The layouts use responsive grids, so please check them on a phone.
- Local run at http://localhost:5000 is seeded. Demo logins (password `Mandapam@123`): `owner@srilakshmimahal.in`, `client@karthikwedding.in`, `admin@innovationhacks.in`.

## 11. Outstanding approvals and blockers

- Razorpay approval for Route, and for collecting third-party ceremonial Moi (needed before `ENABLE_PROVIDER_MANAGED_MOI`).
- Real Razorpay keys. Without them, creating a service-charge order returns `RAZORPAY_NOT_CONFIGURED`. The app does not fake a payment.
- Beneficiary verification is currently a manual owner/admin confirmation plus a reference. Provider-side bank or UPI penny-drop verification needs Razorpay's approved product.
- UPI-linked mobile numbers are rejected unless the provider resolves them.
- Firebase Auth reauthentication for Super Admin settings (currently password-hash based).
- Software GST, TDS and legal sign-off still need your CA and counsel. No regulatory compliance is claimed.

## 12. Production deployment checklist

- [ ] Real Firebase service account in Secret Manager; use Firebase Auth in production.
- [ ] Razorpay live keys, webhook secret and webhook URL; KYC and Route approval.
- [ ] Keep `ENABLE_PROVIDER_MANAGED_MOI=false` and `ENABLE_AUTOMATIC_PAYOUTS=false` until each approval is in writing.
- [ ] Platform settlement bank set in the Razorpay dashboard; Mandapam banks verified.
- [ ] Review `platformSettings/finance` against real fees and GST.
- [ ] Deploy rules and indexes (done for the current project) and set up backups.
- [ ] Test with Razorpay test mode end-to-end before going live.
- [ ] Rate limiting, HTTPS and CORS locked to your domain.
- [ ] Monitor reconciliation alerts and failed transfers in Admin → Finance.
