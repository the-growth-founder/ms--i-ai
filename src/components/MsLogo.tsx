import React from 'react';

interface MsLogoProps {
  variant?: 'symbol' | 'compact' | 'wordmark' | 'icon';
  className?: string;
  size?: number;
}

/**
 * Exact MS-@i continuous monoline brand logo matching the uploaded brand sheet:
 * - Rounded continuous 'm' flowing smoothly at the bottom into an open 's' loop
 * - Signature vermilion-orange dot (#F25420) positioned at top-right of the 's'
 */
export const MsLogo: React.FC<MsLogoProps> = ({
  variant = 'symbol',
  className = '',
  size = 28,
}) => {
  const symbolSvg = (height: number) => (
    <svg
      width={Math.round(height * 1.62)}
      height={height}
      viewBox="0 0 84 52"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      {/* Continuous rounded 'ms' monoline glyph matching Image 4 */}
      <path
        d="M10 38.5 V22 C10 15.2 14.5 11.2 19.8 11.2 C25.1 11.2 29.5 15.2 29.5 22 V33.5 M29.5 22 C29.5 15.2 34 11.2 39.3 11.2 C44.6 11.2 49 15.2 49 22 V32.2 C49 38.8 53.5 42.8 58.8 42.8 C64.2 42.8 68.5 39 68.5 33.8 C68.5 29.4 65.5 26.8 62.2 24 C59.3 21.6 58 19.4 58 16.8 C58 13.2 61.1 11.2 65.5 11.2 C66.6 11.2 67.5 11.3 68.3 11.5"
        stroke="currentColor"
        strokeWidth="4.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Signature orange dot */}
      <circle cx="75.8" cy="11.4" r="3.9" fill="#F25420" />
    </svg>
  );

  if (variant === 'icon') {
    return (
      <div
        className={`inline-flex items-center justify-center rounded-[22px] bg-[#141416] text-white border border-white/10 shadow-[0_8px_28px_rgba(0,0,0,0.65)] ${className}`}
        style={{ width: size, height: size }}
        aria-label="MS-@i App Icon"
      >
        {symbolSvg(Math.round(size * 0.44))}
      </div>
    );
  }

  if (variant === 'compact') {
    return (
      <span className={`inline-flex items-center gap-0.5 text-slate-900 dark:text-white ${className}`}>
        {symbolSvg(size)}
        <span className="font-display text-[18px] font-normal tracking-tight text-slate-500 dark:text-[#8E8E93] -ml-0.5">
          -@i
        </span>
      </span>
    );
  }

  if (variant === 'wordmark') {
    return (
      <span className={`inline-flex items-center gap-2.5 text-slate-900 dark:text-white ${className}`}>
        {symbolSvg(size)}
        <span className="font-display text-[30px] font-light tracking-tight leading-none select-none">
          MS-@<span className="text-[#F25420] font-normal">i</span>
        </span>
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center text-slate-900 dark:text-white ${className}`}>
      {symbolSvg(size)}
    </span>
  );
};
