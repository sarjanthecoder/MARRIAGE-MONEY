import express from 'express';
import crypto from 'crypto';
import { db, FieldValue, dbMode } from '../config/firebase.js';
import paths from '../services/firestore/paths.js';
import { authenticate, issueDevSessionToken } from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimit.js';
import { badRequest, unauthorized, conflict } from '../utils/errors.js';
import { generatePrefixedId } from '../utils/tokens.js';

const router = express.Router();

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hash] = stored.split(':');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(derived, 'hex'));
}

// Register an account (used alongside Firebase Auth client registration or local dev/test mode)
router.post('/register', authLimiter, async (req, res, next) => {
  try {
    const { name, email, password, phone = '', uid: clientUid } = req.body || {};
    if (!email || !name) {
      throw badRequest('Name and email are required');
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    const existing = await paths.users().where('email', '==', normalizedEmail).limit(1).get();
    if (!existing.empty) {
      throw conflict('An account with this email already exists', 'EMAIL_EXISTS');
    }

    const uid = clientUid || generatePrefixedId('USR');
    const passwordHash = password ? hashPassword(password) : null;

    const userDoc = {
      uid,
      name: String(name).trim(),
      email: normalizedEmail,
      phone: String(phone).trim(),
      platformRole: 'user',
      organizationIds: [],
      defaultOrganizationId: null,
      emailVerified: false,
      passwordHash,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };

    await paths.user(uid).set(userDoc);
    const token = issueDevSessionToken({ uid, email: normalizedEmail, name: userDoc.name, platformRole: 'user' });

    res.status(201).json({
      success: true,
      token,
      user: {
        uid,
        name: userDoc.name,
        email: userDoc.email,
        phone: userDoc.phone,
        platformRole: 'user',
        organizationIds: [],
        defaultOrganizationId: null,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Email/password login for local dev/test mode (in Firebase Cloud mode, clients sign in via Firebase Auth SDK and send ID token)
router.post('/login', authLimiter, async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      throw badRequest('Email and password are required');
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    const snap = await paths.users().where('email', '==', normalizedEmail).limit(1).get();
    if (snap.empty) {
      throw unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const user = snap.docs[0].data();
    if (!verifyPassword(password, user.passwordHash)) {
      throw unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const token = issueDevSessionToken({
      uid: user.uid,
      email: user.email,
      name: user.name,
      platformRole: user.platformRole || 'user',
    });

    const orgs = [];
    for (const orgId of user.organizationIds || []) {
      const oSnap = await paths.organization(orgId).get();
      if (oSnap.exists) orgs.push(oSnap.data());
    }

    res.json({
      success: true,
      token,
      dbMode,
      user: {
        uid: user.uid,
        name: user.name,
        email: user.email,
        phone: user.phone || '',
        platformRole: user.platformRole || 'user',
        organizationIds: user.organizationIds || [],
        defaultOrganizationId: user.defaultOrganizationId || orgs[0]?.organizationId || null,
      },
      organizations: orgs,
    });
  } catch (err) {
    next(err);
  }
});

// Current session user + memberships + organization list
router.get('/me', authenticate, async (req, res, next) => {
  try {
    const userSnap = await paths.user(req.user.uid).get();
    const user = userSnap.exists ? userSnap.data() : req.user;

    const orgIds = user.organizationIds || [];
    const organizations = [];
    const memberships = {};

    for (const orgId of orgIds) {
      const [oSnap, mSnap] = await Promise.all([
        paths.organization(orgId).get(),
        paths.member(orgId, req.user.uid).get(),
      ]);
      if (oSnap.exists) {
        organizations.push(oSnap.data());
        if (mSnap.exists) memberships[orgId] = mSnap.data();
      }
    }

    res.json({
      success: true,
      dbMode,
      user: {
        uid: user.uid,
        name: user.name,
        email: user.email,
        phone: user.phone || '',
        platformRole: user.platformRole || 'user',
        organizationIds: orgIds,
        defaultOrganizationId: user.defaultOrganizationId || organizations[0]?.organizationId || null,
      },
      organizations,
      memberships,
    });
  } catch (err) {
    next(err);
  }
});

// Sync profile after Firebase Auth client sign-in (Google or Email/Password only)
router.post('/sync-profile', authenticate, async (req, res, next) => {
  try {
    const { name, phone } = req.body || {};
    const ref = paths.user(req.user.uid);
    const snap = await ref.get();
    const isOfficialAdmin = String(req.user.email || '').toLowerCase() === 'innovationhacksofficial@gmail.com';
    if (!snap.exists) {
      await ref.set({
        uid: req.user.uid,
        firebaseUid: req.user.firebaseUid || req.user.uid,
        name: name || req.user.name || 'Mandapam User',
        email: req.user.email || '',
        phone: phone || req.user.phone || '',
        platformRole: isOfficialAdmin ? 'super_admin' : 'user',
        organizationIds: [],
        defaultOrganizationId: null,
        emailVerified: true,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    } else if (name || phone || (isOfficialAdmin && snap.data().platformRole !== 'super_admin')) {
      await ref.set(
        {
          ...(name ? { name } : {}),
          ...(phone ? { phone } : {}),
          ...(isOfficialAdmin ? { platformRole: 'super_admin' } : {}),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    }
    const updated = (await ref.get()).data();
    res.json({ success: true, user: updated });
  } catch (err) {
    next(err);
  }
});

export { hashPassword, verifyPassword };
export default router;
