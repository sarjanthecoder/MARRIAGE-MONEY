# MandapamPro® — Tradition Meets Technology

**Developed by Innovation Hacks**

MandapamPro is a production-ready, multi-tenant, nationwide SaaS web platform that digitizes traditional Indian wedding and family function **Moi collections**, **cash entries**, **Razorpay-verified UPI payments**, **Gifts & Seer Varisai**, **sponsored event expenses**, **self-service Smart Moi Kiosks**, **58mm/80mm automatic thermal receipts**, **event-wise Razorpay Route bank settlements**, and **multilingual A4 PDF & Excel reports**.

Built strictly with **React JSX (Vite + Tailwind CSS)** on the frontend and **Node.js + Express** on the backend (**100% pure JavaScript/JSX — zero TypeScript**), backed by **Firebase Authentication**, **Firebase Cloud Firestore**, **Firebase Scheduled Cloud Functions**, and **Razorpay** exclusively.

---

## Architecture Overview

```text
mandapampro/
├── frontend/             # Pure React 18 JSX + Vite + Tailwind CSS + Framer Motion + Recharts + IndexedDB
├── backend/              # Pure Node.js + Express REST API + Firebase Admin SDK + 11 Razorpay Services + PDFKit + ExcelJS
├── functions/            # Pure JavaScript Firebase Scheduled Cloud Functions (11 background automation jobs)
├── printer-bridge/       # Standalone local ESC/POS Thermal Printer Bridge (58mm/80mm, silent print queue, Tamil support)
├── firestore.rules       # Default-deny multi-tenant production Firestore Security Rules
├── firestore.indexes.json# Composite indexes for cursor pagination & scheduled queries
└── firebase.json         # Firebase Emulator & Deployment configuration
```

## Quick Start (Local Development)

### 1. Install dependencies
```bash
npm run install:all
```

### 2. Configure environment files
Copy `.env.example` to `.env` in `backend/`, `frontend/`, and `printer-bridge/`.
- To connect to **Firebase Cloud Firestore** or **Firebase Emulator Suite**, configure `FIREBASE_SERVICE_ACCOUNT_JSON` or `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080` in `backend/.env`.
- For rapid local testing without cloud credentials, `USE_LOCAL_FIRESTORE_FALLBACK=true` runs a Firestore-API-compatible local datastore.
- Add your **Razorpay Test Mode** keys (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`) to test Razorpay Checkout Orders, Dynamic UPI QR, and Webhooks. Keep `LIVE_PAYMENTS_ENABLED=false` and `RAZORPAY_ROUTE_ENABLED=false` until explicit Razorpay production approval is granted.

### 3. Seed realistic multi-tenant Indian development data
```bash
npm run seed
```
Demo credentials created by the seed script (password: `Mandapam@123`):
- **Mandapam Owner (Sri Lakshmi Mahal — Coimbatore)**: `owner@srilakshmimahal.in`
- **Counter Operator**: `operator@srilakshmimahal.in`
- **Innovation Hacks Super Admin**: `admin@innovationhacks.in`
- **Live Guest Self-Service QR Page**: `http://localhost:5173/e/karthik-divya-wedding-2026-live`
- **Live Smart Moi Kiosk ATM**: `http://localhost:5173/kiosk/KSK-CBE-01?token=kiosk-cbe-main-entrance-dev-token`

### 4. Run Backend, Frontend & Thermal Printer Bridge
```bash
# Terminal 1 — Express Backend API (http://localhost:5000)
npm run dev:backend

# Terminal 2 — React JSX Frontend (http://localhost:5173)
npm run dev:frontend

# Terminal 3 (Optional) — Local ESC/POS Thermal Printer Bridge (http://127.0.0.1:9100)
npm run dev:printer
```

### 5. Run Automated Tests & Production Build
```bash
npm test    # Runs full Vitest + Supertest backend E2E security, Razorpay, PDF & Excel suite
npm run build
```

---

## Mandatory Razorpay Production Compliance Notice

Live online collection (`LIVE_PAYMENTS_ENABLED=false`) and Razorpay Route linked-account payouts (`RAZORPAY_ROUTE_ENABLED=false`) remain **disabled by default**. Before switching `RAZORPAY_MODE=live`, Innovation Hacks must confirm written Razorpay approval for:
1. Wedding & family gift contribution collection under a multi-tenant mandapam SaaS model.
2. Individual family beneficiary linked-account onboarding via Razorpay Route (`v2/accounts`).
3. Dynamic UPI QR Codes (`v1/payments/qr_codes`) and QR closure APIs.
4. Authorized optional platform commission deductions and target T+1 settlement schedules.
