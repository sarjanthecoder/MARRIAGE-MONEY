import express from 'express';
import { FieldValue } from '../config/firebase.js';
import paths from '../services/firestore/paths.js';
import { authenticate } from '../middleware/auth.js';
import { requireOrgAccess } from '../middleware/authorize.js';
import { generatePrefixedId } from '../utils/tokens.js';
import { badRequest } from '../utils/errors.js';

const router = express.Router();

router.get('/', authenticate, requireOrgAccess({ roles: ['owner', 'operator'] }), async (req, res, next) => {
  try {
    const snap = await paths.supportTickets().where('organizationId', '==', req.organizationId).get();
    const tickets = snap.docs
      .map((d) => d.data())
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    res.json({ success: true, tickets });
  } catch (err) {
    next(err);
  }
});

router.post('/', authenticate, requireOrgAccess({ roles: ['owner', 'operator'] }), async (req, res, next) => {
  try {
    const { subject, category = 'general', priority = 'normal', description } = req.body || {};
    if (!subject || !description) throw badRequest('subject and description are required');

    const ticketId = generatePrefixedId('TKT', 4);
    const doc = {
      ticketId,
      organizationId: req.organizationId,
      mandapamName: req.organization.mandapamName,
      createdBy: req.user.uid,
      createdByEmail: req.user.email,
      subject: String(subject).trim(),
      category,
      priority,
      description: String(description).trim(),
      status: 'open',
      replies: [],
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };

    await paths.supportTicket(ticketId).set(doc);
    res.status(201).json({ success: true, ticket: doc });
  } catch (err) {
    next(err);
  }
});

export default router;
