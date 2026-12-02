import React from 'react';

export function MandapamLogo({ collapsed = false, light = true, size = 'md' }) {
  const iconSize = size === 'sm' ? 'w-9 h-9' : size === 'lg' ? 'w-14 h-14' : 'w-11 h-11';
  return (
    <div className="flex flex-col items-center select-none">
      <svg
        viewBox="0 0 80 56"
        className={iconSize}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        {/* Golden Mandapam Kalash Dome & Arch Pillars */}
        <path d="M40 4L43 10H37L40 4Z" fill="#F4B942" />
        <circle cx="40" cy="11.5" r="2.2" fill="#FFF0C7" />
        <path
          d="M20 22C24 14 31 11 40 11C49 11 56 14 60 22H20Z"
          fill="url(#mandapamGold)"
          stroke="#FFF0C7"
          strokeWidth="1.2"
        />
        <rect x="15" y="22" width="50" height="4" rx="1.5" fill="#F4B942" />
        {/* Four traditional pillars */}
        <rect x="19" y="26" width="4" height="20" rx="1" fill="#E5A932" />
        <rect x="29" y="26" width="3.5" height="20" rx="1" fill="#F4B942" />
        <rect x="47.5" y="26" width="3.5" height="20" rx="1" fill="#F4B942" />
        <rect x="57" y="26" width="4" height="20" rx="1" fill="#E5A932" />
        {/* Center ceremonial arch */}
        <path
          d="M32.5 46V35C32.5 30.8 35.8 28 40 28C44.2 28 47.5 30.8 47.5 35V46"
          stroke="#FFF0C7"
          strokeWidth="1.5"
          fill="#650019"
          fillOpacity="0.45"
        />
        {/* Decorative steps */}
        <rect x="12" y="46" width="56" height="3.5" rx="1.5" fill="#F4B942" />
        <rect x="8" y="50" width="64" height="3" rx="1.5" fill="#D4A437" />
        <defs>
          <linearGradient id="mandapamGold" x1="20" y1="11" x2="60" y2="22" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FFF0C7" />
            <stop offset="0.5" stopColor="#F4B942" />
            <stop offset="1" stopColor="#D4A437" />
          </linearGradient>
        </defs>
      </svg>
      {!collapsed && (
        <div className="mt-1.5 text-center">
          <div
            className={`font-brand font-bold tracking-tight leading-none ${
              size === 'lg' ? 'text-2xl' : 'text-[22px]'
            } ${light ? 'text-white' : 'text-maroon-primary'}`}
          >
            MandapamPro<sup className="text-[10px] text-gold-yellow ml-0.5">®</sup>
          </div>
          <div className={`text-[11px] font-medium tracking-wide mt-1 ${light ? 'text-gold-soft/90' : 'text-ink-secondary'}`}>
            Tradition Meets Technology
          </div>
          {light && (
            <div className="mt-3 mx-auto flex items-center justify-center gap-1.5">
              <span className="h-[1px] w-12 bg-gradient-to-r from-transparent to-gold-yellow/60" />
              <span className="w-1.5 h-1.5 rotate-45 bg-gold-yellow/80" />
              <span className="h-[1px] w-12 bg-gradient-to-l from-transparent to-gold-yellow/60" />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
