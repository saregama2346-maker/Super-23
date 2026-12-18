import React from 'react';
import { PenTool } from 'lucide-react';
import { useUniverse } from '../context/UniverseContext';
import { COVER_ARC3_ARTWORK } from '../data/canonicalCatalogue';
import { ArtworkImage } from '../components/ArtworkImage';

interface AboutPageProps {
  onNavigate: (path: string) => void;
}

export const AboutPage: React.FC<AboutPageProps> = ({ onNavigate }) => {
  const { siteConfig, isCreator } = useUniverse();

  return (
    <div className="max-w-[1150px] mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-12">
      <div className="border-b border-[#F4F1EA]/10 pb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-2">
          <p className="text-xs font-mono tracking-widest uppercase text-[#B91C1C]">
            Creator &amp; Imprint
          </p>
          <h1 className="font-editorial text-4xl sm:text-5xl font-semibold text-[#F4F1EA]">
            About THE MEMORY THIEF
          </h1>
        </div>

        {isCreator && (
          <button
            type="button"
            onClick={() => onNavigate('/creator/dashboard?tab=about')}
            className="inline-flex items-center gap-2 px-4 py-2 border border-[#B91C1C] text-xs font-medium text-[#F4F1EA] hover:bg-[#B91C1C] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <PenTool className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Edit Pen Name &amp; Bio</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <div className="lg:col-span-4">
          <ArtworkImage
            src={COVER_ARC3_ARTWORK}
            alt="Editorial Monograph Plate"
            title={siteConfig.creatorPenName}
            code={siteConfig.publisherImprint}
            aspectClassName="aspect-[3/4]"
          />
        </div>

        <div className="lg:col-span-8 space-y-8">
          <div className="space-y-2">
            <p className="text-xs font-mono uppercase tracking-widest text-[#A8A29E]">
              Creator Pen Name
            </p>
            <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-[#F4F1EA]">
              {siteConfig.creatorPenName}
            </h2>
            <p className="text-sm font-mono text-[#B91C1C]">
              {siteConfig.creatorRole}
            </p>
          </div>

          <div className="space-y-4 text-base text-[#A8A29E] leading-relaxed border-t border-[#F4F1EA]/10 pt-6">
            <p className="whitespace-pre-line">{siteConfig.creatorBio}</p>
          </div>

          <blockquote className="py-6 border-y border-[#F4F1EA]/10 space-y-2">
            <p className="font-editorial italic text-2xl text-[#F4F1EA] leading-snug">
              &ldquo;{siteConfig.creatorStatement}&rdquo;
            </p>
            <footer className="text-xs font-mono text-[#A8A29E]">
              — {siteConfig.creatorPenName} · {siteConfig.publisherImprint}
            </footer>
          </blockquote>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 text-xs">
            <div className="border border-[#F4F1EA]/12 bg-[#161619] p-4 space-y-1">
              <p className="font-mono text-[#A8A29E]">Imprint</p>
              <p className="text-[#F4F1EA] font-medium">
                {siteConfig.publisherImprint}
              </p>
            </div>
            <div className="border border-[#F4F1EA]/12 bg-[#161619] p-4 space-y-1">
              <p className="font-mono text-[#A8A29E]">Serialization</p>
              <p className="text-[#F4F1EA] font-medium">
                38 Volumes · 5 Story Arcs
              </p>
            </div>
            <div className="border border-[#F4F1EA]/12 bg-[#161619] p-4 space-y-1">
              <p className="font-mono text-[#A8A29E]">Reading Direction</p>
              <p className="text-[#F4F1EA] font-medium">
                Traditional Right-to-Left
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
