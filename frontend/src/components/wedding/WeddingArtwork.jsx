import React, { useMemo } from 'react';

function seededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 1. Sculpted 3D South Indian Golden Temple Mandapam Pillar
 * Layered capital (padma lotus collar), fluted carved shaft, and stepped plinth base.
 */
export function MandapamPillar({ className = '' }) {
  return (
    <div className={`flex flex-col pointer-events-none select-none ${className}`} aria-hidden="true">
      {/* Ornate Temple Capital */}
      <svg viewBox="0 0 96 128" className="w-full shrink-0 block">
        {/* Top abacus */}
        <rect x="4" y="0" width="88" height="12" rx="3" fill="url(#wd-gold-cyl)" stroke="#5C3206" strokeWidth="0.9" />
        <rect x="10" y="12" width="76" height="8" rx="2" fill="url(#wd-gold-cyl)" stroke="#5C3206" strokeWidth="0.8" />
        {/* Sculpted Lotus Padma Capital */}
        <path d="M12 20 H84 L74 48 H22 Z" fill="url(#wd-gold-cyl)" stroke="#5C3206" strokeWidth="0.9" />
        {[18, 30, 42, 54, 66].map((x) => (
          <path
            key={x}
            d={`M${x} 21 Q${x + 6} 44 ${x + 12} 21`}
            fill="none"
            stroke="#FFF4C2"
            strokeWidth="1.2"
            opacity="0.6"
          />
        ))}
        {/* Carved torus cushion */}
        <ellipse cx="48" cy="54" rx="36" ry="10" fill="url(#wd-gold-cyl)" stroke="#5C3206" strokeWidth="0.9" />
        <ellipse cx="48" cy="52" rx="31" ry="4" fill="#FFF4C2" opacity="0.35" />
        {/* Pearl mala collar */}
        <rect x="16" y="62" width="64" height="10" rx="4" fill="url(#wd-gold-cyl)" stroke="#5C3206" strokeWidth="0.8" />
        {[22, 30, 38, 46, 54, 62, 70].map((cx) => (
          <circle key={cx} cx={cx} cy="67" r="2.7" fill="url(#wd-gold-sphere)" stroke="#6D3D07" strokeWidth="0.5" />
        ))}
        {/* Neck rings */}
        <path d="M22 72 H74 L68 92 H28 Z" fill="url(#wd-gold-cyl)" stroke="#5C3206" strokeWidth="0.8" />
        <rect x="18" y="92" width="60" height="8" rx="3" fill="url(#wd-gold-cyl)" stroke="#5C3206" strokeWidth="0.8" />
        <rect x="24" y="100" width="48" height="28" fill="url(#wd-gold-cyl)" />
        {/* Engraved neck arches */}
        <path d="M28 126 V108 Q38 102 48 108 Q58 102 68 108 V126" fill="none" stroke="#6E3D07" strokeWidth="1.4" opacity="0.65" />
        <path d="M31 126 V111 Q39 106 48 111 Q57 106 65 111 V126" fill="none" stroke="#FFF4C2" strokeWidth="0.9" opacity="0.55" />
      </svg>

      {/* Fluted & Carved Vertical Shaft (scales seamlessly to viewport height) */}
      <svg viewBox="0 0 96 420" preserveAspectRatio="none" className="w-full flex-1 block">
        <rect x="20" y="0" width="56" height="420" fill="url(#wd-gold-cyl)" />
        {/* Vertical architectural flutes */}
        {[27, 35, 43, 51, 59, 67].map((x) => (
          <g key={x}>
            <line x1={x} y1="0" x2={x} y2="420" stroke="#5C3206" strokeWidth="1.1" opacity="0.42" />
            <line x1={x + 2} y1="0" x2={x + 2} y2="420" stroke="#FFF6C9" strokeWidth="0.9" opacity="0.38" />
          </g>
        ))}
        {/* Carved ornamental bands along shaft */}
        {[64, 174, 286, 376].map((y) => (
          <g key={y}>
            <rect x="15" y={y} width="66" height="9" rx="3" fill="url(#wd-gold-cyl)" stroke="#5C3206" strokeWidth="0.8" />
            <rect x="17" y={y + 2} width="62" height="2" fill="#FFF5C4" opacity="0.45" />
            <rect x="18" y={y + 9} width="60" height="24" fill="url(#wd-gold-cyl)" stroke="#6B3A07" strokeWidth="0.7" />
            <path
              d={`M22 ${y + 21} L35 ${y + 13} L48 ${y + 21} L61 ${y + 13} L74 ${y + 21} L61 ${y + 29} L48 ${y + 21} L35 ${y + 29} Z`}
              fill="none"
              stroke="#5A3005"
              strokeWidth="1.2"
              opacity="0.55"
            />
            <circle cx="35" cy={y + 21} r="2.2" fill="#FFF4C2" opacity="0.75" />
            <circle cx="61" cy={y + 21} r="2.2" fill="#FFF4C2" opacity="0.75" />
            <rect x="15" y={y + 33} width="66" height="7" rx="2.5" fill="url(#wd-gold-cyl)" stroke="#5C3206" strokeWidth="0.8" />
          </g>
        ))}
      </svg>

      {/* Stepped Temple Plinth Pedestal Base */}
      <svg viewBox="0 0 96 116" className="w-full shrink-0 block">
        <rect x="14" y="0" width="68" height="10" rx="3" fill="url(#wd-gold-cyl)" stroke="#5C3206" strokeWidth="0.9" />
        <path d="M18 10 H78 L84 32 H12 Z" fill="url(#wd-gold-cyl)" stroke="#5C3206" strokeWidth="0.9" />
        {[20, 32, 44, 56, 68].map((x) => (
          <path key={x} d={`M${x} 31 Q${x + 6} 14 ${x + 12} 31`} fill="none" stroke="#FFF4C2" strokeWidth="1.1" opacity="0.5" />
        ))}
        {/* Carved pedestal panel */}
        <rect x="10" y="32" width="76" height="44" fill="url(#wd-gold-cyl)" stroke="#5C3206" strokeWidth="1" />
        <rect x="18" y="40" width="60" height="28" rx="3" fill="none" stroke="#5A3005" strokeWidth="1.5" opacity="0.65" />
        <path d="M24 54 Q48 39 72 54 Q48 69 24 54 Z" fill="none" stroke="#FFF3BC" strokeWidth="1.2" opacity="0.55" />
        <circle cx="48" cy="54" r="5" fill="url(#wd-gold-sphere)" stroke="#5C3206" strokeWidth="0.8" />
        {/* Wide floor steps */}
        <rect x="5" y="76" width="86" height="16" rx="3" fill="url(#wd-gold-cyl)" stroke="#5C3206" strokeWidth="1" />
        <rect x="1" y="92" width="94" height="22" rx="3" fill="url(#wd-gold-cyl)" stroke="#4A2503" strokeWidth="1.1" />
        <line x1="6" y1="96" x2="90" y2="96" stroke="#FFF5C4" strokeWidth="1.2" opacity="0.45" />
      </svg>
    </div>
  );
}

/**
 * 2. Grand Continuous South Indian Cusped Wedding Entrance Arch
 * Frames the entire left branding panel seamlessly (matching reference silhouette).
 */
export function WeddingArch({ className = '' }) {
  return (
    <svg viewBox="0 0 560 760" preserveAspectRatio="none" className={`pointer-events-none ${className}`} aria-hidden="true">
      {/* Subtle warm luminous backdrop inside arch */}
      <path
        d="M22 760 V260 C22 204 54 176 96 154 C132 136 146 112 162 84 C178 58 224 44 280 28 C336 44 382 58 398 84 C414 112 428 136 464 154 C506 176 538 204 538 260 V760 Z"
        fill="rgba(128, 8, 26, 0.24)"
      />
      {/* Outer sculpted metallic gold arch with gentle halo */}
      <g filter="url(#wd-gold-glow)">
        <path
          d="M20 755 V258 C20 202 52 174 96 152 C132 134 146 110 162 82 C178 55 224 42 280 26 C336 42 382 55 398 82 C414 110 428 134 464 152 C508 174 540 202 540 258 V755"
          fill="none"
          stroke="url(#wd-gold-v)"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      </g>
      {/* Inner delicate specular gold arch line */}
      <path
        d="M32 755 V262 C32 212 62 186 102 166 C138 148 154 124 170 96 C184 72 226 58 280 43 C334 58 376 72 390 96 C406 124 422 148 458 166 C498 186 528 212 528 262 V755"
        fill="none"
        stroke="#FFF2B8"
        strokeWidth="1.2"
        opacity="0.65"
      />
      {/* Left & Right Spandrel Floral Scroll Engravings */}
      <g fill="none" stroke="#F4B942" strokeWidth="1.2" opacity="0.45">
        <path d="M40 168 C58 152 78 144 96 132 M54 144 C64 132 76 124 88 118" />
        <circle cx="62" cy="140" r="3.5" fill="#F4B942" opacity="0.5" />
        <path d="M520 168 C502 152 482 144 464 132 M506 144 C496 132 484 124 472 118" />
        <circle cx="498" cy="140" r="3.5" fill="#F4B942" opacity="0.5" />
      </g>
      {/* Delicate corner scroll finials along lower arch */}
      <g fill="none" stroke="#E8B64A" strokeWidth="1.2" opacity="0.4">
        <path d="M20 560 C34 552 38 538 32 524 M540 560 C526 552 522 538 528 524" />
        <circle cx="26" cy="542" r="2.2" fill="#FFE89E" />
        <circle cx="534" cy="542" r="2.2" fill="#FFE89E" />
      </g>
    </svg>
  );
}

/**
 * 3. Sculpted 3D Golden Temple Mandapam Gopuram Crest (sits at crown of left arch)
 */
export function MandapamGopuramEmblem({ className = '' }) {
  return (
    <svg viewBox="0 0 180 86" className={className} aria-hidden="true">
      <g filter="url(#wd-soft-shadow)">
        {/* Kalasam Finial Spire */}
        <path d="M90 3 C93 7 93 11 90 14 C87 11 87 7 90 3 Z" fill="url(#wd-gold-v)" stroke="#6B3A07" strokeWidth="0.6" />
        <ellipse cx="90" cy="15" rx="4.5" ry="2.2" fill="#FFF4C2" />
        {/* Upper Dome / Shikara */}
        <path d="M64 31 C68 18 79 14 90 14 C101 14 112 18 116 31 Z" fill="url(#wd-gold-cyl)" stroke="#6B3A07" strokeWidth="0.8" />
        <path d="M74 30 C77 20 83 16 90 16 C97 16 103 20 106 30" fill="none" stroke="#FFF4C2" strokeWidth="1" opacity="0.65" />
        {/* Roof Cornice Tiers */}
        <path d="M46 38 L58 30 H122 L134 38 Z" fill="url(#wd-gold-cyl)" stroke="#5C3206" strokeWidth="0.8" />
        <rect x="42" y="38" width="96" height="5" rx="1.5" fill="url(#wd-gold-v)" stroke="#5C3206" strokeWidth="0.7" />
        {/* Carved Mandapam Pillars & Dark Crimson Sanctuary Arch */}
        <rect x="52" y="43" width="76" height="27" fill="#4E0411" />
        {[54, 68, 86, 104, 118].map((x) => (
          <g key={x}>
            <rect x={x} y="43" width="7.5" height="27" fill="url(#wd-gold-cyl)" stroke="#5C3206" strokeWidth="0.6" />
            <rect x={x - 1} y="43" width="9.5" height="3" fill="#FFF4C2" opacity="0.7" />
          </g>
        ))}
        {/* Sanctuary golden arches between pillars */}
        <path d="M61.5 52 Q64.7 46 68 52 M75.5 52 Q80.7 45 86 52 M93.5 52 Q98.7 45 104 52 M111.5 52 Q114.7 46 118 52" fill="none" stroke="#FFE9A3" strokeWidth="1.1" />
        {/* Wide Stepped Base */}
        <rect x="34" y="70" width="112" height="5.5" rx="1.5" fill="url(#wd-gold-cyl)" stroke="#5C3206" strokeWidth="0.7" />
        <rect x="24" y="75.5" width="132" height="6.5" rx="2" fill="url(#wd-gold-v)" stroke="#4F2804" strokeWidth="0.8" />
      </g>
    </svg>
  );
}

/**
 * 4. Lush Ceremonial Marigold & Mango-Leaf Toran (Top Garland)
 * Uses multi-petal ruffled <use href="#sym-marigold-*" /> symbols & layered green mango leaves.
 * variant="left" (3 rich swags) | variant="right" (sweeping outer swags leaving center clear for Kalasam!)
 */
export function MarigoldToran({ variant = 'left', seed = 17, preserveAspectRatio = 'xMidYMin meet', className = '' }) {
  const layout = useMemo(() => {
    const r = seededRng(seed);
    const leaves = [];
    const flowers = [];
    const W = 760;

    // Top dense valance row + mango leaf fringe
    for (let x = 8; x <= W; x += 22) {
      const skipCenter = variant === 'right' && x > 334 && x < 426;
      if (skipCenter) continue;
      leaves.push({ x: x + 4, y: 12, rot: 72 + (r() - 0.5) * 44, s: 0.92 + r() * 0.18 });
      flowers.push({ x, y: 11 + (r() - 0.5) * 3, s: 0.92 + r() * 0.16, sym: r() > 0.45 ? 'sym-marigold-o' : 'sym-marigold-y' });
    }

    // Scalloped hanging drapes
    const swags =
      variant === 'right'
        ? [
            { x0: -12, x1: 318, drop: 54, count: 14 },
            { x0: 442, x1: 772, drop: 54, count: 14 },
          ]
        : [
            { x0: -8, x1: 230, drop: 50, count: 11 },
            { x0: 230, x1: 530, drop: 24, count: 12 },
            { x0: 530, x1: 768, drop: 50, count: 11 },
          ];

    swags.forEach(({ x0, x1, drop, count }) => {
      for (let i = 0; i < count; i += 1) {
        const t = i / (count - 1);
        const x = x0 + (x1 - x0) * t;
        const y = 26 + drop * Math.sin(Math.PI * t);
        const slope = (Math.PI * drop * Math.cos(Math.PI * t)) / (x1 - x0);
        const deg = (Math.atan(slope) * 180) / Math.PI;
        leaves.push({ x, y: y + 10, rot: deg + 90 + (i % 2 ? 22 : -22), s: 1.05 + r() * 0.18 });
        // Layered upper & lower marigold ruffle for plush thickness
        const isRose = i === Math.floor(count / 2) || (count >= 11 && (i === 2 || i === count - 3));
        flowers.push({
          x: x + (r() - 0.5) * 3,
          y: y - 4,
          s: 0.95 + r() * 0.18,
          sym: isRose ? 'sym-rose' : i % 2 === 0 ? 'sym-marigold-o' : 'sym-marigold-y',
        });
        flowers.push({
          x: x + (r() - 0.5) * 4,
          y: y + 11,
          s: 0.78 + r() * 0.14,
          sym: i % 3 === 1 ? 'sym-marigold-y' : 'sym-marigold-o',
        });
      }
    });

    // Small center pendant roses/jasmine on left valance
    if (variant === 'left') {
      [230, 530].forEach((px) => {
        flowers.push({ x: px, y: 42, s: 0.82, sym: 'sym-rose' });
        flowers.push({ x: px, y: 58, s: 0.68, sym: 'sym-jasmine' });
      });
    }

    return { leaves, flowers };
  }, [variant, seed]);

  return (
    <svg viewBox="0 0 760 128" preserveAspectRatio={preserveAspectRatio} className={`pointer-events-none ${className}`} aria-hidden="true">
      {/* Pointed green mango leaves behind flowers */}
      {layout.leaves.map((l, idx) => (
        <path
          key={`lf-${idx}`}
          transform={`translate(${l.x.toFixed(1)} ${l.y.toFixed(1)}) rotate(${l.rot.toFixed(0)}) scale(${l.s.toFixed(2)})`}
          d="M0 0 C8 -8 24 -7 34 0 C24 7 8 8 0 0 Z"
          fill="url(#wd-mango-leaf)"
          stroke="#124208"
          strokeWidth="0.6"
        />
      ))}
      {/* Plush ruffled marigold & rose blooms */}
      {layout.flowers.map((f, idx) => (
        <use
          key={`fl-${idx}`}
          href={`#${f.sym}`}
          x={(f.x - 16 * f.s).toFixed(1)}
          y={(f.y - 16 * f.s).toFixed(1)}
          width={(32 * f.s).toFixed(1)}
          height={(32 * f.s).toFixed(1)}
        />
      ))}
    </svg>
  );
}

/**
 * 5. Hanging Jasmine & Marigold Strand + Sculpted 3D Brass Temple Bell
 */
export function TempleBell({ x = 20, y = 0 }) {
  return (
    <g transform={`translate(${x} ${y})`} filter="url(#wd-soft-shadow)">
      {/* Suspension ring */}
      <circle cx="0" cy="3" r="3" fill="none" stroke="url(#wd-gold-v)" strokeWidth="1.6" />
      <rect x="-2.5" y="5" width="5" height="4" rx="1" fill="url(#wd-gold-cyl)" />
      {/* Bell dome */}
      <path
        d="M0 9 C7 9 10 17 11 26 C12 31 14 34 15 36 H-15 C-14 34 -12 31 -11 26 C-10 17 -7 9 0 9 Z"
        fill="url(#wd-gold-cyl)"
        stroke="#6B3A07"
        strokeWidth="0.8"
      />
      {/* Embossed decorative rings */}
      <line x1="-9.5" y1="22" x2="9.5" y2="22" stroke="#FFF4C2" strokeWidth="1" opacity="0.6" />
      <line x1="-11.5" y1="30" x2="11.5" y2="30" stroke="#6B3A07" strokeWidth="0.9" opacity="0.55" />
      <ellipse cx="0" cy="36" rx="15" ry="3" fill="url(#wd-gold-v)" stroke="#5C3206" strokeWidth="0.7" />
      {/* Clapper */}
      <circle cx="0" cy="40.5" r="3.2" fill="url(#wd-gold-sphere)" stroke="#5C3206" strokeWidth="0.6" />
    </g>
  );
}

export function JasmineStrand({ length = 140, seed = 5, withBell = false, jasmineHeavy = false, className = '' }) {
  const beads = useMemo(() => {
    const r = seededRng(seed);
    const items = [];
    if (jasmineHeavy) {
      const step = 11.5;
      const count = Math.max(4, Math.floor(length / step));
      for (let i = 0; i < count; i += 1) {
        const y = 8 + i * step;
        if (i === count - 1) {
          items.push({ x: 24, y: y + 4, sym: 'sym-marigold-o', size: 22 });
          items.push({ x: 24, y: y + 17, sym: 'sym-marigold-y', size: 17 });
        } else if (i === count - 2) {
          items.push({ x: 24, y: y + 1, sym: 'sym-rose', size: 18 });
        } else if (i % 6 === 5) {
          items.push({ x: 24, y, sym: 'sym-marigold-y', size: 17 });
        } else {
          // Lush double-braided white jasmine cluster
          items.push({ x: 18.5 + (r() - 0.5) * 2.2, y: y - 1, sym: 'sym-jasmine', size: 16 });
          items.push({ x: 29.5 + (r() - 0.5) * 2.2, y: y + 2, sym: 'sym-jasmine', size: 16 });
          items.push({ x: 24 + (r() - 0.5) * 1.5, y: y + 4, sym: 'sym-jasmine', size: 14.5 });
        }
      }
      return items;
    }

    const count = Math.max(3, Math.floor(length / 14));
    for (let i = 0; i < count; i += 1) {
      const y = 8 + i * 14;
      const sym = i % 3 === 0 ? 'sym-marigold-o' : i % 3 === 1 ? 'sym-marigold-y' : 'sym-jasmine';
      const size = sym === 'sym-jasmine' ? 15 : 19;
      items.push({ x: 24 + (r() - 0.5) * 1.6, y, sym, size });
    }
    return items;
  }, [length, seed, jasmineHeavy]);

  const totalH = length + (withBell ? 54 : jasmineHeavy ? 32 : 18);
  return (
    <svg viewBox={`0 0 48 ${totalH}`} className={`pointer-events-none ${className}`} aria-hidden="true">
      {/* Golden beaded chain */}
      <line x1="24" y1="0" x2="24" y2={length + 6} stroke="#D99B29" strokeWidth="1.5" strokeDasharray="3 2" />
      {beads.map((b, i) => (
        <use
          key={i}
          href={`#${b.sym}`}
          x={(b.x - b.size / 2).toFixed(1)}
          y={(b.y - b.size / 2).toFixed(1)}
          width={b.size}
          height={b.size}
        />
      ))}
      {withBell && <TempleBell x={24} y={length + 2} />}
    </svg>
  );
}

/**
 * 6. Traditional South Indian Brass Kuthuvilakku Lamp with Animated Teardrop Flames
 */
export function AnimatedFlame({ x, y, scale = 1, delay = '0s' }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <g className="lamp-flame" style={{ animationDelay: delay }}>
        <path d="M0 -30 C10 -15 11 -2 0 10 C-11 -2 -10 -15 0 -30 Z" fill="url(#wd-flame)" />
        <path d="M0 -18 C5 -9 5 -1 0 6 C-5 -1 -5 -9 0 -18 Z" fill="#FFFDF0" opacity="0.92" />
      </g>
    </g>
  );
}

export function BrassLamp({ className = '' }) {
  return (
    <svg viewBox="0 0 180 320" className={`pointer-events-none ${className}`} aria-hidden="true">
      {/* Warm luminous radial glow halo */}
      <circle cx="90" cy="72" r="88" fill="url(#wd-lamp-aura)" className="lamp-halo" />
      {/* Warm golden floor reflection pool beneath pedestal */}
      <ellipse cx="90" cy="304" rx="68" ry="13" fill="url(#wd-lamp-aura)" opacity="0.72" />
      {/* 3 Teardrop Flames (center tall + left & right side wicks) */}
      <AnimatedFlame x={90} y={40} scale={1.18} delay="0s" />
      <AnimatedFlame x={42} y={88} scale={0.92} delay="0.45s" />
      <AnimatedFlame x={138} y={88} scale={0.92} delay="0.9s" />

      <g transform="translate(10 0)" filter="url(#wd-soft-shadow)">
        {/* Top Kalasam Finial */}
        <path d="M80 42 C87 50 87 62 80 68 C73 62 73 50 80 42 Z" fill="url(#wd-gold-cyl)" stroke="#5E3306" strokeWidth="0.8" />
        <rect x="76.5" y="68" width="7" height="32" fill="url(#wd-gold-cyl)" stroke="#5E3306" strokeWidth="0.7" />
        {/* Side Wick Spouts */}
        <path d="M18 98 Q32 90 48 98 L44 109 H24 Z" fill="url(#wd-gold-v)" stroke="#5E3306" strokeWidth="0.8" />
        <path d="M112 98 Q128 90 142 98 L136 109 H116 Z" fill="url(#wd-gold-v)" stroke="#5E3306" strokeWidth="0.8" />
        {/* Wide Oil Bowl (Agal) */}
        <ellipse cx="80" cy="112" rx="58" ry="11" fill="url(#wd-gold-cyl)" stroke="#5E3306" strokeWidth="1" />
        <ellipse cx="80" cy="109" rx="48" ry="5.5" fill="#FFF2B8" opacity="0.58" />
        <path d="M30 116 Q80 134 130 116 L112 128 Q80 138 48 128 Z" fill="url(#wd-gold-v)" stroke="#5E3306" strokeWidth="0.8" />
        {/* Turned Baluster Stem */}
        <path d="M72 132 H88 L91 174 H69 Z" fill="url(#wd-gold-cyl)" stroke="#5E3306" strokeWidth="0.8" />
        {[142, 174, 206, 236].map((y, i) => (
          <ellipse key={y} cx="80" cy={y} rx={i === 3 ? 18 : 13} ry="5.5" fill="url(#wd-gold-cyl)" stroke="#5E3306" strokeWidth="0.7" />
        ))}
        <path d="M71 206 H89 L96 254 H64 Z" fill="url(#wd-gold-cyl)" stroke="#5E3306" strokeWidth="0.8" />
        {/* Sculpted Multi-Tier Base */}
        <ellipse cx="80" cy="264" rx="34" ry="10" fill="url(#wd-gold-cyl)" stroke="#5E3306" strokeWidth="0.9" />
        <path d="M46 264 C44 282 54 292 80 292 C106 292 116 282 114 264 Z" fill="url(#wd-gold-v)" stroke="#5E3306" strokeWidth="0.9" />
        <ellipse cx="80" cy="294" rx="46" ry="9.5" fill="url(#wd-gold-cyl)" stroke="#4A2503" strokeWidth="1" />
        <ellipse cx="80" cy="292" rx="38" ry="4" fill="#FFF4C2" opacity="0.45" />
      </g>
    </svg>
  );
}

/**
 * 7. Organic Broad-Bladed South Indian Banana Leaf Cluster (Vazhai Ilai)
 * Sweeping broad curved banana leaves with bright midribs and fine parallel lateral veins.
 */
export function BananaLeafCluster({ flip = false, className = '' }) {
  const blades = [
    {
      // Far-left arching banana leaf drooping outward softly
      d: 'M162 326 C128 286 68 232 10 198 C22 150 68 144 120 184 C150 208 164 254 168 318 Z',
      rib: 'M164 322 C122 252 72 204 16 186',
      veins: [
        'M134 274 L102 258',
        'M114 248 L78 232',
        'M92 224 L56 208',
        'M68 206 L38 192',
        'M126 266 L136 226',
        'M100 236 L108 194',
        'M74 214 L78 176',
      ],
      grad: 'wd-banana-deep',
    },
    {
      // Tall upper-left graceful curving banana blade
      d: 'M166 322 C132 248 92 156 54 68 C88 46 138 78 162 156 C178 208 178 268 174 320 Z',
      rib: 'M169 320 C138 228 106 146 66 72',
      veins: [
        'M154 274 L122 246',
        'M140 232 L106 202',
        'M124 188 L88 158',
        'M106 146 L74 118',
        'M148 258 L166 218',
        'M132 212 L152 170',
        'M114 166 L134 124',
        'M94 124 L112 90',
      ],
      grad: 'wd-banana-bright',
    },
    {
      // Tall right arching crown blade
      d: 'M172 322 C164 236 176 132 218 42 C256 64 268 134 242 206 C224 256 196 296 180 324 Z',
      rib: 'M176 320 C184 222 198 132 228 54',
      veins: [
        'M184 268 L220 242',
        'M192 222 L234 192',
        'M202 174 L244 144',
        'M212 128 L248 100',
        'M186 250 L170 212',
        'M196 200 L182 158',
        'M206 150 L196 112',
      ],
      grad: 'wd-banana-bright',
    },
    {
      // Lower-right broad outward leaf
      d: 'M178 328 C210 272 252 216 308 178 C312 228 282 280 232 308 C212 318 194 326 178 328 Z',
      rib: 'M180 324 C222 278 264 232 304 194',
      veins: [
        'M214 294 L250 286',
        'M242 264 L278 254',
        'M268 236 L296 226',
        'M224 282 L226 244',
        'M254 250 L258 214',
      ],
      grad: 'wd-banana-deep',
    },
  ];

  return (
    <svg
      viewBox="0 0 320 340"
      className={`pointer-events-none ${className}`}
      style={flip ? { transform: 'scaleX(-1)' } : undefined}
      aria-hidden="true"
    >
      <g filter="url(#wd-soft-shadow)">
        <path d="M158 340 C162 296 168 266 172 238 C178 266 182 296 186 340 Z" fill="url(#wd-banana-deep)" />
        {blades.map((b, idx) => (
          <g key={idx}>
            <path d={b.d} fill={`url(#${b.grad})`} stroke="#144B0B" strokeWidth="1" />
            {/* Delicate parallel banana leaf lateral veins */}
            {b.veins.map((v, vi) => (
              <path key={vi} d={v} fill="none" stroke="#B4EB7A" strokeWidth="0.95" opacity="0.42" strokeLinecap="round" />
            ))}
            {/* Sunlit midrib */}
            <path d={b.rib} fill="none" stroke="#D5F8A0" strokeWidth="2.8" strokeLinecap="round" opacity="0.9" />
            <path d={b.rib} fill="none" stroke="#FFFFFF" strokeWidth="0.95" strokeLinecap="round" opacity="0.4" />
          </g>
        ))}
      </g>
    </svg>
  );
}

/**
 * 8. Traditional Golden Kalasam (Purna Kumbham)
 * variant="crown" (compact top ornament cradling mango leaves + coconut)
 * variant="full"  (full hammered brass kalasam pot with jasmine collar for bottom-right corner)
 */
export function Kalasam({ variant = 'full', className = '' }) {
  if (variant === 'crown') {
    return (
      <svg viewBox="0 0 260 116" className={`pointer-events-none ${className}`} aria-hidden="true">
        {/* Flanking golden horizontal filigree flourishes */}
        <g fill="none" stroke="url(#wd-gold-v)" strokeWidth="1.6" opacity="0.72">
          <path d="M14 78 Q50 78 78 66 M34 86 Q60 84 82 74" />
          <path d="M246 78 Q210 78 182 66 M226 86 Q200 84 178 74" />
          <circle cx="14" cy="78" r="2.5" fill="#E3A530" />
          <circle cx="246" cy="78" r="2.5" fill="#E3A530" />
        </g>
        <g filter="url(#wd-soft-shadow)">
          {/* 6 glossy green mango leaves fanning symmetrically */}
          {[-64, -38, -14, 14, 38, 64].map((rot, idx) => (
            <path
              key={idx}
              transform={`translate(130 82) rotate(${rot})`}
              d="M0 0 C-12 -18 -11 -48 0 -68 C11 -48 12 -18 0 0 Z"
              fill="url(#wd-mango-leaf)"
              stroke="#14490B"
              strokeWidth="0.8"
            />
          ))}
          {/* Textured Coconut */}
          <ellipse cx="130" cy="48" rx="25" ry="30" fill="url(#wd-coconut)" stroke="#3D1F08" strokeWidth="0.9" />
          <path d="M114 36 Q130 22 146 36 M112 52 Q130 40 148 52 M130 20 V74" fill="none" stroke="#CFA06A" strokeWidth="1.2" opacity="0.45" />
          {/* Golden Kalasam Rim */}
          <ellipse cx="130" cy="82" rx="40" ry="8.5" fill="url(#wd-gold-cyl)" stroke="#5E3306" strokeWidth="0.9" />
          <path d="M94 82 C98 98 110 106 130 106 C150 106 162 98 166 82 Z" fill="url(#wd-gold-cyl)" stroke="#5E3306" strokeWidth="0.9" />
          <path d="M104 92 Q130 100 156 92" fill="none" stroke="#FFF4C2" strokeWidth="1.2" opacity="0.6" />
        </g>
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 210 240" className={`pointer-events-none ${className}`} aria-hidden="true">
      <g filter="url(#wd-soft-shadow)">
        {/* Mango leaf fan */}
        {[-60, -34, -10, 10, 34, 60].map((rot, idx) => (
          <path
            key={idx}
            transform={`translate(105 94) rotate(${rot})`}
            d="M0 0 C-14 -22 -13 -58 0 -80 C13 -58 14 -22 0 0 Z"
            fill="url(#wd-mango-leaf)"
            stroke="#13450A"
            strokeWidth="0.8"
          />
        ))}
        {/* Coconut */}
        <ellipse cx="105" cy="58" rx="31" ry="36" fill="url(#wd-coconut)" stroke="#3D1F08" strokeWidth="1" />
        <path d="M84 44 Q105 26 126 44 M82 62 Q105 46 128 62 M105 24 V92" fill="none" stroke="#D5A670" strokeWidth="1.3" opacity="0.48" />
        {/* Brass Kalasam Neck & Rim */}
        <ellipse cx="105" cy="100" rx="48" ry="10" fill="url(#wd-gold-cyl)" stroke="#5C3206" strokeWidth="1" />
        {/* Hammered Brass Pot Body */}
        <path
          d="M62 101 C42 128 36 172 56 202 C70 220 140 220 154 202 C174 172 168 128 148 101 Z"
          fill="url(#wd-gold-cyl)"
          stroke="#5C3206"
          strokeWidth="1.2"
        />
        {/* Embossed decorative rings, auspicious kumkum tilak & specular highlight */}
        <path d="M55 154 Q105 174 155 154" fill="none" stroke="#6B3A07" strokeWidth="2.2" opacity="0.45" />
        <path d="M53 160 Q105 180 157 160" fill="none" stroke="#FFF4C2" strokeWidth="1.5" opacity="0.62" />
        <path d="M62 182 Q105 198 148 182" fill="none" stroke="#6B3A07" strokeWidth="1.4" opacity="0.38" />
        <ellipse cx="105" cy="144" rx="4.5" ry="9" fill="#B80C22" stroke="#FFEBA3" strokeWidth="1" />
        <circle cx="105" cy="144" r="2" fill="#FFD666" />
        <path d="M74 116 C66 148 70 182 82 204" fill="none" stroke="#FFF9D6" strokeWidth="6" opacity="0.36" strokeLinecap="round" />
        {/* Jasmine collar around Kalasam neck */}
        {Array.from({ length: 10 }, (_, i) => {
          const x = 60 + i * 10;
          const y = 112 + Math.sin((i / 9) * Math.PI) * 12;
          return <use key={i} href="#sym-jasmine" x={x - 8} y={y - 8} width="16" height="16" />;
        })}
        {/* Base foot */}
        <ellipse cx="105" cy="222" rx="40" ry="8.5" fill="url(#wd-gold-cyl)" stroke="#4A2503" strokeWidth="1" />
      </g>
    </svg>
  );
}

/**
 * 9. Intricate White Tamil Pulli / Sikku Kolam (drawn in floor perspective)
 */
export function KolamPattern({ className = '' }) {
  return (
    <svg viewBox="0 0 360 140" className={`pointer-events-none ${className}`} aria-hidden="true">
      <g transform="translate(180 70) scale(1 0.44)" fill="none" stroke="#FFFDF5" strokeLinejoin="round">
        {/* Outer interlaced lotus petals */}
        {Array.from({ length: 8 }, (_, i) => (
          <g key={i} transform={`rotate(${i * 45})`}>
            <path d="M0 -18 C28 -48 28 -88 0 -126 C-28 -88 -28 -48 0 -18 Z" strokeWidth="3.2" opacity="0.92" />
            <path d="M0 -34 C14 -54 14 -78 0 -100 C-14 -78 -14 -54 0 -34 Z" strokeWidth="1.8" opacity="0.72" />
            <circle cx="0" cy="-136" r="4.8" fill="#FFFDF5" stroke="none" opacity="0.9" />
            <circle cx="0" cy="-68" r="3.4" fill="#FFEBA3" stroke="none" opacity="0.8" />
          </g>
        ))}
        {/* Interlaced Sikku squares */}
        <rect x="-72" y="-72" width="144" height="144" rx="14" transform="rotate(45)" strokeWidth="2.6" opacity="0.88" />
        <rect x="-50" y="-50" width="100" height="100" rx="8" strokeWidth="2.2" opacity="0.85" />
        <circle r="24" strokeWidth="2.4" />
        <circle r="8" fill="#FFFDF5" stroke="none" />
      </g>
    </svg>
  );
}

/**
 * 10. Floral Bed (Marigold & Crimson Rose Clusters around Lamp / Kalasam Pedestals)
 */
export function FloralBed({ seed = 13, className = '' }) {
  const blooms = useMemo(() => {
    const r = seededRng(seed);
    return Array.from({ length: 18 }, (_, i) => {
      const t = i / 17;
      const x = 14 + t * 132 + (r() - 0.5) * 10;
      const y = 52 - Math.sin(t * Math.PI) * 18 - r() * 14;
      const s = 0.62 + r() * 0.34;
      const sym = r() > 0.72 ? 'sym-rose' : r() > 0.42 ? 'sym-marigold-y' : 'sym-marigold-o';
      return { x, y, s, sym };
    }).sort((a, b) => a.y - b.y);
  }, [seed]);

  return (
    <svg viewBox="0 0 160 68" className={`pointer-events-none ${className}`} aria-hidden="true">
      {blooms.map((b, i) => (
        <use
          key={i}
          href={`#${b.sym}`}
          x={(b.x - 16 * b.s).toFixed(1)}
          y={(b.y - 16 * b.s).toFixed(1)}
          width={(32 * b.s).toFixed(1)}
          height={(32 * b.s).toFixed(1)}
        />
      ))}
    </svg>
  );
}

/**
 * 11. Delicate Golden Floral Corner Ornament (for Wedding Invitation Cards & Modals)
 */
export function GoldenCornerOrnament({ position = 'tl', className = '' }) {
  const transforms = {
    tl: '',
    tr: 'scaleX(-1)',
    bl: 'scaleY(-1)',
    br: 'scale(-1)',
  };
  return (
    <svg
      viewBox="0 0 48 48"
      className={`pointer-events-none select-none ${className}`}
      style={{ transform: transforms[position] || '' }}
      aria-hidden="true"
    >
      <g fill="none" stroke="url(#wd-gold-diag)" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 38 V10 C4 6.5 6.5 4 10 4 H38" strokeWidth="1.6" />
        <path d="M9 30 V13 C9 10.5 10.5 9 13 9 H30" strokeWidth="1" opacity="0.7" />
        <path d="M9 9 C15 11 19 15 21 21 C15 19 11 15 9 9 Z" fill="#F4B942" fillOpacity="0.28" strokeWidth="1" />
        <circle cx="14" cy="14" r="2.2" fill="#E3A530" stroke="none" />
        <circle cx="24" cy="9" r="1.4" fill="#D4982A" stroke="none" />
        <circle cx="9" cy="24" r="1.4" fill="#D4982A" stroke="none" />
      </g>
    </svg>
  );
}

/**
 * 12. Ornamental Divider (Symmetrical Golden Diamond Flourish)
 */
export function OrnamentalDivider({ light = false, className = '' }) {
  return (
    <div className={`flex items-center gap-2.5 ${className}`} aria-hidden="true">
      <span
        className="h-px flex-1"
        style={{
          background: light
            ? 'linear-gradient(90deg, transparent 0%, rgba(244,185,66,0.85) 100%)'
            : 'linear-gradient(90deg, transparent 0%, rgba(212,152,42,0.75) 100%)',
        }}
      />
      <svg viewBox="0 0 28 14" className="w-7 h-3.5 shrink-0">
        <path d="M14 1 L21 7 L14 13 L7 7 Z" fill={light ? '#F4B942' : '#D4982A'} opacity="0.9" />
        <circle cx="3" cy="7" r="1.6" fill={light ? '#FFEBA3' : '#D4982A'} />
        <circle cx="25" cy="7" r="1.6" fill={light ? '#FFEBA3' : '#D4982A'} />
      </svg>
      <span
        className="h-px flex-1"
        style={{
          background: light
            ? 'linear-gradient(270deg, transparent 0%, rgba(244,185,66,0.85) 100%)'
            : 'linear-gradient(270deg, transparent 0%, rgba(212,152,42,0.75) 100%)',
        }}
      />
    </div>
  );
}

/**
 * 13. Continuous Kanchipuram Silk Zari Border Strip
 */
export function SilkZariBorder({ height = 28, className = '' }) {
  return (
    <svg width="100%" height={height} className={`block pointer-events-none ${className}`} aria-hidden="true">
      <rect width="100%" height={height} fill="url(#wd-zari-border)" />
    </svg>
  );
}

/**
 * 14. Faint Engraved Palace Arch & Mandala Watermarks (for Cream Parchment & Velvet Surfaces)
 */
export function PalaceWatermark({ className = '' }) {
  return (
    <svg viewBox="0 0 220 340" className={`pointer-events-none ${className}`} aria-hidden="true">
      <g fill="none" stroke="#C89336" strokeWidth="1.25" opacity="0.25">
        {/* Temple dome crown */}
        <path d="M110 6 C113 10 113 14 110 17 C107 14 107 10 110 6 Z" />
        <path d="M76 40 C82 22 96 17 110 17 C124 17 138 22 144 40 Z" />
        <line x1="66" y1="40" x2="154" y2="40" />
        {/* Cusped palace arch & side pillars */}
        <path d="M22 332 V146 C22 110 44 90 70 76 C86 66 96 52 110 40 C124 52 134 66 150 76 C176 90 198 110 198 146 V332" />
        <path d="M36 332 V150 C36 120 54 104 76 92 C90 84 100 68 110 54 C120 68 130 84 144 92 C166 104 184 120 184 150 V332" />
        <rect x="14" y="148" width="12" height="184" />
        <rect x="194" y="148" width="12" height="184" />
        <circle cx="110" cy="152" r="38" strokeDasharray="3 5" />
        <circle cx="110" cy="152" r="18" />
        {Array.from({ length: 8 }, (_, i) => (
          <path
            key={i}
            transform={`translate(110 152) rotate(${i * 45})`}
            d="M0 -18 C8 -32 8 -46 0 -56 C-8 -46 -8 -32 0 -18 Z"
          />
        ))}
      </g>
    </svg>
  );
}

export function MandalaWatermark({ className = '' }) {
  return (
    <svg viewBox="-210 -210 420 420" className={`pointer-events-none ${className}`} aria-hidden="true">
      <g fill="none" stroke="#F4B942" strokeWidth="1.1" opacity="0.16">
        {Array.from({ length: 16 }, (_, i) => (
          <path key={i} transform={`rotate(${i * 22.5})`} d="M0 -42 C24 -94 24 -152 0 -196 C-24 -152 -24 -94 0 -42 Z" />
        ))}
        {Array.from({ length: 12 }, (_, i) => (
          <ellipse key={i} transform={`rotate(${i * 30})`} cx="0" cy="-64" rx="12" ry="28" />
        ))}
        <circle r="32" />
        <circle r="118" strokeDasharray="3 7" />
        <circle r="200" />
      </g>
    </svg>
  );
}

/**
 * 15. Button Lotus Filigree Emblem (left & right inside crimson Sign In button)
 */
export function ButtonFiligree({ className = 'w-7 h-7' }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <g fill="none" stroke="#F5C556" strokeWidth="1.35">
        <circle cx="20" cy="20" r="2.8" fill="#FFEBA3" stroke="none" />
        {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
          <path
            key={deg}
            transform={`rotate(${deg} 20 20)`}
            d="M20 5 C22.8 10 22.8 14 20 17 C17.2 14 17.2 10 20 5 Z"
            fill={deg % 90 === 0 ? 'rgba(255,235,163,0.22)' : 'none'}
          />
        ))}
      </g>
    </svg>
  );
}

/**
 * 16. Minimal Controlled Floating Golden Particles (subtle warm ambience)
 */
export function FloatingGoldDust({ className = '' }) {
  const motes = [
    { left: '16%', top: '34%', size: 4, delay: '0s' },
    { left: '84%', top: '30%', size: 5, delay: '1.4s' },
    { left: '22%', top: '62%', size: 3.5, delay: '2.6s' },
    { left: '78%', top: '66%', size: 4.5, delay: '0.8s' },
    { left: '14%', top: '76%', size: 5, delay: '3.2s' },
    { left: '86%', top: '74%', size: 3.5, delay: '2.1s' },
  ];
  return (
    <div className={`absolute inset-0 pointer-events-none overflow-hidden ${className}`} aria-hidden="true">
      {motes.map((m, i) => (
        <span
          key={i}
          className="gold-dust absolute rounded-full"
          style={{
            left: m.left,
            top: m.top,
            width: m.size,
            height: m.size,
            animationDelay: m.delay,
            background: 'radial-gradient(circle, #FFF8CC 0%, #F4B942 60%, transparent 100%)',
            boxShadow: '0 0 8px 2px rgba(244, 185, 66, 0.55)',
          }}
        />
      ))}
    </div>
  );
}
