import paths from '../services/firestore/paths.js';
import { forbidden, notFound, badRequest } from '../utils/errors.js';

export function requireSuperAdmin(req, _res, next) {
  if (!req.user || req.user.platformRole !== 'super_admin') {
    return next(forbidden('Innovation Hacks Super Admin privileges required', 'SUPER_ADMIN_REQUIRED'));
  }
  return next();
}

/**
 * Enforces strict multi-tenant organization isolation, role permissions,
 * optional organization approval requirement, and event staff assignment.
 */
export function requireOrgAccess({
  roles = ['owner', 'operator'],
  requireApproved = false,
  checkEventAssignment = false,
  allowSuperAdmin = true,
} = {}) {
  return async (req, _res, next) => {
    try {
      const orgId =
        req.params.organizationId ||
        req.params.orgId ||
        req.body?.organizationId ||
        req.query?.organizationId ||
        req.user?.defaultOrganizationId;

      if (!orgId) {
        return next(badRequest('organizationId is required', 'MISSING_ORGANIZATION_ID'));
      }

      const orgSnap = await paths.organization(orgId).get();
      if (!orgSnap.exists) {
        return next(notFound('Organization not found', 'ORG_NOT_FOUND'));
      }
      const org = orgSnap.data();

      if (allowSuperAdmin && req.user?.platformRole === 'super_admin') {
        req.organization = org;
        req.organizationId = orgId;
        req.membership = { role: 'super_admin', status: 'active', allEventsAccess: true };
        return next();
      }

      const memberSnap = await paths.member(orgId, req.user.uid).get();
      if (!memberSnap.exists || memberSnap.data().status !== 'active') {
        return next(
          forbidden('Cross-organization access denied: you are not an active member of this mandapam.', 'CROSS_ORG_DENIED')
        );
      }

      const membership = memberSnap.data();
      if (roles.length > 0 && !roles.includes(membership.role)) {
        return next(
          forbidden(`Insufficient role (${membership.role}). Allowed: ${roles.join(', ')}`, 'INSUFFICIENT_ROLE')
        );
      }

      if (requireApproved && org.status !== 'approved') {
        return next(
          forbidden(
            org.status === 'suspended'
              ? 'Mandapam organization is suspended.'
              : 'Mandapam organization must be approved by Innovation Hacks before performing this action.',
            'ORG_NOT_APPROVED'
          )
        );
      }

      if (checkEventAssignment && membership.role === 'operator' && !membership.allEventsAccess) {
        const eventId = req.params.eventId || req.body?.eventId || req.query?.eventId;
        if (eventId && !(membership.assignedEventIds || []).includes(eventId)) {
          return next(
            forbidden('Counter operator is not assigned to this event.', 'EVENT_ASSIGNMENT_REQUIRED')
          );
        }
      }

      req.organization = org;
      req.organizationId = orgId;
      req.membership = membership;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}
