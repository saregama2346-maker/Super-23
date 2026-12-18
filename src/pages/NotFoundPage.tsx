import React from 'react';

interface NotFoundPageProps {
  onNavigate: (path: string) => void;
}

export const NotFoundPage: React.FC<NotFoundPageProps> = ({ onNavigate }) => {
  return (
    <div className="max-w-xl mx-auto px-4 py-24 text-center space-y-6">
      <p className="text-xs font-mono tracking-widest uppercase text-[#B91C1C]">
        Error 404 · Unindexed Record
      </p>
      <h1 className="font-editorial text-5xl font-semibold text-[#F4F1EA]">
        This memory could not be located.
      </h1>
      <p className="text-sm text-[#A8A29E] leading-relaxed">
        The requested archive route does not exist or has been removed from the
        public index.
      </p>
      <div className="pt-2 flex justify-center gap-4">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="px-6 py-3 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer"
        >
          Return Home
        </button>
        <button
          type="button"
          onClick={() => onNavigate('/library')}
          className="px-6 py-3 border border-[#F4F1EA]/20 hover:border-[#F4F1EA]/50 text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer"
        >
          Open Library
        </button>
      </div>
    </div>
  );
};
