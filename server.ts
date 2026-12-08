import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const SESSION_TTL_MS = 1000 * 60 * 60 * 8; // 8 hours

const DATA_DIR = path.resolve(__dirname, '.data');
const LEDGER_FILE_PATH = path.resolve(DATA_DIR, 'ledger.json');

const SESSION_SECRET: Buffer = process.env.SESSION_SECRET
  ? crypto.createHash('sha256').update(process.env.SESSION_SECRET).digest()
  : crypto.randomBytes(32);

const ENV_SALT = crypto.randomBytes(16);

interface ClaimedCredential {
  salt: string;
  hash: string;
}

interface StoredLedger {
  profiles: unknown[];
  headers: string[];
  fileName: string;
  sheetName: string;
  financialYear?: string;
  uploadedAt: string;
  parserVersion?: number;
  sheets?: unknown[];
}

let claimedAdminCredential: ClaimedCredential | null = null;
const revokedTokenIds = new Set<string>();
let cachedLedger: StoredLedger | null = loadLedgerFromDisk();

function loadLedgerFromDisk(): StoredLedger | null {
  try {
    if (!fs.existsSync(LEDGER_FILE_PATH)) return null;
    const raw = fs.readFileSync(LEDGER_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as StoredLedger;
    if (parsed && Array.isArray(parsed.profiles) && Array.isArray(parsed.headers)) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function saveLedgerToDisk(ledger: StoredLedger): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(LEDGER_FILE_PATH, JSON.stringify(ledger), 'utf8');
  cachedLedger = ledger;
}

function getEnvPasscode(): string {
  return (process.env.ADMIN_PASSCODE ?? '').trim();
}

function isEnvPasscodeSet(): boolean {
  return getEnvPasscode().length > 0;
}

function hashWithSalt(passcode: string, salt: Buffer): Buffer {
  return crypto.scryptSync(passcode, salt, 64);
}

function verifyAdminPasscode(candidate: string): boolean {
  const trimmed = candidate.trim();
  if (!trimmed) return false;

  if (isEnvPasscodeSet()) {
    const expectedHash = hashWithSalt(getEnvPasscode(), ENV_SALT);
    const actualHash = hashWithSalt(trimmed, ENV_SALT);
    return crypto.timingSafeEqual(expectedHash, actualHash);
  }

  if (claimedAdminCredential) {
    const saltBuf = Buffer.from(claimedAdminCredential.salt, 'hex');
    const expectedBuf = Buffer.from(claimedAdminCredential.hash, 'hex');
    const actualBuf = hashWithSalt(trimmed, saltBuf);
    return (
      expectedBuf.length === actualBuf.length &&
      crypto.timingSafeEqual(expectedBuf, actualBuf)
    );
  }

  return false;
}

interface SessionPayload {
  sub: string;
  jti: string;
  exp: number;
}

function issueAdminToken(): string {
  const payload: SessionPayload = {
    sub: 'epb-admin',
    jti: crypto.randomUUID(),
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

function verifyBearerToken(authHeader: string | undefined): SessionPayload | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encodedPayload, receivedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  const receivedBuf = Buffer.from(receivedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (
    receivedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(receivedBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as SessionPayload;
    if (
      payload.sub !== 'epb-admin' ||
      typeof payload.exp !== 'number' ||
      payload.exp < Date.now() ||
      revokedTokenIds.has(payload.jti)
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  // Serve EPB logo directly as favicon.png
  app.get('/favicon.png', (_req: Request, res: Response) => {
    const devLogoPath = path.resolve(__dirname, 'src/assets/images/epb_logo.png');
    const distLogoPath = path.resolve(__dirname, 'dist/src/assets/images/epb_logo.png');
    const targetPath = fs.existsSync(devLogoPath)
      ? devLogoPath
      : fs.existsSync(distLogoPath)
        ? distLogoPath
        : null;
    if (!targetPath) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(targetPath);
  });

  app.get('/api/admin/status', (req: Request, res: Response) => {
    const session = verifyBearerToken(req.header('authorization'));
    const envSet = isEnvPasscodeSet();
    const configured = envSet || Boolean(claimedAdminCredential);
    res.json({
      configured,
      source: envSet ? 'env' : claimedAdminCredential ? 'claimed' : 'unconfigured',
      authenticated: Boolean(session),
    });
  });

  app.post('/api/admin/claim', (req: Request, res: Response) => {
    if (isEnvPasscodeSet() || claimedAdminCredential) {
      res.status(409).json({
        error: 'Admin passcode is already configured. Please sign in.',
      });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (passcode.length < 2 || passcode.length > 128) {
      res.status(400).json({
        error: 'Passcode must be between 2 and 128 characters.',
      });
      return;
    }

    const salt = crypto.randomBytes(16);
    const hash = hashWithSalt(passcode, salt);
    claimedAdminCredential = {
      salt: salt.toString('hex'),
      hash: hash.toString('hex'),
    };

    const token = issueAdminToken();
    res.status(201).json({ token, configured: true });
  });

  app.post('/api/admin/login', (req: Request, res: Response) => {
    if (!isEnvPasscodeSet() && !claimedAdminCredential) {
      res.status(412).json({
        error: 'Admin passcode is not configured yet. Please complete initial setup.',
      });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    if (!verifyAdminPasscode(passcode)) {
      res.status(401).json({ error: 'Incorrect admin password.' });
      return;
    }

    const token = issueAdminToken();
    res.json({ token });
  });

  app.post('/api/admin/logout', (req: Request, res: Response) => {
    const session = verifyBearerToken(req.header('authorization'));
    if (session) {
      revokedTokenIds.add(session.jti);
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/verify', (req: Request, res: Response) => {
    const session = verifyBearerToken(req.header('authorization'));
    if (!session) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    res.json({ ok: true, exp: session.exp });
  });

  app.get('/api/ledger', (_req: Request, res: Response) => {
    res.json({ dataset: cachedLedger });
  });

  app.post('/api/ledger', (req: Request, res: Response) => {
    const session = verifyBearerToken(req.header('authorization'));
    if (!session) {
      res.status(401).json({ error: 'Admin authentication required.' });
      return;
    }

    const body = req.body as Partial<StoredLedger> | undefined;
    if (
      !body ||
      !Array.isArray(body.profiles) ||
      !Array.isArray(body.headers) ||
      typeof body.fileName !== 'string' ||
      typeof body.sheetName !== 'string' ||
      typeof body.uploadedAt !== 'string'
    ) {
      res.status(400).json({ error: 'Invalid ledger payload.' });
      return;
    }

    const nextLedger: StoredLedger = {
      profiles: body.profiles,
      headers: body.headers.map((h) => String(h)),
      fileName: body.fileName.slice(0, 260),
      sheetName: body.sheetName.slice(0, 120),
      ...(typeof body.financialYear === 'string' && body.financialYear.trim()
        ? { financialYear: body.financialYear.trim().slice(0, 40) }
        : {}),
      uploadedAt: body.uploadedAt,
      ...(typeof body.parserVersion === 'number' ? { parserVersion: body.parserVersion } : {}),
      ...(Array.isArray(body.sheets) && body.sheets.length > 0 ? { sheets: body.sheets } : {}),
    };

    saveLedgerToDisk(nextLedger);
    res.json({ ok: true, count: nextLedger.profiles.length });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`EPB Accounts server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
