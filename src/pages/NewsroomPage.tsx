import React, { useState } from 'react';
import { useUniverse } from '../context/UniverseContext';
import type { AnnouncementCategory } from '../types';

export const NewsroomPage: React.FC = () => {
  const { announcements, loading } = useUniverse();
  const [filter, setFilter] = useState<'ALL' | AnnouncementCategory>('ALL');

  const categories: ('ALL' | AnnouncementCategory)[] = [
    'ALL',
    'RELEASE',
    'ANNOUNCEMENT',
    'PRODUCTION',
    'EVENT',
  ];

  const filtered = announcements.filter(
    (a) => filter === 'ALL' || a.category === filter,
  );

  return (
    <div className="max-w-[1100px] mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
      <div className="border-b border-[#F4F1EA]/10 pb-8 space-y-3">
        <p className="text-xs font-mono tracking-widest uppercase text-[#B91C1C]">
          Official Bulletins
        </p>
        <h1 className="font-editorial text-4xl sm:text-5xl font-semibold text-[#F4F1EA]">
          Newsroom
        </h1>
        <p className="text-sm text-[#A8A29E] max-w-2xl leading-relaxed">
          Publication dates, creator dispatches, volume unlocks, and official
          production updates.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setFilter(cat)}
            className={`px-3.5 py-2 text-xs font-medium border transition-colors cursor-pointer ${
              filter === cat
                ? 'bg-[#B91C1C] border-[#B91C1C] text-[#F4F1EA]'
                : 'bg-[#161619] border-[#F4F1EA]/12 text-[#A8A29E] hover:text-[#F4F1EA]'
            }`}
          >
            {cat === 'ALL' ? 'All Dispatches' : cat}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-40 bg-[#161619] border border-[#F4F1EA]/10 animate-pulse"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="border border-[#F4F1EA]/12 bg-[#161619] p-12 text-center space-y-2">
          <p className="font-editorial text-2xl text-[#F4F1EA]">
            No dispatches in this category
          </p>
          <p className="text-sm text-[#A8A29E]">
            Check back soon or publish a new announcement from the Creator Studio.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#F4F1EA]/10 border-y border-[#F4F1EA]/10">
          {filtered.map((post) => (
            <article key={post.id} className="py-8 space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#A8A29E]">
                <span className="text-[#B91C1C]">{post.category}</span>
                <span aria-hidden="true">·</span>
                <span>{post.releaseDate}</span>
                {post.isPinned && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#F4F1EA]">Pinned Notice</span>
                  </>
                )}
              </div>
              <h2 className="font-editorial text-3xl font-semibold text-[#F4F1EA]">
                {post.title}
              </h2>
              <p className="text-sm text-[#F4F1EA]/90 leading-relaxed max-w-3xl">
                {post.excerpt}
              </p>
              <p className="text-sm text-[#A8A29E] leading-relaxed max-w-3xl whitespace-pre-line">
                {post.body}
              </p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
