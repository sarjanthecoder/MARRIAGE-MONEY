import React from 'react';

/**
 * Standing Traditional Brass Kuthuvilakku Oil Lamp with Lotus Line-Art
 * Preserves the exact royal cultural footer of the MandapamPro sidebar reference image.
 */
export function KuthuvilakkuArt({ collapsed = false }) {
  if (collapsed) {
    return (
      <div className="flex justify-center py-3 opacity-90" aria-hidden="true">
        <svg viewBox="0 0 48 64" className="w-9 h-12" fill="none">
          <ellipse cx="24" cy="14" rx="5" ry="9" fill="#FFF0C7" fillOpacity="0.35" />
          <path d="M24 6C26 11 27.5 14 24 18C20.5 14 22 11 24 6Z" fill="#F4B942" />
          <path d="M13 24H35L30 31H18L13 24Z" fill="#D4A437" stroke="#FFF0C7" strokeWidth="1" />
          <rect x="22" y="31" width="4" height="19" rx="1.5" fill="#D4A437" />
          <path d="M14 54C16 50 32 50 34 54H14Z" fill="#F4B942" />
        </svg>
      </div>
    );
  }

  return (
    <div className="relative w-full pt-2 pb-1 px-2 pointer-events-none select-none overflow-hidden" aria-hidden="true">
      <svg viewBox="0 0 240 120" className="w-full h-24" fill="none" xmlns="http://www.w3.org/2000/svg">
        {/* Soft warm lamp glow */}
        <circle cx="120" cy="30" r="26" fill="url(#lampHalo)" />

        {/* Left Lotus Line-Art */}
        <g stroke="#D4A437" strokeWidth="1.2" strokeOpacity="0.65">
          <path d="M46 105C46 86 35 72 46 60C57 72 46 86 46 105Z" />
          <path d="M46 105C32 95 20 82 26 68C36 74 42 88 46 105Z" />
          <path d="M46 105C60 95 72 82 66 68C56 74 50 88 46 105Z" />
          <path d="M46 105C26 103 12 95 12 83C26 84 36 93 46 105Z" />
          <path d="M46 105C66 103 80 95 80 83C66 84 56 93 46 105Z" />
          <path d="M18 109H74" strokeOpacity="0.4" />
        </g>

        {/* Right Lotus Line-Art */}
        <g stroke="#D4A437" strokeWidth="1.2" strokeOpacity="0.65">
          <path d="M194 105C194 86 183 72 194 60C205 72 194 86 194 105Z" />
          <path d="M194 105C180 95 168 82 174 68C184 74 190 88 194 105Z" />
          <path d="M194 105C208 95 220 82 214 68C204 74 198 88 194 105Z" />
          <path d="M194 105C174 103 160 95 160 83C174 84 184 93 194 105Z" />
          <path d="M194 105C214 103 228 95 228 83C214 84 204 93 194 105Z" />
          <path d="M166 109H222" strokeOpacity="0.4" />
        </g>

        {/* Center Brass Kuthuvilakku */}
        <g>
          {/* Main flame */}
          <path d="M120 8C124 17 127 24 120 31C113 24 116 17 120 8Z" fill="#FFF0C7" />
          <path d="M120 14C122.5 19.5 124 24 120 28.5C116 24 117.5 19.5 120 14Z" fill="#F4B942" />
          {/* Side wick flames */}
          <path d="M100 32C102 35 103 38 100 40C97 38 98 35 100 32Z" fill="#FFF0C7" />
          <path d="M140 32C142 35 143 38 140 40C137 38 138 35 140 32Z" fill="#FFF0C7" />
          {/* Finial top */}
          <path d="M120 31L124 41H116L120 31Z" fill="#F4B942" />
          {/* Oil Bowl */}
          <path
            d="M96 42H144C140 50 132 53 120 53C108 53 100 50 96 42Z"
            fill="url(#brassGrad)"
            stroke="#FFF0C7"
            strokeWidth="0.9"
          />
          {/* Decorative stem */}
          <rect x="116.5" y="53" width="7" height="44" rx="2" fill="url(#brassGrad)" />
          <ellipse cx="120" cy="64" rx="7" ry="2.5" fill="#F4B942" />
          <ellipse cx="120" cy="78" rx="6" ry="2.2" fill="#D4A437" />
          {/* Pedestal Base */}
          <path d="M102 103C106 95 134 95 138 103H102Z" fill="url(#brassGrad)" />
          <rect x="97" y="103" width="46" height="4.5" rx="2" fill="#F4B942" />
          <rect x="92" y="108" width="56" height="3.5" rx="1.5" fill="#D4A437" />
        </g>

        <defs>
          <radialGradient id="lampHalo" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(120 26) rotate(90) scale(26)">
            <stop stopColor="#FFF0C7" stopOpacity="0.6" />
            <stop offset="0.6" stopColor="#F4B942" stopOpacity="0.18" />
            <stop offset="1" stopColor="#F4B942" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="brassGrad" x1="96" y1="42" x2="144" y2="108" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FFF0C7" />
            <stop offset="0.45" stopColor="#F4B942" />
            <stop offset="1" stopColor="#B88322" />
          </linearGradient>
        </defs>
      </svg>
    </div>
  );
}
