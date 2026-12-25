import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { VOL1_OFFICIAL_COVER_URL } from '../data/canonicalCatalogue';

interface BrandIntroSplashProps {
  currentPath: string;
}

// 4-beat realistic noir-manga sequence (~4.8s total)
const INTRO_DURATION_MS = 4800;
const REDUCED_MOTION_DURATION_MS = 1800;
const EXIT_TRANSITION_MS = 750;

const BEAT_1_END = 1100; // Case file header & stamp
const BEAT_2_END = 2600; // Identity dossier redaction: AMAN -> ADITYA
const BEAT_3_END = 4000; // Editorial title lockup: THE MEMORY THIEF

const CASE_LINE = 'CASE FILE // J-7741-R · PROJECT MNEMOSYNE';

interface RainDrop {
  x: number;
  y: number;
  len: number;
  speed: number;
  alpha: number;
  width: number;
}

export const BrandIntroSplash: React.FC<BrandIntroSplashProps> = ({
  currentPath,
}) => {
  const isCreatorRoute = currentPath.startsWith('/creator');

  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      return false;
    }
  });

  // Always play on fresh site open / reload on public routes (no sessionStorage block)
  const [phase, setPhase] = useState<'enter' | 'exit' | 'done'>(() =>
    isCreatorRoute ? 'done' : 'enter',
  );
  const [elapsedMs, setElapsedMs] = useState(0);
  const [runKey, setRunKey] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const totalDuration = prefersReducedMotion
    ? REDUCED_MOTION_DURATION_MS
    : INTRO_DURATION_MS;

  const clearExitTimer = useCallback(() => {
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
  }, []);

  const triggerExit = useCallback(() => {
    setPhase((prev) => (prev === 'enter' ? 'exit' : prev));
    clearExitTimer();
    exitTimerRef.current = window.setTimeout(() => {
      setPhase('done');
    }, EXIT_TRANSITION_MS);
  }, [clearExitTimer]);

  // Listen to system reduced-motion preference changes
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Support manual Replay Intro action from navigation/footer
  useEffect(() => {
    const onReplay = () => {
      clearExitTimer();
      setElapsedMs(0);
      setRunKey((k) => k + 1);
      setPhase('enter');
    };
    window.addEventListener('tmt-replay-intro', onReplay);
    return () => {
      window.removeEventListener('tmt-replay-intro', onReplay);
      clearExitTimer();
    };
  }, [clearExitTimer]);

  // Hide automatically if navigating to /creator
  useEffect(() => {
    if (isCreatorRoute && phase !== 'done') {
      clearExitTimer();
      setPhase('done');
    }
  }, [isCreatorRoute, phase, clearExitTimer]);

  // Keyboard skip (Escape / Enter / Space)
  useEffect(() => {
    if (phase !== 'enter') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        triggerExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, triggerExit]);

  // Sequence clock
  useEffect(() => {
    if (isCreatorRoute || phase !== 'enter') return;
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const next = Math.min(totalDuration, now - startTime);
      setElapsedMs(next);
      if (next >= totalDuration) {
        triggerExit();
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isCreatorRoute, phase, runKey, totalDuration, triggerExit]);

  // Subtle monochrome angled rain canvas (lightweight 2D, no CGI/neon)
  useEffect(() => {
    if (phase === 'done' || prefersReducedMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const dropCount = width < 640 ? 60 : 115;
    const drops: RainDrop[] = Array.from({ length: dropCount }, (_, i) => {
      const isForeground = i % 4 === 0;
      return {
        x: Math.random() * (width + 160) - 80,
        y: Math.random() * height,
        len: isForeground ? 22 + Math.random() * 24 : 10 + Math.random() * 14,
        speed: isForeground ? 14 + Math.random() * 7 : 7 + Math.random() * 5,
        alpha: isForeground ? 0.22 + Math.random() * 0.14 : 0.08 + Math.random() * 0.09,
        width: isForeground ? 1.1 : 0.7,
      };
    });

    const windX = -0.14;
    let rafId = 0;

    const render = () => {
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < drops.length; i++) {
        const d = drops[i];
        ctx.strokeStyle = `rgba(244, 241, 234, ${d.alpha})`;
        ctx.lineWidth = d.width;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x + d.len * windX, d.y + d.len);
        ctx.stroke();

        d.x += d.speed * windX;
        d.y += d.speed;
        if (d.y > height + 30 || d.x < -80) {
          d.y = -30 - Math.random() * 60;
          d.x = Math.random() * (width + 180);
        }
      }
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    window.addEventListener('resize', resize);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [phase, prefersReducedMotion, runKey]);

  if (phase === 'done') return null;

  const isExiting = phase === 'exit';
  const progressPct = Math.min(100, (elapsedMs / totalDuration) * 100);

  // Beat flags (for reduced-motion mode, show the calm final title + dossier directly)
  const effectiveElapsed = prefersReducedMotion ? BEAT_3_END - 100 : elapsedMs;
  const showDossier = effectiveElapsed >= BEAT_1_END - 120;
  const showRedaction = effectiveElapsed >= BEAT_1_END + 360;
  const showHolder = effectiveElapsed >= BEAT_1_END + 760;
  const showTitle = effectiveElapsed >= BEAT_2_END - 150;

  const beatIndex =
    effectiveElapsed < BEAT_1_END
      ? '01'
      : effectiveElapsed < BEAT_2_END
        ? '02'
        : effectiveElapsed < BEAT_3_END
          ? '03'
          : '04';

  const typedLength = prefersReducedMotion
    ? CASE_LINE.length
    : Math.min(CASE_LINE.length, Math.floor((elapsedMs / 680) * CASE_LINE.length));
  const typedCaseLine = CASE_LINE.slice(0, typedLength);

  return (
    <div
      key={runKey}
      role="dialog"
      aria-modal="true"
      aria-label="The Memory Thief Opening Sequence"
      onClick={() => {
        if (!isExiting) triggerExit();
      }}
      className={`fixed inset-0 z-[100] overflow-hidden select-none bg-[#0A0A0C] text-[#F4F1EA] ${
        isExiting ? 'pointer-events-none' : 'cursor-pointer'
      }`}
    >
      {/* Monochrome Noir Backdrop using the Official Vol. 1 Cover */}
      <div
        aria-hidden="true"
        className={`absolute inset-0 overflow-hidden transition-opacity duration-700 ${
          isExiting ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <img
          src={VOL1_OFFICIAL_COVER_URL}
          alt=""
          className={`w-full h-full object-cover object-center grayscale contrast-[1.18] brightness-[0.24] ${
            prefersReducedMotion ? '' : 'tmt-noir-drift'
          }`}
        />
        {/* Deep chiaroscuro vignette + faint warm ink wash */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 48%, rgba(14,14,16,0.38) 0%, rgba(10,10,12,0.78) 62%, rgba(8,8,10,0.96) 100%)',
          }}
        />
      </div>

      {/* Realistic falling monochrome rain (2D canvas) */}
      {!prefersReducedMotion && (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className={`absolute inset-0 pointer-events-none transition-opacity duration-700 ${
            isExiting ? 'opacity-0' : 'opacity-100'
          }`}
        />
      )}

      {/* Subtle 35mm film grain overlay */}
      <div
        aria-hidden="true"
        className={`absolute -inset-[10%] pointer-events-none opacity-[0.07] mix-blend-screen ${
          prefersReducedMotion ? '' : 'tmt-film-grain'
        }`}
      />

      {/* Matte obsidian exit shutter curtains */}
      <div
        aria-hidden="true"
        className={`absolute inset-x-0 top-0 h-1/2 pointer-events-none border-b border-[#B91C1C]/45 transition-transform duration-700 ease-[cubic-bezier(0.7,0,0.2,1)] will-change-transform ${
          isExiting ? '-translate-y-full bg-[#0A0A0C]' : 'translate-y-0 bg-transparent'
        }`}
      />
      <div
        aria-hidden="true"
        className={`absolute inset-x-0 bottom-0 h-1/2 pointer-events-none border-t border-[#B91C1C]/45 transition-transform duration-700 ease-[cubic-bezier(0.7,0,0.2,1)] will-change-transform ${
          isExiting ? 'translate-y-full bg-[#0A0A0C]' : 'translate-y-0 bg-transparent'
        }`}
      />

      {/* Main Content Stage */}
      <div
        className={`relative z-10 h-full w-full flex flex-col justify-between px-6 py-7 sm:px-10 sm:py-9 transition-opacity duration-500 ${
          isExiting ? 'opacity-0' : 'opacity-100'
        }`}
      >
        {/* Top Case Header Bar */}
        <div className="max-w-[1280px] w-full mx-auto flex items-center justify-between gap-4 border-b border-[#F4F1EA]/12 pb-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <span className="inline-block w-1.5 h-1.5 bg-[#B91C1C] shrink-0" />
            <p className="font-mono text-[10px] sm:text-[11px] tracking-[0.22em] uppercase text-[#F4F1EA]/85 truncate">
              {typedCaseLine}
              {!prefersReducedMotion && typedLength < CASE_LINE.length && (
                <span className="inline-block w-1.5 h-3 bg-[#B91C1C] ml-1 align-middle" />
              )}
            </p>
          </div>
          <span className="font-mono text-[10px] tracking-[0.24em] uppercase text-[#A8A29E] shrink-0 tabular-nums">
            {beatIndex} / 04
          </span>
        </div>

        {/* Center Sequence Stage */}
        <div className="max-w-3xl w-full mx-auto flex flex-col items-center text-center my-auto px-2">
          {/* Beat 1: Evidence Stamp */}
          {!showTitle && (
            <div className="flex flex-col items-center space-y-6 w-full">
              <div
                className={`border border-[#B91C1C]/80 bg-[#0E0E10]/85 px-4 py-1.5 font-mono text-[10px] sm:text-[11px] tracking-[0.28em] uppercase text-[#DC2626] ${
                  prefersReducedMotion ? '' : 'tmt-noir-stamp'
                }`}
              >
                [ Memory Record : Corrupted ]
              </div>

              {/* Beat 2: Identity Dossier Redaction */}
              {showDossier && (
                <div
                  className={`w-full max-w-md border border-[#F4F1EA]/16 bg-[#0E0E10]/88 px-6 py-6 sm:px-8 sm:py-7 text-left space-y-5 ${
                    prefersReducedMotion ? '' : 'tmt-noir-fade-up'
                  }`}
                >
                  <div className="flex items-center justify-between border-b border-[#F4F1EA]/10 pb-2.5 font-mono text-[10px] tracking-[0.2em] uppercase text-[#A8A29E]">
                    <span>Identity Transfer Log</span>
                    <span className="text-[#B91C1C]">Vol. 01</span>
                  </div>

                  {/* Original Subject: AMAN (struck through) */}
                  <div className="space-y-1">
                    <p className="font-mono text-[10px] tracking-[0.22em] uppercase text-[#A8A29E]">
                      Original Subject
                    </p>
                    <div className="relative inline-block">
                      <span
                        className={`font-editorial text-3xl sm:text-4xl font-semibold tracking-[0.14em] uppercase transition-colors duration-300 ${
                          showRedaction ? 'text-[#A8A29E]/60' : 'text-[#F4F1EA]'
                        }`}
                      >
                        AMAN
                      </span>
                      {showRedaction && (
                        <span
                          aria-hidden="true"
                          className={`absolute -inset-x-2 top-1/2 -translate-y-1/2 h-[3px] bg-[#B91C1C] -rotate-2 ${
                            prefersReducedMotion ? '' : 'tmt-redact-strike'
                          }`}
                        />
                      )}
                    </div>
                  </div>

                  {/* Current Holder: ADITYA */}
                  <div
                    className={`pt-2 border-t border-[#F4F1EA]/10 space-y-1 transition-all duration-400 ${
                      showHolder ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'
                    }`}
                  >
                    <p className="font-mono text-[10px] tracking-[0.22em] uppercase text-[#B91C1C]">
                      Current Holder
                    </p>
                    <p className="font-editorial text-3xl sm:text-4xl font-semibold tracking-[0.14em] uppercase text-[#F4F1EA]">
                      ADITYA
                    </p>
                  </div>

                  <p className="font-mono text-[9px] sm:text-[10px] tracking-[0.2em] uppercase text-[#A8A29E]/75 pt-1">
                    Source Unverified · Witness Count: 01
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Beat 3: Editorial Title Lockup */}
          {showTitle && (
            <div className="flex flex-col items-center space-y-4 sm:space-y-5">
              <p
                className={`font-mono text-[10px] sm:text-[11px] tracking-[0.34em] uppercase text-[#B91C1C] ${
                  prefersReducedMotion ? '' : 'tmt-noir-fade-up'
                }`}
              >
                Vol. 01 · Official Chronicle
              </p>

              <h1
                className={`font-editorial text-4xl sm:text-6xl md:text-7xl font-bold tracking-[0.16em] uppercase text-[#F4F1EA] leading-[1.04] ${
                  prefersReducedMotion ? '' : 'tmt-noir-title'
                }`}
              >
                THE MEMORY THIEF
              </h1>

              <div
                aria-hidden="true"
                className={`w-28 sm:w-44 h-[1px] bg-[#B91C1C] origin-center ${
                  prefersReducedMotion ? '' : 'tmt-intro-line'
                }`}
              />

              <p
                className={`font-editorial italic text-lg sm:text-xl text-[#F4F1EA]/85 tracking-wide ${
                  prefersReducedMotion ? '' : 'tmt-noir-fade-up'
                }`}
              >
                Some memories were never yours.
              </p>
            </div>
          )}
        </div>

        {/* Bottom Progress Hairline & Minimal Controls */}
        <div className="max-w-[1280px] w-full mx-auto space-y-3.5">
          <div className="w-full h-[1px] bg-[#F4F1EA]/12 overflow-hidden">
            <div
              className="h-full bg-[#B91C1C] transition-[width] duration-100 ease-linear"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="flex items-center justify-between gap-4">
            <p className="font-mono text-[10px] tracking-[0.2em] uppercase text-[#A8A29E]">
              Click anywhere or press Esc to enter
            </p>

            {!isExiting && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  triggerExit();
                }}
                className="inline-flex items-center gap-2 px-4 py-2 border border-[#F4F1EA]/25 hover:border-[#F4F1EA] bg-[#0E0E10]/85 hover:bg-[#161619] text-[#F4F1EA] font-mono text-[10px] sm:text-[11px] tracking-[0.2em] uppercase transition-colors cursor-pointer"
              >
                <span>Enter Archive</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
