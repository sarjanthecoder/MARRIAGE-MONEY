import React from 'react';

/**
 * Delicate Golden-Ochre Traditional Indian Mandapam Skyline Illustration
 * Placed cleanly on the right of the Welcome Header, matching the reference image.
 */
export function MandapamSkylineArt({ className = '' }) {
  return (
    <svg
      viewBox="0 0 380 108"
      className={`pointer-events-none select-none ${className}`}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Subtle Mandala Sunburst top right */}
      <g opacity="0.28" stroke="#D4A437" strokeWidth="1">
        <circle cx="332" cy="30" r="24" />
        <circle cx="332" cy="30" r="16" strokeDasharray="3 3" />
        <circle cx="332" cy="30" r="8" />
        {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
          <line
            key={deg}
            x1="332"
            y1="30"
            x2={332 + Math.cos((deg * Math.PI) / 180) * 32}
            y2={30 + Math.sin((deg * Math.PI) / 180) * 32}
          />
        ))}
      </g>

      {/* Left Palm Tree Silhouette */}
      <g stroke="#D4A437" strokeWidth="1.5" strokeLinecap="round" opacity="0.55">
        <path d="M52 100C54 84 55 68 58 52" />
        <path d="M58 52C48 47 38 49 30 55" />
        <path d="M58 52C50 42 42 38 34 39" />
        <path d="M58 52C66 44 76 45 83 51" />
        <path d="M58 52C64 41 72 37 79 38" />
      </g>

      {/* Main Traditional Mandapam Architecture */}
      <g stroke="#C89328" strokeWidth="1.5" fill="#FFF0C7" fillOpacity="0.45">
        {/* Gopuram Central Tier */}
        <path d="M180 14L185 24H175L180 14Z" fill="#D4A437" />
        <rect x="148" y="24" width="64" height="10" rx="2" />
        <rect x="136" y="34" width="88" height="10" rx="2" />
        {/* Side Domes */}
        <path d="M104 44C108 32 124 32 128 44H104Z" />
        <path d="M232 44C236 32 252 32 256 44H232Z" />
        {/* Main Facade Roof */}
        <rect x="92" y="44" width="176" height="8" rx="1.5" fill="#F4B942" fillOpacity="0.55" />
        {/* Pillared Veranda & Center Grand Arch */}
        <rect x="98" y="52" width="164" height="46" fill="#FFF9EF" fillOpacity="0.7" />
        <path d="M156 98V68C156 59 166 55 180 55C194 55 204 59 204 68V98" fill="#F4B942" fillOpacity="0.25" />
        {/* Pillars */}
        {[110, 128, 144, 216, 232, 248].map((x) => (
          <line key={x} x1={x} y1="52" x2={x} y2="98" stroke="#C89328" strokeWidth="2.2" />
        ))}
        {/* Base Platform */}
        <rect x="82" y="98" width="196" height="5" rx="1.5" fill="#D4A437" fillOpacity="0.6" />
      </g>

      {/* Right Palm Tree */}
      <g stroke="#D4A437" strokeWidth="1.4" strokeLinecap="round" opacity="0.5">
        <path d="M298 100C296 86 294 72 292 58" />
        <path d="M292 58C282 53 274 55 268 60" />
        <path d="M292 58C302 52 312 53 318 59" />
        <path d="M292 58C299 48 308 46 314 48" />
      </g>
    </svg>
  );
}
