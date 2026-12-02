import { FieldValue } from '../../config/firebase.js';
import paths from './paths.js';
import { generatePrefixedId } from '../../utils/tokens.js';

export async function writeOrgAuditLog(organizationId, {
  actorUid,
  actorEmail = '',
  actorRole = 'system',
  action,
  targetType = '',
  targetId = '',
  metadata = {},
  ipAddress = '',
}) {
  const logId = generatePrefixedId('AUD');
  await paths.auditLogs(organizationId).doc(logId).set({
    logId,
    organizationId,
    actorUid: actorUid || 'system',
    actorEmail,
    actorRole,
    action,
    targetType,
    targetId,
    metadata,
    ipAddress,
    createdAt: FieldValue.serverTimestamp(),
  });
  return logId;
}

export async function writePlatformAuditLog({
  actorUid,
  actorEmail = '',
  actorRole = 'system',
  organizationId = null,
  action,
  severity = 'info',
  targetType = '',
  targetId = '',
  metadata = {},
  ipAddress = '',
}) {
  const logId = generatePrefixedId('PLG');
  await paths.platformAuditLogs().doc(logId).set({
    logId,
    actorUid: actorUid || 'system',
    actorEmail,
    actorRole,
    organizationId,
    action,
    severity,
    targetType,
    targetId,
    metadata,
    ipAddress,
    createdAt: FieldValue.serverTimestamp(),
  });
  return logId;
}
