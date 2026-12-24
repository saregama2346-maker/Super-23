import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Sparkles, ArrowRight } from 'lucide-react';
import { ColorfulLogo } from './ColorfulLogo';
import { AuraChronicleScene } from './AuraChronicleScene';

const INTRO_SESSION_KEY = 'tmt_intro_seen_v3';

interface BrandIntroSplashProps {
  currentPath: string;
}

const INTRO_DURATION_MS = 14000;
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
  const [isSurging, setIsSurging] = useState(false);
  const manualExitTimerRef = useRef<number | null>(null);

  const finishIntro = useCallback(() => {
    try {
      sessionStorage.setItem(INTRO_SESSION_KEY, '1');
    } catch {
      // Ignore storage write failure
    }
    setIsSurging(false);
    setPhase('done');
  }, []);

  const triggerExit = useCallback(() => {
    setPhase((prev) => {
      if (prev !== 'enter') return prev;
      return 'exit';
    });
    if (manualExitTimerRef.current) {
      window.clearTimeout(manualExitTimerRef.current);
    }
    manualExitTimerRef.current = window.setTimeout(() => {
      finishIntro();
    }, EXIT_TRANSITION_MS);
  }, [finishIntro]);

  useEffect(() => {
    const onReplay = () => {
      if (manualExitTimerRef.current) {
        window.clearTimeout(manualExitTimerRef.current);
        manualExitTimerRef.current = null;
      }
      setElapsedMs(0);
      setIsSurging(false);
      setPhase('enter');
    };
    window.addEventListener('tmt-replay-intro', onReplay);
    return () => {
      window.removeEventListener('tmt-replay-intro', onReplay);
      if (manualExitTimerRef.current) {
        window.clearTimeout(manualExitTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (isCreatorRoute) {
      setPhase('done');
      return;
    }
    if (phase !== 'enter') return;

    const startTime = Date.now();
    const tickTimer = window.setInterval(() => {
      setElapsedMs(Math.min(INTRO_DURATION_MS, Date.now() - startTime));
    }, 80);

    const exitTimer = window.setTimeout(() => {
      triggerExit();
    }, INTRO_DURATION_MS);

    return () => {
      window.clearInterval(tickTimer);
      window.clearTimeout(exitTimer);
    };
  }, [isCreatorRoute, phase, triggerExit]);

  if (phase === 'done') return null;

  const isExiting = phase === 'exit';
  const progressPct = Math.min(
    100,
    Math.round((elapsedMs / INTRO_DURATION_MS) * 100),
  );
  const secondsLeft = Math.max(
    0,
    Math.ceil((INTRO_DURATION_MS - elapsedMs) / 1000),
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="The Memory Thief 3D Entrance"
      className={`fixed inset-0 z-[100] overflow-hidden select-none bg-[#07070A] ${
        isExiting ? 'pointer-events-none' : ''
      }`}
    >
      {/* Interactive 3D WebGL Sovereign Tome & Gyroscopic Aura Scene */}
      <div
        className={`absolute inset-0 transition-opacity duration-900 ${
          isExiting ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <AuraChronicleScene
          exiting={isExiting}
          surging={isSurging}
          variant="intro"
        />
      </div>

      {/* Subtle cinematic vignette framing without blurring WebGL */}
      <div
        aria-hidden="true"
        className={`absolute inset-0 pointer-events-none transition-opacity duration-700 ${
          isExiting ? 'opacity-0' : 'opacity-100'
        }`}
        style={{
          background:
            'radial-gradient(circle at 50% 42%, transparent 24%, rgba(7,7,10,0.48) 68%, rgba(7,7,10,0.92) 100%)',
        }}
      />

      {/* Split Exit Shutter Curtains (only sweep closed/parted during exit) */}
      <div
        aria-hidden="true"
        className={`absolute inset-x-0 top-0 h-1/2 pointer-events-none border-b border-[#FF2E63]/35 transition-transform duration-900 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform ${
          isExiting ? '-translate-y-full bg-[#07070A]/90' : 'translate-y-0 bg-transparent'
        }`}
      />
      <div
        aria-hidden="true"
        className={`absolute inset-x-0 bottom-0 h-1/2 pointer-events-none border-t border-[#22D3EE]/35 transition-transform duration-900 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform ${
          isExiting ? 'translate-y-full bg-[#07070A]/90' : 'translate-y-0 bg-transparent'
        }`}
      />

      {/* Semantic Foreground HUD — leaves center-stage 3D Tome unobstructed */}
      <div
        className={`relative z-10 h-full w-full flex flex-col justify-between px-5 py-6 sm:px-10 sm:py-8 pointer-events-none transition-all duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          isExiting ? 'opacity-0 scale-105' : 'opacity-100 scale-100'
        }`}
      >
        {/* Top Editorial Telemetry Bar */}
        <div className="max-w-[1320px] w-full mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 px-3.5 py-2 bg-[#0B0B10]/90 border border-[#F4F1EA]/12">
            <ColorfulLogo size="sm" animated={false} glow />
            <div className="leading-tight">
              <p className="font-mono text-[10px] tracking-[0.26em] uppercase text-[#22D3EE]">
                THE MEMORY THIEF
              </p>
              <p className="font-mono text-[10px] tracking-[0.18em] uppercase text-[#A8A29E]">
                MNEMOSYNE SOVEREIGN SEAL · 38 VOLUMES
              </p>
            </div>
          </div>

          <div className="px-3.5 py-2 bg-[#0B0B10]/90 border border-[#F4F1EA]/12 text-right font-mono text-[11px] tracking-[0.2em] uppercase text-[#F4F1EA]/85 tabular-nums">
            <span>{progressPct}%</span>
            <span className="text-[#A8A29E] mx-2">·</span>
            <span className="text-[#FF2E63]">{secondsLeft}s</span>
          </div>
        </div>

        {/* Lower-Third Hero Lockup & Interactive Aura Surge Controls */}
        <div className="max-w-2xl w-full mx-auto flex flex-col items-center text-center pb-2 sm:pb-4 tmt-intro-text">
          <div
            className="w-40 sm:w-64 h-[2px] mb-4 origin-center tmt-intro-line"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, #FF2E63 25%, #A855F7 50%, #22D3EE 75%, transparent 100%)',
            }}
          />

          <p className="text-[11px] font-mono tracking-[0.3em] uppercase text-[#22D3EE] mb-1.5">
            MOVE POINTER TO ORBIT · HOLD TO AMPLIFY AURA
          </p>

          <h2
            className="font-editorial text-3xl sm:text-5xl font-bold tracking-[0.16em] uppercase bg-clip-text text-transparent tmt-memory-shimmer-text"
            style={{
              backgroundImage:
                'linear-gradient(90deg, #F4F1EA 0%, #FF2E63 25%, #F4F1EA 50%, #22D3EE 75%, #F4F1EA 100%)',
            }}
          >
            NEW MEMORY LOADING
          </h2>

          <p className="font-editorial italic text-base sm:text-lg text-[#F4F1EA]/85 tracking-wide mt-1">
            Some memories were never yours.
          </p>

          {/* Prismatic Loading Bar */}
          <div className="w-60 sm:w-80 h-1.5 mt-4 bg-[#16161C] border border-[#F4F1EA]/12 overflow-hidden">
            <div
              className="h-full transition-[width] duration-150 ease-linear"
              style={{
                width: `${progressPct}%`,
                background:
                  'linear-gradient(90deg, #FF2E63 0%, #A855F7 50%, #22D3EE 100%)',
              }}
            />
          </div>

          {/* Interactive Actions (pointer-events-auto) */}
          {!isExiting && (
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3 pointer-events-auto">
              <button
                type="button"
                onPointerDown={() => setIsSurging(true)}
                onPointerUp={() => setIsSurging(false)}
                onPointerLeave={() => setIsSurging(false)}
                onPointerCancel={() => setIsSurging(false)}
                onKeyDown={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') setIsSurging(true);
                }}
                onKeyUp={() => setIsSurging(false)}
                className={`inline-flex items-center gap-2 px-5 py-2.5 text-xs font-mono uppercase tracking-[0.18em] transition-all cursor-pointer border ${
                  isSurging
                    ? 'bg-[#FF2E63] text-[#F4F1EA] border-[#22D3EE] shadow-[0_0_28px_rgba(255,46,99,0.65)] scale-[1.03]'
                    : 'bg-[#0B0B10]/90 text-[#F4F1EA] border-[#22D3EE]/50 hover:border-[#22D3EE] shadow-[0_0_18px_rgba(34,211,238,0.2)]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isSurging ? 'Aura Overdrive Active' : 'Hold to Surge Aura'}</span>
              </button>

              <button
                type="button"
                onClick={triggerExit}
                className="inline-flex items-center gap-2 px-6 py-2.5 text-xs font-mono uppercase tracking-[0.18em] text-[#F4F1EA] bg-[#B91C1C] hover:bg-[#991B1B] border border-[#FF2E63]/60 transition-all cursor-pointer shadow-[0_0_24px_rgba(185,28,28,0.45)]"
              >
                <span>Enter Universe</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
