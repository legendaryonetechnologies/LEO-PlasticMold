import React, { useState } from 'react';

interface BrandLogoProps {
  compact?: boolean;
  className?: string;
  invertText?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ compact = false, className = '', invertText = true }) => {
  const [imgSrc, setImgSrc] = useState<'/logo.png' | 'https://www.legendaryone.in/logo.png' | 'fallback'>('/logo.png');

  const handleError = () => {
    if (imgSrc === '/logo.png') setImgSrc('https://www.legendaryone.in/logo.png');
    else setImgSrc('fallback');
  };

  return (
    <div className={`flex items-center gap-2.5 select-none ${className}`}>
      {imgSrc !== 'fallback' ? (
        <div className="h-8 w-8 rounded-lg bg-white/95 p-1 flex items-center justify-center shrink-0 shadow-sm ring-1 ring-white/15">
          <img
            src={imgSrc}
            alt="Legendary One Logo"
            onError={handleError}
            className="h-full w-full object-contain"
          />
        </div>
      ) : (
        <div className="h-8 w-8 rounded-lg bg-electric-600 flex items-center justify-center shrink-0 text-white font-bold text-xs tracking-wider shadow-sm">
          LO
        </div>
      )}
      {!compact && (
        <div className="leading-tight min-w-0">
          <div className={`font-semibold text-sm tracking-tight truncate ${invertText ? 'text-white' : 'text-graphite-900 dark:text-white'}`}>
            LEO <span className="text-limeaccent-400 font-bold">PlasticMold</span>
          </div>
          <div className={`text-[10px] tracking-wide truncate ${invertText ? 'text-graphite-400' : 'text-graphite-500 dark:text-graphite-400'}`}>
            Legendary One
          </div>
        </div>
      )}
    </div>
  );
};
