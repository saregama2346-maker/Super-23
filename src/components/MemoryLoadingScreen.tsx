import React from 'react';
import { ColorfulLogo } from './ColorfulLogo';

interface MemoryLoadingScreenProps {
  title?: string;
  subtitle?: string;
  progress?: number;
  className?: string;
}

export const MemoryLoadingScreen: React.FC<MemoryLoadingScreenProps> = ({
  title = 'NEW MEMORY LOADING',
  subtitle,
  progress,
  className = '',
}) => {
  const hasProgress = typeof progress === 'number' && Number.isFinite(progress);
  const clampedProgress = hasProgress
    ? Math.max(0, Math.min(100, Math.round(progress)))
    : 0;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`relative overflow-hidden border border-[#F4F1EA]/12 bg-[#0E0E12] px-6 py-14 sm:px-10 sm:py-20 flex flex-col items-center justify-center text-center tmt-memory-fade ${className}`}
    >
      {/* Ambient chromatic glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-20 -right-20 w-72 h-72 rounded-full blur-3xl opacity-35"
        style={{
          background:
            'radial-gradient(circle, rgba(225,29,72,0.45) 0%, rgba(147,51,234,0.25) 55%, transparent 75%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-20 -left-20 w-72 h-72 rounded-full blur-3xl opacity-30"
        style={{
          background:
            'radial-gradient(circle, rgba(6,182,212,0.4) 0%, rgba(245,158,11,0.2) 55%, transparent 75%)',
        }}
      />

      {/* Subtle moving scan beam */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-transparent via-[#FF2E63]/10 to-transparent tmt-memory-scanline"
      />

      {/* Logo Frame with prismatic corners */}
      <div className="relative p-5 sm:p-6 rounded-2xl border border-white/10 bg-[#141419]/90 backdrop-blur-xl shadow-[0_0_40px_rgba(225,29,72,0.22)]">
        <span className="absolute -top-1 -left-1 w-3.5 h-3.5 border-t-2 border-l-2 border-[#FF2E63]" />
        <span className="absolute -top-1 -right-1 w-3.5 h-3.5 border-t-2 border-r-2 border-[#06B6D4]" />
        <span className="absolute -bottom-1 -left-1 w-3.5 h-3.5 border-b-2 border-l-2 border-[#A855F7]" />
        <span className="absolute -bottom-1 -right-1 w-3.5 h-3.5 border-b-2 border-r-2 border-[#F59E0B]" />
        <ColorfulLogo size="lg" animated glow />
      </div>

      {/* Prismatic divider */}
      <div
        aria-hidden="true"
        className="w-40 sm:w-56 h-[2px] mt-7 mb-5 shadow-[0_0_12px_rgba(225,29,72,0.45)]"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, #FF2E63 25%, #A855F7 50%, #06B6D4 75%, transparent 100%)',
        }}
      />

      {/* Shimmering Title */}
      <h2
        className="relative z-10 font-editorial text-2xl sm:text-4xl font-bold tracking-[0.18em] uppercase bg-clip-text text-transparent tmt-memory-shimmer-text"
        style={{
          backgroundImage:
            'linear-gradient(90deg, #F4F1EA 0%, #FF2E63 25%, #F4F1EA 50%, #22D3EE 75%, #F4F1EA 100%)',
        }}
      >
        {title}
      </h2>

      {subtitle && (
        <p className="relative z-10 mt-2.5 text-xs sm:text-sm font-mono tracking-wider text-[#A8A29E] max-w-md">
          {subtitle}
        </p>
      )}

      {/* Sleek Prismatic Progress Track */}
      <div className="relative z-10 w-56 sm:w-72 h-1.5 bg-[#1D1D24] border border-white/10 overflow-hidden mt-6">
        {hasProgress ? (
          <div
            className="h-full transition-all duration-300"
            style={{
              width: `${clampedProgress}%`,
              background:
                'linear-gradient(90deg, #FF2E63 0%, #A855F7 50%, #06B6D4 100%)',
            }}
          />
        ) : (
          <div
            className="h-full w-1/3 tmt-memory-progress-indeterminate"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, #FF2E63 35%, #A855F7 65%, #06B6D4 100%)',
            }}
          />
        )}
      </div>

      <p className="relative z-10 mt-3 text-[11px] font-mono tracking-[0.2em] uppercase text-[#A8A29E]/80 tabular-nums">
        {hasProgress ? `Synchronizing · ${clampedProgress}%` : 'Reconstructing Archive Record'}
      </p>
    </div>
  );
};
