import React, { useEffect, useState } from 'react';
import { BookOpen, Lock } from 'lucide-react';

interface ArtworkImageProps {
  src?: string;
  fallbackSrc?: string;
  alt: string;
  title?: string;
  code?: string;
  locked?: boolean;
  className?: string;
  aspectClassName?: string;
}

export const ArtworkImage: React.FC<ArtworkImageProps> = ({
  src,
  fallbackSrc,
  alt,
  title,
  code,
  locked = false,
  className = '',
  aspectClassName = 'aspect-[3/4]',
}) => {
  const [activeSrc, setActiveSrc] = useState(src || fallbackSrc || '');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setActiveSrc(src || fallbackSrc || '');
    setFailed(false);
  }, [src, fallbackSrc]);

  const handleError = () => {
    if (fallbackSrc && activeSrc !== fallbackSrc) {
      setActiveSrc(fallbackSrc);
      return;
    }
    setFailed(true);
  };

  const showImage = Boolean(activeSrc) && !failed;

  return (
    <div
      className={`relative overflow-hidden bg-[#161619] border border-[#F4F1EA]/10 ${aspectClassName} ${className}`}
    >
      {showImage ? (
        <img
          src={activeSrc}
          alt={alt}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={handleError}
          className={`w-full h-full object-cover transition-transform duration-300 ${
            locked ? 'brightness-[0.35] contrast-125 grayscale' : ''
          }`}
        />
      ) : (
        <div className="w-full h-full flex flex-col justify-between p-5 bg-gradient-to-b from-[#1A1A1F] via-[#121215] to-[#0B0B0D]">
          <div className="flex items-center justify-between text-[11px] font-mono text-[#A8A29E]">
            <span>{code || 'ARCHIVE'}</span>
            {locked ? (
              <Lock className="w-3.5 h-3.5 text-[#B91C1C]" aria-hidden="true" />
            ) : (
              <BookOpen className="w-3.5 h-3.5 text-[#A8A29E]" aria-hidden="true" />
            )}
          </div>
          <div className="space-y-2 my-auto py-4">
            <div className="w-8 h-px bg-[#B91C1C]" />
            <p className="font-editorial text-xl leading-snug text-[#F4F1EA]/90 line-clamp-3">
              {title || alt}
            </p>
          </div>
          <div className="text-[11px] font-mono tracking-wider text-[#A8A29E]/70">
            THE MEMORY THIEF
          </div>
        </div>
      )}

      {locked && showImage && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0E0E10]/55">
          <div className="p-3 border border-[#F4F1EA]/20 bg-[#0E0E10]/85 text-[#F4F1EA]">
            <Lock className="w-4 h-4 text-[#B91C1C]" aria-hidden="true" />
          </div>
        </div>
      )}
    </div>
  );
};
