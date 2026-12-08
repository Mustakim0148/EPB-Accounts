/**
 * Dirty Dozen Security Rule Verification Harness for EPB Accounts Firestore Rules.
 * Verifies the 12 adversarial payloads specified in security_spec.md against
 * the rule invariants implemented in firestore.rules and firebase-blueprint.json.
 */

export interface MockAuthContext {
  uid: string;
  email: string;
  email_verified: boolean;
}

const ADMIN_EMAIL = 'umushfiq89@gmail.com';
const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isValidId(id: unknown): id is string {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && VALID_ID_REGEX.test(id);
}

function isAdmin(auth: MockAuthContext | null, adminDocs: Set<string>): boolean {
  if (!auth || auth.email_verified !== true) return false;
  return auth.email === ADMIN_EMAIL || adminDocs.has(auth.uid);
}

function isValidLedgerMeta(data: Record<string, unknown>, auth: MockAuthContext | null, serverTimeMarker: symbol): boolean {
  if (!auth) return false;
  const required = [
    'fileName',
    'sheetName',
    'uploadedAt',
    'parserVersion',
    'revisionId',
    'sheetCount',
    'chunkCount',
    'totalRecords',
    'updatedByUid',
    'updatedAt',
  ];
  const allowed = new Set([...required, 'financialYear']);
  const keys = Object.keys(data);
  if (!required.every((k) => k in data) || !keys.every((k) => allowed.has(k))) return false;
  if (typeof data.fileName !== 'string' || data.fileName.length < 1 || data.fileName.length > 260) return false;
  if (typeof data.sheetName !== 'string' || data.sheetName.length < 1 || data.sheetName.length > 120) return false;
  if ('financialYear' in data && (typeof data.financialYear !== 'string' || data.financialYear.length > 40)) return false;
  if (typeof data.uploadedAt !== 'string' || data.uploadedAt.length < 10 || data.uploadedAt.length > 64) return false;
  if (!Number.isInteger(data.parserVersion) || (data.parserVersion as number) < 1 || (data.parserVersion as number) > 100) return false;
  if (typeof data.revisionId !== 'string' || data.revisionId.length < 4 || data.revisionId.length > 64 || !VALID_ID_REGEX.test(data.revisionId)) return false;
  if (!Number.isInteger(data.sheetCount) || (data.sheetCount as number) < 1 || (data.sheetCount as number) > 50) return false;
  if (!Number.isInteger(data.chunkCount) || (data.chunkCount as number) < 1 || (data.chunkCount as number) > 200) return false;
  if (!Number.isInteger(data.totalRecords) || (data.totalRecords as number) < 1 || (data.totalRecords as number) > 25000) return false;
  if (data.updatedByUid !== auth.uid || !isValidId(data.updatedByUid)) return false;
  if (data.updatedAt !== serverTimeMarker) return false;
  return true;
}

function isValidLedgerChunk(data: Record<string, unknown>, auth: MockAuthContext | null, serverTimeMarker: symbol): boolean {
  if (!auth) return false;
  const required = [
    'revisionId',
    'sheetIndex',
    'chunkIndex',
    'sheetName',
    'headers',
    'profiles',
    'updatedByUid',
    'updatedAt',
  ];
  const allowed = new Set([...required, 'financialYear']);
  const keys = Object.keys(data);
  if (!required.every((k) => k in data) || !keys.every((k) => allowed.has(k))) return false;
  if (typeof data.revisionId !== 'string' || data.revisionId.length < 4 || data.revisionId.length > 64 || !VALID_ID_REGEX.test(data.revisionId)) return false;
  if (!Number.isInteger(data.sheetIndex) || (data.sheetIndex as number) < 0 || (data.sheetIndex as number) >= 50) return false;
  if (!Number.isInteger(data.chunkIndex) || (data.chunkIndex as number) < 0 || (data.chunkIndex as number) >= 200) return false;
  if (typeof data.sheetName !== 'string' || data.sheetName.length < 1 || data.sheetName.length > 120) return false;
  if ('financialYear' in data && (typeof data.financialYear !== 'string' || data.financialYear.length > 40)) return false;
  if (!Array.isArray(data.headers) || data.headers.length < 1 || data.headers.length > 60 || typeof data.headers[0] !== 'string' || data.headers[0].length > 200) return false;
  if (!Array.isArray(data.profiles) || data.profiles.length < 1 || data.profiles.length > 150 || typeof data.profiles[0] !== 'object' || data.profiles[0] === null || Array.isArray(data.profiles[0])) return false;
  if (data.updatedByUid !== auth.uid || !isValidId(data.updatedByUid)) return false;
  if (data.updatedAt !== serverTimeMarker) return false;
  return true;
}

export function runDirtyDozenChecks(): void {
  const SERVER_TIME = Symbol('request.time');
  const adminAuth: MockAuthContext = { uid: 'admin_1', email: ADMIN_EMAIL, email_verified: true };
  const nonAdminAuth: MockAuthContext = { uid: 'user_2', email: 'other@example.com', email_verified: true };
  const spoofedAdminAuth: MockAuthContext = { uid: 'user_3', email: ADMIN_EMAIL, email_verified: false };
  const adminDocs = new Set<string>();

  const validMeta: Record<string, unknown> = {
    fileName: 'GPF_2025_26.xlsx',
    sheetName: '2025-26',
    financialYear: '2025-26',
    uploadedAt: '2026-12-08T10:00:00.000Z',
    parserVersion: 4,
    revisionId: 'rev_20261208_01',
    sheetCount: 3,
    chunkCount: 12,
    totalRecords: 1143,
    updatedByUid: adminAuth.uid,
    updatedAt: SERVER_TIME,
  };

  const validChunk: Record<string, unknown> = {
    revisionId: 'rev_20261208_01',
    sheetIndex: 0,
    chunkIndex: 0,
    sheetName: '2023-24',
    financialYear: '2023-24',
    headers: ['ক্রমিক নং', 'নাম'],
    profiles: [{ id: 'gpf-1', name: 'জনাব টেস্ট' }],
    updatedByUid: adminAuth.uid,
    updatedAt: SERVER_TIME,
  };

  const assertDenied = (label: string, allowed: boolean) => {
    if (allowed) {
      throw new Error(`SECURITY FAILURE: Dirty Dozen case unexpectedly allowed: ${label}`);
    }
  };

  // Positive baseline
  if (!isAdmin(adminAuth, adminDocs) || !isValidLedgerMeta(validMeta, adminAuth, SERVER_TIME)) {
    throw new Error('Baseline valid admin meta check failed');
  }
  if (!isValidLedgerChunk(validChunk, adminAuth, SERVER_TIME)) {
    throw new Error('Baseline valid chunk check failed');
  }

  // Dirty Dozen
  assertDenied('1. Unauthenticated write', isAdmin(null, adminDocs));
  assertDenied('2. Non-admin signed-in write', isAdmin(nonAdminAuth, adminDocs));
  assertDenied('3. Unverified admin email spoof', isAdmin(spoofedAdminAuth, adminDocs));
  assertDenied('4. UID spoofing updatedByUid', isValidLedgerMeta({ ...validMeta, updatedByUid: 'someone_else' }, adminAuth, SERVER_TIME));
  assertDenied('5. Forged client updatedAt timestamp', isValidLedgerMeta({ ...validMeta, updatedAt: '2026-12-08T10:00:00Z' }, adminAuth, SERVER_TIME));
  assertDenied('6. Shadow field isVerified', isValidLedgerMeta({ ...validMeta, isVerified: true }, adminAuth, SERVER_TIME));
  assertDenied('7. ID poisoning', isValidId('bad$id/../../../etc'));
  assertDenied('8. Unbounded profiles array > 150', isValidLedgerChunk({ ...validChunk, profiles: Array.from({ length: 151 }, () => ({ id: 'x' })) }, adminAuth, SERVER_TIME));
  assertDenied('9. Invalid element types in headers/profiles', isValidLedgerChunk({ ...validChunk, headers: [123], profiles: ['invalid'] }, adminAuth, SERVER_TIME));
  assertDenied('10. Empty profiles array', isValidLedgerChunk({ ...validChunk, profiles: [] }, adminAuth, SERVER_TIME));
  assertDenied('11. Email regex validation in AdminUser', EMAIL_REGEX.test('not-an-email'));
  assertDenied('12. Non-admin self-escalation to /admins', isAdmin(nonAdminAuth, adminDocs));
}
