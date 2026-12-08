import React from 'react';
import { Language, TRANSLATIONS } from '../utils/i18n';
import { BrandLogo } from './BrandLogo';
import { LanguageToggle } from './LanguageToggle';

interface HeaderProps {
  lang: Language;
  onChangeLang: (lang: Language) => void;
  onGoHome: () => void;
}

export const Header: React.FC<HeaderProps> = ({ lang, onChangeLang, onGoHome }) => {
  const t = TRANSLATIONS[lang];

  return (
    <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="h-1 w-full bg-[#006A4E]" />
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <button
          type="button"
          onClick={onGoHome}
          className="focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#006A4E] cursor-pointer"
        >
          <BrandLogo title={t.brandTitle} />
        </button>

        <div className="flex items-center gap-4 shrink-0">
          <div className="hidden sm:block text-right text-xs text-slate-600">
            <div className="font-medium text-slate-800">{t.govLine}</div>
            <div>{t.bureauName}</div>
          </div>

          <LanguageToggle lang={lang} onChange={onChangeLang} />
        </div>
      </div>
    </header>
  );
};
