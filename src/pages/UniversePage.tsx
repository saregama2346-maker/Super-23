import React from 'react';
import { ArrowRight, BookOpen, Lock } from 'lucide-react';
import { useUniverse } from '../context/UniverseContext';
import { MAIN_ARCS } from '../data/canonicalCatalogue';

interface UniversePageProps {
  onNavigate: (path: string) => void;
}

export const UniversePage: React.FC<UniversePageProps> = ({ onNavigate }) => {
  const { catalogue } = useUniverse();

  const spinoffs = catalogue.filter((c) => c.category === 'spinoff');
  const oneshots = catalogue.filter((c) => c.category === 'oneshot');
  const ovas = catalogue.filter((c) => c.category === 'ova');
  const archives = catalogue.filter((c) => c.category === 'archive');

  const renderCompanionSection = (
    heading: string,
    subtitle: string,
    items: typeof catalogue,
  ) => (
    <section className="space-y-5">
      <div className="border-b border-[#F4F1EA]/10 pb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#F4F1EA]">
            {heading}
          </h2>
          <p className="text-xs text-[#A8A29E] mt-1">{subtitle}</p>
        </div>
        <span className="text-xs font-mono text-[#A8A29E] tabular-nums">
          {items.length} catalogued slots
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onNavigate(`/reader?id=${encodeURIComponent(item.id)}`)}
            className="text-left border border-[#F4F1EA]/12 bg-[#161619] hover:border-[#F4F1EA]/35 p-5 space-y-2.5 transition-colors cursor-pointer group"
          >
            <div className="flex items-center justify-between text-[11px] font-mono text-[#A8A29E]">
              <span>#{String(item.number).padStart(2, '0')}</span>
              <span
                className={
                  item.status === 'AVAILABLE' ? 'text-[#F4F1EA]' : 'text-[#B91C1C]'
                }
              >
                {item.status}
              </span>
            </div>
            <h3 className="font-editorial text-xl font-semibold text-[#F4F1EA] group-hover:text-[#B91C1C] transition-colors">
              {item.title}
            </h3>
            <p className="text-xs text-[#A8A29E] leading-relaxed line-clamp-2">
              {item.description}
            </p>
          </button>
        ))}
      </div>
    </section>
  );

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-16">
      <div className="border-b border-[#F4F1EA]/10 pb-8 space-y-3">
        <p className="text-xs font-mono tracking-widest uppercase text-[#B91C1C]">
          Complete Architecture
        </p>
        <h1 className="font-editorial text-4xl sm:text-5xl font-semibold text-[#F4F1EA]">
          The Memory Thief Universe
        </h1>
        <p className="text-sm text-[#A8A29E] max-w-2xl leading-relaxed">
          Master index encompassing all five main story arcs (38 volumes), 8
          spin-off series slots, 10 one-shots, 6 OVAs and specials, and Official
          Archive Books 001–003.
        </p>
      </div>

      {/* Main 5 Arcs & 38 Volumes */}
      <section className="space-y-8">
        <div className="border-b border-[#F4F1EA]/10 pb-3 flex items-end justify-between">
          <div>
            <h2 className="font-editorial text-3xl font-semibold text-[#F4F1EA]">
              Main Serialization · Five Arcs
            </h2>
            <p className="text-xs text-[#A8A29E] mt-1">
              Click any volume to open the Manga Reader or inspect access status.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/library')}
            className="text-xs font-mono uppercase tracking-wider text-[#F4F1EA] hover:text-[#B91C1C] inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Open Library Filters</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-6">
          {MAIN_ARCS.map((arc) => {
            const arcItems = catalogue.filter(
              (c) => c.category === 'volume' && c.arcNumber === arc.arcNumber,
            );
            return (
              <div
                key={arc.arcNumber}
                className="border border-[#F4F1EA]/12 bg-[#161619] p-6 space-y-5"
              >
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-[#F4F1EA]/10 pb-4">
                  <div>
                    <h3 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#F4F1EA]">
                      {arc.arcTitle}
                    </h3>
                    <p className="text-xs text-[#A8A29E] mt-1 max-w-2xl">
                      {arc.summary}
                    </p>
                  </div>
                  <span className="text-xs font-mono text-[#A8A29E] tabular-nums shrink-0">
                    {arcItems.length} Volumes
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  {arcItems.map((vol) => (
                    <button
                      key={vol.id}
                      type="button"
                      onClick={() =>
                        onNavigate(`/reader?id=${encodeURIComponent(vol.id)}`)
                      }
                      className="text-left border border-[#F4F1EA]/10 bg-[#0E0E10] hover:border-[#B91C1C] p-3.5 flex flex-col justify-between gap-2 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between text-[11px] font-mono text-[#A8A29E] tabular-nums">
                        <span>VOL. {String(vol.number).padStart(2, '0')}</span>
                        {vol.status === 'AVAILABLE' ? (
                          <BookOpen
                            className="w-3 h-3 text-[#F4F1EA]"
                            aria-hidden="true"
                          />
                        ) : (
                          <Lock
                            className="w-3 h-3 text-[#B91C1C]"
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      <p className="font-editorial text-base font-medium text-[#F4F1EA]">
                        {vol.title}
                      </p>
                      <p className="text-[10px] font-mono text-[#A8A29E]">
                        {vol.status}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {renderCompanionSection(
        'Spin-off Series (8)',
        'Editable companion spin-off slots managed from the Creator Studio.',
        spinoffs,
      )}

      {renderCompanionSection(
        'One-shots (10)',
        'Editable standalone short-work slots awaiting creator publication.',
        oneshots,
      )}

      {renderCompanionSection(
        'OVAs & Specials (6)',
        'Editable animated companion editions and special commemorative releases.',
        ovas,
      )}

      {renderCompanionSection(
        'Archive Books (Archive 001 – Archive 003)',
        'Official universe companion monographs and archival reference volumes.',
        archives,
      )}
    </div>
  );
};
