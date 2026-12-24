import React, { useState } from 'react';
import { ArrowRight, BookOpen, FileText, Lock, ShieldAlert } from 'lucide-react';
import { useUniverse } from '../context/UniverseContext';
import { ArtworkImage } from '../components/ArtworkImage';
import { AuraChronicleScene } from '../components/AuraChronicleScene';
import { HERO_ARTWORK, MAIN_ARCS } from '../data/canonicalCatalogue';

interface HomePageProps {
  onNavigate: (path: string) => void;
}

export const HomePage: React.FC<HomePageProps> = ({ onNavigate }) => {
  const {
    catalogue,
    announcements,
    characters,
    archiveFiles,
    siteConfig,
    loading,
  } = useUniverse();

  const [heroTilt, setHeroTilt] = useState({ rx: 0, ry: 0, hovering: false });

  const featuredVolume =
    catalogue.find((item) => item.id === siteConfig.featuredVolumeId) ||
    catalogue.find((item) => item.id === 'vol-01') ||
    catalogue[0];

  const availableReleases = catalogue
    .filter((item) => item.status === 'AVAILABLE')
    .sort((a, b) => {
      const aScore = (a.hasPdf || a.pageCount > 0 || !a.isSample ? 1 : 0);
      const bScore = (b.hasPdf || b.pageCount > 0 || !b.isSample ? 1 : 0);
      if (aScore !== bScore) return bScore - aScore;
      return a.number - b.number;
    })
    .slice(0, 4);

  const recentNews = announcements.slice(0, 3);
  const highlightedCharacters = characters.slice(0, 3);

  const handleHeroPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setHeroTilt({
      rx: -ny * 9,
      ry: nx * 11,
      hovering: true,
    });
  };

  const resetHeroTilt = () => {
    setHeroTilt({ rx: 0, ry: 0, hovering: false });
  };

  return (
    <div>
      {/* Hero Section with Ambient 3D WebGL Sovereign Depth */}
      <section className="relative border-b border-[#F4F1EA]/10 overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-55"
        >
          <AuraChronicleScene variant="hero" />
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0E0E10]/92 via-[#0E0E10]/68 to-[#0E0E10]/85"
        />

        <div className="relative z-10 max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between space-y-8">
              <div className="space-y-6">
                <p className="text-xs font-mono tracking-widest uppercase text-[#B91C1C]">
                  {siteConfig.publisherImprint}
                </p>
                <h1 className="font-editorial text-5xl sm:text-6xl lg:text-7xl font-semibold leading-[1.03] tracking-tight text-[#F4F1EA] [text-wrap:balance]">
                  THE MEMORY THIEF
                </h1>
                <p className="font-editorial italic text-xl sm:text-2xl text-[#F4F1EA]/85">
                  Some memories were never yours.
                </p>
                <p className="text-base text-[#A8A29E] leading-relaxed max-w-xl">
                  Official publishing portal for the 38-volume psychological-thriller
                  manga series across five narrative arcs, companion editions, and the
                  Mnemosyne Classified Archive.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={() =>
                    onNavigate(
                      featuredVolume
                        ? `/reader?id=${encodeURIComponent(featuredVolume.id)}`
                        : '/library',
                    )
                  }
                  className="inline-flex items-center gap-2.5 px-6 py-3.5 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-sm font-medium tracking-wide transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-[0_0_24px_rgba(185,28,28,0.35)]"
                >
                  <BookOpen className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {featuredVolume?.status === 'AVAILABLE'
                      ? `Open ${featuredVolume.title}`
                      : 'Browse Library'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/library')}
                  className="inline-flex items-center gap-2 px-6 py-3.5 bg-[#0E0E10]/85 border border-[#F4F1EA]/20 hover:border-[#F4F1EA]/50 text-[#F4F1EA] text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>38-Volume Catalogue</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div
              className="lg:col-span-6 relative"
              style={{ perspective: '1200px' }}
              onPointerMove={handleHeroPointerMove}
              onPointerLeave={resetHeroTilt}
            >
              <div
                className="relative h-full min-h-[320px] lg:min-h-[440px] border border-[#F4F1EA]/20 overflow-hidden bg-[#161619] transition-transform duration-300 ease-out will-change-transform"
                style={{
                  transform: `rotateX(${heroTilt.rx}deg) rotateY(${heroTilt.ry}deg)`,
                  boxShadow: heroTilt.hovering
                    ? '0 24px 60px rgba(0,0,0,0.75), 0 0 36px rgba(255,46,99,0.26), 0 0 24px rgba(34,211,238,0.16)'
                    : '0 20px 50px rgba(0,0,0,0.6), 0 0 20px rgba(185,28,28,0.16)',
                }}
              >
                <img
                  src={HERO_ARTWORK}
                  alt="The Memory Thief key visual illustration"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                {/* Prismatic top hairline accent */}
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 h-[2px] opacity-85"
                  style={{
                    background:
                      'linear-gradient(90deg, #FF2E63 0%, #A855F7 50%, #22D3EE 100%)',
                  }}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0E0E10]/92 via-[#0E0E10]/25 to-transparent" />
                <div className="absolute bottom-0 left-0 right-0 p-6 flex items-end justify-between gap-4">
                  <div>
                    <p className="text-xs font-mono text-[#A8A29E]">
                      Official Key Visual · Five-Arc Monograph
                    </p>
                    <p className="font-editorial text-lg text-[#F4F1EA] mt-1">
                      Right-to-Left Digital Reader &amp; Classified Dossiers
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('/archive')}
                    className="text-xs font-mono uppercase tracking-wider text-[#F4F1EA] border-b border-[#B91C1C] pb-0.5 hover:text-[#B91C1C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Enter Archive
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* 4-Column Structural Index Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 mt-12 pt-8 border-t border-[#F4F1EA]/10">
            <div>
              <p className="text-2xl sm:text-3xl font-editorial font-semibold tabular-nums text-[#F4F1EA]">
                38
              </p>
              <p className="text-xs text-[#A8A29E] mt-1">
                Main Manga Volumes Indexed
              </p>
            </div>
            <div>
              <p className="text-2xl sm:text-3xl font-editorial font-semibold tabular-nums text-[#F4F1EA]">
                05
              </p>
              <p className="text-xs text-[#A8A29E] mt-1">
                Complete Narrative Story Arcs
              </p>
            </div>
            <div>
              <p className="text-2xl sm:text-3xl font-editorial font-semibold tabular-nums text-[#F4F1EA]">
                27
              </p>
              <p className="text-xs text-[#A8A29E] mt-1">
                Spin-offs, One-shots, OVAs &amp; Archives
              </p>
            </div>
            <div>
              <p className="text-2xl sm:text-3xl font-editorial font-semibold tabular-nums text-[#F4F1EA]">
                {archiveFiles.length}
              </p>
              <p className="text-xs text-[#A8A29E] mt-1">
                Mnemosyne Archive Files Catalogued
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Featured Manga & Latest Releases */}
      <section className="border-b border-[#F4F1EA]/10 bg-[#121215]">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-10">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-2">
              <p className="text-xs font-mono tracking-widest uppercase text-[#B91C1C]">
                Featured &amp; Available Releases
              </p>
              <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-[#F4F1EA]">
                Available Editions
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/library')}
              className="text-sm text-[#F4F1EA]/80 hover:text-[#F4F1EA] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>View all 38 volumes</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="aspect-[3/4] bg-[#1A1A1E] border border-[#F4F1EA]/10 animate-pulse"
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              {featuredVolume && (
                <div className="lg:col-span-6 border border-[#F4F1EA]/12 bg-[#161619] p-6 sm:p-8 grid grid-cols-1 sm:grid-cols-12 gap-6 items-center">
                  <div className="sm:col-span-5">
                    <ArtworkImage
                      src={featuredVolume.coverUrl}
                      alt={featuredVolume.title}
                      title={featuredVolume.title}
                      code={`VOL. ${String(featuredVolume.number).padStart(2, '0')}`}
                      locked={featuredVolume.status !== 'AVAILABLE'}
                    />
                  </div>
                  <div className="sm:col-span-7 space-y-4">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#A8A29E]">
                      <span>{featuredVolume.arcTitle}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          featuredVolume.status === 'AVAILABLE'
                            ? 'text-[#F4F1EA]'
                            : 'text-[#B91C1C]'
                        }
                      >
                        {featuredVolume.status}
                      </span>
                      {featuredVolume.authorName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>By {featuredVolume.authorName}</span>
                        </>
                      )}
                      {featuredVolume.isSample && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Sample Preview</span>
                        </>
                      )}
                    </div>
                    <h3 className="font-editorial text-3xl font-semibold text-[#F4F1EA]">
                      {featuredVolume.title}
                    </h3>
                    <p className="text-sm text-[#A8A29E] leading-relaxed">
                      {featuredVolume.description}
                    </p>
                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate(
                            `/reader?id=${encodeURIComponent(featuredVolume.id)}`,
                          )
                        }
                        className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider transition-colors cursor-pointer"
                      >
                        {featuredVolume.status === 'AVAILABLE' ? (
                          <>
                            <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Read Right-to-Left</span>
                          </>
                        ) : (
                          <>
                            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Inspect Access Status</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-6">
                {(availableReleases.length > 0
                  ? availableReleases
                  : catalogue.slice(0, 4)
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      onNavigate(`/reader?id=${encodeURIComponent(item.id)}`)
                    }
                    className="text-left border border-[#F4F1EA]/12 bg-[#161619] hover:border-[#F4F1EA]/30 p-5 flex flex-col justify-between gap-4 transition-colors cursor-pointer group"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs font-mono text-[#A8A29E]">
                        <span>
                          {item.category === 'volume'
                            ? `VOL. ${String(item.number).padStart(2, '0')}`
                            : item.category.toUpperCase()}
                        </span>
                        <span
                          className={
                            item.status === 'AVAILABLE'
                              ? 'text-[#F4F1EA]'
                              : 'text-[#B91C1C]'
                          }
                        >
                          {item.status}
                        </span>
                      </div>
                      <h3 className="font-editorial text-xl font-semibold text-[#F4F1EA] group-hover:text-[#B91C1C] transition-colors">
                        {item.title}
                      </h3>
                      <p className="text-xs text-[#A8A29E] line-clamp-2 leading-relaxed">
                        {item.description}
                      </p>
                    </div>
                    <div className="text-xs font-mono text-[#A8A29E] pt-3 border-t border-[#F4F1EA]/10 flex items-center justify-between gap-2">
                      <span className="truncate">
                        {item.authorName || item.releaseDate || 'TBA'}
                      </span>
                      <span className="shrink-0">{item.isSample ? 'Sample' : 'Official'}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Five-Arc Universe Overview */}
      <section className="border-b border-[#F4F1EA]/10">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-10">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-2">
              <p className="text-xs font-mono tracking-widest uppercase text-[#B91C1C]">
                Series Architecture
              </p>
              <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-[#F4F1EA]">
                Five Arcs · Thirty-Eight Volumes
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/universe')}
              className="text-sm text-[#F4F1EA]/80 hover:text-[#F4F1EA] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <span>Explore Universe Index</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="divide-y divide-[#F4F1EA]/10 border-y border-[#F4F1EA]/10">
            {MAIN_ARCS.map((arc) => {
              const firstVol = String(arc.volumes[0].number).padStart(2, '0');
              const lastVol = String(
                arc.volumes[arc.volumes.length - 1].number,
              ).padStart(2, '0');
              return (
                <div
                  key={arc.arcNumber}
                  className="py-6 grid grid-cols-1 md:grid-cols-12 gap-4 items-center"
                >
                  <div className="md:col-span-2 text-xs font-mono text-[#A8A29E] tabular-nums">
                    VOLUMES {firstVol}–{lastVol}
                  </div>
                  <div className="md:col-span-4">
                    <h3 className="font-editorial text-2xl font-semibold text-[#F4F1EA]">
                      {arc.arcTitle}
                    </h3>
                  </div>
                  <div className="md:col-span-4 text-sm text-[#A8A29E] leading-relaxed">
                    {arc.summary}
                  </div>
                  <div className="md:col-span-2 md:text-right">
                    <button
                      type="button"
                      onClick={() => onNavigate(`/library?arc=${arc.arcNumber}`)}
                      className="text-xs font-mono uppercase tracking-wider text-[#F4F1EA] hover:text-[#B91C1C] transition-colors cursor-pointer"
                    >
                      Open Arc →
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Newsroom & Character Highlights */}
      <section className="bg-[#121215]">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-16 grid grid-cols-1 lg:grid-cols-12 gap-12">
          {/* Newsroom */}
          <div className="lg:col-span-7 space-y-6">
            <div className="flex items-end justify-between border-b border-[#F4F1EA]/10 pb-4">
              <div>
                <p className="text-xs font-mono tracking-widest uppercase text-[#B91C1C]">
                  Dispatches
                </p>
                <h2 className="font-editorial text-3xl font-semibold text-[#F4F1EA] mt-1">
                  Newsroom
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/newsroom')}
                className="text-xs font-mono uppercase tracking-wider text-[#A8A29E] hover:text-[#F4F1EA] cursor-pointer"
              >
                All News →
              </button>
            </div>

            <div className="divide-y divide-[#F4F1EA]/10">
              {recentNews.map((post) => (
                <article key={post.id} className="py-5 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-mono text-[#A8A29E]">
                    <span className="text-[#B91C1C]">{post.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{post.releaseDate}</span>
                    {post.isPinned && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Pinned</span>
                      </>
                    )}
                  </div>
                  <h3 className="font-editorial text-2xl font-medium text-[#F4F1EA]">
                    {post.title}
                  </h3>
                  <p className="text-sm text-[#A8A29E] leading-relaxed">
                    {post.excerpt}
                  </p>
                </article>
              ))}
            </div>
          </div>

          {/* Character Highlights + Archive Preview */}
          <div className="lg:col-span-5 space-y-6">
            <div className="flex items-end justify-between border-b border-[#F4F1EA]/10 pb-4">
              <div>
                <p className="text-xs font-mono tracking-widest uppercase text-[#B91C1C]">
                  Personnel &amp; Dossiers
                </p>
                <h2 className="font-editorial text-3xl font-semibold text-[#F4F1EA] mt-1">
                  Character Highlights
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/characters')}
                className="text-xs font-mono uppercase tracking-wider text-[#A8A29E] hover:text-[#F4F1EA] cursor-pointer"
              >
                View Profiles →
              </button>
            </div>

            <div className="space-y-4">
              {highlightedCharacters.map((char) => (
                <button
                  key={char.id}
                  type="button"
                  onClick={() => onNavigate('/characters')}
                  className="w-full text-left border border-[#F4F1EA]/12 bg-[#161619] hover:border-[#F4F1EA]/30 p-4 flex items-start gap-4 transition-colors cursor-pointer"
                >
                  {char.imageUrl && (
                    <img
                      src={char.imageUrl}
                      alt={char.name}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                      className="w-16 h-20 object-cover object-top border border-[#F4F1EA]/12 shrink-0 bg-[#0E0E10]"
                    />
                  )}
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#A8A29E]">
                      <span className="truncate">{char.designation}</span>
                      <span className="shrink-0">{char.status}</span>
                    </div>
                    <h3 className="font-editorial text-xl font-semibold text-[#F4F1EA]">
                      {char.name}
                    </h3>
                    <p className="text-xs text-[#A8A29E] line-clamp-2 leading-relaxed">
                      {char.summary}
                    </p>
                    {char.spoilerWarning && (
                      <p className="text-[11px] font-mono text-[#B91C1C] inline-flex items-center gap-1.5 pt-0.5">
                        <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Spoiler protection active</span>
                      </p>
                    )}
                  </div>
                </button>
              ))}

              <button
                type="button"
                onClick={() => onNavigate('/archive')}
                className="w-full border border-[#F4F1EA]/15 bg-[#0E0E10] hover:border-[#B91C1C] p-5 flex items-center justify-between transition-colors cursor-pointer"
              >
                <div className="text-left space-y-1">
                  <p className="text-xs font-mono uppercase tracking-widest text-[#B91C1C]">
                    Classified Database
                  </p>
                  <p className="font-editorial text-xl text-[#F4F1EA]">
                    Mnemosyne Classified Archive
                  </p>
                </div>
                <FileText className="w-5 h-5 text-[#A8A29E]" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
