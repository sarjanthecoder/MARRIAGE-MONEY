import React from 'react';

/**
 * Purnakumbha (Sacred Golden Kalash Pot with Coconut, Mango Leaves & Marigolds)
 * Accents the Royal Maroon Featured Event Highlight Banner from the reference design.
 */
export function KalashBannerArt({ className = '' }) {
  return (
    <svg
      viewBox="0 0 180 160"
      className={`pointer-events-none select-none ${className}`}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Subtle Mandala Backdrop */}
      <g opacity="0.16" stroke="#F4B942" strokeWidth="1">
        <circle cx="46" cy="54" r="32" />
        <circle cx="46" cy="54" r="20" strokeDasharray="4 3" />
        <circle cx="46" cy="54" r="10" />
      </g>

      {/* Mango Leaves Fan */}
      <g>
        <path d="M112 72C94 58 76 58 64 68C79 74 96 78 112 72Z" fill="#2E7D32" stroke="#1B5E20" strokeWidth="1" />
        <path d="M112 72C130 58 148 58 160 68C145 74 128 78 112 72Z" fill="#2E7D32" stroke="#1B5E20" strokeWidth="1" />
        <path d="M112 68C96 48 86 38 78 40C84 56 96 66 112 68Z" fill="#388E3C" />
        <path d="M112 68C128 48 138 38 146 40C140 56 128 66 112 68Z" fill="#388E3C" />
      </g>

      {/* Sacred Coconut with Tilak */}
      <ellipse cx="112" cy="52" rx="18" ry="24" fill="url(#coconutGrad)" stroke="#5D3A1A" strokeWidth="1.2" />
      <path d="M112 24C115 30 115 34 112 37C109 34 109 30 112 24Z" fill="#7B4B22" />
      {/* Kumkum & Sandalwood Tilak */}
      <circle cx="112" cy="50" r="3.2" fill="#B91C1C" />
      <path d="M107 44H117" stroke="#FFF0C7" strokeWidth="1.6" strokeLinecap="round" />

      {/* Ornate Golden Brass Kalash Pot */}
      <path
        d="M84 74H140C136 82 146 92 146 110C146 130 132 142 112 142C92 142 78 130 78 110C78 92 88 82 84 74Z"
        fill="url(#kalashGold)"
        stroke="#FFF0C7"
        strokeWidth="1.2"
      />
      {/* Pot Rim & Embossed Band */}
      <rect x="81" y="70" width="62" height="7" rx="3.5" fill="#F4B942" stroke="#FFF0C7" strokeWidth="0.8" />
      <path d="M80 106C98 112 126 112 144 106" stroke="#800020" strokeWidth="2" strokeOpacity="0.35" />
      <path d="M82 114C100 120 124 120 142 114" stroke="#FFF0C7" strokeWidth="1.4" strokeDasharray="4 4" />

      {/* Marigold & Jasmine Flowers at Base */}
      <circle cx="76" cy="138" r="10" fill="#F97316" />
      <circle cx="76" cy="138" r="5" fill="#FDE047" />
      <circle cx="94" cy="144" r="9" fill="#EF4444" />
      <circle cx="94" cy="144" r="4" fill="#FDE047" />
      <circle cx="146" cy="136" r="10" fill="#FFF9EF" stroke="#E8DED1" />
      <circle cx="146" cy="136" r="4.5" fill="#F4B942" />
      <circle cx="129" cy="145" r="8.5" fill="#F59E0B" />
      <circle cx="129" cy="145" r="4" fill="#FEF08A" />

      <defs>
        <radialGradient id="kalashGold" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(104 96) rotate(45) scale(52)">
          <stop stopColor="#FFF6D6" />
          <stop offset="0.45" stopColor="#F4B942" />
          <stop offset="1" stopColor="#A66D12" />
        </radialGradient>
        <linearGradient id="coconutGrad" x1="94" y1="32" x2="130" y2="72" gradientUnits="userSpaceOnUse">
          <stop stopColor="#C07B3E" />
          <stop offset="0.5" stopColor="#8E5020" />
          <stop offset="1" stopColor="#5C3110" />
        </linearGradient>
      </defs>
    </svg>
  );
}
