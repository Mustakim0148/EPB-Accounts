import React, { useState } from 'react';
import epbLogoImg from '../assets/images/epb_logo.png';

export const EPB_REMOTE_LOGO_URL =
  'https://plain-apac-prod-public.komododecks.com/202612/08/SqROh57eP0Ul99Asr1gP/image.png';

interface BrandLogoProps {
  showTitle?: boolean;
  title?: string;
  size?: 'sm' | 'md' | 'lg';
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  showTitle = true,
  title = 'EPB Accounts',
  size = 'md',
}) => {
  const [srcIndex, setSrcIndex] = useState(0);
  const sources = [epbLogoImg, EPB_REMOTE_LOGO_URL];

  const boxSize =
    size === 'lg' ? 'h-14 w-14' : size === 'sm' ? 'h-8 w-8' : 'h-10 w-10';

  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      {srcIndex < sources.length ? (
        <img
          src={sources[srcIndex]}
          alt="Export Promotion Bureau Bangladesh logo"
          referrerPolicy="no-referrer"
          onError={() => setSrcIndex((prev) => prev + 1)}
          className={`${boxSize} rounded-md border border-slate-200 bg-white object-contain p-0.5 shrink-0`}
        />
      ) : (
        <span
          aria-hidden="true"
          className={`${boxSize} inline-flex items-center justify-center rounded-md bg-[#006A4E] text-white shrink-0`}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            className="h-5 w-5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M3 21h18" />
            <path d="M5 21V7l7-4 7 4v14" />
            <path d="M9 10h6" />
            <path d="M9 14h6" />
          </svg>
        </span>
      )}
      {showTitle && (
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          {title}
        </span>
      )}
    </span>
  );
};
