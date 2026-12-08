import React from 'react';
import { ArrowRight, Search, X } from 'lucide-react';
import { SubscriberProfile } from '../types/gpf';
import { Language, TRANSLATIONS, toLangDigits } from '../utils/i18n';

interface ProfileDirectoryProps {
  lang: Language;
  filteredProfiles: SubscriberProfile[];
  uniqueVolumes: { volume: string; count: number }[];
  selectedVolume: string;
  onVolumeChange: (volume: string) => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  onSelectProfile: (profile: SubscriberProfile) => void;
}

export const ProfileDirectory: React.FC<ProfileDirectoryProps> = ({
  lang,
  filteredProfiles,
  uniqueVolumes,
  selectedVolume,
  onVolumeChange,
  searchQuery,
  onSearchChange,
  onSelectProfile,
}) => {
  const t = TRANSLATIONS[lang];

  return (
    <section aria-label={t.selectVolumeLabel} className="space-y-4">
      {/* Only Select Volume dropdown + Search by Name */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="sm:col-span-4">
            <label
              htmlFor="filter-volume"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              {t.selectVolumeLabel}
            </label>
            <select
              id="filter-volume"
              value={selectedVolume}
              onChange={(e) => onVolumeChange(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#006A4E] focus:outline-none"
            >
              <option value="">{t.selectVolumePlaceholder}</option>
              {uniqueVolumes.map(({ volume, count }) => (
                <option key={volume} value={volume}>
                  {volume} ({toLangDigits(count, lang)})
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-8">
            <label
              htmlFor="search-name"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              {t.searchByNameLabel}
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="search-name"
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#006A4E] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label={t.clearSearch}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Name List */}
      {filteredProfiles.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-10 text-center">
          <p className="font-display text-sm font-semibold text-slate-900">
            {t.noMatchingNames}
          </p>
          <button
            type="button"
            onClick={() => {
              onVolumeChange('');
              onSearchChange('');
            }}
            className="mt-3 inline-flex items-center rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            {t.resetFilter}
          </button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-[#006A4E] text-xs font-semibold text-white">
                <th className="w-14 px-4 py-3 text-center">{t.tableSl}</th>
                <th className="px-4 py-3">{t.tableName}</th>
                <th className="px-4 py-3">{t.tableVolume}</th>
                <th className="px-4 py-3 text-right">{t.tableDetails}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredProfiles.map((profile, idx) => (
                <tr
                  key={profile.id}
                  onClick={() => onSelectProfile(profile)}
                  className="hover:bg-emerald-50/40 transition-colors cursor-pointer group"
                >
                  <td className="px-4 py-3 text-center font-mono text-xs text-slate-500 tabular-nums">
                    {toLangDigits(idx + 1, lang)}
                  </td>
                  <td className="px-4 py-3 font-semibold text-slate-900 group-hover:text-[#006A4E] transition-colors">
                    {profile.name}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">
                    {profile.volume}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#006A4E] group-hover:underline underline-offset-2 whitespace-nowrap">
                      <span>{t.openBtn}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
