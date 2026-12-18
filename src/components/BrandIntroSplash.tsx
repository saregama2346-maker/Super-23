import React, { useEffect, useState } from 'react';
import { ColorfulLogo } from './ColorfulLogo';

const INTRO_SESSION_KEY = 'tmt_intro_seen_v2';

interface BrandIntroSplashProps {
  currentPath: string;
}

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

    const exitTimer = window.setTimeout(() => {
      setPhase('exit');
    }, 2200);

    const doneTimer = window.setTimeout(() => {
      finishIntro();
    }, 3100);

    return () => {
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
          <h2 className="font-editorial text-4xl sm:text-5xl font-bold tracking-[0.16em] bg-clip-text text-transparent bg-gradient-to-r from-[#F4F1EA] via-[#FCE7F3] to-[#E0E7FF] drop-shadow-[0_2px_12px_rgba(255,255,255,0.2)]">
            THE MEMORY THIEF
          </h2>
          <p className="font-editorial italic text-base sm:text-xl text-[#F4F1EA]/85 tracking-wide">
            Some memories were never yours.
          </p>
          <p className="text-[11px] font-mono tracking-[0.25em] uppercase text-[#A8A29E]/80 pt-1">
            Official Manga Universe · 38 Volumes · 5 Arcs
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
