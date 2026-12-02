import React from 'react';
import { WeddingSvgDefs } from './WeddingSvgDefs.jsx';
import { GoldenCornerOrnament, ButtonFiligree } from './WeddingArtwork.jsx';

/**
 * Mounts shared inline SVG metallic gold & floral symbol definitions once at app root.
 */
export function WeddingThemeProvider({ children }) {
  return (
    <>
      <WeddingSvgDefs />
      {children}
    </>
  );
}

/**
 * Wedding-invitation-inspired Luxury Auth Card with beveled gold borders & 4 engraved corners.
 */
export function LuxuryAuthCard({ children, className = '', showCorners = true }) {
  return (
    <div className={`luxury-auth-card luxury-fade-in ${className}`}>
      {showCorners && (
        <>
          <GoldenCornerOrnament position="tl" className="w-8 h-8 absolute top-2 left-2" />
          <GoldenCornerOrnament position="tr" className="w-8 h-8 absolute top-2 right-2" />
          <GoldenCornerOrnament position="bl" className="w-8 h-8 absolute bottom-2 left-2" />
          <GoldenCornerOrnament position="br" className="w-8 h-8 absolute bottom-2 right-2" />
        </>
      )}
      <div className="relative z-10">{children}</div>
    </div>
  );
}

/**
 * Primary Reference-Accurate Royal Crimson + Metallic Gold Button with Twin Filigree Ornaments.
 */
export function PremiumButton({
  children,
  variant = 'crimson',
  ornate = false,
  className = '',
  disabled = false,
  type = 'button',
  ...props
}) {
  if (variant === 'ivory') {
    return (
      <button
        type={type}
        disabled={disabled}
        className={`luxury-btn-ivory h-[50px] px-5 rounded-[14px] inline-flex items-center justify-center gap-2.5 font-bold text-[15px] text-ink-primary disabled:opacity-55 disabled:cursor-not-allowed ${className}`}
        {...props}
      >
        {children}
      </button>
    );
  }

  return (
    <button
      type={type}
      disabled={disabled}
      className={`luxury-btn-crimson h-[54px] px-4 rounded-[15px] inline-flex items-center ${
        ornate ? 'justify-between' : 'justify-center gap-2'
      } text-white font-bold text-[18px] tracking-wide disabled:opacity-60 disabled:cursor-not-allowed ${className}`}
      {...props}
    >
      {ornate && <ButtonFiligree className="w-7 h-7 shrink-0 opacity-95" />}
      <span className="inline-flex items-center justify-center gap-2">{children}</span>
      {ornate && <ButtonFiligree className="w-7 h-7 shrink-0 opacity-95" />}
    </button>
  );
}

/**
 * Reference-Matched Beveled Warm Ivory Input Field with Inline Icon & Optional Trailing Slot.
 */
export function PremiumInput({
  id,
  label,
  icon: Icon,
  trailing = null,
  error = '',
  className = '',
  ...props
}) {
  const inputId = id || (label ? `pinp-${label.toLowerCase().replace(/\W+/g, '-')}` : undefined);
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={inputId} className="block text-[14px] font-bold text-ink-primary">
          {label}
        </label>
      )}
      <div className={`luxury-input-shell flex items-center gap-3 px-4 ${error ? '!border-status-error' : ''} ${className}`}>
        {Icon && <Icon className="w-[18px] h-[18px] text-maroon-primary shrink-0" />}
        <input
          id={inputId}
          className="flex-1 min-w-0 h-full bg-transparent outline-none text-[15px] text-ink-primary placeholder:text-ink-secondary/65"
          {...props}
        />
        {trailing}
      </div>
      {error && <p className="text-xs font-semibold text-status-error">{error}</p>}
    </div>
  );
}

export default {
  WeddingThemeProvider,
  LuxuryAuthCard,
  PremiumButton,
  PremiumInput,
};
