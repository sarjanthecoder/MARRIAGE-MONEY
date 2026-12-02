import admin from 'firebase-admin';
import env from './env.js';
import { LocalFirestore, LocalFieldValue, LocalTimestamp } from './localFirestore.js';

let db;
let adminAuth = null;
let FieldValue;
let Timestamp;
let dbMode = 'local-firestore-dev';
let hasServiceAccount = false;

const hasRealFirebase =
  Boolean(env.firebase.serviceAccountJson) ||
  Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS) ||
  Boolean(env.firebase.firestoreEmulatorHost);

if (hasRealFirebase && env.nodeEnv !== 'test') {
  try {
    if (!admin.apps.length) {
      if (env.firebase.serviceAccountJson) {
        const parsed = JSON.parse(env.firebase.serviceAccountJson);
        admin.initializeApp({
          credential: admin.credential.cert(parsed),
          projectId: parsed.project_id || env.firebase.projectId,
        });
        dbMode = 'cloud-firestore';
        hasServiceAccount = true;
      } else if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
        admin.initializeApp({
          credential: admin.credential.applicationDefault(),
          projectId: env.firebase.projectId,
        });
        dbMode = 'cloud-firestore';
        hasServiceAccount = true;
      } else {
        admin.initializeApp({ projectId: env.firebase.projectId });
        dbMode = 'firebase-emulator';
      }
    }
    db = admin.firestore();
    db.settings({ ignoreUndefinedProperties: true });
    adminAuth = admin.auth();
    FieldValue = admin.firestore.FieldValue;
    Timestamp = admin.firestore.Timestamp;
  } catch (err) {
    if (!env.firebase.useLocalFallback) {
      throw err;
    }
    db = new LocalFirestore({ persistToDisk: env.nodeEnv !== 'test' });
    FieldValue = LocalFieldValue;
    Timestamp = LocalTimestamp;
    dbMode = 'local-firestore-dev';
  }
} else {
  db = new LocalFirestore({ persistToDisk: env.nodeEnv !== 'test' });
  FieldValue = LocalFieldValue;
  Timestamp = LocalTimestamp;
  dbMode = env.nodeEnv === 'test' ? 'local-firestore-test' : 'local-firestore-dev';

  // Even in local dev DB mode, initialize Firebase Admin Auth with projectId so real
  // Firebase Google & Email/Password ID tokens are cryptographically verified via Google public certs!
  if (env.nodeEnv !== 'test' && env.firebase.projectId) {
    try {
      if (!admin.apps.length) {
        admin.initializeApp({ projectId: env.firebase.projectId });
      }
      adminAuth = admin.auth();
    } catch {
      adminAuth = null;
    }
  }
}

export function resetDbForTests() {
  if (db instanceof LocalFirestore) {
    db.reset();
  }
}

export { db, adminAuth, FieldValue, Timestamp, dbMode, hasServiceAccount };
export default { db, adminAuth, FieldValue, Timestamp, dbMode, hasServiceAccount };
