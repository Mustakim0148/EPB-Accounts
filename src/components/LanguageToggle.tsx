import React from 'react';
import { Language } from '../utils/i18n';

interface LanguageToggleProps {
  lang: Language;
  onChange: (lang: Language) => void;
}

export const LanguageToggle: React.FC<LanguageToggleProps> = ({ lang, onChange }) => {
  return (
    <div
      role="group"
      aria-label="Language selector"
      className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 shrink-0"
    >
      <button
        type="button"
        onClick={() => onChange('en')}
        aria-pressed={lang === 'en'}
        className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          lang === 'en'
            ? 'bg-[#006A4E] text-white shadow-xs'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        ENG
      </button>
      <button
        type="button"
        onClick={() => onChange('bn')}
        aria-pressed={lang === 'bn'}
        className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          lang === 'bn'
            ? 'bg-[#006A4E] text-white shadow-xs'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        BAN
      </button>
    </div>
  );
};
