import React, { useMemo, useState } from 'react';
import { BookOpen, Lock, Search } from 'lucide-react';
import { useUniverse } from '../context/UniverseContext';
import { ArtworkImage } from '../components/ArtworkImage';
import { MemoryLoadingScreen } from '../components/MemoryLoadingScreen';
import { MAIN_ARCS } from '../data/canonicalCatalogue';
import type { CatalogueCategory, ContentStatus } from '../types';

interface LibraryPageProps {
  initialArcFilter?: number | null;
  onNavigate: (path: string) => void;
}

type CategoryFilter = 'all' | CatalogueCategory;
type StatusFilter = 'all' | ContentStatus;

export const LibraryPage: React.FC<LibraryPageProps> = ({
  initialArcFilter = null,
  onNavigate,
}) => {
  const { catalogue, isCreator, isUsingFallbackCatalogue, loading } = useUniverse();

  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>(
    initialArcFilter ? 'volume' : 'all',
  );
  const [arcFilter, setArcFilter] = useState<number>(initialArcFilter || 0);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalogue.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) {
        return false;
      }
      if (arcFilter > 0 && item.arcNumber !== arcFilter) {
        return false;
      }
      if (statusFilter !== 'all' && item.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.arcTitle.toLowerCase().includes(q) ||
        (item.authorName || '').toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        String(item.number).includes(q)
      );
    });
  }, [arcFilter, catalogue, categoryFilter, searchQuery, statusFilter]);

  const volumesByArc = useMemo(() => {
    if (categoryFilter !== 'all' && categoryFilter !== 'volume') return [];
    return MAIN_ARCS.map((arc) => ({
      ...arc,
      items: filteredItems.filter(
        (item) => item.category === 'volume' && item.arcNumber === arc.arcNumber,
      ),
    })).filter((group) => group.items.length > 0);
  }, [categoryFilter, filteredItems]);

  const companionItems = useMemo(() => {
    const mainArcNumbers = new Set(MAIN_ARCS.map((a) => a.arcNumber));
    return filteredItems.filter(
      (item) => item.category !== 'volume' || !mainArcNumbers.has(item.arcNumber),
    );
  }, [filteredItems]);

  const categoryTabs: { id: CategoryFilter; label: string }[] = [
    { id: 'all', label: 'All Works' },
    { id: 'volume', label: '38 Volumes' },
    { id: 'spinoff', label: 'Spin-offs (8)' },
    { id: 'oneshot', label: 'One-shots (10)' },
    { id: 'ova', label: 'OVAs & Specials (6)' },
    { id: 'archive', label: 'Archives (3)' },
  ];

  const statusTabs: StatusFilter[] = isCreator
    ? ['all', 'AVAILABLE', 'COMING SOON', 'LOCKED', 'DRAFT', 'PRIVATE']
    : ['all', 'AVAILABLE', 'COMING SOON', 'LOCKED'];

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
      {/* Page Header */}
      <div className="border-b border-[#F4F1EA]/10 pb-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2">
            <p className="text-xs font-mono tracking-widest uppercase text-[#B91C1C]">
              Official Catalogue
            </p>
            <h1 className="font-editorial text-4xl sm:text-5xl font-semibold text-[#F4F1EA]">
              Manga Library
            </h1>
          </div>
          <p className="text-xs font-mono text-[#A8A29E] tabular-nums">
            Showing {filteredItems.length} of {catalogue.length} catalogued entries
            {isUsingFallbackCatalogue ? ' · Sample Index' : ''}
          </p>
        </div>
        <p className="text-sm text-[#A8A29E] max-w-2xl leading-relaxed">
          Complete index of all 38 volumes across five narrative arcs alongside
          companion spin-offs, one-shots, OVAs, specials, and archive books.
        </p>
      </div>

      {/* Controls */}
      <div className="space-y-4 border-b border-[#F4F1EA]/10 pb-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          <div className="lg:col-span-5 relative">
            <Search
              className="w-4 h-4 text-[#A8A29E] absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search volume title, number, or arc..."
              aria-label="Search manga library"
              className="w-full pl-10 pr-4 py-2.5 bg-[#161619] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA] placeholder:text-[#A8A29E]/60 focus:outline-none focus:border-[#B91C1C]"
            />
          </div>

          <div className="lg:col-span-4">
            <select
              aria-label="Filter by story arc"
              value={arcFilter}
              onChange={(e) => {
                const next = Number(e.target.value);
                setArcFilter(next);
                if (next > 0) setCategoryFilter('volume');
              }}
              className="w-full px-3.5 py-2.5 bg-[#161619] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA] focus:outline-none focus:border-[#B91C1C]"
            >
              <option value={0}>All 5 Story Arcs &amp; Companions</option>
              {MAIN_ARCS.map((arc) => (
                <option key={arc.arcNumber} value={arc.arcNumber}>
                  {arc.arcTitle}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3">
            <select
              aria-label="Filter by access status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              className="w-full px-3.5 py-2.5 bg-[#161619] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA] focus:outline-none focus:border-[#B91C1C]"
            >
              {statusTabs.map((s) => (
                <option key={s} value={s}>
                  {s === 'all' ? 'All Access Statuses' : `Status: ${s}`}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Category Segmented Tabs */}
        <div className="flex flex-wrap gap-2 pt-2">
          {categoryTabs.map((tab) => {
            const active = categoryFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setCategoryFilter(tab.id);
                  if (tab.id !== 'volume' && tab.id !== 'all') {
                    setArcFilter(0);
                  }
                }}
                className={`px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                  active
                    ? 'bg-[#B91C1C] border-[#B91C1C] text-[#F4F1EA]'
                    : 'bg-[#161619] border-[#F4F1EA]/12 text-[#A8A29E] hover:text-[#F4F1EA]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Results */}
      {loading ? (
        <MemoryLoadingScreen
          title="NEW MEMORY LOADING"
          subtitle="Indexing the 38-volume catalogue"
          className="w-full min-h-[340px]"
        />
      ) : filteredItems.length === 0 ? (
        <div className="border border-[#F4F1EA]/12 bg-[#161619] p-12 text-center space-y-3">
          <p className="font-editorial text-2xl text-[#F4F1EA]">
            No matching volumes or companion works
          </p>
          <p className="text-sm text-[#A8A29E]">
            Adjust your search query, arc filter, or status selection.
          </p>
          <button
            type="button"
            onClick={() => {
              setCategoryFilter('all');
              setArcFilter(0);
              setStatusFilter('all');
              setSearchQuery('');
            }}
            className="mt-2 px-4 py-2 border border-[#F4F1EA]/20 text-xs uppercase tracking-wider text-[#F4F1EA] hover:border-[#B91C1C] cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="space-y-16">
          {volumesByArc.map((arcGroup) => (
            <section key={arcGroup.arcNumber} className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-[#F4F1EA]/10 pb-3">
                <div>
                  <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#F4F1EA]">
                    {arcGroup.arcTitle}
                  </h2>
                  <p className="text-xs text-[#A8A29E] mt-1">{arcGroup.summary}</p>
                </div>
                <p className="text-xs font-mono text-[#A8A29E] tabular-nums shrink-0">
                  {arcGroup.items.length} volumes
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-6">
                {arcGroup.items.map((item) => {
                  const isAvailable = item.status === 'AVAILABLE';
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        onNavigate(`/reader?id=${encodeURIComponent(item.id)}`)
                      }
                      className="text-left border border-[#F4F1EA]/12 bg-[#161619] hover:border-[#F4F1EA]/35 transition-colors flex flex-col cursor-pointer group"
                    >
                      <ArtworkImage
                        src={item.coverUrl}
                        alt={item.title}
                        title={item.title}
                        code={`VOL. ${String(item.number).padStart(2, '0')}`}
                        locked={!isAvailable}
                        aspectClassName="aspect-[3/4]"
                      />
                      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] font-mono text-[#A8A29E] tabular-nums">
                            <span>VOL. {String(item.number).padStart(2, '0')}</span>
                            <span
                              className={
                                isAvailable
                                  ? 'text-[#F4F1EA]'
                                  : item.status === 'COMING SOON'
                                    ? 'text-[#A8A29E]'
                                    : 'text-[#B91C1C]'
                              }
                            >
                              {item.status}
                            </span>
                          </div>
                          <h3 className="font-editorial text-lg font-semibold text-[#F4F1EA] group-hover:text-[#B91C1C] transition-colors leading-snug">
                            {item.title}
                          </h3>
                          {item.authorName && (
                            <p className="text-[11px] font-mono text-[#A8A29E] truncate">
                              By {item.authorName}
                            </p>
                          )}
                        </div>

                        <div className="pt-2 border-t border-[#F4F1EA]/10 flex items-center justify-between text-[11px] font-mono text-[#A8A29E]">
                          <span>{item.isSample ? 'Sample' : item.releaseDate}</span>
                          {isAvailable ? (
                            <span className="inline-flex items-center gap-1 text-[#F4F1EA]">
                              <BookOpen className="w-3 h-3" aria-hidden="true" />
                              Read
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1">
                              <Lock className="w-3 h-3" aria-hidden="true" />
                              Restricted
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}

          {companionItems.length > 0 && (
            <section className="space-y-6">
              <div className="border-b border-[#F4F1EA]/10 pb-3 flex items-end justify-between">
                <div>
                  <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#F4F1EA]">
                    Companion Editions &amp; Archive Books
                  </h2>
                  <p className="text-xs text-[#A8A29E] mt-1">
                    Spin-offs, one-shots, OVAs, specials, and official archive
                    monographs.
                  </p>
                </div>
                <p className="text-xs font-mono text-[#A8A29E] tabular-nums">
                  {companionItems.length} entries
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {companionItems.map((item) => {
                  const isAvailable = item.status === 'AVAILABLE';
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        onNavigate(`/reader?id=${encodeURIComponent(item.id)}`)
                      }
                      className="text-left border border-[#F4F1EA]/12 bg-[#161619] hover:border-[#F4F1EA]/35 flex flex-col justify-between transition-colors cursor-pointer group overflow-hidden"
                    >
                      {item.coverUrl && (
                        <ArtworkImage
                          src={item.coverUrl}
                          alt={item.title}
                          title={item.title}
                          code={item.category.toUpperCase()}
                          locked={!isAvailable}
                          aspectClassName="aspect-[4/3]"
                        />
                      )}
                      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-[11px] font-mono text-[#A8A29E]">
                            <span>{item.arcTitle}</span>
                            <span
                              className={
                                isAvailable ? 'text-[#F4F1EA]' : 'text-[#B91C1C]'
                              }
                            >
                              {item.status}
                            </span>
                          </div>
                          <h3 className="font-editorial text-xl font-semibold text-[#F4F1EA] group-hover:text-[#B91C1C] transition-colors">
                            {item.title}
                          </h3>
                          {item.authorName && (
                            <p className="text-[11px] font-mono text-[#A8A29E] truncate">
                              By {item.authorName}
                            </p>
                          )}
                          <p className="text-xs text-[#A8A29E] line-clamp-3 leading-relaxed">
                            {item.description}
                          </p>
                        </div>
                        <div className="pt-3 border-t border-[#F4F1EA]/10 flex items-center justify-between text-[11px] font-mono text-[#A8A29E]">
                          <span>{item.releaseDate || 'TBA'}</span>
                          <span>{item.isSample ? 'Placeholder' : 'Official'}</span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
