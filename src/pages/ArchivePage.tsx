import React, { useMemo, useState } from 'react';
import { Lock, Search, X } from 'lucide-react';
import { useUniverse } from '../context/UniverseContext';
import { ArtworkImage } from '../components/ArtworkImage';
import { LOCKED_MEMORY_MESSAGE } from '../data/canonicalCatalogue';
import type { ArchiveCategory, ArchiveFile } from '../types';

const ARCHIVE_TABS: { id: 'all' | ArchiveCategory; label: string }[] = [
  { id: 'all', label: 'All Records' },
  { id: 'subject', label: 'Subject Files' },
  { id: 'evidence', label: 'Evidence' },
  { id: 'timeline', label: 'Timelines' },
  { id: 'location', label: 'Locations' },
  { id: 'document', label: 'Classified Documents' },
];

export const ArchivePage: React.FC = () => {
  const { archiveFiles, isCreator, loading } = useUniverse();
  const [category, setCategory] = useState<'all' | ArchiveCategory>('all');
  const [search, setSearch] = useState('');
  const [selectedFile, setSelectedFile] = useState<ArchiveFile | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return archiveFiles.filter((file) => {
      if (category !== 'all' && file.category !== category) return false;
      if (!q) return true;
      return (
        file.code.toLowerCase().includes(q) ||
        file.title.toLowerCase().includes(q) ||
        file.summary.toLowerCase().includes(q)
      );
    });
  }, [archiveFiles, category, search]);

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
      <div className="border-b border-[#F4F1EA]/10 pb-8 flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="space-y-2">
          <p className="text-xs font-mono tracking-widest uppercase text-[#B91C1C]">
            Classified Repository
          </p>
          <h1 className="font-editorial text-4xl sm:text-5xl font-semibold text-[#F4F1EA]">
            Mnemosyne Classified Archive
          </h1>
          <p className="text-sm text-[#A8A29E] max-w-2xl leading-relaxed">
            Subject files, evidence exhibits, reconstructed timelines, site surveys,
            and restricted memoranda from the universe of THE MEMORY THIEF.
          </p>
        </div>

        <div className="relative w-full md:w-80">
          <Search
            className="w-4 h-4 text-[#A8A29E] absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search code or dossier..."
            aria-label="Search Mnemosyne Archive"
            className="w-full pl-10 pr-4 py-2.5 bg-[#161619] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA] placeholder:text-[#A8A29E]/60 focus:outline-none focus:border-[#B91C1C]"
          />
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {ARCHIVE_TABS.map((tab) => {
          const active = category === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategory(tab.id)}
              className={`px-3.5 py-2 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-64 bg-[#161619] border border-[#F4F1EA]/10 animate-pulse"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="border border-[#F4F1EA]/12 bg-[#161619] p-12 text-center space-y-2">
          <p className="font-editorial text-2xl text-[#F4F1EA]">
            No archive dossiers match your filter
          </p>
          <p className="text-sm text-[#A8A29E]">
            Try another classification tab or clear your search query.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((file) => {
            const isLocked = file.status !== 'AVAILABLE' && !isCreator;
            return (
              <button
                key={file.id}
                type="button"
                onClick={() => setSelectedFile(file)}
                className="text-left border border-[#F4F1EA]/12 bg-[#161619] hover:border-[#F4F1EA]/35 transition-colors flex flex-col cursor-pointer group"
              >
                <ArtworkImage
                  src={isLocked ? '' : file.imageUrl}
                  alt={file.title}
                  title={file.title}
                  code={file.code}
                  locked={isLocked}
                  aspectClassName="aspect-[4/3]"
                />
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-mono text-[#A8A29E]">
                      <span>{file.code}</span>
                      <span
                        className={
                          file.classification === 'EYES ONLY' || isLocked
                            ? 'text-[#B91C1C]'
                            : 'text-[#F4F1EA]'
                        }
                      >
                        {file.classification}
                      </span>
                    </div>
                    <h2 className="font-editorial text-2xl font-semibold text-[#F4F1EA] group-hover:text-[#B91C1C] transition-colors">
                      {file.title}
                    </h2>
                    <p className="text-xs text-[#A8A29E] leading-relaxed line-clamp-3">
                      {isLocked ? LOCKED_MEMORY_MESSAGE : file.summary}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[#F4F1EA]/10 flex items-center justify-between text-[11px] font-mono text-[#A8A29E]">
                    <span>
                      {file.category.toUpperCase()} · {file.dateLabel}
                    </span>
                    <span>{file.isSample ? 'Sample' : file.status}</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Dossier Inspection Modal */}
      {selectedFile && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="archive-modal-title"
          className="fixed inset-0 z-50 bg-[#0E0E10]/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="max-w-2xl w-full max-h-[90vh] overflow-y-auto border border-[#F4F1EA]/20 bg-[#161619] p-6 sm:p-8 space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-[#F4F1EA]/10 pb-4">
              <div>
                <p className="text-xs font-mono text-[#B91C1C]">
                  {selectedFile.code} · {selectedFile.classification}
                </p>
                <h2
                  id="archive-modal-title"
                  className="font-editorial text-3xl font-semibold text-[#F4F1EA] mt-1"
                >
                  {selectedFile.title}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close dossier"
                onClick={() => setSelectedFile(null)}
                className="p-2 border border-[#F4F1EA]/15 text-[#A8A29E] hover:text-[#F4F1EA] cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {selectedFile.status !== 'AVAILABLE' && !isCreator ? (
              <div className="border border-[#B91C1C]/40 bg-[#0E0E10] p-6 text-center space-y-3">
                <Lock
                  className="w-6 h-6 text-[#B91C1C] mx-auto"
                  aria-hidden="true"
                />
                <p className="font-editorial text-xl text-[#F4F1EA]">
                  {LOCKED_MEMORY_MESSAGE}
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                {selectedFile.imageUrl && (
                  <ArtworkImage
                    src={selectedFile.imageUrl}
                    alt={selectedFile.title}
                    title={selectedFile.title}
                    code={selectedFile.code}
                    aspectClassName="aspect-[16/9]"
                  />
                )}
                <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-[#F4F1EA]/10 text-xs">
                  <div>
                    <dt className="font-mono text-[#A8A29E]">Accession</dt>
                    <dd className="font-mono text-[#F4F1EA] mt-1">
                      {selectedFile.code}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[#A8A29E]">Division</dt>
                    <dd className="font-mono text-[#F4F1EA] mt-1 uppercase">
                      {selectedFile.category}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[#A8A29E]">Dated</dt>
                    <dd className="font-mono text-[#F4F1EA] mt-1">
                      {selectedFile.dateLabel}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[#A8A29E]">Clearance</dt>
                    <dd className="font-mono text-[#B91C1C] mt-1">
                      {selectedFile.classification}
                    </dd>
                  </div>
                </dl>
                <div className="space-y-3 text-sm text-[#F4F1EA]/90 leading-relaxed">
                  <p>{selectedFile.summary}</p>
                  {selectedFile.details && (
                    <p className="text-[#A8A29E]">{selectedFile.details}</p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
