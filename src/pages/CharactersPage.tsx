import React, { useState } from 'react';
import { Eye, EyeOff, Lock, ShieldAlert } from 'lucide-react';
import { useUniverse } from '../context/UniverseContext';
import { ArtworkImage } from '../components/ArtworkImage';
import {
  LOCKED_MEMORY_MESSAGE,
  OFFICIAL_RELATIONSHIPS,
} from '../data/canonicalCatalogue';

export const CharactersPage: React.FC = () => {
  const { characters, isCreator, loading } = useUniverse();
  const [revealedSpoilers, setRevealedSpoilers] = useState<Record<string, boolean>>(
    {},
  );
  const [search, setSearch] = useState('');

  const filtered = characters.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.designation.toLowerCase().includes(q) ||
      c.affiliation.toLowerCase().includes(q) ||
      c.role.toLowerCase().includes(q) ||
      c.summary.toLowerCase().includes(q)
    );
  });

  const toggleSpoiler = (id: string) => {
    setRevealedSpoilers((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
      <div className="border-b border-[#F4F1EA]/10 pb-8 flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="space-y-2">
          <p className="text-xs font-mono tracking-widest uppercase text-[#B91C1C]">
            Official Character Encyclopedia · Locked Reference Portraits
          </p>
          <h1 className="font-editorial text-4xl sm:text-5xl font-semibold text-[#F4F1EA]">
            Characters ({characters.length})
          </h1>
          <p className="text-sm text-[#A8A29E] max-w-2xl leading-relaxed">
            Confirmed universe character directory with locked reference portraits
            and interactive spoiler gates for late-arc disclosures.
          </p>
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter characters..."
          aria-label="Filter characters"
          className="w-full md:w-72 px-4 py-2.5 bg-[#161619] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA] placeholder:text-[#A8A29E]/60 focus:outline-none focus:border-[#B91C1C]"
        />
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-72 bg-[#161619] border border-[#F4F1EA]/10 animate-pulse"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="border border-[#F4F1EA]/12 bg-[#161619] p-12 text-center space-y-2">
          <p className="font-editorial text-2xl text-[#F4F1EA]">
            No character profiles found
          </p>
          <p className="text-sm text-[#A8A29E]">
            Character dossiers can be authored and published in the Creator Studio.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {filtered.map((char) => {
            const isLocked = char.status !== 'AVAILABLE' && !isCreator;
            const revealed = Boolean(revealedSpoilers[char.id]);
            return (
              <article
                key={char.id}
                className="border border-[#F4F1EA]/12 bg-[#161619] grid grid-cols-1 sm:grid-cols-12"
              >
                <div className="sm:col-span-5">
                  <ArtworkImage
                    src={isLocked ? '' : char.imageUrl}
                    alt={char.name}
                    title={char.name}
                    code={char.designation}
                    locked={isLocked}
                    aspectClassName="aspect-[3/4] sm:h-full"
                  />
                </div>

                <div className="sm:col-span-7 p-6 flex flex-col justify-between gap-5">
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#A8A29E]">
                      <span>{char.designation}</span>
                      <span aria-hidden="true">·</span>
                      <span>{char.affiliation}</span>
                      {char.isSample && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#B91C1C]">Sample</span>
                        </>
                      )}
                    </div>

                    <h2 className="font-editorial text-3xl font-semibold text-[#F4F1EA]">
                      {char.name}
                    </h2>
                    <p className="text-xs font-mono text-[#A8A29E]">{char.role}</p>

                    {isLocked ? (
                      <div className="p-4 border border-[#B91C1C]/35 bg-[#0E0E10] space-y-2">
                        <div className="flex items-center gap-2 text-xs font-mono text-[#B91C1C]">
                          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{char.status}</span>
                        </div>
                        <p className="text-xs text-[#F4F1EA]/90 leading-relaxed">
                          {LOCKED_MEMORY_MESSAGE}
                        </p>
                      </div>
                    ) : (
                      <>
                        <p className="text-sm text-[#A8A29E] leading-relaxed">
                          {char.summary}
                        </p>

                        {char.spoilerWarning && char.spoilerDetails && (
                          <div className="border border-[#F4F1EA]/12 bg-[#0E0E10] p-4 space-y-3">
                            <div className="flex items-center justify-between gap-3">
                              <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[#B91C1C]">
                                <ShieldAlert
                                  className="w-3.5 h-3.5"
                                  aria-hidden="true"
                                />
                                <span>Spoiler Warning</span>
                              </span>
                              <button
                                type="button"
                                onClick={() => toggleSpoiler(char.id)}
                                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F4F1EA] hover:text-[#B91C1C] cursor-pointer"
                              >
                                {revealed ? (
                                  <>
                                    <EyeOff
                                      className="w-3.5 h-3.5"
                                      aria-hidden="true"
                                    />
                                    <span>Hide Details</span>
                                  </>
                                ) : (
                                  <>
                                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>Reveal Spoilers</span>
                                  </>
                                )}
                              </button>
                            </div>

                            {revealed ? (
                              <p className="text-xs text-[#F4F1EA]/90 leading-relaxed pt-2 border-t border-[#F4F1EA]/10">
                                {char.spoilerDetails}
                              </p>
                            ) : (
                              <p className="text-xs text-[#A8A29E]/75 italic">
                                Classified arc revelations concealed until you choose to
                                reveal them.
                              </p>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  <div className="pt-3 border-t border-[#F4F1EA]/10 text-[11px] font-mono text-[#A8A29E] flex items-center justify-between">
                    <span>Status: {char.status}</span>
                    <span>Dossier #{String(char.order).padStart(2, '0')}</span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Official Relationship Directory */}
      <section className="border-t border-[#F4F1EA]/10 pt-10 space-y-6">
        <div className="space-y-1.5">
          <p className="text-xs font-mono tracking-widest uppercase text-[#B91C1C]">
            Relationship Directory
          </p>
          <h2 className="font-editorial text-3xl font-semibold text-[#F4F1EA]">
            Confirmed Connections
          </h2>
          <p className="text-xs text-[#A8A29E]">
            Spin-off (8 series), One-shot (10 stories), OVA / special (6), and
            Archive book (2–3 books) character directories remain TO BE REVEALED.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {OFFICIAL_RELATIONSHIPS.map((rel) => (
            <div
              key={rel.pair}
              className="border border-[#F4F1EA]/12 bg-[#161619] p-5 space-y-1.5"
            >
              <p className="font-editorial text-xl text-[#F4F1EA]">{rel.pair}</p>
              <p className="text-xs text-[#A8A29E] leading-relaxed">{rel.detail}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
