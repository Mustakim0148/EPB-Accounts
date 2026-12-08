import { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { LedgerDataset, LedgerSheet, SubscriberProfile } from '../types/gpf';
import { normalizeExistingDataset } from './excelParser';

export const ADMIN_BOOTSTRAP_EMAIL = 'umushfiq89@gmail.com';
const LEDGER_DOC_ID = 'current';
const CHUNK_PROFILE_LIMIT = 100;
const MAX_CHUNKS = 200;
const MAX_RECORDS = 25000;
const SINGLE_BATCH_MAX_BYTES = 6 * 1024 * 1024; // Safety margin below Firestore's 10 MiB batch cap

interface FirestoreLedgerMetaDoc {
  fileName: string;
  sheetName: string;
  financialYear?: string;
  uploadedAt: string;
  parserVersion: number;
  revisionId: string;
  sheetCount: number;
  chunkCount: number;
  totalRecords: number;
  updatedByUid: string;
  updatedAt?: unknown;
}

interface FirestoreLedgerChunkDoc {
  revisionId: string;
  sheetIndex: number;
  chunkIndex: number;
  sheetName: string;
  financialYear?: string;
  headers: string[];
  profiles: SubscriberProfile[];
  updatedByUid: string;
  updatedAt?: unknown;
}

function sanitizeProfileForFirestore(profile: SubscriberProfile): SubscriberProfile {
  const sanitizedRaw: Record<string, string | number> = {};
  Object.entries(profile.rawFields || {}).forEach(([key, val]) => {
    if (typeof val === 'number' && Number.isFinite(val)) {
      sanitizedRaw[key] = val;
    } else if (val !== undefined && val !== null) {
      sanitizedRaw[key] = String(val);
    }
  });

  const clean: SubscriberProfile = {
    id: String(profile.id || ''),
    rowIndex: Number.isFinite(profile.rowIndex) ? Math.trunc(profile.rowIndex) : 0,
    name: String(profile.name || ''),
    volume: String(profile.volume || ''),
    accountNo: String(profile.accountNo || ''),
    designation: String(profile.designation || '—'),
    openingBalance: Number.isFinite(profile.openingBalance) ? profile.openingBalance : 0,
    monthlyDeposit: Number.isFinite(profile.monthlyDeposit) ? profile.monthlyDeposit : 0,
    withdrawal: Number.isFinite(profile.withdrawal) ? profile.withdrawal : 0,
    rawFields: sanitizedRaw,
  };

  if (typeof profile.annualDeposit === 'number' && Number.isFinite(profile.annualDeposit)) {
    clean.annualDeposit = profile.annualDeposit;
  }
  if (typeof profile.advanceAdjustment === 'number' && Number.isFinite(profile.advanceAdjustment)) {
    clean.advanceAdjustment = profile.advanceAdjustment;
  }
  if (typeof profile.recordedInterest === 'number' && Number.isFinite(profile.recordedInterest)) {
    clean.recordedInterest = profile.recordedInterest;
  }
  if (typeof profile.recordedInterestRate === 'number' && Number.isFinite(profile.recordedInterestRate)) {
    clean.recordedInterestRate = profile.recordedInterestRate;
  }
  if (typeof profile.recordedClosingBalance === 'number' && Number.isFinite(profile.recordedClosingBalance)) {
    clean.recordedClosingBalance = profile.recordedClosingBalance;
  }
  if (typeof profile.statusNote === 'string' && profile.statusNote.trim()) {
    clean.statusNote = profile.statusNote.trim();
  }

  return clean;
}

function generateRevisionId(): string {
  const randomSuffix = Math.random().toString(36).slice(2, 8);
  return `rev_${Date.now()}_${randomSuffix}`;
}

export async function checkUserIsAuthorizedAdmin(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (user.email === ADMIN_BOOTSTRAP_EMAIL) return true;

  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function publishLedgerToFirestore(dataset: LedgerDataset): Promise<LedgerDataset> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in with your Google Admin account to sync across all devices.');
  }
  if (!currentUser.emailVerified) {
    throw new Error('Your Google account email must be verified to publish ledger data.');
  }

  const normalized = normalizeExistingDataset(dataset);
  const sheetList: LedgerSheet[] =
    normalized.sheets && normalized.sheets.length > 0
      ? normalized.sheets
      : [
          {
            sheetName: normalized.sheetName,
            financialYear: normalized.financialYear,
            headers: normalized.headers,
            profiles: normalized.profiles,
          },
        ];

  const revisionId = generateRevisionId();
  const uid = currentUser.uid;

  const chunkPayloads: { id: string; data: Record<string, unknown>; approxBytes: number }[] = [];
  let globalChunkIndex = 0;
  let totalRecords = 0;

  sheetList.slice(0, 50).forEach((sheet, sheetIndex) => {
    const cleanHeaders = sheet.headers.slice(0, 60).map((h) => String(h).slice(0, 200));
    if (cleanHeaders.length === 0) return;

    const sheetProfiles = sheet.profiles.map(sanitizeProfileForFirestore);
    totalRecords += sheetProfiles.length;

    for (let offset = 0; offset < sheetProfiles.length; offset += CHUNK_PROFILE_LIMIT) {
      const slice = sheetProfiles.slice(offset, offset + CHUNK_PROFILE_LIMIT);
      if (slice.length === 0) continue;

      const chunkDocId = `${revisionId}_s${sheetIndex}_c${globalChunkIndex}`;
      const payload: Record<string, unknown> = {
        revisionId,
        sheetIndex,
        chunkIndex: globalChunkIndex,
        sheetName: String(sheet.sheetName || 'Sheet1').slice(0, 120),
        headers: cleanHeaders,
        profiles: slice,
        updatedByUid: uid,
        updatedAt: serverTimestamp(),
      };
      if (sheet.financialYear && sheet.financialYear.trim()) {
        payload.financialYear = sheet.financialYear.trim().slice(0, 40);
      }

      const approxBytes = new TextEncoder().encode(JSON.stringify(payload)).length;
      chunkPayloads.push({ id: chunkDocId, data: payload, approxBytes });
      globalChunkIndex += 1;
    }
  });

  if (chunkPayloads.length === 0 || totalRecords === 0) {
    throw new Error('No subscriber rows found to publish to cloud.');
  }
  if (chunkPayloads.length > MAX_CHUNKS) {
    throw new Error('Workbook exceeds maximum cloud chunk limit (200 chunks).');
  }
  if (totalRecords > MAX_RECORDS) {
    throw new Error('Workbook exceeds maximum record limit (25,000 rows).');
  }

  const metaPayload: Record<string, unknown> = {
    fileName: String(normalized.fileName || 'ledger.xlsx').slice(0, 260),
    sheetName: String(normalized.sheetName || sheetList[sheetList.length - 1].sheetName).slice(0, 120),
    uploadedAt: String(normalized.uploadedAt || new Date().toISOString()).slice(0, 64),
    parserVersion: Math.trunc(normalized.parserVersion ?? 4),
    revisionId,
    sheetCount: Math.min(sheetList.length, 50),
    chunkCount: chunkPayloads.length,
    totalRecords,
    updatedByUid: uid,
    updatedAt: serverTimestamp(),
  };
  if (normalized.financialYear && normalized.financialYear.trim()) {
    metaPayload.financialYear = normalized.financialYear.trim().slice(0, 40);
  }

  const metaRef = doc(db, 'ledgers', LEDGER_DOC_ID);
  const chunksCol = collection(db, 'ledgers', LEDGER_DOC_ID, 'chunks');
  const totalBytes = chunkPayloads.reduce((acc, c) => acc + c.approxBytes, 0);

  if (totalBytes <= SINGLE_BATCH_MAX_BYTES && chunkPayloads.length + 1 <= 450) {
    try {
      const batch = writeBatch(db);
      for (const chunk of chunkPayloads) {
        batch.set(doc(chunksCol, chunk.id), chunk.data);
      }
      batch.set(metaRef, metaPayload);
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'ledgers/current');
    }
  } else {
    // Ensure parent exists prior to multi-batch chunk writes
    try {
      const existingMeta = await getDoc(metaRef);
      if (!existingMeta.exists()) {
        const initBatch = writeBatch(db);
        initBatch.set(metaRef, { ...metaPayload, revisionId: `staging_${revisionId}` });
        await initBatch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'ledgers/current');
    }

    let currentBatch = writeBatch(db);
    let currentBytes = 0;
    let currentOps = 0;

    for (const chunk of chunkPayloads) {
      if (currentOps > 0 && (currentBytes + chunk.approxBytes > SINGLE_BATCH_MAX_BYTES || currentOps >= 400)) {
        try {
          await currentBatch.commit();
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, 'ledgers/current/chunks');
        }
        currentBatch = writeBatch(db);
        currentBytes = 0;
        currentOps = 0;
      }
      currentBatch.set(doc(chunksCol, chunk.id), chunk.data);
      currentBytes += chunk.approxBytes;
      currentOps += 1;
    }

    currentBatch.set(metaRef, metaPayload);
    try {
      await currentBatch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'ledgers/current');
    }
  }

  // Background cleanup of stale chunk documents from earlier revisions
  void cleanupStaleChunks(revisionId);

  return {
    ...normalized,
    revisionId,
  };
}

async function cleanupStaleChunks(activeRevisionId: string): Promise<void> {
  try {
    const chunksCol = collection(db, 'ledgers', LEDGER_DOC_ID, 'chunks');
    const snap = await getDocs(query(chunksCol, limit(200)));
    const staleRefs = snap.docs
      .filter((d) => d.data().revisionId !== activeRevisionId)
      .map((d) => d.ref);

    if (staleRefs.length === 0) return;

    const batch = writeBatch(db);
    staleRefs.slice(0, 450).forEach((ref) => batch.delete(ref));
    await batch.commit();
  } catch {
    // Non-critical cleanup; ignore if offline or already cleaned
  }
}

export async function fetchLedgerFromFirestore(
  cachedDataset?: LedgerDataset | null
): Promise<LedgerDataset | null> {
  const metaPath = `ledgers/${LEDGER_DOC_ID}`;
  let metaSnap;
  try {
    metaSnap = await getDoc(doc(db, 'ledgers', LEDGER_DOC_ID));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, metaPath);
  }

  if (!metaSnap.exists()) {
    return null;
  }

  const meta = metaSnap.data() as FirestoreLedgerMetaDoc;
  if (!meta.revisionId || meta.revisionId.startsWith('staging_')) {
    return null;
  }

  // Return cached dataset immediately when localStorage already has the active cloud revision
  if (
    cachedDataset &&
    cachedDataset.revisionId === meta.revisionId &&
    Array.isArray(cachedDataset.profiles) &&
    cachedDataset.profiles.length > 0
  ) {
    return normalizeExistingDataset(cachedDataset);
  }

  const chunksPath = `ledgers/${LEDGER_DOC_ID}/chunks`;
  let chunkSnap;
  try {
    const q = query(
      collection(db, 'ledgers', LEDGER_DOC_ID, 'chunks'),
      where('revisionId', '==', meta.revisionId),
      limit(MAX_CHUNKS)
    );
    chunkSnap = await getDocs(q);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, chunksPath);
  }

  if (chunkSnap.empty) {
    return null;
  }

  const chunks = chunkSnap.docs
    .map((d) => d.data() as FirestoreLedgerChunkDoc)
    .sort((a, b) => a.sheetIndex - b.sheetIndex || a.chunkIndex - b.chunkIndex);

  const sheetsByIndex = new Map<number, LedgerSheet>();
  for (const chunk of chunks) {
    const existing = sheetsByIndex.get(chunk.sheetIndex);
    if (existing) {
      existing.profiles.push(...chunk.profiles);
    } else {
      sheetsByIndex.set(chunk.sheetIndex, {
        sheetName: chunk.sheetName,
        ...(chunk.financialYear ? { financialYear: chunk.financialYear } : {}),
        headers: chunk.headers,
        profiles: [...chunk.profiles],
      });
    }
  }

  const orderedSheets = Array.from(sheetsByIndex.entries())
    .sort(([idxA], [idxB]) => idxA - idxB)
    .map(([, sheet]) => sheet)
    .filter((s) => s.profiles.length > 0);

  if (orderedSheets.length === 0) {
    return null;
  }

  const activeSheet = orderedSheets[orderedSheets.length - 1];
  const dataset: LedgerDataset = {
    profiles: activeSheet.profiles,
    headers: activeSheet.headers,
    fileName: meta.fileName,
    sheetName: meta.sheetName || activeSheet.sheetName,
    ...(meta.financialYear || activeSheet.financialYear
      ? { financialYear: meta.financialYear || activeSheet.financialYear }
      : {}),
    uploadedAt: meta.uploadedAt,
    parserVersion: meta.parserVersion,
    revisionId: meta.revisionId,
    ...(orderedSheets.length > 1 ? { sheets: orderedSheets } : {}),
  };

  return normalizeExistingDataset(dataset);
}

export function subscribeToLedgerRevision(
  onRevisionChange: (revisionId: string) => void
): () => void {
  const metaPath = `ledgers/${LEDGER_DOC_ID}`;
  return onSnapshot(
    doc(db, 'ledgers', LEDGER_DOC_ID),
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as Partial<FirestoreLedgerMetaDoc>;
      if (data.revisionId && !data.revisionId.startsWith('staging_')) {
        onRevisionChange(data.revisionId);
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, metaPath);
    }
  );
}
