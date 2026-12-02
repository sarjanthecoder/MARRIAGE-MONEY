# MandapamPro — Production Deployment Guide

## 1. Firebase Infrastructure Deployment

1. Create separate Firebase projects for Staging (`mandapampro-staging`) and Production (`mandapampro-prod`).
2. Enable **Firebase Authentication** providers: Email/Password, Google Sign-In, and Phone OTP (with reCAPTCHA / App Check).
3. Enable **Cloud Firestore** in `asia-south1` (Mumbai) for lowest India latency and data residency.
4. Deploy Security Rules, Composite Indexes, and Scheduled Cloud Functions:
```bash
firebase use mandapampro-prod
firebase deploy --only firestore:rules,firestore:indexes,functions
```
5. Enable daily automated Firestore backups via Google Cloud Scheduled Backups (`gcloud firestore backups schedules create`).

## 2. Express Backend Deployment (Node.js 20+)

Deploy `backend/` to Cloud Run, Render, Railway, or a managed Node.js VPC behind HTTPS with:
- `NODE_ENV=production`
- `USE_LOCAL_FIRESTORE_FALLBACK=false`
- `FIREBASE_SERVICE_ACCOUNT_JSON` (stored in Secret Manager, never committed to Git)
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
- `RAZORPAY_MODE=test` (switch to `live` ONLY after explicit Razorpay production & Route compliance sign-off)
- `RAZORPAY_ROUTE_ENABLED=false` (set `true` only after Route activation)
- `LIVE_PAYMENTS_ENABLED=false` (set `true` only after live compliance approval)
- Configure Razorpay Webhook URL: `https://api.your-domain.com/api/webhooks/razorpay` subscribed ONLY to activated events (`payment.captured`, `payment.failed`, `qr_code.credited`, `qr_code.closed`, `refund.processed`, `transfer.processed`, `transfer.settled`, `transfer.failed`, `settlement.processed`).

## 3. React JSX Frontend Deployment (Vercel / Firebase Hosting)

Deploy `frontend/` (Vite build output `frontend/dist`) with SPA rewrite (`/* -> /index.html`):
- `VITE_API_BASE_URL=https://api.your-domain.com/api`
- `VITE_APP_URL=https://app.your-domain.com`
- `VITE_RAZORPAY_KEY_ID=rzp_...` (public key ID ONLY — never secrets!)
- `VITE_FIREBASE_*` public web SDK config.

## 4. Counter PC Local Thermal Printer Bridge Setup

Install `printer-bridge/` on the mandapam counter Windows/Linux PC connected to the 58mm or 80mm ESC/POS thermal printer:
1. Set `PRINTER_MODE=network`, `PRINTER_HOST=<printer-lan-ip>`, `PRINTER_PORT=9100`, `PRINTER_PAPER_WIDTH_MM=80`, and a strong `BRIDGE_AUTH_TOKEN`.
2. Run as a Windows Service / PM2 daemon: `pm2 start server.js --name mandapampro-printer`.
3. Verify connectivity from **Mandapam Settings -> Test Thermal Printer**.
