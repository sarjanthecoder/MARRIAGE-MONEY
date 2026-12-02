# MandapamPro — Production Readiness Checklist

## Security & Multi-Tenant Isolation
- [x] Default-deny `firestore.rules` deployed enforcing authentication, org membership, role permissions, and blocking client writes to financial ledgers.
- [x] Backend Express middleware independently enforces Firebase token verification, tenant isolation (`CROSS_ORG_DENIED`), role checks, and org approval checks.
- [x] Raw bank account numbers are NEVER persisted in Firestore (masked digits + Razorpay Linked Account ID only).
- [x] Event beneficiary changes automatically lock after first payment initiation (`BENEFICIARY_LOCKED`).
- [x] Kiosk terminals authenticate strictly via hashed scoped device tokens without exposing owner credentials.
- [ ] Enable Firebase App Check enforcement in Firebase Console before public launch.

## Razorpay Payments & Compliance
- [x] Raw body HMAC-SHA256 webhook signature verification (`POST /api/webhooks/razorpay`).
- [x] Server-side Checkout HMAC signature + Razorpay Payments API amount/currency/captured verification.
- [x] Atomic webhook idempotency (`razorpayWebhookEvents/{eventId}`) preventing duplicate credits or receipts.
- [x] Amount mismatch protection (`amount_mismatch` status + critical platform alert).
- [x] Late payment reconciliation after QR expiry or manual event closure without dropping funds.
- [x] Monetary totals strictly separated from estimated gift values and platform SaaS revenue.
- [ ] Written Razorpay production compliance approval obtained for wedding/family function Moi collection & Razorpay Route linked-account payouts.
- [ ] Flip `RAZORPAY_MODE=live`, `RAZORPAY_ROUTE_ENABLED=true`, and `LIVE_PAYMENTS_ENABLED=true` ONLY after written approval.

## Financial Integrity & Operations
- [x] All monetary values stored as integer paise across backend, Firestore summaries, and settlement math.
- [x] Atomic Firestore transactions for serial allocation, summary updates, and audited adjustment records.
- [x] IndexedDB offline cash & gift queue with idempotent `clientEntryId` deduplication (never verifies online UPI offline).
- [x] Tamil, English & Bilingual A4 PDF (embedded Indic font support) + ExcelJS multi-sheet reports verified.
- [x] Automated Vitest security, lifecycle, Razorpay webhook, kiosk, printing, Route settlement & report test suite passing.
- [ ] Run k6 / Artillery load test targeting peak nationwide weekend auspicious wedding date concurrency before marketing launch.
