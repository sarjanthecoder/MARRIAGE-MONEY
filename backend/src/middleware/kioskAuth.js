import { db } from '../config/firebase.js';
import { hashToken } from '../utils/tokens.js';
import { unauthorized, forbidden } from '../utils/errors.js';

/**
 * Authenticates self-service kiosk terminals using their scoped device authorization token
 * without ever exposing owner credentials or admin permissions to kiosk devices.
 */
export async function authenticateKiosk(req, _res, next) {
  try {
    const deviceId = req.params.deviceId || req.body?.deviceId || req.headers['x-kiosk-device-id'];
    const rawToken = req.headers['x-kiosk-token'] || req.body?.deviceToken || req.query?.deviceToken;

    if (!deviceId || !rawToken) {
      return next(unauthorized('Kiosk deviceId and authorization token required', 'KIOSK_AUTH_REQUIRED'));
    }

    const snap = await db.collectionGroup('kiosks').where('deviceId', '==', deviceId).limit(1).get();
    if (snap.empty) {
      return next(unauthorized('Unknown kiosk device', 'KIOSK_NOT_FOUND'));
    }

    const kiosk = snap.docs[0].data();
    const tokenHash = hashToken(rawToken);
    if (kiosk.authTokenHash !== tokenHash) {
      return next(unauthorized('Invalid kiosk device authorization token', 'KIOSK_INVALID_TOKEN'));
    }
    if (kiosk.status === 'disabled' || kiosk.status === 'revoked') {
      return next(forbidden('This kiosk terminal has been disabled by the mandapam administrator', 'KIOSK_DISABLED'));
    }

    req.kiosk = kiosk;
    req.kioskRef = snap.docs[0].ref;
    return next();
  } catch (err) {
    return next(err);
  }
}
