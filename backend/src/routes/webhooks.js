import express from 'express';
import { processRazorpayWebhook } from '../services/razorpay/webhooks.js';

const router = express.Router();

// POST /api/webhooks/razorpay — Must receive ORIGINAL RAW BODY for HMAC-SHA256 verification!
router.post('/razorpay', async (req, res, next) => {
  try {
    const rawBody = req.rawBody || (Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body || {})));
    const signature = req.headers['x-razorpay-signature'] || '';
    const eventIdHeader = req.headers['x-razorpay-event-id'] || null;

    const result = await processRazorpayWebhook({
      rawBody,
      signature,
      eventIdHeader,
    });

    res.status(200).json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

export default router;
