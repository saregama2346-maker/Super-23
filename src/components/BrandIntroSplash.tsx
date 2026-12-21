import React, { useEffect, useState } from 'react';
import { ColorfulLogo } from './ColorfulLogo';

const INTRO_SESSION_KEY = 'tmt_intro_seen_v2';

interface BrandIntroSplashProps {
  currentPath: string;
}

const INTRO_DURATION_MS = 32200; // 30s longer than original 2.2s intro
const EXIT_TRANSITION_MS = 900;

export const BrandIntroSplash: React.FC<BrandIntroSplashProps> = ({
  currentPath,
}) => {
  const isCreatorRoute = currentPath.startsWith('/creator');

  const [phase, setPhase] = useState<'enter' | 'exit' | 'done'>(() => {
    if (isCreatorRoute) return 'done';
    try {
      if (
        typeof window !== 'undefined' &&
        (window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
          sessionStorage.getItem(INTRO_SESSION_KEY) === '1')
      ) {
        return 'done';
      }
    } catch {
      // Ignore storage access restrictions on strict mobile WebViews
    }
    return 'enter';
  });
  const [elapsedMs, setElapsedMs] = useState(0);

  const finishIntro = () => {
    try {
      sessionStorage.setItem(INTRO_SESSION_KEY, '1');
    } catch {
      // Ignore storage write failure
    }
    setPhase('done');
  };

  useEffect(() => {
    if (isCreatorRoute) {
      setPhase('done');
      return;
    }
    if (phase === 'done') return;

    const startTime = Date.now();
    const tickTimer = window.setInterval(() => {
      setElapsedMs(Math.min(INTRO_DURATION_MS, Date.now() - startTime));
    }, 100);

    const exitTimer = window.setTimeout(() => {
      setPhase('exit');
    }, INTRO_DURATION_MS);

    const doneTimer = window.setTimeout(() => {
      finishIntro();
    }, INTRO_DURATION_MS + EXIT_TRANSITION_MS);

    return () => {
      window.clearInterval(tickTimer);
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
    };
  }, [isCreatorRoute, phase]);

  if (phase === 'done') return null;

  const isExiting = phase === 'exit';

  return (
    <div
      role="presentation"
      aria-hidden="true"
      className={`fixed inset-0 z-[100] overflow-hidden select-none ${
        isExiting ? 'pointer-events-none' : ''
      }`}
    >
      {/* Top Split Shutter Panel */}
      <div
        className={`absolute inset-x-0 top-0 h-1/2 bg-[#0A0A0C] border-b border-[#E11D48]/40 transition-transform duration-900 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform ${
          isExiting ? '-translate-y-full' : 'translate-y-0'
        }`}
      >
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_bottom,rgba(225,29,72,0.18)_0%,transparent_70%)]" />
      </div>

      {/* Bottom Split Shutter Panel */}
      <div
        className={`absolute inset-x-0 bottom-0 h-1/2 bg-[#0A0A0C] border-t border-[#06B6D4]/40 transition-transform duration-900 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform ${
          isExiting ? 'translate-y-full' : 'translate-y-0'
        }`}
      >
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(6,182,212,0.18)_0%,transparent_70%)]" />
      </div>

      {/* Luminous Seam Light Beam during transition */}
      <div
        className={`absolute inset-x-0 top-1/2 -translate-y-1/2 h-[2px] bg-gradient-to-r from-transparent via-[#FF2E63] to-transparent shadow-[0_0_20px_#FF2E63] transition-all duration-700 pointer-events-none ${
          isExiting ? 'opacity-0 scale-x-150' : 'opacity-100 scale-x-100'
        }`}
      />

      {/* Ambient Chromatic Vignette */}
      <div
        className={`absolute inset-0 pointer-events-none transition-opacity duration-700 ${
          isExiting ? 'opacity-0' : 'opacity-100'
        }`}
        style={{
          background:
            'radial-gradient(circle at center, rgba(147,51,234,0.15) 0%, rgba(225,29,72,0.12) 40%, rgba(10,10,12,0.85) 80%, rgba(10,10,12,1) 100%)',
        }}
      />

      {/* Center Colorful Logo & Typographic Lockup */}
      <div
        className={`relative z-10 h-full w-full flex flex-col items-center justify-center px-6 transition-all duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          isExiting ? 'opacity-0 scale-110 blur-sm' : 'opacity-100 scale-100 blur-0'
        }`}
      >
        {/* Colorful Animated Logo Card */}
        <div className="relative p-6 sm:p-8 rounded-2xl border border-white/10 bg-[#121217]/90 backdrop-blur-xl shadow-[0_0_50px_rgba(225,29,72,0.25)] tmt-intro-logo">
          {/* Architectural neon corner brackets */}
          <span className="absolute -top-1 -left-1 w-4 h-4 border-t-2 border-l-2 border-[#FF2E63]" />
          <span className="absolute -top-1 -right-1 w-4 h-4 border-t-2 border-r-2 border-[#06B6D4]" />
          <span className="absolute -bottom-1 -left-1 w-4 h-4 border-b-2 border-l-2 border-[#A855F7]" />
          <span className="absolute -bottom-1 -right-1 w-4 h-4 border-b-2 border-r-2 border-[#F59E0B]" />

          {/* Glowing Colorful Emblem */}
          <ColorfulLogo size="xl" animated glow />
        </div>

        {/* Chromatic Multi-stop Hairline */}
        <div
          className="w-48 sm:w-72 h-[2px] mt-8 mb-5 origin-center tmt-intro-line shadow-[0_0_12px_rgba(225,29,72,0.5)]"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, #FF2E63 25%, #A855F7 50%, #06B6D4 75%, transparent 100%)',
          }}
        />

        {/* Editorial Title with Prismatic Shimmer */}
        <div className="text-center space-y-2.5 tmt-intro-text">
          <p className="text-[11px] sm:text-xs font-mono tracking-[0.28em] uppercase text-[#22D3EE]">
            THE MEMORY THIEF
          </p>
          <h2
            className="font-editorial text-3xl sm:text-5xl font-bold tracking-[0.16em] uppercase bg-clip-text text-transparent tmt-memory-shimmer-text drop-shadow-[0_2px_12px_rgba(255,255,255,0.18)]"
            style={{
              backgroundImage:
                'linear-gradient(90deg, #F4F1EA 0%, #FF2E63 25%, #F4F1EA 50%, #22D3EE 75%, #F4F1EA 100%)',
            }}
          >
            NEW MEMORY LOADING
          </h2>
          <p className="font-editorial italic text-base sm:text-lg text-[#F4F1EA]/80 tracking-wide">
            Some memories were never yours.
          </p>

          {/* Animated Prismatic Loading Bar synced to 32s */}
          <div className="w-56 sm:w-72 h-1.5 mx-auto mt-4 bg-[#1D1D24] border border-white/10 overflow-hidden">
            <div
              className="h-full transition-[width] duration-150 ease-linear"
              style={{
                width: `${Math.min(100, Math.round((elapsedMs / INTRO_DURATION_MS) * 100))}%`,
                background:
                  'linear-gradient(90deg, #FF2E63 0%, #A855F7 50%, #06B6D4 100%)',
              }}
            />
          </div>
          <p className="text-[11px] font-mono tracking-[0.22em] uppercase text-[#A8A29E]/80 tabular-nums pt-1">
            {Math.min(100, Math.round((elapsedMs / INTRO_DURATION_MS) * 100))}% ·{' '}
            {Math.max(0, Math.ceil((INTRO_DURATION_MS - elapsedMs) / 1000))}s
          </p>
        </div>

        {/* Skip / Enter Action */}
        {!isExiting && (
          <button
            type="button"
            onClick={finishIntro}
            className="mt-8 px-5 py-2 text-xs font-mono uppercase tracking-widest text-[#F4F1EA] bg-white/5 hover:bg-white/10 border border-white/15 hover:border-[#FF2E63]/60 rounded-full transition-all duration-300 cursor-pointer shadow-lg hover:shadow-[0_0_20px_rgba(225,29,72,0.3)]"
          >
            Enter Universe
          </button>
        )}
      </div>
    </div>
  );
};
