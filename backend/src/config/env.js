import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const parseBool = (val, fallback = false) => {
  if (val === undefined || val === null || val === '') return fallback;
  return String(val).toLowerCase() === 'true';
};

export const env = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || 'development',
  appUrl: process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || 'http://localhost:5173',
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:5173,http://localhost:4173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),

  firebase: {
    projectId: process.env.FIREBASE_PROJECT_ID || 'mandapampro-dev',
    serviceAccountJson: process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '',
    firestoreEmulatorHost: process.env.FIRESTORE_EMULATOR_HOST || '',
    authEmulatorHost: process.env.FIREBASE_AUTH_EMULATOR_HOST || '',
    useLocalFallback: parseBool(
      process.env.USE_LOCAL_FIRESTORE_FALLBACK,
      process.env.NODE_ENV === 'test' || !process.env.FIREBASE_SERVICE_ACCOUNT_JSON
    ),
  },

  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID || '',
    keySecret: process.env.RAZORPAY_KEY_SECRET || '',
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
    mode: process.env.PAYMENT_PROVIDER_MODE || process.env.RAZORPAY_MODE || 'test',
    routeEnabled: parseBool(process.env.RAZORPAY_ROUTE_ENABLED, false),
    livePaymentsEnabled: parseBool(process.env.LIVE_PAYMENTS_ENABLED, false),
    enableProviderManagedMoi: parseBool(process.env.ENABLE_PROVIDER_MANAGED_MOI, false),
    enableAutomaticPayouts: parseBool(process.env.ENABLE_AUTOMATIC_PAYOUTS, false),
    publicKeyId: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID || '',
  },

  printerBridge: {
    url: process.env.PRINTER_BRIDGE_URL || 'http://127.0.0.1:9100',
    token: process.env.PRINTER_BRIDGE_TOKEN || 'mandapampro-local-bridge-dev',
  },

  devAuthSecret: process.env.DEV_AUTH_SECRET || 'mandapampro-dev-session-secret-change-in-prod',
  defaultTimezone: process.env.DEFAULT_TIMEZONE || 'Asia/Kolkata',
};

export default env;
