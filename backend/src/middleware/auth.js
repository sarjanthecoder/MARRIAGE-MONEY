import crypto from 'crypto';
import env from '../config/env.js';
import { adminAuth, dbMode, hasServiceAccount } from '../config/firebase.js';
import paths from '../services/firestore/paths.js';
import { unauthorized } from '../utils/errors.js';

/**
 * Issues a signed HMAC-SHA256 session token strictly for local development / automated testing
 * when Firebase Auth Emulator / Cloud Auth isn't attached.
 */
export function issueDevSessionToken(payload) {
  const data = Buffer.from(
    JSON.stringify({ ...payload, iat: Date.now(), exp: Date.now() + 7 * 24 * 60 * 60 * 1000 })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', env.devAuthSecret).update(data).digest('base64url');
  return `mpdev.${data}.${sig}`;
}

function verifyDevSessionToken(token) {
  if (!token || !token.startsWith('mpdev.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, data, sig] = parts;
  const expected = crypto.createHmac('sha256', env.devAuthSecret).update(data).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
  if (parsed.exp && Date.now() > parsed.exp) return null;
  return parsed;
}

export async function authenticate(req, _res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    if (!token) {
      return next(unauthorized('Missing Authorization Bearer token'));
    }

    let decoded = null;

    // 1. Verify real Firebase Auth ID tokens (Google & Email/Password)
    if (adminAuth && !token.startsWith('mpdev.')) {
      try {
        decoded = await adminAuth.verifyIdToken(token, hasServiceAccount);
      } catch {
        return next(unauthorized('Invalid or expired Firebase ID token', 'INVALID_ID_TOKEN'));
      }
    } else if (dbMode !== 'cloud-firestore' || env.nodeEnv !== 'production') {
      // 2. Local dev/test signed session token
      decoded = verifyDevSessionToken(token);
      if (!decoded) {
        return next(unauthorized('Invalid or expired session token', 'INVALID_SESSION_TOKEN'));
      }
    } else {
      return next(unauthorized('Firebase Authentication is required in production'));
    }

    const userSnap = await paths.user(decoded.uid).get();
    let userProfile = userSnap.exists ? userSnap.data() : null;
    let resolvedUid = decoded.uid;

    // If a real Firebase Google/Email user signs in whose email matches a pre-seeded profile, resolve cleanly
    if (!userProfile && decoded.email) {
      const byEmail = await paths
        .users()
        .where('email', '==', String(decoded.email).toLowerCase())
        .limit(1)
        .get();
      if (!byEmail.empty) {
        userProfile = byEmail.docs[0].data();
        resolvedUid = userProfile.uid || decoded.uid;
      }
    }

    const normalizedEmail = String(decoded.email || userProfile?.email || '').toLowerCase();
    const isOfficialPlatformAdmin = normalizedEmail === 'innovationhacksofficial@gmail.com';

    req.user = {
      uid: resolvedUid,
      firebaseUid: decoded.uid,
      email: normalizedEmail,
      name: decoded.name || userProfile?.name || '',
      phone: decoded.phone_number || userProfile?.phone || '',
      platformRole:
        decoded.platformRole ||
        userProfile?.platformRole ||
        (isOfficialPlatformAdmin ? 'super_admin' : 'user'),
      organizationIds: userProfile?.organizationIds || [],
      defaultOrganizationId: userProfile?.defaultOrganizationId || null,
      profile: userProfile,
    };

    return next();
  } catch (err) {
    return next(err);
  }
}

export async function optionalAuthenticate(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    req.user = null;
    return next();
  }
  return authenticate(req, res, next);
}
