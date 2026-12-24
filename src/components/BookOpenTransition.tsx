import React, { useEffect, useState } from 'react';
import { ColorfulLogo } from './ColorfulLogo';

interface BookOpenTransitionProps {
  title: string;
  code: string;
  coverUrl?: string;
  onComplete: () => void;
}

const AURA_SHARDS = [
  { left: '16%', delay: '0s', height: '48px', color: '#FF2E63' },
  { left: '28%', delay: '0.35s', height: '64px', color: '#22D3EE' },
  { left: '39%', delay: '0.18s', height: '42px', color: '#A855F7' },
  { left: '61%', delay: '0.45s', height: '58px', color: '#F59E0B' },
  { left: '72%', delay: '0.12s', height: '52px', color: '#22D3EE' },
  { left: '84%', delay: '0.52s', height: '44px', color: '#FF2E63' },
];

export const BookOpenTransition: React.FC<BookOpenTransitionProps> = ({
  title,
  code,
  coverUrl,
  onComplete,
}) => {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      onComplete();
      return;
    }

    const exitTimer = window.setTimeout(() => setExiting(true), 2150);
    const doneTimer = window.setTimeout(() => onComplete(), 2700);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onComplete]);

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed inset-0 z-[90] flex flex-col items-center justify-center bg-[#07070A]/96 overflow-hidden select-none transition-opacity duration-500 ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Deep Radial Aura Core Behind the Unsealing Tome */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute w-[640px] h-[640px] rounded-full opacity-45"
        style={{
          background:
            'radial-gradient(circle, rgba(255,46,99,0.42) 0%, rgba(168,85,247,0.28) 38%, rgba(34,211,238,0.18) 65%, transparent 100%)',
        }}
      />

      {/* Rising Luminous Aura Flare Shards */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {AURA_SHARDS.map((shard, idx) => (
          <div
            key={idx}
            className="tmt-aura-shard-rise absolute bottom-1/4 w-[2px] rounded-full"
            style={{
              left: shard.left,
              height: shard.height,
              animationDelay: shard.delay,
              background: `linear-gradient(180deg, ${shard.color} 0%, transparent 100%)`,
              boxShadow: `0 0 12px ${shard.color}`,
            }}
          />
        ))}
      </div>

      {/* Light Burst Along the Spine When the Seal Breaks */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 w-[3px] left-1/2 -translate-x-1/2 tmt-book-seal-beam"
        style={{
          background:
            'linear-gradient(180deg, transparent 0%, #FF2E63 25%, #FDE047 50%, #22D3EE 75%, transparent 100%)',
        }}
      />

      {/* 3D Perspective Stage with Gyroscopic Aura Rings */}
      <div className="tmt-book-stage relative z-10 flex items-center justify-center">
        {/* Counter-Rotating 3D Gyroscope Halos */}
        <div
          aria-hidden="true"
          className="tmt-book-aura-ring-1 pointer-events-none absolute left-1/2 top-1/2 w-[340px] h-[340px] sm:w-[440px] sm:h-[440px] rounded-full border border-[#FF2E63]/55 shadow-[0_0_24px_rgba(255,46,99,0.35)]"
        />
        <div
          aria-hidden="true"
          className="tmt-book-aura-ring-2 pointer-events-none absolute left-1/2 top-1/2 w-[400px] h-[400px] sm:w-[510px] sm:h-[510px] rounded-full border border-[#22D3EE]/50 shadow-[0_0_24px_rgba(34,211,238,0.3)]"
        />
        <div
          aria-hidden="true"
          className="tmt-book-aura-ring-3 pointer-events-none absolute left-1/2 top-1/2 w-[460px] h-[460px] sm:w-[580px] sm:h-[580px] rounded-full border border-dashed border-[#A855F7]/45"
        />

        <div
          className={`tmt-book-wrapper relative w-[184px] h-[260px] sm:w-[234px] sm:h-[330px] ${
            exiting ? 'tmt-book-stage-zoom' : 'tmt-book-float-in'
          }`}
        >
          {/* Back Hardcover + Inner Right Reveal Page */}
          <div className="absolute inset-0 rounded-r-md bg-gradient-to-br from-[#17171E] via-[#111116] to-[#0B0B0F] border border-[#F4F1EA]/25 shadow-[0_28px_80px_rgba(0,0,0,0.9),0_0_45px_rgba(255,46,99,0.22)] overflow-hidden flex flex-col items-center justify-center p-5 text-center">
            <div
              aria-hidden="true"
              className="absolute inset-0 opacity-30 pointer-events-none"
              style={{
                background:
                  'radial-gradient(circle at 20% 50%, rgba(255,46,99,0.6) 0%, transparent 65%), radial-gradient(circle at 80% 30%, rgba(34,211,238,0.45) 0%, transparent 60%)',
              }}
            />
            <div className="relative z-10 flex flex-col items-center gap-3">
              <ColorfulLogo size="md" animated glow />
              <div className="w-16 h-[1px] bg-gradient-to-r from-transparent via-[#FF2E63] to-transparent" />
              <p className="font-mono text-[10px] tracking-[0.22em] uppercase text-[#22D3EE]">
                {code}
              </p>
              <p className="font-editorial text-sm sm:text-base font-semibold text-[#F4F1EA] leading-snug line-clamp-2">
                {title}
              </p>
            </div>
            {/* Subtle page edge lines on the right */}
            <div
              aria-hidden="true"
              className="absolute right-0 inset-y-1 w-2 bg-[repeating-linear-gradient(90deg,rgba(244,241,234,0.14)_0px,rgba(244,241,234,0.14)_1px,transparent_1px,transparent_2px)]"
            />
          </div>

          {/* Turning inner pages (staggered 3D flips) */}
          <div className="tmt-book-page tmt-book-page-3 absolute inset-y-[3px] left-[2px] right-[4px] rounded-r-sm bg-[#1A1A22] border border-[#F4F1EA]/15 shadow-inner" />
          <div className="tmt-book-page tmt-book-page-2 absolute inset-y-[3px] left-[2px] right-[4px] rounded-r-sm bg-[#21212B] border border-[#F4F1EA]/20 shadow-inner" />
          <div className="tmt-book-page tmt-book-page-1 absolute inset-y-[3px] left-[2px] right-[4px] rounded-r-sm bg-[#F4F1EA]/95 border border-[#0E0E10]/20 overflow-hidden">
            <div className="p-4 h-full flex flex-col justify-between opacity-80">
              <div className="space-y-1.5">
                <div className="h-1 w-12 bg-[#B91C1C]" />
                <div className="h-1 w-full bg-[#0E0E10]/20" />
                <div className="h-1 w-4/5 bg-[#0E0E10]/15" />
              </div>
              <div className="border border-[#0E0E10]/15 flex-1 my-3 flex items-center justify-center bg-[#0E0E10]/5">
                <span className="font-mono text-[9px] tracking-[0.2em] uppercase text-[#0E0E10]/55">
                  Mnemosyne Plate
                </span>
              </div>
              <div className="h-1 w-2/3 mx-auto bg-[#0E0E10]/20" />
            </div>
          </div>

          {/* Front 3D Hardcover (swings open around left spine) */}
          <div className="tmt-book-cover absolute inset-0 rounded-r-md shadow-[0_24px_65px_rgba(0,0,0,0.9)]">
            {/* Outer Front Cover Face */}
            <div className="tmt-book-face-front absolute inset-0 rounded-r-md overflow-hidden border border-[#F4F1EA]/30 bg-[#121217]">
              {coverUrl ? (
                <img
                  src={coverUrl}
                  alt={title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col justify-between p-5 bg-gradient-to-br from-[#1F1319] via-[#121217] to-[#0B1218]">
                  <span className="font-mono text-[10px] tracking-[0.2em] text-[#FF2E63]">
                    {code}
                  </span>
                  <div className="flex flex-col items-center gap-3 my-auto">
                    <ColorfulLogo size="md" animated={false} glow />
                    <p className="font-editorial text-lg font-semibold text-[#F4F1EA] text-center leading-tight">
                      {title}
                    </p>
                  </div>
                  <span className="font-mono text-[9px] tracking-[0.22em] text-[#A8A29E] uppercase text-center">
                    The Memory Thief
                  </span>
                </div>
              )}
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-r from-black/55 via-transparent to-black/20"
              />
              <div
                aria-hidden="true"
                className="absolute left-0 inset-y-0 w-3 bg-gradient-to-r from-black/75 via-white/10 to-transparent"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 border-l-2 border-[#F59E0B]/50"
              />
            </div>

            {/* Inner Front Cover Face */}
            <div className="tmt-book-face-back absolute inset-0 rounded-l-md border border-[#F4F1EA]/15 bg-gradient-to-br from-[#14141B] to-[#0A0A0D] flex flex-col items-center justify-center p-4 text-center">
              <p className="font-mono text-[9px] tracking-[0.25em] uppercase text-[#A8A29E]">
                Official Archive Edition
              </p>
              <div className="w-10 h-[1px] my-2.5 bg-gradient-to-r from-transparent via-[#22D3EE] to-transparent" />
              <p className="font-editorial italic text-xs text-[#F4F1EA]/70">
                Some memories were never yours.
              </p>
            </div>
          </div>

          {/* Glowing Spine Ridge */}
          <div
            aria-hidden="true"
            className="absolute left-0 inset-y-0 w-[6px] -translate-x-[3px] rounded-sm bg-gradient-to-b from-[#FF2E63] via-[#A855F7] to-[#22D3EE] opacity-85 shadow-[0_0_20px_rgba(255,46,99,0.75)]"
          />
        </div>
      </div>

      {/* Shimmering Title Beneath the Opening Book */}
      <div className="relative z-10 mt-12 text-center space-y-2 px-4">
        <p className="font-mono text-[11px] tracking-[0.28em] uppercase text-[#22D3EE]">
          {code} · Unsealing Memory
        </p>
        <h2
          className="font-editorial text-2xl sm:text-3xl font-bold tracking-[0.16em] uppercase bg-clip-text text-transparent tmt-memory-shimmer-text"
          style={{
            backgroundImage:
              'linear-gradient(90deg, #F4F1EA 0%, #FF2E63 25%, #F4F1EA 50%, #22D3EE 75%, #F4F1EA 100%)',
          }}
        >
          NEW MEMORY LOADING
        </h2>
        <p className="text-xs text-[#A8A29E] font-mono">{title}</p>

        {!exiting && (
          <button
            type="button"
            onClick={onComplete}
            className="mt-4 inline-flex items-center px-5 py-2 text-[11px] font-mono uppercase tracking-widest text-[#F4F1EA] bg-[#0B0B10]/90 hover:bg-[#B91C1C] border border-[#F4F1EA]/20 hover:border-[#FF2E63] transition-all cursor-pointer"
          >
            Open Now
          </button>
        )}
      </div>
    </div>
  );
};
