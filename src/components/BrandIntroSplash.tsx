import React, { useEffect, useState } from 'react';

const INTRO_SESSION_KEY = 'tmt_intro_seen_v1';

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

  const [logoError, setLogoError] = useState(false);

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
    }, 1850);

    const doneTimer = window.setTimeout(() => {
      finishIntro();
    }, 2600);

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
      {/* Top Curtain Panel */}
      <div
        className={`absolute inset-x-0 top-0 h-1/2 bg-[#0E0E10] border-b border-[#B91C1C]/35 transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform ${
          isExiting ? '-translate-y-full' : 'translate-y-0'
        }`}
      />

      {/* Bottom Curtain Panel */}
      <div
        className={`absolute inset-x-0 bottom-0 h-1/2 bg-[#0E0E10] border-t border-[#B91C1C]/35 transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform ${
          isExiting ? 'translate-y-full' : 'translate-y-0'
        }`}
      />

      {/* Subtle Ambient Radial Vignette */}
      <div
        className={`absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(185,28,28,0.16)_0%,rgba(14,14,16,0)_62%)] transition-opacity duration-500 ${
          isExiting ? 'opacity-0' : 'opacity-100'
        }`}
      />

      {/* Center Logo & Typographic Lockup */}
      <div
        className={`relative z-10 h-full w-full flex flex-col items-center justify-center px-6 transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          isExiting ? 'opacity-0 scale-105' : 'opacity-100 scale-100'
        }`}
      >
        {/* Logo Emblem */}
        <div className="relative p-3 border border-[#F4F1EA]/15 bg-[#121215]/90 shadow-2xl tmt-intro-logo">
          {/* Architectural corner marks */}
          <span className="absolute -top-px -left-px w-3 h-3 border-t-2 border-l-2 border-[#B91C1C]" />
          <span className="absolute -top-px -right-px w-3 h-3 border-t-2 border-r-2 border-[#B91C1C]" />
          <span className="absolute -bottom-px -left-px w-3 h-3 border-b-2 border-l-2 border-[#B91C1C]" />
          <span className="absolute -bottom-px -right-px w-3 h-3 border-b-2 border-r-2 border-[#B91C1C]" />

          {!logoError ? (
            <img
              src="/favicon.ico"
              alt="THE MEMORY THIEF Official Logo"
              onError={() => setLogoError(true)}
              className="w-28 h-28 sm:w-36 sm:h-36 object-cover block"
            />
          ) : (
            <div className="w-28 h-28 sm:w-36 sm:h-36 flex items-center justify-center bg-[#0E0E10]">
              <span className="font-editorial text-4xl font-semibold tracking-widest text-[#F4F1EA]">
                MT
              </span>
            </div>
          )}
        </div>

        {/* Expanding Crimson Hairline */}
        <div className="w-40 sm:w-56 h-px bg-[#B91C1C] mt-7 mb-5 origin-center tmt-intro-line" />

        {/* Editorial Title & Tagline */}
        <div className="text-center space-y-2 tmt-intro-text">
          <h2 className="font-editorial text-3xl sm:text-4xl font-semibold tracking-[0.14em] text-[#F4F1EA]">
            THE MEMORY THIEF
          </h2>
          <p className="font-editorial italic text-base sm:text-lg text-[#A8A29E]">
            Some memories were never yours.
          </p>
        </div>

        {/* Skip Intro Button */}
        {!isExiting && (
          <button
            type="button"
            onClick={finishIntro}
            className="mt-10 px-4 py-1.5 text-[11px] font-mono uppercase tracking-widest text-[#A8A29E] hover:text-[#F4F1EA] border border-[#F4F1EA]/15 hover:border-[#F4F1EA]/40 transition-colors cursor-pointer"
          >
            Enter Site
          </button>
        )}
      </div>
    </div>
  );
};
