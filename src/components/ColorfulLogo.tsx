import React from 'react';

interface ColorfulLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  animated?: boolean;
  className?: string;
  glow?: boolean;
}

export const ColorfulLogo: React.FC<ColorfulLogoProps> = ({
  size = 'md',
  animated = true,
  className = '',
  glow = true,
}) => {
  const pixelDimensions: Record<string, number> = {
    xs: 28,
    sm: 36,
    md: 56,
    lg: 96,
    xl: 140,
  };

  const dim = pixelDimensions[size] || 56;

  return (
    <div
      className={`relative inline-flex items-center justify-center select-none ${className}`}
      style={{ width: dim, height: dim }}
    >
      {/* Radiant Multicolored Ambient Glow Backdrop */}
      {glow && (
        <div
          aria-hidden="true"
          className={`absolute inset-0 rounded-full blur-xl pointer-events-none opacity-70 ${
            animated ? 'animate-pulse' : ''
          }`}
          style={{
            background:
              'radial-gradient(circle, rgba(225,29,72,0.45) 0%, rgba(139,92,246,0.35) 45%, rgba(6,182,212,0.25) 75%, transparent 100%)',
            transform: 'scale(1.2)',
          }}
        />
      )}

      {/* Main Vector Emblem */}
      <svg
        viewBox="0 0 200 200"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full relative z-10 filter drop-shadow-[0_4px_16px_rgba(225,29,72,0.35)]"
      >
        <defs>
          {/* Gradients */}
          <linearGradient id="tmt-g-crimson-rose" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FF2E63" />
            <stop offset="50%" stopColor="#E11D48" />
            <stop offset="100%" stopColor="#9F1239" />
          </linearGradient>

          <linearGradient id="tmt-g-violet-purple" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#7C3AED" />
            <stop offset="60%" stopColor="#9333EA" />
            <stop offset="100%" stopColor="#C084FC" />
          </linearGradient>

          <linearGradient id="tmt-g-spectral-cyan" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#22D3EE" />
            <stop offset="50%" stopColor="#06B6D4" />
            <stop offset="100%" stopColor="#0284C7" />
          </linearGradient>

          <linearGradient id="tmt-g-solar-gold" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FDE047" />
            <stop offset="50%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#D97706" />
          </linearGradient>

          <linearGradient id="tmt-g-obsidian" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#1C1917" />
            <stop offset="100%" stopColor="#0C0A09" />
          </linearGradient>

          {/* Glow Filters */}
          <filter id="tmt-core-glow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>
        </defs>

        {/* Outer Orbit Ring with Spectral Cyan / Rose Accents */}
        <circle
          cx="100"
          cy="100"
          r="92"
          stroke="url(#tmt-g-spectral-cyan)"
          strokeWidth="1.5"
          strokeDasharray="8 6 2 6"
          className={animated ? 'origin-center animate-[spin_24s_linear_infinite]' : ''}
          opacity="0.75"
        />

        {/* Counter-rotating Violet Ring */}
        <circle
          cx="100"
          cy="100"
          r="84"
          stroke="url(#tmt-g-violet-purple)"
          strokeWidth="1"
          strokeDasharray="16 8 4 8"
          className={animated ? 'origin-center animate-[spin_18s_linear_infinite_reverse]' : ''}
          opacity="0.6"
        />

        {/* Octagonal Outer Memory Shard Chamber */}
        <polygon
          points="100,16 160,40 184,100 160,160 100,184 40,160 16,100 40,40"
          fill="url(#tmt-g-obsidian)"
          stroke="url(#tmt-g-crimson-rose)"
          strokeWidth="2.5"
        />

        {/* Inner Colorful Prismatic Shard Facets */}
        {/* Top-Right Cyan Facet */}
        <polygon
          points="100,24 152,45 130,100 100,75"
          fill="url(#tmt-g-spectral-cyan)"
          opacity="0.45"
        />
        {/* Right Violet Facet */}
        <polygon
          points="152,45 174,100 152,155 100,100"
          fill="url(#tmt-g-violet-purple)"
          opacity="0.35"
        />
        {/* Bottom Crimson Facet */}
        <polygon
          points="152,155 100,176 48,155 100,125"
          fill="url(#tmt-g-crimson-rose)"
          opacity="0.5"
        />
        {/* Left Gold Facet */}
        <polygon
          points="48,155 26,100 48,45 100,100"
          fill="url(#tmt-g-solar-gold)"
          opacity="0.35"
        />
        {/* Top-Left Rose Facet */}
        <polygon
          points="48,45 100,24 100,75 70,100"
          fill="url(#tmt-g-crimson-rose)"
          opacity="0.4"
        />

        {/* Central Eye of Mnemosyne & Key Aperture */}
        <path
          d="M40 100 Q100 50 160 100 Q100 150 40 100 Z"
          stroke="url(#tmt-g-solar-gold)"
          strokeWidth="2"
          fill="#0C0A09"
          fillOpacity="0.85"
        />

        {/* Iridescent Iris Ring */}
        <circle
          cx="100"
          cy="100"
          r="26"
          stroke="url(#tmt-g-spectral-cyan)"
          strokeWidth="2"
          fill="url(#tmt-g-violet-purple)"
          fillOpacity="0.3"
        />

        {/* Central Core Memory Prism */}
        <circle
          cx="100"
          cy="100"
          r="14"
          fill="url(#tmt-g-crimson-rose)"
          filter="url(#tmt-core-glow)"
        />
        <circle cx="96" cy="96" r="3.5" fill="#FFFFFF" opacity="0.9" />

        {/* The Memory Thief's Fracturing Stiletto Dagger (Vertical Piercing Blade) */}
        <polygon
          points="97,20 103,20 102,180 100,186 98,180"
          fill="url(#tmt-g-spectral-cyan)"
          opacity="0.8"
        />
        <polygon
          points="99,28 101,28 101,172 99,172"
          fill="#FFFFFF"
          opacity="0.95"
        />

        {/* Horizontal Crosshairs */}
        <line x1="28" y1="100" x2="172" y2="100" stroke="url(#tmt-g-crimson-rose)" strokeWidth="1" strokeDasharray="3 3" opacity="0.7" />

        {/* 4 Cardinal Diamond Nodes */}
        <polygon points="100,10 104,16 100,22 96,16" fill="url(#tmt-g-solar-gold)" />
        <polygon points="190,100 184,104 178,100 184,96" fill="url(#tmt-g-spectral-cyan)" />
        <polygon points="100,190 104,184 100,178 96,184" fill="url(#tmt-g-crimson-rose)" />
        <polygon points="10,100 16,104 22,100 16,96" fill="url(#tmt-g-violet-purple)" />
      </svg>
    </div>
  );
};
