import express from 'express';
import { db, FieldValue } from '../config/firebase.js';
import paths from '../services/firestore/paths.js';
import { authenticate } from '../middleware/auth.js';
import { requireOrgAccess } from '../middleware/authorize.js';
import { authenticateKiosk } from '../middleware/kioskAuth.js';
import { validateBody } from '../middleware/validate.js';
import { registerKioskSchema } from '../utils/validation.js';
import { writeOrgAuditLog } from '../services/firestore/audit.js';
import { generatePrefixedId, generateSecureToken, hashToken } from '../utils/tokens.js';
import { badRequest, notFound } from '../utils/errors.js';

const router = express.Router();

// POST /api/kiosks/register — Registers a touchscreen Smart Moi Kiosk ATM terminal
router.post(
  '/register',
  authenticate,
  requireOrgAccess({ roles: ['owner'] }),
  validateBody(registerKioskSchema),
  async (req, res, next) => {
    try {
      const data = req.validatedBody;
      const orgId = req.organizationId;
      const deviceId = generatePrefixedId('KSK', 4);
      const deviceToken = generateSecureToken(24);
      const authTokenHash = hashToken(deviceToken);

      const kioskDoc = {
        deviceId,
        organizationId: orgId,
        assignedEventId: data.eventId || null,
        deviceName: data.deviceName,
        assignedLocation: data.assignedLocation,
        printerWidthMm: data.printerWidthMm || 80,
        authTokenHash,
        status: 'active',
        onlineStatus: 'offline',
        printerStatus: 'unknown',
        lastHeartbeatAt: null,
        createdBy: req.user.uid,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };

      await paths.kiosk(orgId, deviceId).set(kioskDoc);

      await writeOrgAuditLog(orgId, {
        actorUid: req.user.uid,
        actorEmail: req.user.email,
        actorRole: 'owner',
        action: 'KIOSK_REGISTERED',
        targetType: 'kiosk',
        targetId: deviceId,
        metadata: { deviceName: data.deviceName, assignedLocation: data.assignedLocation },
      });

      // Return deviceToken ONCE during registration so the terminal can be paired
      res.status(201).json({
        success: true,
        kiosk: { ...kioskDoc, authTokenHash: undefined },
        deviceToken,
        kioskLaunchPath: `/kiosk/${deviceId}?token=${encodeURIComponent(deviceToken)}`,
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/kiosks/heartbeat — Periodic terminal health & thermal printer status ping
router.post('/heartbeat', authenticateKiosk, async (req, res, next) => {
  try {
    const { printerStatus = 'connected', appVersion = '1.0.0', paperWidthMm } = req.body || {};
    await req.kioskRef.set(
      {
        onlineStatus: 'online',
        printerStatus,
        appVersion,
        ...(paperWidthMm ? { printerWidthMm } : {}),
        lastHeartbeatAt: new Date().toISOString(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    res.json({ success: true, deviceId: req.kiosk.deviceId, onlineStatus: 'online', serverTime: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

// GET /api/kiosks/session/:deviceId — Safe Kiosk ATM boot configuration (NEVER exposes owner credentials!)
router.get('/session/:deviceId', authenticateKiosk, async (req, res, next) => {
  try {
    const kiosk = req.kiosk;
    const orgSnap = await paths.organization(kiosk.organizationId).get();
    const org = orgSnap.exists ? orgSnap.data() : null;

    let event = null;
    if (kiosk.assignedEventId) {
      const evSnap = await paths.event(kiosk.organizationId, kiosk.assignedEventId).get();
      if (evSnap.exists) event = evSnap.data();
    }

    res.json({
      success: true,
      kiosk: {
        deviceId: kiosk.deviceId,
        deviceName: kiosk.deviceName,
        assignedLocation: kiosk.assignedLocation,
        printerStatus: kiosk.printerStatus,
        printerWidthMm: kiosk.printerWidthMm || 80,
      },
      organization: org
        ? {
            mandapamName: org.mandapamName,
            district: org.district,
            state: org.state,
            preferredLanguage: org.preferredLanguage || 'en',
          }
        : null,
      event: event
        ? {
            eventId: event.eventId,
            eventName: event.eventName,
            eventCategory: event.eventCategory,
            hostName: event.hostName,
            eventDate: event.eventDate,
            status: event.status,
            dynamicQrValiditySeconds: event.dynamicQrValiditySeconds || 300,
            kioskModeEnabled: event.contributionSettings?.kioskModeEnabled !== false,
            autoReceiptPrinting: event.contributionSettings?.autoReceiptPrinting !== false,
          }
        : null,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/kiosks — List kiosks for an organization
router.get('/', authenticate, requireOrgAccess({ roles: ['owner', 'operator'] }), async (req, res, next) => {
  try {
    const snap = await paths.kiosks(req.organizationId).get();
    const kiosks = snap.docs.map((d) => {
      const data = d.data();
      return { ...data, authTokenHash: undefined };
    });
    res.json({ success: true, kiosks });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/kiosks/:deviceId — Assign event, rotate token, or disable kiosk
router.patch('/:deviceId', authenticate, requireOrgAccess({ roles: ['owner'] }), async (req, res, next) => {
  try {
    const ref = paths.kiosk(req.organizationId, req.params.deviceId);
    const snap = await ref.get();
    if (!snap.exists) throw notFound('Kiosk not found');

    const { assignedEventId, deviceName, assignedLocation, status, rotateToken } = req.body || {};
    const patch = { updatedAt: FieldValue.serverTimestamp() };
    if (assignedEventId !== undefined) patch.assignedEventId = assignedEventId || null;
    if (deviceName) patch.deviceName = String(deviceName).trim();
    if (assignedLocation) patch.assignedLocation = String(assignedLocation).trim();
    if (status && ['active', 'disabled'].includes(status)) patch.status = status;

    let newDeviceToken = null;
    if (rotateToken) {
      newDeviceToken = generateSecureToken(24);
      patch.authTokenHash = hashToken(newDeviceToken);
    }

    await ref.set(patch, { merge: true });
    const updated = (await ref.get()).data();

    res.json({
      success: true,
      kiosk: { ...updated, authTokenHash: undefined },
      ...(newDeviceToken ? { deviceToken: newDeviceToken, kioskLaunchPath: `/kiosk/${req.params.deviceId}?token=${encodeURIComponent(newDeviceToken)}` } : {}),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
