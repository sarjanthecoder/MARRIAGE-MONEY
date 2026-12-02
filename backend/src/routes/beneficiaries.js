import express from 'express';
import { FieldValue } from '../config/firebase.js';
import paths from '../services/firestore/paths.js';
import { authenticate } from '../middleware/auth.js';
import { requireOrgAccess } from '../middleware/authorize.js';
import { validateBody } from '../middleware/validate.js';
import { createBeneficiarySchema } from '../utils/validation.js';
import { createRouteLinkedAccount } from '../services/razorpay/linked-accounts.js';
import { writeOrgAuditLog } from '../services/firestore/audit.js';
import { maskBankAccount } from '../utils/mask.js';
import { generatePrefixedId } from '../utils/tokens.js';
import { badRequest, notFound, forbidden } from '../utils/errors.js';

const router = express.Router();

// POST /api/beneficiaries/create — Creates masked beneficiary record + Razorpay Route linked account when enabled
router.post(
  '/create',
  authenticate,
  requireOrgAccess({ roles: ['owner'] }),
  validateBody(createBeneficiarySchema),
  async (req, res, next) => {
    try {
      const data = req.validatedBody;
      const orgId = req.organizationId;
      const beneficiaryId = generatePrefixedId('BEN');
      const maskedAccountNumber = maskBankAccount(data.bankAccountNumber);

      // Never store raw full bank account numbers in Firestore!
      let razorpayLinkedAccountId = null;
      let routeOnboardingStatus = 'route_approval_pending';
      let routeNote = 'Razorpay Route is disabled (RAZORPAY_ROUTE_ENABLED=false). Onboarding will sync once Route approval is enabled.';

      try {
        const routeRes = await createRouteLinkedAccount({
          email: data.email || req.organization.email,
          phone: data.phone || req.organization.mobileNumber,
          legalBusinessName: data.accountHolderName,
          businessType: data.businessType || 'individual',
          accountHolderName: data.accountHolderName,
          bankAccountNumber: data.bankAccountNumber,
          ifscCode: data.ifscCode,
          referenceId: beneficiaryId,
          kycPan: data.kycPan,
        });
        razorpayLinkedAccountId = routeRes.razorpayLinkedAccountId;
        routeOnboardingStatus = routeRes.status || 'created';
        routeNote = 'Linked account submitted to Razorpay Route.';
      } catch (err) {
        if (err.code !== 'RAZORPAY_ROUTE_NOT_ENABLED' && err.code !== 'RAZORPAY_NOT_CONFIGURED') {
          throw err;
        }
        routeNote = err.message;
      }

      const beneficiaryDoc = {
        beneficiaryId,
        organizationId: orgId,
        accountHolderName: data.accountHolderName,
        maskedAccountNumber,
        accountLast4: data.bankAccountNumber.slice(-4),
        ifscCode: data.ifscCode.toUpperCase(),
        bankName: data.bankName,
        relationship: data.relationship,
        businessType: data.businessType || 'individual',
        razorpayLinkedAccountId,
        routeOnboardingStatus,
        routeNote,
        status: razorpayLinkedAccountId ? 'pending_verification' : 'pending_verification',
        createdBy: req.user.uid,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };

      await paths.beneficiary(orgId, beneficiaryId).set(beneficiaryDoc);

      await writeOrgAuditLog(orgId, {
        actorUid: req.user.uid,
        actorEmail: req.user.email,
        actorRole: 'owner',
        action: 'BENEFICIARY_CREATED',
        targetType: 'beneficiary',
        targetId: beneficiaryId,
        metadata: { maskedAccountNumber, ifscCode: data.ifscCode, bankName: data.bankName },
      });

      res.status(201).json({ success: true, beneficiary: beneficiaryDoc });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/beneficiaries/verify — Verify beneficiary KYC / Route Linked Account status
router.post(
  '/verify',
  authenticate,
  requireOrgAccess({ roles: ['owner'] }),
  async (req, res, next) => {
    try {
      const { beneficiaryId, razorpayLinkedAccountId = null, verificationNotes = '' } = req.body || {};
      if (!beneficiaryId) throw badRequest('beneficiaryId is required');

      const ref = paths.beneficiary(req.organizationId, beneficiaryId);
      const snap = await ref.get();
      if (!snap.exists) throw notFound('Beneficiary not found');

      const patch = {
        status: 'verified',
        verifiedBy: req.user.uid,
        verifiedAt: FieldValue.serverTimestamp(),
        verificationNotes,
        updatedAt: FieldValue.serverTimestamp(),
      };
      if (razorpayLinkedAccountId) {
        patch.razorpayLinkedAccountId = razorpayLinkedAccountId;
        patch.routeOnboardingStatus = 'activated';
      }

      await ref.set(patch, { merge: true });

      await writeOrgAuditLog(req.organizationId, {
        actorUid: req.user.uid,
        actorEmail: req.user.email,
        actorRole: req.membership.role,
        action: 'BENEFICIARY_VERIFIED',
        targetType: 'beneficiary',
        targetId: beneficiaryId,
        metadata: { razorpayLinkedAccountId: razorpayLinkedAccountId || snap.data().razorpayLinkedAccountId },
      });

      res.json({ success: true, beneficiary: (await ref.get()).data() });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/beneficiaries/assign-event — Assign or attempt to change event beneficiary (enforces beneficiary lock!)
router.post(
  '/assign-event',
  authenticate,
  requireOrgAccess({ roles: ['owner'] }),
  async (req, res, next) => {
    try {
      const { eventId, beneficiaryId, overrideReason = '' } = req.body || {};
      if (!eventId || !beneficiaryId) throw badRequest('eventId and beneficiaryId are required');

      const [evSnap, benSnap] = await Promise.all([
        paths.event(req.organizationId, eventId).get(),
        paths.beneficiary(req.organizationId, beneficiaryId).get(),
      ]);

      if (!evSnap.exists) throw notFound('Event not found');
      if (!benSnap.exists) throw notFound('Beneficiary not found');
      const ev = evSnap.data();

      // Section 17: Lock beneficiary changes after first payment initiation!
      if (ev.beneficiaryLocked && req.user.platformRole !== 'super_admin') {
        throw forbidden(
          'Event beneficiary is locked after first payment initiation. Exceptional changes require Innovation Hacks Super Admin audited approval.',
          'BENEFICIARY_LOCKED'
        );
      }

      await paths.event(req.organizationId, eventId).update({
        beneficiaryId,
        razorpayLinkedAccountId: benSnap.data().razorpayLinkedAccountId || null,
        updatedAt: FieldValue.serverTimestamp(),
      });

      await writeOrgAuditLog(req.organizationId, {
        actorUid: req.user.uid,
        actorEmail: req.user.email,
        actorRole: req.membership.role,
        action: ev.beneficiaryLocked ? 'BENEFICIARY_LOCK_OVERRIDE_APPROVED' : 'EVENT_BENEFICIARY_ASSIGNED',
        targetType: 'event',
        targetId: eventId,
        metadata: { previousBeneficiaryId: ev.beneficiaryId, newBeneficiaryId: beneficiaryId, overrideReason },
      });

      res.json({ success: true, event: (await paths.event(req.organizationId, eventId).get()).data() });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/beneficiaries — List masked beneficiaries for organization
router.get('/', authenticate, requireOrgAccess({ roles: ['owner'] }), async (req, res, next) => {
  try {
    const snap = await paths.beneficiaries(req.organizationId).get();
    res.json({ success: true, beneficiaries: snap.docs.map((d) => d.data()) });
  } catch (err) {
    next(err);
  }
});

export default router;
