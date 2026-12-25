import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const ROOT_DIR = process.cwd();
const UPLOADS_ROOT = path.resolve(ROOT_DIR, '.uploads');
const DIST_DIR = path.resolve(ROOT_DIR, 'dist');
const CONFIG_PATH = path.resolve(ROOT_DIR, 'firebase-applet-config.json');

const CREATOR_EMAIL = 'dakshsharma5b@gmail.com';
const VALID_SEGMENT = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_FILENAME = /^[a-zA-Z0-9._-]{1,180}$/;

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
const MAX_PDF_BYTES = 80 * 1024 * 1024;
const MAX_VAULT_BYTES = 1024 * 1024 * 1024; // 1 GB max built-in storage vault

// Ephemeral process secret or configured env secret for short-lived vault media signatures
const VAULT_HMAC_SECRET =
  process.env.VAULT_SIGNING_SECRET || crypto.randomBytes(32).toString('hex');

interface FirebaseAppletConfig {
  projectId?: string;
}

function loadProjectId(): string {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const parsed = JSON.parse(
        fs.readFileSync(CONFIG_PATH, 'utf8'),
      ) as FirebaseAppletConfig;
      if (parsed.projectId && parsed.projectId !== 'remixed-project-id') {
        return parsed.projectId;
      }
    }
  } catch (err) {
    console.error('Failed reading firebase-applet-config.json:', err);
  }
  return '';
}

const projectId = loadProjectId();
const adminApp = projectId
  ? getApps().length
    ? getApp()
    : initializeApp({ projectId })
  : null;

async function verifyCreatorBearer(req: Request): Promise<string | null> {
  if (!adminApp) return null;
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  try {
    const decoded = await getAuth(adminApp).verifyIdToken(token);
    if (
      decoded.email_verified === true &&
      decoded.email?.toLowerCase() === CREATOR_EMAIL.toLowerCase()
    ) {
      return decoded.uid;
    }
    return null;
  } catch {
    return null;
  }
}

function signVaultPath(mediaPath: string, expiresAtMs: number): string {
  return crypto
    .createHmac('sha256', VAULT_HMAC_SECRET)
    .update(`${mediaPath}:${expiresAtMs}`)
    .digest('hex');
}

function safeResolveUploadPath(
  visibility: string,
  itemId: string,
  targetType: string,
  fileName: string,
): string | null {
  if (!['published', 'covers', 'vault'].includes(visibility)) return null;
  if (!VALID_SEGMENT.test(itemId)) return null;
  if (!['page', 'cover', 'pdf'].includes(targetType)) return null;
  if (!VALID_FILENAME.test(fileName) || fileName.includes('..')) return null;

  const target = path.resolve(
    UPLOADS_ROOT,
    visibility,
    itemId,
    targetType,
    fileName,
  );
  if (!target.startsWith(`${UPLOADS_ROOT}${path.sep}`)) {
    return null;
  }
  return target;
}

const METRICS_FILE = path.resolve(UPLOADS_ROOT, 'reader-metrics.json');

interface StoredEditionViewStats {
  views: number;
  viewerKeys: string[];
  lastViewedAt: string;
}

interface StoredReaderRating {
  id: string;
  itemId: string;
  voterKey: string;
  reviewerName: string;
  rating: number;
  comment: string;
  createdAt: string;
  updatedAt: string;
}

interface ReaderMetricsStore {
  editions: Record<string, StoredEditionViewStats>;
  ratings: StoredReaderRating[];
}

function loadMetricsStore(): ReaderMetricsStore {
  try {
    if (fs.existsSync(METRICS_FILE)) {
      const parsed = JSON.parse(
        fs.readFileSync(METRICS_FILE, 'utf8'),
      ) as Partial<ReaderMetricsStore>;
      return {
        editions: parsed.editions && typeof parsed.editions === 'object' ? parsed.editions : {},
        ratings: Array.isArray(parsed.ratings) ? parsed.ratings : [],
      };
    }
  } catch (err) {
    console.error('Failed reading reader-metrics.json:', err);
  }
  return { editions: {}, ratings: [] };
}

function saveMetricsStore(store: ReaderMetricsStore): void {
  fs.mkdirSync(UPLOADS_ROOT, { recursive: true });
  const tempPath = `${METRICS_FILE}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tempPath, METRICS_FILE);
}

function summarizeItemMetrics(store: ReaderMetricsStore, itemId: string) {
  const viewStats = store.editions[itemId];
  const itemRatings = store.ratings.filter((r) => r.itemId === itemId);
  const ratingCount = itemRatings.length;
  const ratingSum = itemRatings.reduce((acc, r) => acc + r.rating, 0);
  const averageRating =
    ratingCount > 0 ? Math.round((ratingSum / ratingCount) * 10) / 10 : 0;

  return {
    views: viewStats?.views || 0,
    uniqueViewers: viewStats?.viewerKeys?.length || 0,
    lastViewedAt: viewStats?.lastViewedAt || '',
    ratingCount,
    averageRating,
  };
}

interface VaultFileEntry {
  url: string;
  storagePath: string;
  visibility: 'published' | 'covers' | 'vault';
  itemId: string;
  targetType: 'pdf' | 'page' | 'cover';
  fileName: string;
  sizeBytes: number;
  updatedAtMs: number;
}

interface VaultStorageSummary {
  usedBytes: number;
  maxBytes: number;
  remainingBytes: number;
  usagePercent: number;
  limitCrossed: boolean;
  fileCount: number;
  breakdown: {
    pdfBytes: number;
    pageBytes: number;
    coverBytes: number;
  };
  maxPdfBytes: number;
  maxImageBytes: number;
  files: VaultFileEntry[];
}

function scanUploadsVault(): VaultStorageSummary {
  let usedBytes = 0;
  let pdfBytes = 0;
  let pageBytes = 0;
  let coverBytes = 0;
  const files: VaultFileEntry[] = [];

  for (const visibility of ['published', 'covers', 'vault'] as const) {
    const visDir = path.join(UPLOADS_ROOT, visibility);
    if (!fs.existsSync(visDir)) continue;
    let itemEntries: string[] = [];
    try {
      itemEntries = fs.readdirSync(visDir);
    } catch {
      continue;
    }
    for (const itemId of itemEntries) {
      if (!VALID_SEGMENT.test(itemId)) continue;
      const itemDir = path.join(visDir, itemId);
      let stat: fs.Stats;
      try {
        stat = fs.statSync(itemDir);
      } catch {
        continue;
      }
      if (!stat.isDirectory()) continue;

      for (const targetType of ['pdf', 'page', 'cover'] as const) {
        const subDir = path.join(itemDir, targetType);
        if (!fs.existsSync(subDir)) continue;
        let fileEntries: string[] = [];
        try {
          fileEntries = fs.readdirSync(subDir);
        } catch {
          continue;
        }
        for (const fileName of fileEntries) {
          if (!VALID_FILENAME.test(fileName) || fileName.includes('..')) continue;
          const fullPath = path.join(subDir, fileName);
          let fileStat: fs.Stats;
          try {
            fileStat = fs.statSync(fullPath);
          } catch {
            continue;
          }
          if (!fileStat.isFile()) continue;
          const sizeBytes = fileStat.size;
          usedBytes += sizeBytes;
          if (targetType === 'pdf') pdfBytes += sizeBytes;
          else if (targetType === 'page') pageBytes += sizeBytes;
          else coverBytes += sizeBytes;

          files.push({
            url: `/api/media/${visibility}/${itemId}/${targetType}/${fileName}`,
            storagePath: `server:${visibility}/${itemId}/${targetType}/${fileName}`,
            visibility,
            itemId,
            targetType,
            fileName,
            sizeBytes,
            updatedAtMs: fileStat.mtimeMs,
          });
        }
      }
    }
  }

  files.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  const remainingBytes = Math.max(0, MAX_VAULT_BYTES - usedBytes);
  const usagePercent = Math.min(100, Math.round((usedBytes / MAX_VAULT_BYTES) * 1000) / 10);

  return {
    usedBytes,
    maxBytes: MAX_VAULT_BYTES,
    remainingBytes,
    usagePercent,
    limitCrossed: usedBytes >= MAX_VAULT_BYTES,
    fileCount: files.length,
    breakdown: {
      pdfBytes,
      pageBytes,
      coverBytes,
    },
    maxPdfBytes: MAX_PDF_BYTES,
    maxImageBytes: MAX_IMAGE_BYTES,
    files,
  };
}

async function startServer() {
  fs.mkdirSync(UPLOADS_ROOT, { recursive: true });

  const app = express();
  app.disable('x-powered-by');

  // Health endpoint
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // Record a public watch/view event for an edition
  app.post(
    '/api/metrics/view',
    express.json({ limit: '8kb' }),
    (req: Request, res: Response) => {
      const itemId = String(req.body?.itemId || '').trim();
      const rawViewer = String(req.body?.viewerKey || '').trim();
      if (!VALID_SEGMENT.test(itemId)) {
        res.status(400).json({ error: 'Invalid itemId.' });
        return;
      }

      const viewerKey = rawViewer.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
      const store = loadMetricsStore();
      const current = store.editions[itemId] || {
        views: 0,
        viewerKeys: [],
        lastViewedAt: '',
      };

      current.views += 1;
      current.lastViewedAt = new Date().toISOString();
      if (viewerKey && !current.viewerKeys.includes(viewerKey)) {
        current.viewerKeys.push(viewerKey);
        if (current.viewerKeys.length > 5000) {
          current.viewerKeys = current.viewerKeys.slice(-5000);
        }
      }
      store.editions[itemId] = current;
      saveMetricsStore(store);

      res.json(summarizeItemMetrics(store, itemId));
    },
  );

  // Submit or update a public 1-5 star rating for an edition
  app.post(
    '/api/metrics/rate',
    express.json({ limit: '16kb' }),
    (req: Request, res: Response) => {
      const itemId = String(req.body?.itemId || '').trim();
      const ratingNum = Number(req.body?.rating);
      const reviewerName =
        String(req.body?.reviewerName || 'Reader')
          .trim()
          .slice(0, 60) || 'Reader';
      const comment = String(req.body?.comment || '').trim().slice(0, 400);
      const rawVoter = String(req.body?.voterKey || '').trim();
      const voterKey =
        rawVoter.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) ||
        `anon-${crypto.randomBytes(6).toString('hex')}`;

      if (!VALID_SEGMENT.test(itemId)) {
        res.status(400).json({ error: 'Invalid itemId.' });
        return;
      }
      if (!Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) {
        res.status(400).json({ error: 'Rating must be an integer between 1 and 5.' });
        return;
      }

      const store = loadMetricsStore();
      const nowIso = new Date().toISOString();
      const existingIdx = store.ratings.findIndex(
        (r) => r.itemId === itemId && r.voterKey === voterKey,
      );

      let savedRecord: StoredReaderRating;
      if (existingIdx >= 0) {
        savedRecord = {
          ...store.ratings[existingIdx],
          reviewerName,
          rating: ratingNum,
          comment,
          updatedAt: nowIso,
        };
        store.ratings[existingIdx] = savedRecord;
      } else {
        savedRecord = {
          id: `rate-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          itemId,
          voterKey,
          reviewerName,
          rating: ratingNum,
          comment,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        store.ratings.unshift(savedRecord);
      }
      saveMetricsStore(store);

      res.json({
        summary: summarizeItemMetrics(store, itemId),
        rating: {
          id: savedRecord.id,
          itemId: savedRecord.itemId,
          reviewerName: savedRecord.reviewerName,
          rating: savedRecord.rating,
          comment: savedRecord.comment,
          createdAt: savedRecord.createdAt,
          updatedAt: savedRecord.updatedAt,
        },
      });
    },
  );

  // Public summary for an edition (views, rating count, average rating, recent reviews)
  app.get('/api/metrics/public/:itemId', (req: Request, res: Response) => {
    const itemId = String(req.params.itemId || '').trim();
    if (!VALID_SEGMENT.test(itemId)) {
      res.status(400).json({ error: 'Invalid itemId.' });
      return;
    }
    const store = loadMetricsStore();
    const recentRatings = store.ratings
      .filter((r) => r.itemId === itemId)
      .slice(0, 20)
      .map((r) => ({
        id: r.id,
        itemId: r.itemId,
        reviewerName: r.reviewerName,
        rating: r.rating,
        comment: r.comment,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      }));

    res.json({
      ...summarizeItemMetrics(store, itemId),
      recentRatings,
    });
  });

  // Creator-only full analytics across all editions
  app.get('/api/metrics/creator', async (req: Request, res: Response) => {
    const uid = await verifyCreatorBearer(req);
    if (!uid) {
      res.status(403).json({ error: 'Creator authentication required.' });
      return;
    }

    const store = loadMetricsStore();
    const itemIds = new Set<string>([
      ...Object.keys(store.editions),
      ...store.ratings.map((r) => r.itemId),
    ]);
    const items: Record<string, ReturnType<typeof summarizeItemMetrics>> = {};
    for (const id of itemIds) {
      items[id] = summarizeItemMetrics(store, id);
    }

    const ratings = store.ratings.slice(0, 200).map((r) => ({
      id: r.id,
      itemId: r.itemId,
      reviewerName: r.reviewerName,
      rating: r.rating,
      comment: r.comment,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));

    res.json({ items, ratings });
  });

  // Creator moderation: delete a public rating
  app.delete('/api/metrics/rating/:ratingId', async (req: Request, res: Response) => {
    const uid = await verifyCreatorBearer(req);
    if (!uid) {
      res.status(403).json({ error: 'Creator authentication required.' });
      return;
    }
    const ratingId = String(req.params.ratingId || '').trim();
    if (!VALID_SEGMENT.test(ratingId)) {
      res.status(400).json({ error: 'Invalid ratingId.' });
      return;
    }
    const store = loadMetricsStore();
    store.ratings = store.ratings.filter((r) => r.id !== ratingId);
    saveMetricsStore(store);
    res.json({ deleted: true });
  });

  // Built-in 1 GB Storage Vault status (Creator-only)
  app.get('/api/storage/status', async (req: Request, res: Response) => {
    const uid = await verifyCreatorBearer(req);
    if (!uid) {
      res.status(403).json({ error: 'Creator authentication required.' });
      return;
    }
    res.json(scanUploadsVault());
  });

  // Delete a file from Built-in 1 GB Storage Vault (Creator-only)
  app.delete(
    '/api/storage/file',
    express.json({ limit: '8kb' }),
    async (req: Request, res: Response) => {
      const uid = await verifyCreatorBearer(req);
      if (!uid) {
        res.status(403).json({ error: 'Creator authentication required.' });
        return;
      }
      const rawPath = String(req.body?.storagePath || req.body?.url || '').trim();
      let clean = rawPath;
      if (clean.startsWith('server:')) clean = clean.slice('server:'.length);
      else if (clean.startsWith('/api/media/')) clean = clean.slice('/api/media/'.length);
      clean = clean.split('?')[0];

      const parts = clean.split('/').filter(Boolean);
      if (parts.length !== 4) {
        res.status(400).json({ error: 'Invalid storage file path.' });
        return;
      }
      const [visibility, itemId, targetType, fileName] = parts;
      const targetPath = safeResolveUploadPath(visibility, itemId, targetType, fileName);
      if (!targetPath) {
        res.status(400).json({ error: 'Invalid storage file path.' });
        return;
      }
      if (fs.existsSync(targetPath)) {
        fs.rmSync(targetPath, { force: true });
      }
      res.json(scanUploadsVault());
    },
  );

  // Upload endpoint (Creator-authenticated via Firebase ID Token)
  app.post(
    '/api/upload',
    express.raw({
      type: () => true,
      limit: '82mb',
    }),
    async (req: Request, res: Response) => {
      const uid = await verifyCreatorBearer(req);
      if (!uid) {
        res.status(403).json({ error: 'Creator authentication required.' });
        return;
      }

      const itemId = String(req.headers['x-target-item'] || '');
      const targetType = String(req.headers['x-target-type'] || '');
      const visibility = String(req.headers['x-visibility'] || '');
      const rawName = String(req.headers['x-file-name'] || 'upload.bin');
      const contentType = String(
        req.headers['x-content-type'] || req.headers['content-type'] || '',
      )
        .split(';')[0]
        .trim()
        .toLowerCase();

      const safeFileName = `${Date.now()}-${path
        .basename(rawName)
        .replace(/[^a-zA-Z0-9._-]/g, '_')}`;

      const destPath = safeResolveUploadPath(
        visibility,
        itemId,
        targetType,
        safeFileName,
      );
      if (!destPath) {
        res.status(400).json({ error: 'Invalid upload destination metadata.' });
        return;
      }

      const body = req.body as Buffer;
      if (!Buffer.isBuffer(body) || body.length === 0) {
        res.status(400).json({ error: 'Empty upload payload.' });
        return;
      }

      let normalizedType = contentType;
      if (targetType === 'pdf') {
        const isPdfMagic =
          body.length >= 5 && body.subarray(0, 5).toString('ascii') === '%PDF-';
        if (
          normalizedType === 'application/x-pdf' ||
          (isPdfMagic &&
            (!normalizedType || normalizedType === 'application/octet-stream'))
        ) {
          normalizedType = 'application/pdf';
        }
        if (normalizedType !== 'application/pdf' && !isPdfMagic) {
          res.status(400).json({ error: 'Only PDF files (.pdf) are allowed for PDF editions.' });
          return;
        }
        if (body.length > MAX_PDF_BYTES) {
          res.status(413).json({ error: 'PDF exceeds 80MB size limit.' });
          return;
        }
      } else {
        if (!ALLOWED_IMAGE_MIMES.has(normalizedType)) {
          res.status(400).json({
            error: 'Unsupported image format. Allowed: JPG, JPEG, PNG, WEBP.',
          });
          return;
        }
        if (body.length > MAX_IMAGE_BYTES) {
          res.status(413).json({ error: 'Image exceeds 25MB size limit.' });
          return;
        }
      }

      const vaultBefore = scanUploadsVault();
      if (vaultBefore.usedBytes + body.length > MAX_VAULT_BYTES) {
        res.status(413).json({
          error: 'Built-in 1 GB storage vault limit has been crossed. Delete old files to free space.',
          code: 'STORAGE_LIMIT_EXCEEDED',
          usedBytes: vaultBefore.usedBytes,
          maxBytes: MAX_VAULT_BYTES,
          remainingBytes: vaultBefore.remainingBytes,
          limitCrossed: true,
        });
        return;
      }

      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.writeFileSync(destPath, body);

      const relativePath = `/api/media/${visibility}/${itemId}/${targetType}/${safeFileName}`;
      res.json({
        url: relativePath,
        storagePath: `server:${visibility}/${itemId}/${targetType}/${safeFileName}`,
        usedBytes: vaultBefore.usedBytes + body.length,
        maxBytes: MAX_VAULT_BYTES,
      });
    },
  );

  // Chunked upload endpoint for large PDFs / high-res pages (>4MB, up to 80MB)
  app.post(
    '/api/upload-chunk',
    express.raw({
      type: () => true,
      limit: '10mb',
    }),
    async (req: Request, res: Response) => {
      const uid = await verifyCreatorBearer(req);
      if (!uid) {
        res.status(403).json({ error: 'Creator authentication required.' });
        return;
      }

      const uploadId = String(req.headers['x-upload-id'] || '');
      const chunkIndex = Number(req.headers['x-chunk-index']);
      const totalChunks = Number(req.headers['x-total-chunks']);
      const itemId = String(req.headers['x-target-item'] || '');
      const targetType = String(req.headers['x-target-type'] || '');
      const visibility = String(req.headers['x-visibility'] || '');
      const rawName = String(req.headers['x-file-name'] || 'upload.bin');
      const contentType = String(req.headers['x-content-type'] || '')
        .split(';')[0]
        .trim()
        .toLowerCase();

      if (
        !VALID_SEGMENT.test(uploadId) ||
        !Number.isInteger(chunkIndex) ||
        !Number.isInteger(totalChunks) ||
        totalChunks < 1 ||
        totalChunks > 50 ||
        chunkIndex < 0 ||
        chunkIndex >= totalChunks
      ) {
        res.status(400).json({ error: 'Invalid chunk metadata.' });
        return;
      }

      const body = req.body as Buffer;
      if (!Buffer.isBuffer(body) || body.length === 0) {
        res.status(400).json({ error: 'Empty chunk payload.' });
        return;
      }

      const safeFileName = `${Date.now()}-${path
        .basename(rawName)
        .replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const destPath = safeResolveUploadPath(
        visibility,
        itemId,
        targetType,
        safeFileName,
      );
      if (!destPath) {
        res.status(400).json({ error: 'Invalid upload destination metadata.' });
        return;
      }

      const chunkDir = path.resolve(UPLOADS_ROOT, '.chunks', uploadId);
      if (!chunkDir.startsWith(`${path.resolve(UPLOADS_ROOT, '.chunks')}${path.sep}`)) {
        res.status(400).json({ error: 'Invalid chunk workspace.' });
        return;
      }
      fs.mkdirSync(chunkDir, { recursive: true });
      fs.writeFileSync(path.join(chunkDir, `${chunkIndex}.part`), body);

      if (chunkIndex < totalChunks - 1) {
        res.json({ received: true, chunkIndex });
        return;
      }

      try {
        let totalBytes = 0;
        const maxAllowed =
          targetType === 'pdf' ? MAX_PDF_BYTES : MAX_IMAGE_BYTES;

        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        const fd = fs.openSync(destPath, 'w');
        let isPdfMagic = false;
        try {
          for (let i = 0; i < totalChunks; i++) {
            const partPath = path.join(chunkDir, `${i}.part`);
            if (!fs.existsSync(partPath)) {
              fs.rmSync(destPath, { force: true });
              res.status(400).json({ error: `Missing upload chunk ${i}.` });
              return;
            }
            const part = fs.readFileSync(partPath);
            if (i === 0 && part.length >= 5) {
              isPdfMagic = part.subarray(0, 5).toString('ascii') === '%PDF-';
            }
            totalBytes += part.length;
            if (totalBytes > maxAllowed) {
              fs.rmSync(destPath, { force: true });
              res.status(413).json({
                error:
                  targetType === 'pdf'
                    ? 'PDF exceeds 80MB size limit.'
                    : 'Image exceeds 25MB size limit.',
              });
              return;
            }
            fs.writeSync(fd, part);
          }
        } finally {
          fs.closeSync(fd);
        }

        if (targetType === 'pdf') {
          if (
            contentType !== 'application/pdf' &&
            contentType !== 'application/x-pdf' &&
            !isPdfMagic
          ) {
            fs.rmSync(destPath, { force: true });
            res
              .status(400)
              .json({ error: 'Only PDF files (.pdf) are allowed for PDF editions.' });
            return;
          }
        } else if (!ALLOWED_IMAGE_MIMES.has(contentType)) {
          fs.rmSync(destPath, { force: true });
          res.status(400).json({
            error: 'Unsupported image format. Allowed: JPG, JPEG, PNG, WEBP.',
          });
          return;
        }

        const vaultBefore = scanUploadsVault();
        if (vaultBefore.usedBytes + totalBytes > MAX_VAULT_BYTES) {
          fs.rmSync(destPath, { force: true });
          res.status(413).json({
            error: 'Built-in 1 GB storage vault limit has been crossed. Delete old files to free space.',
            code: 'STORAGE_LIMIT_EXCEEDED',
            usedBytes: vaultBefore.usedBytes,
            maxBytes: MAX_VAULT_BYTES,
            remainingBytes: vaultBefore.remainingBytes,
            limitCrossed: true,
          });
          return;
        }

        const relativePath = `/api/media/${visibility}/${itemId}/${targetType}/${safeFileName}`;
        res.json({
          url: relativePath,
          storagePath: `server:${visibility}/${itemId}/${targetType}/${safeFileName}`,
          usedBytes: vaultBefore.usedBytes + totalBytes,
          maxBytes: MAX_VAULT_BYTES,
        });
      } finally {
        fs.rmSync(chunkDir, { recursive: true, force: true });
      }
    },
  );

  // Sign short-lived vault media access URLs for creator private preview
  app.post(
    '/api/vault-sign',
    express.json({ limit: '64kb' }),
    async (req: Request, res: Response) => {
      const uid = await verifyCreatorBearer(req);
      if (!uid) {
        res.status(403).json({ error: 'Creator authentication required.' });
        return;
      }
      const paths = Array.isArray(req.body?.paths)
        ? (req.body.paths as unknown[]).filter((p): p is string => typeof p === 'string')
        : [];
      const expiresAtMs = Date.now() + 30 * 60 * 1000;
      const signed: Record<string, string> = {};
      for (const p of paths.slice(0, 310)) {
        if (p.startsWith('/api/media/vault/')) {
          const cleanPath = p.split('?')[0];
          const sig = signVaultPath(cleanPath, expiresAtMs);
          signed[p] = `${cleanPath}?exp=${expiresAtMs}&sig=${sig}`;
        }
      }
      res.json({ signed });
    },
  );

  // Promote vaulted media files for an item to published when creator makes it AVAILABLE
  app.post(
    '/api/promote-media',
    express.json({ limit: '16kb' }),
    async (req: Request, res: Response) => {
      const uid = await verifyCreatorBearer(req);
      if (!uid) {
        res.status(403).json({ error: 'Creator authentication required.' });
        return;
      }
      const itemId = String(req.body?.itemId || '');
      if (!VALID_SEGMENT.test(itemId)) {
        res.status(400).json({ error: 'Invalid itemId.' });
        return;
      }

      const vaultDir = path.resolve(UPLOADS_ROOT, 'vault', itemId);
      const publishedDir = path.resolve(UPLOADS_ROOT, 'published', itemId);
      if (
        !vaultDir.startsWith(`${UPLOADS_ROOT}${path.sep}`) ||
        !publishedDir.startsWith(`${UPLOADS_ROOT}${path.sep}`)
      ) {
        res.status(400).json({ error: 'Invalid media path.' });
        return;
      }

      if (fs.existsSync(vaultDir)) {
        fs.mkdirSync(publishedDir, { recursive: true });
        for (const sub of ['page', 'pdf']) {
          const srcSub = path.join(vaultDir, sub);
          const dstSub = path.join(publishedDir, sub);
          if (fs.existsSync(srcSub)) {
            fs.mkdirSync(dstSub, { recursive: true });
            for (const entry of fs.readdirSync(srcSub)) {
              const srcFile = path.join(srcSub, entry);
              const dstFile = path.join(dstSub, entry);
              if (fs.statSync(srcFile).isFile()) {
                fs.renameSync(srcFile, dstFile);
              }
            }
          }
        }
      }

      res.json({ promoted: true });
    },
  );

  // Serve uploaded media with strict vault isolation
  app.get(
    '/api/media/:visibility/:itemId/:targetType/:fileName',
    async (req: Request, res: Response) => {
      const visibility = String(req.params.visibility || '');
      const itemId = String(req.params.itemId || '');
      const targetType = String(req.params.targetType || '');
      const fileName = String(req.params.fileName || '');

      const filePath = safeResolveUploadPath(
        visibility,
        itemId,
        targetType,
        fileName,
      );
      if (!filePath || !fs.existsSync(filePath)) {
        res.status(404).json({ error: 'Media file not found.' });
        return;
      }

      if (visibility === 'vault') {
        const exp = Number(req.query.exp || 0);
        const sig = String(req.query.sig || '');
        const cleanPath = `/api/media/${visibility}/${itemId}/${targetType}/${fileName}`;
        const expectedSig = exp > Date.now() ? signVaultPath(cleanPath, exp) : '';
        const sigMatch =
          Boolean(expectedSig) &&
          sig.length === expectedSig.length &&
          crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig));

        if (!sigMatch) {
          const uid = await verifyCreatorBearer(req);
          if (!uid) {
            res.status(403).json({
              error:
                'THIS MEMORY IS NOT YET AVAILABLE. Access to this content has not been granted by the creator.',
            });
            return;
          }
        }
      }

      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (fileName.toLowerCase().endsWith('.pdf')) {
        res.type('application/pdf');
      }
      if (visibility === 'vault') {
        res.setHeader('Cache-Control', 'private, no-store');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=3600');
      }
      res.sendFile(filePath);
    },
  );

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(DIST_DIR));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(DIST_DIR, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`THE MEMORY THIEF server listening on http://0.0.0.0:${port}`);
  });
}

void startServer();
