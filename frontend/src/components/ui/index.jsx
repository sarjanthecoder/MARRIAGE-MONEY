import React from 'react';
import { X } from 'lucide-react';
import { GoldenCornerOrnament, OrnamentalDivider } from '../wedding/WeddingArtwork.jsx';

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  disabled = false,
  type = 'button',
  ...props
}) {
  const variants = {
    primary:
      'bg-[linear-gradient(180deg,#A5152F_0%,#7D071B_55%,#5C0313_100%)] hover:brightness-110 text-white border border-[#E5AE3E]/65 shadow-[0_6px_16px_-4px_rgba(92,3,19,0.42)]',
    gold:
      'bg-[linear-gradient(180deg,#FFE89E_0%,#F4B942_55%,#D4982A_100%)] hover:brightness-105 text-[#4B020E] font-bold border border-[#BD7B12]/50 shadow-sm',
    outline:
      'bg-[linear-gradient(180deg,#FFFFFF_0%,#FCF5E4_100%)] hover:border-[#C98E23] text-ink-primary border border-[#DFC79A] shadow-[0_1px_4px_rgba(105,45,16,0.06)]',
    ghost: 'bg-transparent hover:bg-ivory-warm text-ink-primary',
    danger: 'bg-status-error hover:bg-red-800 text-white shadow-sm',
    success: 'bg-status-success hover:bg-green-800 text-white shadow-sm',
    ivory: 'bg-ivory-warm hover:bg-gold-soft text-maroon-deep font-semibold border border-[#E5CFA3]',
  };

  const sizes = {
    sm: 'h-10 px-4 text-sm rounded-[10px]',
    md: 'h-[50px] px-6 text-[15px] rounded-input',
    lg: 'h-14 px-8 text-base rounded-input',
  };

  return (
    <button
      type={type}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 font-medium transition-all duration-150 disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.99] ${
        variants[variant] || variants.primary
      } ${sizes[size] || sizes.md} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function Card({ children, className = '', padded = true, ornate = false, ...props }) {
  return (
    <div
      className={`relative luxury-dashboard-card rounded-card ${
        padded ? 'p-7' : ''
      } ${className}`}
      {...props}
    >
      {ornate && (
        <>
          <GoldenCornerOrnament position="tl" className="w-6 h-6 absolute top-1.5 left-1.5 opacity-75" />
          <GoldenCornerOrnament position="tr" className="w-6 h-6 absolute top-1.5 right-1.5 opacity-75" />
          <GoldenCornerOrnament position="bl" className="w-6 h-6 absolute bottom-1.5 left-1.5 opacity-75" />
          <GoldenCornerOrnament position="br" className="w-6 h-6 absolute bottom-1.5 right-1.5 opacity-75" />
        </>
      )}
      {children}
    </div>
  );
}

export function Input({ label, error, hint, className = '', id, ...props }) {
  const inputId = id || (label ? `inp-${label.toLowerCase().replace(/\W+/g, '-')}` : undefined);
  return (
    <div className="space-y-2">
      {label && (
        <label htmlFor={inputId} className="block text-[14px] font-semibold text-ink-primary">
          {label}
        </label>
      )}
      <input
        id={inputId}
        className={`w-full h-[52px] px-4 rounded-input bg-[#FFFDF8] border ${
          error ? 'border-status-error' : 'border-[#DEC697]'
        } text-[15px] text-ink-primary placeholder:text-ink-secondary/70 focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#D4982A]/35 focus:border-maroon-primary transition ${className}`}
        {...props}
      />
      {hint && !error && <p className="text-xs text-ink-secondary">{hint}</p>}
      {error && <p className="text-xs font-medium text-status-error">{error}</p>}
    </div>
  );
}

export function Select({ label, error, options = [], children, className = '', id, ...props }) {
  const selectId = id || (label ? `sel-${label.toLowerCase().replace(/\W+/g, '-')}` : undefined);
  return (
    <div className="space-y-2">
      {label && (
        <label htmlFor={selectId} className="block text-[14px] font-semibold text-ink-primary">
          {label}
        </label>
      )}
      <select
        id={selectId}
        className={`w-full h-[52px] px-4 rounded-input bg-[#FFFDF8] border ${
          error ? 'border-status-error' : 'border-[#DEC697]'
        } text-[15px] text-ink-primary focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#D4982A]/35 focus:border-maroon-primary transition ${className}`}
        {...props}
      >
        {children ||
          options.map((opt) =>
            typeof opt === 'string' ? (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ) : (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            )
          )}
      </select>
      {error && <p className="text-xs font-medium text-status-error">{error}</p>}
    </div>
  );
}

export function Badge({ children, variant = 'neutral', className = '' }) {
  const variants = {
    success: 'bg-pastel-green text-status-success border-green-200',
    warning: 'bg-gold-soft text-amber-800 border-amber-200',
    error: 'bg-red-50 text-status-error border-red-200',
    maroon: 'bg-maroon-primary/10 text-maroon-primary border-maroon-primary/20',
    lavender: 'bg-pastel-lavender text-indigo-800 border-indigo-200',
    blue: 'bg-pastel-blue text-sky-800 border-sky-200',
    neutral: 'bg-ivory-warm text-ink-secondary border-ivory-border',
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${
        variants[variant] || variants.neutral
      } ${className}`}
    >
      {children}
    </span>
  );
}

export function Modal({ open, onClose, title, subtitle, children, maxWidth = 'max-w-2xl' }) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-primary/50 backdrop-blur-[2px] overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`relative w-full ${maxWidth} bg-[#FFFDF9] rounded-card border border-[#D9A748]/75 shadow-[0_24px_60px_-12px_rgba(75,2,14,0.35)] my-8 overflow-hidden luxury-fade-in`}
      >
        <div className="silk-zari-strip w-full" />
        <div className="flex items-start justify-between gap-4 px-7 py-5 bg-[linear-gradient(180deg,#FFF8E6_0%,#FBF0D6_100%)] border-b border-[#E6D1A5]">
          <div>
            <h3 className="text-xl font-bold text-maroon-deep font-display">{title}</h3>
            {subtitle && <p className="text-sm text-ink-secondary mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-ink-secondary hover:text-maroon-primary hover:bg-white transition"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-7 max-h-[78vh] overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({ open, onClose, onConfirm, title, description, confirmLabel = 'Confirm', variant = 'danger', loading = false }) {
  return (
    <Modal open={open} onClose={onClose} title={title} maxWidth="max-w-md">
      <p className="text-[15px] text-ink-secondary leading-relaxed">{description}</p>
      <div className="flex justify-end gap-3 mt-7">
        <Button variant="outline" size="sm" onClick={onClose} disabled={loading}>
          Cancel
        </Button>
        <Button variant={variant} size="sm" onClick={onConfirm} disabled={loading}>
          {loading ? 'Processing...' : confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}

export function Skeleton({ className = '' }) {
  return <div className={`animate-pulse bg-ivory-border/60 rounded-xl ${className}`} />;
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-14 px-6 bg-[linear-gradient(180deg,#FFFDF7_0%,#FBF2DD_100%)] border border-dashed border-[#D9B675] rounded-card">
      {Icon && (
        <div className="w-14 h-14 rounded-2xl bg-[linear-gradient(180deg,#FFF1C2_0%,#F6D074_100%)] border border-[#D4982A]/40 text-maroon-deep flex items-center justify-center mb-4 shadow-sm">
          <Icon className="w-7 h-7" />
        </div>
      )}
      <h4 className="text-lg font-bold font-display text-maroon-deep">{title}</h4>
      <OrnamentalDivider className="w-32 my-2" />
      {description && <p className="text-sm text-ink-secondary max-w-md mt-1">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function StatusBadge({ status }) {
  const s = String(status || '').toLowerCase();
  const map = {
    active: { variant: 'success', label: 'Active' },
    approved: { variant: 'success', label: 'Approved' },
    verified: { variant: 'success', label: 'Verified' },
    captured: { variant: 'success', label: 'Verified Paid' },
    confirmed: { variant: 'success', label: 'Confirmed' },
    settled: { variant: 'success', label: 'Settled' },
    reconciled: { variant: 'success', label: 'Reconciled' },
    printed: { variant: 'success', label: 'Printed' },
    online: { variant: 'success', label: 'Online' },
    ended: { variant: 'neutral', label: 'Completed' },
    completed: { variant: 'success', label: 'Completed' },
    scheduled: { variant: 'lavender', label: 'Scheduled' },
    pending: { variant: 'warning', label: 'Pending' },
    pending_verification: { variant: 'warning', label: 'Pending KYC' },
    paused: { variant: 'warning', label: 'Paused' },
    processing: { variant: 'blue', label: 'Processing' },
    on_hold: { variant: 'warning', label: 'On Hold' },
    queued: { variant: 'blue', label: 'Queued' },
    recorded: { variant: 'lavender', label: 'Gift Recorded' },
    failed: { variant: 'error', label: 'Failed' },
    rejected: { variant: 'error', label: 'Rejected' },
    suspended: { variant: 'error', label: 'Suspended' },
    cancelled: { variant: 'error', label: 'Cancelled' },
    expired: { variant: 'error', label: 'Expired' },
    refunded: { variant: 'maroon', label: 'Refunded' },
    amount_mismatch: { variant: 'error', label: 'Amount Mismatch' },
    offline: { variant: 'neutral', label: 'Offline' },
  };
  const cfg = map[s] || { variant: 'neutral', label: status || 'Unknown' };
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}
