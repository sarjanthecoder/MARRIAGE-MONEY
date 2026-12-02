import React, { useState } from 'react';
import { CreditCard, CheckCircle2, AlertTriangle } from 'lucide-react';
import { Button } from '../ui/index.jsx';
import { apiRequest } from '../../lib/api.js';
import { useToast } from '../../contexts/ToastContext.jsx';

function loadRazorpayCheckoutScript() {
  return new Promise((resolve, reject) => {
    if (typeof window.Razorpay === 'function') return resolve();
    const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Razorpay Checkout SDK')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Razorpay Checkout SDK'));
    document.body.appendChild(script);
  });
}

/**
 * Reusable Razorpay Standard Web Checkout Button:
 * 1. POST /api/create-order -> gets { order_id, amount, currency }
 * 2. Opens Razorpay Standard Checkout modal (using VITE_RAZORPAY_KEY_ID — never KEY_SECRET!)
 * 3. Sends razorpay_order_id, razorpay_payment_id, razorpay_signature -> POST /api/verify-payment
 * 4. Handles user dismiss (modal.ondismiss) and payment.failed with clear feedback
 */
export function RazorpayCheckoutButton({
  amountPaise = 40000,
  currency = 'INR',
  receipt = '',
  name = 'MandapamPro — Innovation Hacks',
  description = 'Digital Moi Event Service Charge',
  prefill = {},
  notes = {},
  label = null,
  variant = 'gold',
  size = 'sm',
  onVerified,
  onFailure,
  className = '',
}) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [verifiedInfo, setVerifiedInfo] = useState(null);

  const handlePay = async () => {
    setErrorMsg('');
    setVerifiedInfo(null);

    if (!Number.isInteger(Number(amountPaise)) || Number(amountPaise) < 100) {
      const msg = 'Minimum payment amount is ₹1.00 (100 paise).';
      setErrorMsg(msg);
      toast({ title: 'Invalid Amount', description: msg, variant: 'warning' });
      return;
    }

    setLoading(true);
    try {
      // Step 1: Create server-side Razorpay Order
      const orderRes = await apiRequest('/create-order', {
        method: 'POST',
        body: {
          amount: Number(amountPaise),
          currency,
          receipt: receipt || `mp_${Date.now()}`,
          notes,
        },
      });

      const keyId = import.meta.env.VITE_RAZORPAY_KEY_ID || orderRes.key_id;
      if (!keyId) {
        throw new Error('VITE_RAZORPAY_KEY_ID is not configured.');
      }

      // Step 2: Ensure Checkout SDK is loaded & open Razorpay Modal
      await loadRazorpayCheckoutScript();

      const rzp = new window.Razorpay({
        key: keyId,
        amount: orderRes.amount,
        currency: orderRes.currency,
        order_id: orderRes.order_id,
        name,
        description,
        prefill,
        notes,
        theme: { color: '#800020' },
        handler: async (response) => {
          // Step 3: Verify HMAC-SHA256 signature on backend
          try {
            const verifyRes = await apiRequest('/verify-payment', {
              method: 'POST',
              body: {
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              },
            });

            if (verifyRes.verified) {
              setVerifiedInfo(verifyRes);
              toast({
                title: 'Payment Verified',
                description: `Payment ${verifyRes.payment_id} verified via HMAC-SHA256.`,
                variant: 'success',
              });
              onVerified?.(verifyRes);
            } else {
              const msg = verifyRes.error?.message || 'Signature verification failed.';
              setErrorMsg(msg);
              toast({ title: 'Verification Failed', description: msg, variant: 'error' });
              onFailure?.(msg);
            }
          } catch (verErr) {
            setErrorMsg(verErr.message);
            toast({ title: 'Payment Verification Failed', description: verErr.message, variant: 'error' });
            onFailure?.(verErr.message);
          } finally {
            setLoading(false);
          }
        },
        modal: {
          ondismiss: () => {
            setLoading(false);
            const msg = 'Payment was cancelled before completion.';
            setErrorMsg(msg);
            toast({ title: 'Payment Cancelled', description: msg, variant: 'info' });
          },
        },
      });

      rzp.on('payment.failed', (failure) => {
        setLoading(false);
        const msg =
          failure?.error?.description ||
          failure?.error?.reason ||
          'Payment failed in Razorpay Checkout.';
        setErrorMsg(msg);
        toast({ title: 'Payment Failed', description: msg, variant: 'error' });
        onFailure?.(msg);
      });

      rzp.open();
    } catch (err) {
      setLoading(false);
      setErrorMsg(err.message);
      toast({ title: 'Unable to Initialize Payment', description: err.message, variant: 'error' });
      onFailure?.(err.message);
    }
  };

  return (
    <div className="space-y-2">
      <Button
        variant={variant}
        size={size}
        disabled={loading}
        onClick={handlePay}
        className={className}
      >
        <CreditCard className="w-4 h-4" />
        {loading
          ? 'Opening Razorpay Checkout...'
          : label || `Pay ₹${(Number(amountPaise) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`}
      </Button>

      {verifiedInfo && (
        <p className="text-xs text-status-success font-semibold flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          Verified • Payment ID: <span className="font-mono">{verifiedInfo.payment_id}</span>
        </p>
      )}
      {errorMsg && (
        <p className="text-xs text-status-error font-semibold flex items-center gap-1.5">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          {errorMsg}
        </p>
      )}
    </div>
  );
}

export default RazorpayCheckoutButton;
