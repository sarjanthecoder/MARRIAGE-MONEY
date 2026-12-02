import rateLimit from 'express-rate-limit';
import env from '../config/env.js';

const skipInTest = () => env.nodeEnv === 'test';

export const generalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTest,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many requests, please retry shortly.' } },
});

export const publicPaymentLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTest,
  message: { error: { code: 'PAYMENT_RATE_LIMITED', message: 'Too many payment attempts. Please wait a minute.' } },
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTest,
  message: { error: { code: 'AUTH_RATE_LIMITED', message: 'Too many login attempts. Try again later.' } },
});
