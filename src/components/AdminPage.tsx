import React, { useEffect, useRef, useState } from 'react';
import { User, signInWithPopup, signOut } from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Cloud,
  CloudOff,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Lock,
  LogOut,
  RefreshCw,
  Upload,
} from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth, googleProvider } from '../firebase';
import { LedgerDataset } from '../types/gpf';
import { Language, TRANSLATIONS, toLangDigits } from '../utils/i18n';
import { BrandLogo } from './BrandLogo';
import { LanguageToggle } from './LanguageToggle';

export const LOCAL_ADMIN_TOKEN = 'LOCAL_ADMIN_SESSION';
const LOCAL_ADMIN_CRED_KEY = 'epb_admin_cred_v1';

interface LocalAdminCred {
  salt: string;
  hash: string;
}

async function hashPasscodeWebCrypto(passcode: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${passcode}`);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h = 2166136261;
  for (let i = 0; i < data.length; i++) {
    h ^= data[i];
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

function generateSaltHex(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function readLocalAdminCred(): LocalAdminCred | null {
  try {
    const raw = localStorage.getItem(LOCAL_ADMIN_CRED_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalAdminCred>;
    if (typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
      return { salt: parsed.salt, hash: parsed.hash };
    }
    return null;
  } catch {
    return null;
  }
}

interface AdminStatusResponse {
  configured: boolean;
  source: 'env' | 'claimed' | 'unconfigured';
  authenticated: boolean;
}

interface AdminPageProps {
  lang: Language;
  onChangeLang: (lang: Language) => void;
  dataset: LedgerDataset | null;
  adminToken: string | null;
  onSetAdminToken: (token: string | null) => void;
  onTriggerUpload: () => void;
  onFileSelected: (file: File) => void;
  onGoHome: () => void;
  isParsing: boolean;
  parseError: string | null;
  uploadSuccessMessage: string | null;
  firebaseUser: User | null;
  firebaseAuthReady: boolean;
  isCloudAdmin: boolean;
  cloudRevisionId: string | null;
  isSyncingToCloud: boolean;
  onSyncExistingToCloud: () => Promise<void>;
}

export const AdminPage: React.FC<AdminPageProps> = ({
  lang,
  onChangeLang,
  dataset,
  adminToken,
  onSetAdminToken,
  onTriggerUpload,
  onFileSelected,
  onGoHome,
  isParsing,
  parseError,
  uploadSuccessMessage,
  firebaseUser,
  firebaseAuthReady,
  isCloudAdmin,
  cloudRevisionId,
  isSyncingToCloud,
  onSyncExistingToCloud,
}) => {
  const t = TRANSLATIONS[lang];
  const [statusLoading, setStatusLoading] = useState(true);
  const [standaloneMode, setStandaloneMode] = useState(false);
  const [status, setStatus] = useState<AdminStatusResponse>({
    configured: true,
    source: 'env',
    authenticated: false,
  });
  const [passcodeInput, setPasscodeInput] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [cloudAuthBusy, setCloudAuthBusy] = useState(false);
  const [cloudAuthError, setCloudAuthError] = useState<string | null>(null);
  const [unauthorizedDomainHost, setUnauthorizedDomainHost] = useState<string | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const dragCounter = useRef(0);

  useEffect(() => {
    let active = true;
    async function fetchStatus() {
      if (adminToken === LOCAL_ADMIN_TOKEN) {
        setStandaloneMode(true);
        setStatus({ configured: true, source: 'claimed', authenticated: true });
        setStatusLoading(false);
        return;
      }

      setStatusLoading(true);
      try {
        const res = await fetch('/api/admin/status', {
          headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : {},
        });
        const contentType = res.headers.get('content-type') ?? '';
        if (!res.ok || !contentType.includes('application/json')) {
          throw new Error('Static deployment mode');
        }
        const data = (await res.json()) as AdminStatusResponse;
        if (!active) return;
        setStandaloneMode(false);
        setStatus(data);
        if (adminToken && !data.authenticated) {
          onSetAdminToken(null);
        }
      } catch {
        if (!active) return;
        setStandaloneMode(true);
        const localCred = readLocalAdminCred();
        setStatus({
          configured: Boolean(localCred),
          source: localCred ? 'claimed' : 'unconfigured',
          authenticated: false,
        });
      } finally {
        if (active) {
          setStatusLoading(false);
        }
      }
    }
    void fetchStatus();
    return () => {
      active = false;
    };
  }, [adminToken, onSetAdminToken]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const trimmed = passcodeInput.trim();
    if (!trimmed) {
      setAuthError('Please enter the administrator password.');
      return;
    }

    setAuthSubmitting(true);
    try {
      if (standaloneMode) {
        const existing = readLocalAdminCred();
        if (!existing) {
          if (trimmed.length < 2 || trimmed.length > 128) {
            setAuthError('Passcode must be between 2 and 128 characters.');
            return;
          }
          const salt = generateSaltHex();
          const hash = await hashPasscodeWebCrypto(trimmed, salt);
          localStorage.setItem(LOCAL_ADMIN_CRED_KEY, JSON.stringify({ salt, hash }));
          setPasscodeInput('');
          onSetAdminToken(LOCAL_ADMIN_TOKEN);
          setStatus({ configured: true, source: 'claimed', authenticated: true });
          return;
        }

        const candidateHash = await hashPasscodeWebCrypto(trimmed, existing.salt);
        if (candidateHash !== existing.hash) {
          setAuthError('Incorrect admin password.');
          return;
        }
        setPasscodeInput('');
        onSetAdminToken(LOCAL_ADMIN_TOKEN);
        setStatus({ configured: true, source: 'claimed', authenticated: true });
        return;
      }

      const endpoint = status.configured ? '/api/admin/login' : '/api/admin/claim';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: trimmed }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'Authentication failed.');
        return;
      }
      setPasscodeInput('');
      onSetAdminToken(data.token);
      setStatus((prev) => ({ ...prev, configured: true, authenticated: true }));
    } catch {
      setAuthError('Network error while verifying credentials.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    try {
      if (adminToken && adminToken !== LOCAL_ADMIN_TOKEN && !standaloneMode) {
        await fetch('/api/admin/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminToken}` },
        });
      }
    } finally {
      onSetAdminToken(null);
      setStatus((prev) => ({ ...prev, authenticated: false }));
    }
  };

  const handleConnectGoogle = async () => {
    setCloudAuthBusy(true);
    setCloudAuthError(null);
    setUnauthorizedDomainHost(null);
    try {
      if (auth.currentUser) {
        await signOut(auth);
      }
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as { code: unknown }).code) : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      if (code === 'auth/unauthorized-domain') {
        const host = window.location.hostname;
        setUnauthorizedDomainHost(host);
        setCloudAuthError(t.cloudSyncUnauthorizedDomain.replace('{host}', host));
      } else {
        setCloudAuthError(err instanceof Error ? err.message : 'Unable to sign in with Google.');
      }
    } finally {
      setCloudAuthBusy(false);
    }
  };

  const handleDisconnectGoogle = async () => {
    setCloudAuthBusy(true);
    setCloudAuthError(null);
    setUnauthorizedDomainHost(null);
    try {
      await signOut(auth);
    } catch (err) {
      setCloudAuthError(err instanceof Error ? err.message : 'Unable to disconnect Google account.');
    } finally {
      setCloudAuthBusy(false);
    }
  };

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current += 1;
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current -= 1;
    if (dragCounter.current <= 0) {
      dragCounter.current = 0;
      setIsDragging(false);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current = 0;
    setIsDragging(false);
    const droppedFile = e.dataTransfer.files?.[0];
    if (droppedFile) {
      onFileSelected(droppedFile);
    }
  };

  if (statusLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 px-4">
        <div className="rounded-xl border border-slate-200 bg-white px-8 py-6 text-center">
          <BrandLogo title={t.brandTitle} />
          <p className="mt-3 text-sm text-slate-500">{t.checkingSession}</p>
        </div>
      </div>
    );
  }

  if (!adminToken || !status.authenticated) {
    return (
      <div className="min-h-screen flex flex-col justify-between bg-slate-50 px-4 py-10">
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center">
          <div className="rounded-xl border border-slate-200 bg-white p-7 sm:p-8">
            <div className="flex items-center justify-between border-b border-slate-100 pb-5">
              <BrandLogo title={t.brandTitle} />
              <LanguageToggle lang={lang} onChange={onChangeLang} />
            </div>

            <div className="mt-6">
              <div className="flex items-center gap-2 text-slate-900">
                <Lock className="h-4 w-4 text-[#006A4E]" aria-hidden="true" />
                <h1 className="font-display text-xl font-bold tracking-tight">
                  {status.configured ? t.adminSignIn : t.adminInitialSetup}
                </h1>
              </div>

              <p className="mt-1.5 text-sm text-slate-600">
                {status.configured ? t.adminSignInDesc : t.adminSetupDesc}
              </p>

              <form onSubmit={handleAuthSubmit} className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="admin-password-input"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    {status.configured ? t.adminPasswordLabel : t.setAdminPasswordLabel}
                  </label>
                  <div className="relative">
                    <input
                      id="admin-password-input"
                      type={showPasscode ? 'text' : 'password'}
                      autoFocus
                      autoComplete={status.configured ? 'current-password' : 'new-password'}
                      value={passcodeInput}
                      onChange={(e) => setPasscodeInput(e.target.value)}
                      placeholder={
                        status.configured ? t.enterPasswordPlaceholder : t.setPasswordPlaceholder
                      }
                      className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#006A4E] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPasscode((prev) => !prev)}
                      aria-label={showPasscode ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showPasscode ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {authError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800"
                  >
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" aria-hidden="true" />
                    <span>{authError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="h-10 w-full rounded-lg bg-[#006A4E] px-4 text-sm font-semibold text-white hover:bg-[#005740] disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {authSubmitting
                    ? t.verifyingBtn
                    : status.configured
                      ? t.signInBtn
                      : t.savePasscodeBtn}
                </button>
              </form>
            </div>
          </div>

          <div className="mt-5 text-center">
            <button
              type="button"
              onClick={onGoHome}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline underline-offset-4 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.returnToSite}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const formattedDate = dataset?.uploadedAt
    ? new Date(dataset.uploadedAt).toLocaleString(lang === 'bn' ? 'bn-BD' : undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

  const isDatasetCloudSynced =
    Boolean(dataset?.revisionId) &&
    Boolean(cloudRevisionId) &&
    dataset?.revisionId === cloudRevisionId;

  const needsManualCloudPush = Boolean(dataset) && isCloudAdmin && !isDatasetCloudSynced;

  const firebaseAuthConsoleUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="h-1 w-full bg-[#006A4E]" />
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onGoHome}
              className="focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#006A4E] cursor-pointer"
            >
              <BrandLogo title={t.brandTitle} />
            </button>
            <span className="hidden sm:inline text-slate-300" aria-hidden="true">/</span>
            <span className="hidden sm:inline font-display text-sm font-semibold text-slate-700 whitespace-nowrap shrink-0">
              {t.adminPanel}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onGoHome}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.viewWebsite}</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.signOut}</span>
            </button>
            <LanguageToggle lang={lang} onChange={onChangeLang} />
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center gap-5 px-4 py-8 sm:px-6">
        {/* Multi-Device Cloud Sync Bar */}
        <section
          aria-label="Cloud Sync Status"
          className={`rounded-xl border bg-white p-5 sm:p-6 ${
            isCloudAdmin
              ? 'border-emerald-200'
              : 'border-amber-200 bg-amber-50/40'
          }`}
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div
                className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                  isCloudAdmin
                    ? 'border-emerald-200 bg-emerald-50 text-[#006A4E]'
                    : 'border-amber-200 bg-amber-100/70 text-amber-700'
                }`}
              >
                {isCloudAdmin ? (
                  <Cloud className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <CloudOff className="h-4 w-4" aria-hidden="true" />
                )}
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-sm font-bold text-slate-900">
                  {t.cloudSyncTitle}
                </h2>
                <p className="text-xs leading-relaxed text-slate-600">
                  {!firebaseAuthReady
                    ? t.checkingSession
                    : isCloudAdmin && firebaseUser?.email
                      ? t.cloudSyncConnectedDesc.replace('{email}', firebaseUser.email)
                      : firebaseUser?.email
                        ? t.cloudSyncUnauthorizedDesc.replace('{email}', firebaseUser.email)
                        : t.cloudSyncNeededDesc}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {firebaseAuthReady && !isCloudAdmin && (
                <button
                  type="button"
                  disabled={cloudAuthBusy}
                  onClick={() => void handleConnectGoogle()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#006A4E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#005740] disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{firebaseUser ? t.cloudSyncSwitchBtn : t.cloudSyncConnectBtn}</span>
                </button>
              )}

              {firebaseAuthReady && isCloudAdmin && (
                <button
                  type="button"
                  disabled={cloudAuthBusy}
                  onClick={() => void handleDisconnectGoogle()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>{t.cloudSyncDisconnectBtn}</span>
                </button>
              )}
            </div>
          </div>

          {cloudAuthError && (
            <div
              role="alert"
              className="mt-3 flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" aria-hidden="true" />
                <span>{cloudAuthError}</span>
              </div>
              {unauthorizedDomainHost && (
                <a
                  href={firebaseAuthConsoleUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-[#006A4E] hover:underline pl-5"
                >
                  <span>Firebase Authentication Settings ({unauthorizedDomainHost})</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </div>
          )}
        </section>

        {/* Main Excel Upload Section */}
        <section
          aria-label="Excel Upload and Replace"
          onDragEnter={handleDragEnter}
          onDragLeave={handleDragLeave}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
          className={`rounded-xl border bg-white p-8 sm:p-10 transition-colors ${
            isDragging ? 'border-[#006A4E] bg-emerald-50/40' : 'border-slate-200'
          }`}
        >
          <div className="mx-auto max-w-lg text-center space-y-5">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-[#006A4E]">
              <FileSpreadsheet className="h-6 w-6" aria-hidden="true" />
            </div>

            <div>
              <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                {dataset ? t.replaceExcelTitle : t.uploadExcelTitle}
              </h1>
              <p className="mt-1.5 text-sm text-slate-600">
                {dataset ? t.replaceExcelDesc : t.uploadExcelDesc}
              </p>
            </div>

            {dataset && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-left text-xs text-slate-600 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-500">{t.currentFile}</span>
                  <span className="font-mono font-semibold text-slate-900 truncate">
                    {dataset.fileName}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-500">{t.detectedYearsLabel}</span>
                  <span className="font-mono font-semibold text-[#006A4E] text-right">
                    {dataset.sheets && dataset.sheets.length > 0
                      ? dataset.sheets
                          .map((s) => toLangDigits(s.financialYear || s.sheetName, lang))
                          .join(', ')
                      : toLangDigits(dataset.financialYear || dataset.sheetName, lang)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-500">{t.recordsLoaded}</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {toLangDigits(dataset.profiles.length, lang)}
                  </span>
                </div>
                {formattedDate && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-500">{t.lastUpdated}</span>
                    <span className="font-mono text-slate-700">{formattedDate}</span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/80">
                  <span className="font-medium text-slate-500">{t.cloudSyncTitle}</span>
                  <span
                    className={`font-semibold ${
                      isDatasetCloudSynced ? 'text-[#006A4E]' : 'text-amber-700'
                    }`}
                  >
                    {isDatasetCloudSynced ? t.cloudSyncStatusSynced : t.cloudSyncStatusLocalOnly}
                  </span>
                </div>
                {(!dataset.sheets || dataset.sheets.length <= 1) && (
                  <p className="mt-1 rounded border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] leading-snug text-amber-800">
                    {t.reuploadMultiSheetHint}
                  </p>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                disabled={isParsing || isSyncingToCloud}
                onClick={onTriggerUpload}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#006A4E] px-6 py-3 text-sm font-semibold text-white hover:bg-[#005740] disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isParsing
                    ? t.uploadingBtn
                    : dataset
                      ? t.replaceExcelBtn
                      : t.uploadExcelBtn}
                </span>
              </button>

              {needsManualCloudPush && (
                <button
                  type="button"
                  disabled={isParsing || isSyncingToCloud}
                  onClick={() => void onSyncExistingToCloud()}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#006A4E] bg-emerald-50 px-5 py-3 text-sm font-semibold text-[#006A4E] hover:bg-emerald-100 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw
                    className={`h-4 w-4 ${isSyncingToCloud ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>
                    {isSyncingToCloud ? t.cloudSyncPushingBtn : t.cloudSyncPushExistingBtn}
                  </span>
                </button>
              )}
            </div>

            {uploadSuccessMessage && (
              <div
                role="status"
                className="flex items-center justify-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-[#006A4E]"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{uploadSuccessMessage}</span>
              </div>
            )}

            {parseError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-left text-xs text-red-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                <span>{parseError}</span>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
};
