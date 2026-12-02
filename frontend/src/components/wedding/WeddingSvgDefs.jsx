import React from 'react';

/**
 * Generates a ruffled organic marigold petal ring path (never plain flat circles!).
 */
function ruffledRingPath(petals, outerR, innerR, phase = 0) {
  const pts = [];
  const total = petals * 2;
  for (let i = 0; i < total; i += 1) {
    const a = (i / total) * Math.PI * 2 + phase;
    const r = i % 2 === 0 ? outerR : innerR;
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  let d = `M ${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)}`;
  for (let i = 0; i < total; i += 1) {
    const curr = pts[i];
    const next = pts[(i + 1) % total];
    const midX = (curr[0] + next[0]) / 2;
    const midY = (curr[1] + next[1]) / 2;
    d += ` Q ${curr[0].toFixed(2)} ${curr[1].toFixed(2)} ${midX.toFixed(2)} ${midY.toFixed(2)}`;
  }
  return `${d} Z`;
}

const MARIGOLD_OUTER = ruffledRingPath(14, 15.5, 11.4, 0);
const MARIGOLD_MID = ruffledRingPath(12, 11.8, 8.2, 0.22);
const MARIGOLD_INNER = ruffledRingPath(10, 7.8, 4.8, 0.45);
const MARIGOLD_CORE = ruffledRingPath(7, 4.2, 2.3, 0.15);

const ROSE_OUTER = ruffledRingPath(7, 13.5, 9.8, 0.1);
const ROSE_MID = ruffledRingPath(6, 9.6, 6.4, 0.55);
const ROSE_INNER = ruffledRingPath(5, 5.8, 3.3, 1.0);

/**
 * Shared SVG <defs> and reusable <symbol> library mounted once via WeddingThemeProvider.
 * Eliminates DOM bloat while giving every page identical metallic gold, ruffled florals,
 * brass lighting, and silk zari patterns with ZERO raster images.
 */
export function WeddingSvgDefs() {
  return (
    <svg
      width="0"
      height="0"
      style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        {/* ─── Metallic 3D Gold Gradients ─── */}
        <linearGradient id="wd-gold-cyl" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#422003" />
          <stop offset="16%" stopColor="#9A5B0E" />
          <stop offset="34%" stopColor="#E4A730" />
          <stop offset="47%" stopColor="#FFF5C4" />
          <stop offset="60%" stopColor="#E6A62B" />
          <stop offset="82%" stopColor="#9E5E10" />
          <stop offset="100%" stopColor="#462204" />
        </linearGradient>

        <linearGradient id="wd-gold-v" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFF6C9" />
          <stop offset="32%" stopColor="#F5C24C" />
          <stop offset="68%" stopColor="#C98718" />
          <stop offset="100%" stopColor="#7C4908" />
        </linearGradient>

        <linearGradient id="wd-gold-diag" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFF5C0" />
          <stop offset="35%" stopColor="#F0B63A" />
          <stop offset="70%" stopColor="#C48216" />
          <stop offset="100%" stopColor="#764408" />
        </linearGradient>

        <radialGradient id="wd-gold-sphere" cx="38%" cy="32%" r="65%">
          <stop offset="0%" stopColor="#FFF9D6" />
          <stop offset="35%" stopColor="#F3BE48" />
          <stop offset="72%" stopColor="#BD7D16" />
          <stop offset="100%" stopColor="#6B3D06" />
        </radialGradient>

        {/* ─── Botanical Leaf & Coconut Gradients ─── */}
        <linearGradient id="wd-banana-bright" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#9CE04B" />
          <stop offset="42%" stopColor="#4FAA23" />
          <stop offset="82%" stopColor="#267315" />
          <stop offset="100%" stopColor="#144A0B" />
        </linearGradient>

        <linearGradient id="wd-banana-deep" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#6EC131" />
          <stop offset="55%" stopColor="#2F8319" />
          <stop offset="100%" stopColor="#13450A" />
        </linearGradient>

        <linearGradient id="wd-mango-leaf" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#7ED03C" />
          <stop offset="50%" stopColor="#358E1C" />
          <stop offset="100%" stopColor="#16500B" />
        </linearGradient>

        <radialGradient id="wd-coconut" cx="38%" cy="32%" r="68%">
          <stop offset="0%" stopColor="#C78A4A" />
          <stop offset="48%" stopColor="#8E5624" />
          <stop offset="84%" stopColor="#5C3414" />
          <stop offset="100%" stopColor="#3B1E08" />
        </radialGradient>

        {/* ─── Lamp Flame & Warm Illumination Gradients ─── */}
        <radialGradient id="wd-flame" cx="50%" cy="68%" r="58%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="28%" stopColor="#FFF5B2" />
          <stop offset="62%" stopColor="#FFB826" />
          <stop offset="100%" stopColor="#EC5D08" stopOpacity="0.92" />
        </radialGradient>

        <radialGradient id="wd-lamp-aura" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFE182" stopOpacity="0.82" />
          <stop offset="35%" stopColor="#FFA928" stopOpacity="0.34" />
          <stop offset="70%" stopColor="#E66912" stopOpacity="0.10" />
          <stop offset="100%" stopColor="#E66912" stopOpacity="0" />
        </radialGradient>

        {/* ─── Floral Gradients ─── */}
        <radialGradient id="wd-mar-o-outer" cx="45%" cy="42%" r="60%">
          <stop offset="0%" stopColor="#FF9718" />
          <stop offset="65%" stopColor="#E55C08" />
          <stop offset="100%" stopColor="#A63004" />
        </radialGradient>
        <radialGradient id="wd-mar-o-mid" cx="42%" cy="38%" r="60%">
          <stop offset="0%" stopColor="#FFC83D" />
          <stop offset="60%" stopColor="#F57A0E" />
          <stop offset="100%" stopColor="#C84606" />
        </radialGradient>
        <radialGradient id="wd-mar-y-outer" cx="45%" cy="42%" r="60%">
          <stop offset="0%" stopColor="#FFE969" />
          <stop offset="65%" stopColor="#F2AF13" />
          <stop offset="100%" stopColor="#C47805" />
        </radialGradient>
        <radialGradient id="wd-mar-y-mid" cx="42%" cy="38%" r="60%">
          <stop offset="0%" stopColor="#FFF7B3" />
          <stop offset="60%" stopColor="#FCCA2B" />
          <stop offset="100%" stopColor="#DA8D08" />
        </radialGradient>
        <radialGradient id="wd-rose-outer" cx="45%" cy="40%" r="60%">
          <stop offset="0%" stopColor="#F44260" />
          <stop offset="60%" stopColor="#BD0D2A" />
          <stop offset="100%" stopColor="#6D0415" />
        </radialGradient>
        <radialGradient id="wd-rose-inner" cx="40%" cy="38%" r="58%">
          <stop offset="0%" stopColor="#FF8CA0" />
          <stop offset="55%" stopColor="#DA1B3B" />
          <stop offset="100%" stopColor="#8A071E" />
        </radialGradient>
        <radialGradient id="wd-jasmine" cx="40%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="70%" stopColor="#F7F1DF" />
          <stop offset="100%" stopColor="#D9CCA8" />
        </radialGradient>

        {/* ─── Soft Subtle Glow & Drop Shadow Filters ─── */}
        <filter id="wd-gold-glow" x="-18%" y="-18%" width="136%" height="136%">
          <feGaussianBlur stdDeviation="2.6" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>

        <filter id="wd-soft-shadow" x="-15%" y="-15%" width="130%" height="135%">
          <feDropShadow dx="0" dy="3" stdDeviation="2.5" floodColor="#3A0B02" floodOpacity="0.34" />
        </filter>

        {/* ─── Kanchipuram Silk Zari Woven Pattern ─── */}
        <pattern id="wd-zari-border" width="56" height="32" patternUnits="userSpaceOnUse">
          <rect width="56" height="32" fill="#9E2516" />
          <rect y="0" width="56" height="3.5" fill="url(#wd-gold-v)" />
          <rect y="4.5" width="56" height="1.2" fill="#FFEBA3" opacity="0.7" />
          <rect y="26.5" width="56" height="1.2" fill="#FFEBA3" opacity="0.7" />
          <rect y="28.5" width="56" height="3.5" fill="url(#wd-gold-v)" />
          {/* Temple korvai diamond & lotus motif */}
          <path d="M28 6.5 L42 16 L28 25.5 L14 16 Z" fill="none" stroke="#F6C858" strokeWidth="1.5" />
          <path d="M28 10 L36 16 L28 22 L20 16 Z" fill="#C74518" stroke="#FFEBA3" strokeWidth="0.9" />
          <circle cx="28" cy="16" r="2.2" fill="#FFF2B8" />
          <path d="M0 16 L8 11 L8 21 Z M56 16 L48 11 L48 21 Z" fill="#F2B840" opacity="0.78" />
          <circle cx="4" cy="9" r="1.2" fill="#FFE89E" />
          <circle cx="52" cy="9" r="1.2" fill="#FFE89E" />
          <circle cx="4" cy="23" r="1.2" fill="#FFE89E" />
          <circle cx="52" cy="23" r="1.2" fill="#FFE89E" />
        </pattern>

        {/* ─── Reusable Ruffled Flower Symbols (High Detail, Low DOM) ─── */}
        <symbol id="sym-marigold-o" viewBox="-18 -18 36 36">
          <circle cx="0.8" cy="1.6" r="14.5" fill="#4E1602" opacity="0.32" />
          <path d={MARIGOLD_OUTER} fill="url(#wd-mar-o-outer)" stroke="#8F2A04" strokeWidth="0.55" />
          <path d={MARIGOLD_MID} fill="url(#wd-mar-o-mid)" stroke="#B83E05" strokeWidth="0.45" />
          <path d={MARIGOLD_INNER} fill="#FFAE26" stroke="#D15506" strokeWidth="0.4" />
          <path d={MARIGOLD_CORE} fill="#FFE37A" />
          <circle cx="0" cy="0" r="1.5" fill="#C94B05" opacity="0.65" />
        </symbol>

        <symbol id="sym-marigold-y" viewBox="-18 -18 36 36">
          <circle cx="0.8" cy="1.6" r="14.5" fill="#5E2602" opacity="0.28" />
          <path d={MARIGOLD_OUTER} fill="url(#wd-mar-y-outer)" stroke="#B36D04" strokeWidth="0.55" />
          <path d={MARIGOLD_MID} fill="url(#wd-mar-y-mid)" stroke="#D48B08" strokeWidth="0.45" />
          <path d={MARIGOLD_INNER} fill="#FFE875" stroke="#E5A20D" strokeWidth="0.4" />
          <path d={MARIGOLD_CORE} fill="#FFF8C4" />
          <circle cx="0" cy="0" r="1.4" fill="#D48607" opacity="0.6" />
        </symbol>

        <symbol id="sym-rose" viewBox="-18 -18 36 36">
          <circle cx="0.6" cy="1.4" r="12.8" fill="#3A020A" opacity="0.35" />
          <path d={ROSE_OUTER} fill="url(#wd-rose-outer)" stroke="#5A0310" strokeWidth="0.55" />
          <path d={ROSE_MID} fill="url(#wd-rose-inner)" stroke="#8D071D" strokeWidth="0.45" />
          <path d={ROSE_INNER} fill="#FF758F" stroke="#AD0B27" strokeWidth="0.4" />
          <path d="M-2.2 0 C-1.8 -2.6 2.2 -2.4 2 0.4 C1.8 2.4 -1.2 2.2 -1 0.5" fill="none" stroke="#FFF0F3" strokeWidth="0.7" opacity="0.75" />
        </symbol>

        <symbol id="sym-jasmine" viewBox="-12 -12 24 24">
          <circle cx="0.5" cy="1" r="8.2" fill="#4A3210" opacity="0.18" />
          {[0, 60, 120, 180, 240, 300].map((deg) => (
            <ellipse
              key={deg}
              cx="0"
              cy="-4.6"
              rx="2.3"
              ry="4.8"
              transform={`rotate(${deg})`}
              fill="url(#wd-jasmine)"
              stroke="#C9BA94"
              strokeWidth="0.4"
            />
          ))}
          <circle cx="0" cy="0" r="2.1" fill="#F2D06B" />
        </symbol>
      </defs>
    </svg>
  );
}

export default WeddingSvgDefs;
