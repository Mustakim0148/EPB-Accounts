import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { AdminPage, LOCAL_ADMIN_TOKEN } from './components/AdminPage';
import { BrandLogo } from './components/BrandLogo';
import { Header } from './components/Header';
import { ProfileDetailView } from './components/ProfileDetailView';
import { ProfileDirectory } from './components/ProfileDirectory';
import { auth } from './firebase';
import { GpfSettings, LedgerDataset } from './types/gpf';
import { getNameMatchScore } from './utils/bengaliSearch';
import { normalizeExistingDataset, parseExcelFile } from './utils/excelParser';
import {
  checkUserIsAuthorizedAdmin,
  fetchLedgerFromFirestore,
  publishLedgerToFirestore,
  subscribeToLedgerRevision,
} from './utils/firestoreLedger';
import { Language, TRANSLATIONS } from './utils/i18n';

const STORAGE_DATASET_KEY = 'gpfic_ledger_dataset_v1';
const STORAGE_LANG_KEY = 'epb_language_v1';

const DEFAULT_SETTINGS: GpfSettings = {
  interestRate: 13,
  method: 'start_of_month',
  financialYear: '2025-2026',
  currencyPrefix: 'BDT',
};

function loadSavedLang(): Language {
  try {
    const raw = localStorage.getItem(STORAGE_LANG_KEY);
    return raw === 'bn' ? 'bn' : 'en';
  } catch {
    return 'en';
  }
}

function loadLocalDataset(): LedgerDataset | null {
  try {
    const raw = localStorage.getItem(STORAGE_DATASET_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LedgerDataset;
    if (parsed && Array.isArray(parsed.profiles) && parsed.profiles.length > 0) {
      return normalizeExistingDataset(parsed);
    }
    return null;
  } catch {
    return null;
  }
}

function saveLocalDataset(next: LedgerDataset): void {
  try {
    localStorage.setItem(STORAGE_DATASET_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

function isAdminPath(pathname: string): boolean {
  const normalized = pathname.replace(/\/+$/, '');
  return normalized === '/admin' || normalized.endsWith('/admin');
}

export default function App() {
  const [pathname, setPathname] = useState<string>(() => window.location.pathname);
  const [lang, setLang] = useState<Language>(() => loadSavedLang());
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [dataset, setDataset] = useState<LedgerDataset | null>(() => loadLocalDataset());
  const [activeSheetIndex, setActiveSheetIndex] = useState<number>(() => {
    const initial = loadLocalDataset();
    return initial?.sheets && initial.sheets.length > 1 ? initial.sheets.length - 1 : 0;
  });
  const [selectedVolume, setSelectedVolume] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState<boolean>(false);
  const [isSyncingToCloud, setIsSyncingToCloud] = useState<boolean>(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [uploadSuccessMessage, setUploadSuccessMessage] = useState<string | null>(null);

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [firebaseAuthReady, setFirebaseAuthReady] = useState<boolean>(false);
  const [isCloudAdmin, setIsCloudAdmin] = useState<boolean>(false);
  const [cloudRevisionId, setCloudRevisionId] = useState<string | null>(null);

  const latestRevisionRef = useRef<string | undefined>(dataset?.revisionId);
  const inFlightRevisionRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const t = TRANSLATIONS[lang];

  useEffect(() => {
    latestRevisionRef.current = dataset?.revisionId;
  }, [dataset]);

  const applyNewDataset = useCallback((nextDataset: LedgerDataset, resetSelection = false) => {
    setDataset(nextDataset);
    latestRevisionRef.current = nextDataset.revisionId;
    setActiveSheetIndex(
      nextDataset.sheets && nextDataset.sheets.length > 1 ? nextDataset.sheets.length - 1 : 0
    );
    saveLocalDataset(nextDataset);
    if (resetSelection) {
      setSelectedVolume('');
      setSearchQuery('');
      setSelectedProfileId(null);
    }
  }, []);

  const handleChangeLang = (nextLang: Language) => {
    setLang(nextLang);
    try {
      localStorage.setItem(STORAGE_LANG_KEY, nextLang);
    } catch {
      // Ignore storage quota errors
    }
  };

  useEffect(() => {
    const handlePopState = () => {
      setPathname(window.location.pathname);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Track Firebase Google Auth session for /admin cloud publishing
  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (!active) return;
      setFirebaseUser(user);
      setFirebaseAuthReady(true);
      if (user) {
        void checkUserIsAuthorizedAdmin(user).then((authorized) => {
          if (active) setIsCloudAdmin(authorized);
        });
      } else {
        setIsCloudAdmin(false);
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // Initial load from Firestore (with /api/ledger fallback if cloud is empty) + live cross-device listener
  useEffect(() => {
    let active = true;

    async function syncInitialLedger() {
      const localCached = loadLocalDataset();
      try {
        const cloudDataset = await fetchLedgerFromFirestore(localCached);
        if (active && cloudDataset) {
          setCloudRevisionId(cloudDataset.revisionId ?? null);
          applyNewDataset(cloudDataset);
          return;
        }
      } catch (err) {
        console.error('Firestore initial fetch failed:', err);
      }

      // Fallback to local Express API when Firestore has no published ledger yet
      try {
        const res = await fetch('/api/ledger');
        const contentType = res.headers.get('content-type') ?? '';
        if (!res.ok || !contentType.includes('application/json')) return;
        const data = (await res.json()) as { dataset: LedgerDataset | null };
        if (active && data.dataset && Array.isArray(data.dataset.profiles)) {
          const normalized = normalizeExistingDataset(data.dataset);
          applyNewDataset(normalized);
        }
      } catch {
        // Keep localStorage cache if offline
      }
    }

    void syncInitialLedger();

    const unsubscribeRevision = subscribeToLedgerRevision((nextRevisionId) => {
      if (!active) return;
      setCloudRevisionId(nextRevisionId);
      if (
        latestRevisionRef.current === nextRevisionId ||
        inFlightRevisionRef.current === nextRevisionId
      ) {
        return;
      }

      inFlightRevisionRef.current = nextRevisionId;
      void fetchLedgerFromFirestore(loadLocalDataset())
        .then((freshDataset) => {
          if (active && freshDataset) {
            applyNewDataset(freshDataset);
          }
        })
        .catch((err) => {
          console.error('Live Firestore sync failed:', err);
        })
        .finally(() => {
          if (inFlightRevisionRef.current === nextRevisionId) {
            inFlightRevisionRef.current = null;
          }
        });
    });

    return () => {
      active = false;
      unsubscribeRevision();
    };
  }, [applyNewDataset]);

  useEffect(() => {
    const handleStorageSync = (e: StorageEvent) => {
      if (e.key === STORAGE_DATASET_KEY) {
        setDataset(loadLocalDataset());
      } else if (e.key === STORAGE_LANG_KEY) {
        setLang(loadSavedLang());
      }
    };
    window.addEventListener('storage', handleStorageSync);
    return () => window.removeEventListener('storage', handleStorageSync);
  }, []);

  const navigateTo = (targetPath: string) => {
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
      setPathname(targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const activeSheet = useMemo(() => {
    if (!dataset) return null;
    if (dataset.sheets && dataset.sheets.length > 0) {
      return dataset.sheets[activeSheetIndex] ?? dataset.sheets[dataset.sheets.length - 1];
    }
    return {
      sheetName: dataset.sheetName,
      financialYear: dataset.financialYear,
      headers: dataset.headers,
      profiles: dataset.profiles,
    };
  }, [dataset, activeSheetIndex]);

  const uniqueVolumes = useMemo(() => {
    if (!activeSheet) return [];
    const counts = new Map<string, number>();
    activeSheet.profiles.forEach((profile) => {
      counts.set(profile.volume, (counts.get(profile.volume) ?? 0) + 1);
    });
    return Array.from(counts.entries())
      .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
      .map(([volume, count]) => ({ volume, count }));
  }, [activeSheet]);

  const filteredProfiles = useMemo(() => {
    if (!activeSheet) return [];
    const trimmedQuery = searchQuery.trim();
    const volumeFiltered = activeSheet.profiles.filter(
      (profile) => !selectedVolume || profile.volume === selectedVolume
    );

    if (!trimmedQuery) {
      return volumeFiltered;
    }

    return volumeFiltered
      .map((profile) => ({
        profile,
        score: getNameMatchScore(profile.name, trimmedQuery),
      }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.profile);
  }, [activeSheet, selectedVolume, searchQuery]);

  const selectedProfile = useMemo(() => {
    if (!activeSheet || !selectedProfileId) return null;
    return activeSheet.profiles.find((p) => p.id === selectedProfileId) ?? null;
  }, [activeSheet, selectedProfileId]);

  const profileYearOptions = useMemo(() => {
    if (!dataset || !selectedProfile) return undefined;
    const sheetList =
      dataset.sheets && dataset.sheets.length > 0
        ? dataset.sheets
        : [
            {
              sheetName: dataset.sheetName,
              financialYear: dataset.financialYear,
              headers: dataset.headers,
              profiles: dataset.profiles,
            },
          ];

    const normalizeNameKey = (n: string) => n.replace(/[\s.]+/g, '').trim();
    const targetExactName = selectedProfile.name.trim();
    const targetNameKey = normalizeNameKey(selectedProfile.name);
    const targetVolume = selectedProfile.volume.trim();
    const targetAccount = selectedProfile.accountNo.trim();
    const isLikelyAccountId = targetAccount.length >= 4 && !/^\d{1,3}$/.test(targetAccount);

    return sheetList
      .map((sheet, idx) => {
        const rawLabel = sheet.financialYear || sheet.sheetName;
        const shortMatch = rawLabel.match(/20(\d{2})\s*[-–/]\s*(?:20)?(\d{2})/);
        const label = shortMatch ? `${shortMatch[1]}-${shortMatch[2]}` : rawLabel;

        const match =
          sheet.profiles.find(
            (p) => p.name.trim() === targetExactName && p.volume.trim() === targetVolume
          ) ??
          sheet.profiles.find(
            (p) => normalizeNameKey(p.name) === targetNameKey && p.volume.trim() === targetVolume
          ) ??
          sheet.profiles.find((p) => p.name.trim() === targetExactName) ??
          sheet.profiles.find((p) => normalizeNameKey(p.name) === targetNameKey) ??
          (isLikelyAccountId
            ? sheet.profiles.find((p) => p.accountNo.trim() === targetAccount)
            : undefined);

        if (!match) return null;

        return {
          sheetIndex: idx,
          label,
          matchingProfileId: match.id,
        };
      })
      .filter(
        (opt): opt is { sheetIndex: number; label: string; matchingProfileId: string } =>
          opt !== null
      );
  }, [dataset, selectedProfile]);

  const activeSettings = useMemo<GpfSettings>(() => {
    return {
      ...DEFAULT_SETTINGS,
      financialYear: activeSheet?.financialYear || dataset?.financialYear || DEFAULT_SETTINGS.financialYear,
    };
  }, [activeSheet, dataset]);

  const handleFileSelected = async (file: File) => {
    setIsParsing(true);
    setParseError(null);
    setUploadSuccessMessage(null);
    try {
      const parsed = await parseExcelFile(file);

      if (adminToken && adminToken !== LOCAL_ADMIN_TOKEN) {
        const res = await fetch('/api/ledger', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify(parsed),
        });
        if (!res.ok) {
          const errData = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errData.error || 'Failed to publish ledger on server.');
        }
      }

      if (isCloudAdmin) {
        const published = await publishLedgerToFirestore(parsed);
        setCloudRevisionId(published.revisionId ?? null);
        applyNewDataset(published, true);
        setUploadSuccessMessage(
          t.cloudSyncSuccessMsg
            .replace('{file}', published.fileName)
            .replace('{count}', String(published.profiles.length))
        );
      } else {
        applyNewDataset(parsed, true);
        setParseError(t.cloudSyncLocalWarning);
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to parse this file. Please ensure it is a valid .xlsx spreadsheet.';
      setParseError(message);
    } finally {
      setIsParsing(false);
    }
  };

  const handleSyncExistingToCloud = async () => {
    if (!dataset) return;
    setIsSyncingToCloud(true);
    setParseError(null);
    setUploadSuccessMessage(null);
    try {
      const published = await publishLedgerToFirestore(dataset);
      setCloudRevisionId(published.revisionId ?? null);
      applyNewDataset(published);
      setUploadSuccessMessage(
        t.cloudSyncSuccessMsg
          .replace('{file}', published.fileName)
          .replace('{count}', String(published.profiles.length))
      );
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : 'Unable to sync dataset to cloud.'
      );
    } finally {
      setIsSyncingToCloud(false);
    }
  };

  const adminMode = isAdminPath(pathname);

  const globalFileInput = (
    <input
      ref={fileInputRef}
      type="file"
      accept=".xlsx,.xls,.csv"
      onChange={(e) => {
        const selected = e.target.files?.[0];
        if (selected) {
          void handleFileSelected(selected);
        }
        e.target.value = '';
      }}
      className="sr-only"
      aria-label="Choose Excel file"
    />
  );

  if (adminMode) {
    return (
      <>
        {globalFileInput}
        <AdminPage
          lang={lang}
          onChangeLang={handleChangeLang}
          dataset={dataset}
          adminToken={adminToken}
          onSetAdminToken={setAdminToken}
          onTriggerUpload={() => fileInputRef.current?.click()}
          onFileSelected={(file) => {
            void handleFileSelected(file);
          }}
          onGoHome={() => {
            setSelectedProfileId(null);
            navigateTo('/');
          }}
          isParsing={isParsing}
          parseError={parseError}
          uploadSuccessMessage={uploadSuccessMessage}
          firebaseUser={firebaseUser}
          firebaseAuthReady={firebaseAuthReady}
          isCloudAdmin={isCloudAdmin}
          cloudRevisionId={cloudRevisionId}
          isSyncingToCloud={isSyncingToCloud}
          onSyncExistingToCloud={handleSyncExistingToCloud}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 print:min-h-0 print:bg-white">
      <Header
        lang={lang}
        onChangeLang={handleChangeLang}
        onGoHome={() => {
          setSelectedProfileId(null);
          navigateTo('/');
        }}
      />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-8 print:max-w-none print:p-0">
        {selectedProfile && activeSheet ? (
          <ProfileDetailView
            lang={lang}
            profile={selectedProfile}
            headers={activeSheet.headers}
            settings={activeSettings}
            onBack={() => setSelectedProfileId(null)}
            yearOptions={profileYearOptions}
            activeSheetIndex={activeSheetIndex}
            onSelectYear={(nextSheetIdx) => {
              const targetOpt = profileYearOptions?.find((o) => o.sheetIndex === nextSheetIdx);
              if (targetOpt?.matchingProfileId) {
                setActiveSheetIndex(nextSheetIdx);
                setSelectedVolume('');
                setSelectedProfileId(targetOpt.matchingProfileId);
              }
            }}
          />
        ) : (
          <div className="space-y-5">
            {/* Official Bangladesh Government Masthead */}
            <div className="overflow-hidden rounded-xl border border-[#006A4E]/20 bg-[#006A4E] text-white">
              <div className="flex items-center gap-4 px-6 py-5">
                <div className="rounded-lg bg-white p-1.5 shrink-0">
                  <BrandLogo size="lg" showTitle={false} />
                </div>
                <div>
                  <div className="text-xs font-medium text-emerald-100">
                    {t.govLine}
                  </div>
                  <h1 className="mt-0.5 font-display text-xl font-bold tracking-tight text-white sm:text-2xl text-balance">
                    {t.heroTitle}
                  </h1>
                </div>
              </div>
              <div className="h-1 w-full bg-[#F42A41]" />
            </div>

            {dataset ? (
              <ProfileDirectory
                lang={lang}
                filteredProfiles={filteredProfiles}
                uniqueVolumes={uniqueVolumes}
                selectedVolume={selectedVolume}
                onVolumeChange={setSelectedVolume}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                onSelectProfile={(profile) => {
                  setSelectedProfileId(profile.id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            ) : (
              <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
                <p className="font-display text-base font-semibold text-slate-900">
                  {t.noRecordsTitle}
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  {t.noRecordsSubtitle}
                </p>
              </div>
            )}
          </div>
        )}
      </main>

      <footer className="no-print border-t border-slate-200 bg-white py-4">
        <div className="mx-auto flex max-w-5xl flex-col gap-1 px-4 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>{t.footerLeft}</span>
          <span>{t.footerRight}</span>
        </div>
      </footer>
    </div>
  );
}
