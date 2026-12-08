import React from 'react';
import { ArrowLeft, Printer } from 'lucide-react';
import { GpfSettings, SubscriberProfile } from '../types/gpf';
import { calculateGpfInterest } from '../utils/gpfCalculator';
import {
  Language,
  TRANSLATIONS,
  formatMoneyForLang,
  formatRawNumberForLang,
  toLangDigits,
} from '../utils/i18n';
import { BrandLogo } from './BrandLogo';

export interface ProfileYearOption {
  sheetIndex: number;
  label: string;
}

interface ProfileDetailViewProps {
  lang: Language;
  profile: SubscriberProfile;
  headers: string[];
  settings: GpfSettings;
  onBack: () => void;
  yearOptions?: ProfileYearOption[];
  activeSheetIndex?: number;
  onSelectYear?: (sheetIndex: number) => void;
}

export const ProfileDetailView: React.FC<ProfileDetailViewProps> = ({
  lang,
  profile,
  headers,
  settings,
  onBack,
  yearOptions,
  activeSheetIndex = 0,
  onSelectYear,
}) => {
  const t = TRANSLATIONS[lang];
  const effectiveRate = profile.recordedInterestRate ?? settings.interestRate;
  const calc = calculateGpfInterest(
    profile.openingBalance,
    profile.monthlyDeposit,
    profile.withdrawal,
    effectiveRate,
    settings.method
  );

  const annualDeposits = profile.annualDeposit ?? calc.annualDeposits;
  const advanceAdjustment = profile.advanceAdjustment ?? 0;
  const hasRecordedInterest = profile.recordedInterest !== undefined;
  const hasRecordedClosing = profile.recordedClosingBalance !== undefined;
  const isStatusOnlyRecord = !hasRecordedInterest && !hasRecordedClosing && Boolean(profile.statusNote);

  const totalInterest = hasRecordedInterest
    ? (profile.recordedInterest as number)
    : isStatusOnlyRecord
      ? 0
      : calc.totalAnnualInterest;

  const closingBalance = hasRecordedClosing
    ? (profile.recordedClosingBalance as number)
    : isStatusOnlyRecord
      ? 0
      : Math.max(
          0,
          profile.openingBalance +
            annualDeposits +
            totalInterest +
            advanceAdjustment -
            profile.withdrawal
        );

  const displayFields = headers.length > 0 ? headers : Object.keys(profile.rawFields);
  const formattedToday = new Date().toLocaleDateString(
    lang === 'bn' ? 'bn-BD' : 'en-GB',
    {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    }
  );

  const rawFy = settings.financialYear || '2025-2026';
  const fyText = toLangDigits(rawFy, lang);
  const rateText = toLangDigits(effectiveRate, lang);
  const memoNumber = profile.accountNo
    ? `EPB/ACC/GPF/${rawFy}/${profile.accountNo}`
    : `EPB/ACC/GPF/${rawFy}`;

  const hasYearButtons = Boolean(yearOptions && yearOptions.length > 0 && onSelectYear);

  return (
    <div className="space-y-5 print:space-y-0">
      {/* Strictly only Back, auto Year Buttons from Excel sheets, and Print */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t.backToList}</span>
        </button>

        {hasYearButtons && yearOptions && onSelectYear && (
          <div
            role="group"
            aria-label={t.financialYear}
            className="flex flex-wrap items-center gap-1.5"
          >
            <span className="text-xs font-semibold text-slate-500 mr-1">
              {t.financialYear}:
            </span>
            {yearOptions.map((opt) => {
              const isActive = opt.sheetIndex === activeSheetIndex;
              return (
                <button
                  key={opt.sheetIndex}
                  type="button"
                  onClick={() => onSelectYear(opt.sheetIndex)}
                  className={`h-8 rounded-lg border px-3 font-mono text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'border-[#006A4E] bg-[#006A4E] text-white'
                      : 'border-slate-300 bg-white text-slate-800 hover:border-[#006A4E] hover:text-[#006A4E]'
                  }`}
                >
                  {toLangDigits(opt.label, lang)}
                </button>
              );
            })}
          </div>
        )}

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-lg bg-[#006A4E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#005740] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Printer className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t.printPdf}</span>
        </button>
      </div>

      {/* Printable Official Chithi & Extracted Information for this Person Only */}
      <article className="print-container rounded-xl border border-slate-200 bg-white p-6 sm:p-10 space-y-7">
        {/* Official Bangladesh Government & EPB Letterhead */}
        <header className="print-letterhead border-b-2 border-[#006A4E] pb-5">
          <div className="flex flex-col items-center text-center gap-3 sm:flex-row sm:text-left sm:justify-between">
            <div className="flex flex-col items-center gap-3 sm:flex-row">
              <BrandLogo size="lg" showTitle={false} />
              <div>
                <div className="text-xs font-semibold text-[#006A4E]">
                  {t.govLine}
                </div>
                <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                  {t.bureauName}
                </h1>
                <div className="text-xs text-slate-600">{t.accountsDivision}</div>
              </div>
            </div>

            <div className="text-center sm:text-right text-xs text-slate-600 space-y-0.5">
              <div className="font-semibold text-slate-900">{t.brandTitle}</div>
              <div>
                {t.financialYear}:{' '}
                <span className="font-mono font-semibold text-slate-900">{fyText}</span>
              </div>
              <div>
                {t.interestRate}:{' '}
                <span className="font-mono font-semibold text-[#006A4E] tabular-nums">
                  {rateText}% {t.perAnnum}
                </span>
              </div>
            </div>
          </div>
        </header>

        {/* Memo & Date */}
        <div className="print-memo flex flex-col gap-1.5 text-xs text-slate-700 sm:flex-row sm:items-center sm:justify-between">
          <div>
            {t.memoNo}:{' '}
            <span className="font-mono font-semibold text-slate-900">
              {toLangDigits(memoNumber, lang)}
            </span>
          </div>
          <div>
            {t.dateLabel}:{' '}
            <span className="font-mono font-medium text-slate-900">{formattedToday}</span>
          </div>
        </div>

        {/* Official Chithi */}
        <section
          aria-label="Official GPF Letter"
          className="print-chithi space-y-4 text-sm leading-relaxed text-slate-800 print-break-inside-avoid"
        >
          <div className="print-recipient rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-1">
            <div className="text-xs font-semibold text-slate-500">{t.toLabel}</div>
            <div className="font-display text-base font-bold text-slate-900">
              {profile.name}
            </div>
            <div className="text-xs text-slate-600">
              {profile.designation !== '—' ? `${profile.designation} · ` : ''}
              {t.volumeLabel}:{' '}
              <span className="font-mono font-semibold text-slate-800">{profile.volume}</span>
              {' · '}
              {t.accountSlLabel}:{' '}
              <span className="font-mono font-semibold text-slate-800">
                {profile.accountNo ? toLangDigits(profile.accountNo, lang) : '—'}
              </span>
            </div>
          </div>

          <p className="font-semibold text-slate-900">
            {t.letterSubjectPrefix} {fyText}.
          </p>

          <p>{t.salutation}</p>

          {lang === 'bn' ? (
            <p>
              <strong>রপ্তানি উন্নয়ন ব্যুরো (ইপিবি)</strong>-এর হিসাব ও অর্থ বিভাগে সংরক্ষিত সাধারণ ভবিষ্য তহবিল (জিপিএফ) লেজার অনুযায়ী{' '}
              <strong className="font-mono">{fyText}</strong> অর্থ বছরের জন্য আপনার ব্যক্তিগত জিপিএফ হিসাব বিবরণী নিম্নে প্রত্যয়ন করা হলো। প্রারম্ভিক স্থিতি{' '}
              <strong className="font-mono tabular-nums">
                {formatMoneyForLang(profile.openingBalance, lang, settings.currencyPrefix)}
              </strong>
              , বার্ষিক মোট জমা{' '}
              <strong className="font-mono tabular-nums">
                {formatMoneyForLang(annualDeposits, lang, settings.currencyPrefix)}
              </strong>
              {advanceAdjustment > 0 ? (
                <>
                  , অগ্রীম মঞ্জুরি সমন্বয়{' '}
                  <strong className="font-mono tabular-nums">
                    {formatMoneyForLang(advanceAdjustment, lang, settings.currencyPrefix)}
                  </strong>
                </>
              ) : null}
              {profile.withdrawal > 0 ? (
                <>
                  {' '}এবং উত্তোলন/অগ্রিম{' '}
                  <strong className="font-mono tabular-nums">
                    {formatMoneyForLang(profile.withdrawal, lang, settings.currencyPrefix)}
                  </strong>
                </>
              ) : null}
              {isStatusOnlyRecord && profile.statusNote ? (
                <>
                  {' '}হিসেবে নথিভুক্ত রয়েছে এবং হিসাবের অবস্থা/মন্তব্য হিসেবে{' '}
                  <strong className="text-[#006A4E]">“{profile.statusNote}”</strong> লিপিবদ্ধ আছে।
                </>
              ) : (
                <>
                  {' '}সমন্বয়পূর্বক বার্ষিক <strong className="font-mono">{rateText}%</strong> হারে অর্জিত মুনাফা{' '}
                  <strong className="font-mono text-[#006A4E] tabular-nums">
                    {formatMoneyForLang(totalInterest, lang, settings.currencyPrefix)}
                  </strong>
                  {' '}সহ আপনার মোট সমাপনী স্থিতি{' '}
                  <strong className="font-mono text-slate-900 tabular-nums">
                    {formatMoneyForLang(closingBalance, lang, settings.currencyPrefix)}
                  </strong>
                  ।
                </>
              )}
            </p>
          ) : (
            <p>
              With reference to the General Provident Fund ledger maintained by the Accounts &amp; Finance Division of the{' '}
              <strong>Export Promotion Bureau (EPB)</strong>, your individual GPF account statement for Financial Year{' '}
              <strong className="font-mono">{fyText}</strong> is certified below. With an opening balance of{' '}
              <strong className="font-mono tabular-nums">
                {formatMoneyForLang(profile.openingBalance, lang, settings.currencyPrefix)}
              </strong>
              , total annual subscription deposits of{' '}
              <strong className="font-mono tabular-nums">
                {formatMoneyForLang(annualDeposits, lang, settings.currencyPrefix)}
              </strong>
              {advanceAdjustment > 0 ? (
                <>
                  , advance/sanction adjustment of{' '}
                  <strong className="font-mono tabular-nums">
                    {formatMoneyForLang(advanceAdjustment, lang, settings.currencyPrefix)}
                  </strong>
                </>
              ) : null}
              {profile.withdrawal > 0 ? (
                <>
                  , and withdrawals/loans of{' '}
                  <strong className="font-mono tabular-nums">
                    {formatMoneyForLang(profile.withdrawal, lang, settings.currencyPrefix)}
                  </strong>
                </>
              ) : null}
              {isStatusOnlyRecord && profile.statusNote ? (
                <>
                  , this ledger entry is recorded under the status note{' '}
                  <strong className="text-[#006A4E]">“{profile.statusNote}”</strong>.
                </>
              ) : (
                <>
                  , your accrued GPF interest at{' '}
                  <strong className="font-mono">{rateText}%</strong> per annum amounts to{' '}
                  <strong className="font-mono text-[#006A4E] tabular-nums">
                    {formatMoneyForLang(totalInterest, lang, settings.currencyPrefix)}
                  </strong>
                  , resulting in a closing balance of{' '}
                  <strong className="font-mono text-slate-900 tabular-nums">
                    {formatMoneyForLang(closingBalance, lang, settings.currencyPrefix)}
                  </strong>
                  .
                </>
              )}
            </p>
          )}
        </section>

        {/* All Information Extracted from the .xlsx File for this Person */}
        <section aria-label={t.recordDetailsTitle} className="print-break-inside-avoid">
          <h2 className="print-section-title font-display text-sm font-semibold text-slate-900 mb-3">
            {t.recordDetailsTitle}
          </h2>
          <dl className="print-fields-grid grid grid-cols-1 divide-y divide-slate-100 rounded-lg border border-slate-200 sm:grid-cols-2 sm:divide-y-0">
            {displayFields.map((fieldKey, index) => {
              const rawValue = profile.rawFields[fieldKey];
              const displayValue =
                rawValue === '' || rawValue === undefined || rawValue === null
                  ? '—'
                  : typeof rawValue === 'number'
                    ? formatRawNumberForLang(rawValue, lang)
                    : toLangDigits(String(rawValue), lang);

              const isEvenRow = Math.floor(index / 2) % 2 === 1;
              return (
                <div
                  key={fieldKey}
                  className={`flex items-baseline justify-between gap-4 border-b border-slate-100 px-4 py-2.5 text-sm sm:odd:border-r ${
                    isEvenRow ? 'bg-slate-50/50' : 'bg-white'
                  }`}
                >
                  <dt className="text-xs font-medium text-slate-500 shrink-0">
                    {fieldKey}
                  </dt>
                  <dd
                    className={`text-right text-slate-900 break-words ${
                      typeof rawValue === 'number' ? 'font-mono font-medium tabular-nums' : 'font-medium'
                    }`}
                  >
                    {displayValue}
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>

        {/* GPF Interest Summary */}
        <section aria-label={t.interestSummaryTitle} className="print-break-inside-avoid">
          <h2 className="print-section-title font-display text-sm font-semibold text-slate-900 mb-3">
            {t.interestSummaryTitle} ({rateText}%)
          </h2>
          <div className="print-summary rounded-lg border border-slate-200 divide-y divide-slate-100">
            <div className="flex items-center justify-between px-4 py-2.5 text-sm">
              <span className="text-slate-600">{t.openingBalance}</span>
              <span className="font-mono font-medium text-slate-900 tabular-nums">
                {formatMoneyForLang(profile.openingBalance, lang, settings.currencyPrefix)}
              </span>
            </div>
            <div className="flex items-center justify-between px-4 py-2.5 text-sm">
              <span className="text-slate-600">{t.totalAnnualDeposits}</span>
              <span className="font-mono font-medium text-slate-900 tabular-nums">
                +{formatMoneyForLang(annualDeposits, lang, settings.currencyPrefix)}
              </span>
            </div>
            {advanceAdjustment > 0 && (
              <div className="flex items-center justify-between px-4 py-2.5 text-sm">
                <span className="text-slate-600">{t.advanceAdjustment}</span>
                <span className="font-mono font-medium text-slate-900 tabular-nums">
                  +{formatMoneyForLang(advanceAdjustment, lang, settings.currencyPrefix)}
                </span>
              </div>
            )}
            {profile.withdrawal > 0 && (
              <div className="flex items-center justify-between px-4 py-2.5 text-sm">
                <span className="text-slate-600">{t.withdrawalsLoans}</span>
                <span className="font-mono font-medium text-amber-700 tabular-nums">
                  -{formatMoneyForLang(profile.withdrawal, lang, settings.currencyPrefix)}
                </span>
              </div>
            )}
            {profile.statusNote && (
              <div className="flex items-center justify-between px-4 py-2.5 text-sm">
                <span className="text-slate-600">{t.statusNoteLabel}</span>
                <span className="font-semibold text-[#006A4E]">{profile.statusNote}</span>
              </div>
            )}
            {!isStatusOnlyRecord && (
              <>
                <div className="flex items-center justify-between bg-emerald-50/70 px-4 py-3 text-sm font-semibold">
                  <span className="text-slate-900">
                    {t.annualGpfInterest} ({rateText}%)
                  </span>
                  <span className="font-mono text-[#006A4E] tabular-nums">
                    +{formatMoneyForLang(totalInterest, lang, settings.currencyPrefix)}
                  </span>
                </div>
                <div className="flex items-center justify-between bg-slate-50 px-4 py-3 text-sm font-bold">
                  <span className="text-slate-900">{t.closingBalance}</span>
                  <span className="font-mono text-slate-900 tabular-nums">
                    {formatMoneyForLang(closingBalance, lang, settings.currencyPrefix)}
                  </span>
                </div>
              </>
            )}
          </div>
        </section>

        {/* Official Signatory Block */}
        <footer className="print-signatories grid grid-cols-1 gap-8 pt-10 text-xs text-slate-700 sm:grid-cols-3 print-break-inside-avoid">
          <div className="border-t border-slate-400 pt-2 text-center">
            <div className="font-semibold text-slate-900">{t.preparedBy}</div>
            <div>{t.preparedByRole}</div>
          </div>
          <div className="border-t border-slate-400 pt-2 text-center">
            <div className="font-semibold text-slate-900">{t.checkedBy}</div>
            <div>{t.checkedByRole}</div>
          </div>
          <div className="border-t border-slate-400 pt-2 text-center">
            <div className="font-semibold text-slate-900">{t.approvedBy}</div>
            <div>{t.approvedByRole}</div>
          </div>
        </footer>
      </article>
    </div>
  );
};
