import { AppError } from '../utils/errors.js';

export function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
  }

  // Handle Zod errors passed directly
  if (err?.name === 'ZodError') {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request payload',
        details: err.issues,
      },
    });
  }

  // Handle Razorpay Node SDK structured error objects ({ statusCode, error: { code, description } })
  if (err && typeof err === 'object' && err.error && err.error.description) {
    const status = Number(err.statusCode) >= 400 && Number(err.statusCode) < 600 ? Number(err.statusCode) : 502;
    return res.status(status).json({
      success: false,
      error: {
        code: err.error.code || 'RAZORPAY_API_ERROR',
        message: err.error.description,
      },
    });
  }

  console.error('[MandapamPro API Error]', err);
  return res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: process.env.NODE_ENV === 'production' ? 'An unexpected server error occurred' : err.message,
    },
  });
}
