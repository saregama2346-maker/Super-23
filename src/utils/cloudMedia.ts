import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db, firebaseConfig } from '../firebase';

const REST_ROOT = `projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents`;
const REST_BASE = `https://firestore.googleapis.com/v1/${REST_ROOT}`;

const MAX_COVER_MEDIA_CHARS = 280_000; // Crisp WebP cover/portrait/archive (~60% fewer Firestore write units)
const MAX_PAGE_MEDIA_CHARS = 400_000; // Sharp readable manga page (~43% fewer Firestore write units)
const PDF_RAW_CHUNK_BYTES = 525 * 1024; // ~700KB base64, safely below 750KB rule cap & 1MB Firestore doc limit
const MAX_PDF_CHUNKS = 500;
const REST_COMMIT_BATCH_SIZE = 3; // ~2.1MB JSON per HTTP/2 POST (well under 10MB Firestore commit limit)
const PARALLEL_UPLOAD_CONCURRENCY = 5; // 5 concurrent HTTP/2 commit workers (~15 chunks / 7.8MB in flight simultaneously)
const PARALLEL_DOWNLOAD_BATCH_SIZE = 10;

const publicMediaCache = new Map<string, string>();
const pageDataUrlCache = new Map<string, string>();
const pdfBlobUrlCache = new Map<string, string>();
let storageBucketActivePromise: Promise<boolean> | null = null;

export function sanitizeFsId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `asset_${Date.now()}`;
}

export function isCloudMediaRef(url?: string | null): boolean {
  if (!url) return false;
  return (
    url.startsWith('fsmedia:') ||
    url.startsWith('fschunk:') ||
    url.startsWith('fschunkpage:')
  );
}

/**
 * Probes once whether the configured Firebase Storage bucket exists (`!404`).
 * Safe to call repeatedly; caches result for the session unless reset.
 */
export async function probeStorageBucketActive(force = false): Promise<boolean> {
  const bucket = firebaseConfig.storageBucket;
  if (!bucket) return false;
  if (!storageBucketActivePromise || force) {
    storageBucketActivePromise = fetch(
      `https://firebasestorage.googleapis.com/v0/b/${bucket}/o`,
      { method: 'GET' },
    )
      .then((res) => res.status !== 404)
      .catch(() => false);
  }
  return await Promise.race([
    storageBucketActivePromise,
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 2000)),
  ]);
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, i + step);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToUint8(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function padChunkIndex(idx: number): string {
  return String(idx).padStart(3, '0');
}

function computeFileSignature(buffer: Uint8Array): string {
  let hash = 2166136261;
  const step = Math.max(1, Math.floor(buffer.byteLength / 4096));
  for (let i = 0; i < buffer.byteLength; i += step) {
    hash ^= buffer[i];
    hash = Math.imul(hash, 16777619);
  }
  return `pdf_${buffer.byteLength}_${(hash >>> 0).toString(16)}`;
}

function extractMimeFromDataUrl(dataUrl: string, fallback = 'image/webp'): string {
  const match = dataUrl.match(/^data:([^;]+);base64,/i);
  return match?.[1]?.slice(0, 64) || fallback;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const FIRESTORE_QUOTA_ERROR_MSG =
  'Firestore daily free write limit (40,000 write units/day) has been reached. Large PDFs burn write units quickly in Firestore. Uploads reset at midnight Pacific — or enable Firebase Storage for fast, free binary PDF uploads.';

export function isQuotaExceededError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = raw.toLowerCase();
  const code = String((err as { code?: string })?.code || '').toLowerCase();
  return (
    code.includes('resource-exhausted') ||
    lower.includes('resource-exhausted') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('429') ||
    lower.includes('daily free write limit')
  );
}

function isNonRetryableError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = raw.toLowerCase();
  const code = String((err as { code?: string })?.code || '').toLowerCase();
  return (
    isQuotaExceededError(err) ||
    code.includes('permission-denied') ||
    code.includes('invalid-argument') ||
    lower.includes('permission') ||
    lower.includes('insufficient permissions') ||
    lower.includes('invalid argument') ||
    lower.includes('bad request (400)')
  );
}

async function runWithRetry<T>(
  task: () => Promise<T>,
  maxAttempts = 6,
  baseDelayMs = 500,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await task();
    } catch (err) {
      lastError = err;
      if (isQuotaExceededError(err)) {
        throw new Error(FIRESTORE_QUOTA_ERROR_MSG);
      }
      if (isNonRetryableError(err)) {
        throw err;
      }
      if (attempt < maxAttempts) {
        const backoff = Math.min(8000, baseDelayMs * Math.pow(1.75, attempt - 1));
        await sleep(Math.round(backoff));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Cloud operation failed.');
}

async function fetchRestDocFields(
  docPath: string,
  bearerToken?: string,
): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(`${REST_BASE}/${docPath}?key=${firebaseConfig.apiKey}`, {
      headers: bearerToken ? { Authorization: `Bearer ${bearerToken}` } : undefined,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { fields?: Record<string, Record<string, unknown>> };
    if (!json.fields) return null;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(json.fields)) {
      if ('stringValue' in v) out[k] = v.stringValue;
      else if ('booleanValue' in v) out[k] = v.booleanValue;
      else if ('integerValue' in v) out[k] = Number(v.integerValue);
      else if ('doubleValue' in v) out[k] = Number(v.doubleValue);
    }
    return out;
  } catch {
    return null;
  }
}

/**
 * Ensures an image data URL stays comfortably below Firestore's 750KB field cap.
 * Progressively lowers resolution/quality only when needed.
 */
export async function compressDataUrlForFirestore(
  inputDataUrl: string,
  maxChars = MAX_COVER_MEDIA_CHARS,
  startMaxDim = 1100,
): Promise<{ dataUrl: string; mimeType: string }> {
  if (!inputDataUrl.startsWith('data:image/')) {
    return {
      dataUrl: inputDataUrl,
      mimeType: extractMimeFromDataUrl(inputDataUrl, 'image/jpeg'),
    };
  }
  if (inputDataUrl.length <= maxChars) {
    return {
      dataUrl: inputDataUrl,
      mimeType: extractMimeFromDataUrl(inputDataUrl, 'image/webp'),
    };
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const dims = [startMaxDim, 960, 820, 700, 580];
        const qualities = [0.82, 0.72, 0.62, 0.52, 0.42];
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not prepare image compressor canvas.'));
          return;
        }

        for (let dIdx = 0; dIdx < dims.length; dIdx++) {
          const maxDim = dims[dIdx];
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          canvas.width = Math.max(1, width);
          canvas.height = Math.max(1, height);
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

          for (const q of qualities) {
            let candidate = canvas.toDataURL('image/webp', q);
            if (!candidate.startsWith('data:image/webp')) {
              candidate = canvas.toDataURL('image/jpeg', q);
            }
            if (candidate.length <= maxChars) {
              resolve({
                dataUrl: candidate,
                mimeType: extractMimeFromDataUrl(candidate, 'image/webp'),
              });
              return;
            }
          }
        }

        // Last-resort JPEG at 500px / 0.35 quality
        const ratio = Math.min(1, 500 / Math.max(img.width, img.height));
        canvas.width = Math.max(1, Math.round(img.width * ratio));
        canvas.height = Math.max(1, Math.round(img.height * ratio));
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const fallback = canvas.toDataURL('image/jpeg', 0.35);
        if (fallback.length > maxChars) {
          reject(new Error('Image is still too large after compression. Try a smaller image.'));
          return;
        }
        resolve({ dataUrl: fallback, mimeType: 'image/jpeg' });
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Image compression failed.'));
      }
    };
    img.onerror = () => reject(new Error('Could not decode image for cloud upload.'));
    img.src = inputDataUrl;
  });
}

/**
 * Stores a cover, character portrait, or archive image inside publicMedia/{assetId}.
 * Returns the short reference string `fsmedia:{assetId}`.
 */
export async function uploadPublicMediaToFirestore(
  rawAssetId: string,
  kind: 'cover' | 'character' | 'archive',
  dataUrl: string,
  isPublished: boolean,
  uid: string,
): Promise<string> {
  const assetId = sanitizeFsId(rawAssetId);
  const { dataUrl: compressed, mimeType } = await compressDataUrlForFirestore(
    dataUrl,
    MAX_COVER_MEDIA_CHARS,
    kind === 'character' ? 880 : 1024,
  );

  await runWithRetry(() =>
    setDoc(doc(db, 'publicMedia', assetId), {
      assetId,
      kind,
      mimeType,
      data: compressed,
      isPublished: Boolean(isPublished),
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    }),
  );

  const refUrl = `fsmedia:${assetId}`;
  publicMediaCache.set(assetId, compressed);
  return refUrl;
}

/**
 * Resolves `fsmedia:{assetId}` to a crisp data URL (cached in memory).
 */
export async function fetchPublicMediaUrl(refUrl: string): Promise<string> {
  if (!refUrl || !refUrl.startsWith('fsmedia:')) return refUrl;
  const assetId = sanitizeFsId(refUrl.slice('fsmedia:'.length));
  if (publicMediaCache.has(assetId)) {
    return publicMediaCache.get(assetId)!;
  }

  try {
    const snap = await getDoc(doc(db, 'publicMedia', assetId));
    if (snap.exists()) {
      const data = snap.data()?.data;
      if (typeof data === 'string' && data.startsWith('data:')) {
        publicMediaCache.set(assetId, data);
        return data;
      }
    }
  } catch {
    // Fall back to public REST GET
  }

  const restFields = await fetchRestDocFields(`publicMedia/${assetId}`);
  if (typeof restFields?.data === 'string' && restFields.data.startsWith('data:')) {
    publicMediaCache.set(assetId, restFields.data);
    return restFields.data;
  }

  return '';
}

/**
 * Splits a PDF Blob/File into <=525KB raw chunks (~700KB base64), resumes any
 * interrupted matching upload, uploads chunks via a concurrent worker pool to
 * `catalogue/{itemId}/mediaChunks/pdf_000..NNN`, and verifies boundary commits.
 */
export async function uploadPdfChunksToFirestore(
  itemId: string,
  file: Blob,
  fileName: string,
  uid: string,
  onProgress?: (pct: number) => void,
): Promise<{ pdfUrl: string; pdfStoragePath: string; totalChunks: number }> {
  const safeItemId = sanitizeFsId(itemId);
  const safeFileName = (fileName || 'edition.pdf')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 120);
  const buffer = new Uint8Array(await file.arrayBuffer());
  if (buffer.byteLength === 0) {
    throw new Error('Selected PDF file is empty (0 bytes).');
  }
  const totalChunks = Math.max(1, Math.ceil(buffer.byteLength / PDF_RAW_CHUNK_BYTES));

  if (totalChunks > MAX_PDF_CHUNKS) {
    throw new Error(`PDF is too large for cloud chunked storage (${totalChunks} chunks > ${MAX_PDF_CHUNKS}).`);
  }

  const fileSignature = computeFileSignature(buffer).slice(0, 128);
  const chunksCol = collection(db, 'catalogue', safeItemId, 'mediaChunks');

  // Check only pdf_000 first so new PDFs skip downloading old multi-megabyte chunks
  const alreadyUploaded = new Set<number>();
  let prevTotalChunks = 0;
  try {
    const firstSnap = await getDoc(doc(chunksCol, 'pdf_000'));
    if (firstSnap.exists()) {
      const firstData = firstSnap.data();
      prevTotalChunks = Number(firstData?.totalChunks) || 0;
      if (
        firstData?.kind === 'pdf' &&
        firstData?.assetKey === fileSignature &&
        prevTotalChunks === totalChunks &&
        typeof firstData?.data === 'string' &&
        firstData.data.length > 0
      ) {
        // Resuming an interrupted upload of the exact same file: inspect existing chunks
        const existingSnap = await getDocs(query(chunksCol, where('kind', '==', 'pdf')));
        for (const d of existingSnap.docs) {
          const data = d.data();
          const idx = Number(data?.chunkIndex);
          if (
            !Number.isNaN(idx) &&
            idx >= 0 &&
            idx < totalChunks &&
            d.id === `pdf_${padChunkIndex(idx)}` &&
            data?.assetKey === fileSignature &&
            Number(data?.totalChunks) === totalChunks &&
            typeof data?.data === 'string' &&
            data.data.length > 0
          ) {
            alreadyUploaded.add(idx);
          }
        }
      }
    }
  } catch {
    // Upload full set if initial check fails
  }

  const uploadSingleChunk = async (idx: number) => {
    const byteStart = idx * PDF_RAW_CHUNK_BYTES;
    const byteEnd = Math.min(buffer.byteLength, byteStart + PDF_RAW_CHUNK_BYTES);
    const slice = buffer.subarray(byteStart, byteEnd);
    const base64Data = uint8ToBase64(slice);
    const chunkId = `pdf_${padChunkIndex(idx)}`;

    await runWithRetry(() =>
      setDoc(doc(chunksCol, chunkId), {
        itemId: safeItemId,
        kind: 'pdf',
        assetKey: fileSignature,
        chunkIndex: idx,
        totalChunks,
        mimeType: 'application/pdf',
        data: base64Data,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      }),
    );
  };

  let cachedToken = await auth.currentUser?.getIdToken().catch(() => '');

  const commitBatchViaRest = async (indices: number[]): Promise<boolean> => {
    if (!cachedToken || indices.length === 0) return false;

    const writes = indices.map((idx) => {
      const byteStart = idx * PDF_RAW_CHUNK_BYTES;
      const byteEnd = Math.min(buffer.byteLength, byteStart + PDF_RAW_CHUNK_BYTES);
      const base64Data = uint8ToBase64(buffer.subarray(byteStart, byteEnd));
      const chunkId = `pdf_${padChunkIndex(idx)}`;
      return {
        update: {
          name: `${REST_ROOT}/catalogue/${safeItemId}/mediaChunks/${chunkId}`,
          fields: {
            itemId: { stringValue: safeItemId },
            kind: { stringValue: 'pdf' },
            assetKey: { stringValue: fileSignature },
            chunkIndex: { integerValue: String(idx) },
            totalChunks: { integerValue: String(totalChunks) },
            mimeType: { stringValue: 'application/pdf' },
            data: { stringValue: base64Data },
            updatedBy: { stringValue: uid },
          },
        },
        updateTransforms: [
          {
            fieldPath: 'updatedAt',
            setToServerValue: 'REQUEST_TIME',
          },
        ],
      };
    });

    const postCommit = async (token: string) => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30000);
      try {
        return await fetch(`${REST_BASE}:commit?key=${firebaseConfig.apiKey}`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ writes }),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeoutId);
      }
    };

    return await runWithRetry(async () => {
      let res = await postCommit(cachedToken!);
      if (res.status === 401 && auth.currentUser) {
        cachedToken = await auth.currentUser.getIdToken(true).catch(() => '');
        if (!cachedToken) return false;
        res = await postCommit(cachedToken);
      }
      if (res.status === 429) {
        throw new Error(FIRESTORE_QUOTA_ERROR_MSG);
      }
      if (res.status === 403) {
        const errText = await res.text().catch(() => '');
        if (errText.toLowerCase().includes('permission')) {
          throw new Error('Missing or insufficient permissions for Cloud PDF upload.');
        }
      }
      if (res.status === 400) {
        const errText = await res.text().catch(() => '');
        throw new Error(`REST commit bad request (400): ${errText.slice(0, 160)}`);
      }
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        if (errText.toLowerCase().includes('resource_exhausted') || errText.toLowerCase().includes('quota')) {
          throw new Error(FIRESTORE_QUOTA_ERROR_MSG);
        }
        throw new Error(`REST commit failed (${res.status})`);
      }
      return true;
    }, 3, 350).catch((err) => {
      if (isNonRetryableError(err)) {
        throw err;
      }
      return false;
    });
  };

  let completed = alreadyUploaded.size;
  if (completed > 0) {
    onProgress?.(Math.min(97, Math.round((completed / totalChunks) * 100)));
  }

  const pendingIndices: number[] = [];
  for (let idx = 0; idx < totalChunks; idx++) {
    if (!alreadyUploaded.has(idx)) {
      pendingIndices.push(idx);
    }
  }

  const batchSize = pendingIndices.length <= 8 ? 2 : REST_COMMIT_BATCH_SIZE;
  const batches: number[][] = [];
  for (let i = 0; i < pendingIndices.length; i += batchSize) {
    batches.push(pendingIndices.slice(i, i + batchSize));
  }

  // Concurrent HTTP/2 REST commit pool bypasses single-stream WebChannel queuing
  // Stop all workers immediately on fatal quota/permission errors
  let batchCursor = 0;
  let fatalError: unknown = null;
  const workerCount = Math.min(PARALLEL_UPLOAD_CONCURRENCY, batches.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (batchCursor < batches.length && !fatalError) {
        const batch = batches[batchCursor++];
        try {
          const committed = await commitBatchViaRest(batch);
          if (!committed) {
            for (const idx of batch) {
              if (fatalError) break;
              await uploadSingleChunk(idx);
            }
          }
          completed += batch.length;
          onProgress?.(Math.min(97, Math.round((completed / totalChunks) * 100)));
        } catch (err) {
          fatalError = err;
          throw err;
        }
      }
    }),
  );

  // Spot-verify boundary chunks cleanly instead of re-downloading the entire PDF
  const verifyIds = totalChunks > 1
    ? [`pdf_${padChunkIndex(0)}`, `pdf_${padChunkIndex(totalChunks - 1)}`]
    : [`pdf_${padChunkIndex(0)}`];
  await Promise.all(
    verifyIds.map(async (chunkId, pos) => {
      const snap = await runWithRetry(() => getDoc(doc(chunksCol, chunkId)));
      const data = snap.data();
      if (!snap.exists() || data?.assetKey !== fileSignature || Number(data?.totalChunks) !== totalChunks) {
        const idx = pos === 0 ? 0 : totalChunks - 1;
        await uploadSingleChunk(idx);
      }
    }),
  );

  // Delete any leftover excess chunks by ID if the previous PDF had more segments
  if (prevTotalChunks > totalChunks) {
    const staleIds: string[] = [];
    for (let idx = totalChunks; idx < Math.min(prevTotalChunks, MAX_PDF_CHUNKS); idx++) {
      staleIds.push(`pdf_${padChunkIndex(idx)}`);
    }
    try {
      await Promise.all(staleIds.map((id) => deleteDoc(doc(chunksCol, id))));
    } catch {
      // Non-fatal cleanup
    }
  }

  // Refresh local blob cache for instant playback
  const blobUrl = URL.createObjectURL(
    new Blob([buffer], { type: 'application/pdf' }),
  );
  pdfBlobUrlCache.set(safeItemId, blobUrl);

  const pdfUrl = `fschunk:${safeItemId}`;
  const pdfStoragePath = `fschunk:${safeItemId}|application/pdf|${totalChunks}|${safeFileName}`.slice(
    0,
    500,
  );
  onProgress?.(100);
  return { pdfUrl, pdfStoragePath, totalChunks };
}

/**
 * Reassembles a chunked PDF stored under catalogue/{itemId}/mediaChunks/pdf_000..NNN
 * into a live Blob URL that PdfMangaViewer renders identically on every device.
 */
export async function fetchPdfBlobUrlFromFirestore(
  itemId: string,
  storagePath: string,
  onProgress?: (pct: number) => void,
): Promise<string> {
  const safeItemId = sanitizeFsId(itemId);
  const cacheKey = `${safeItemId}:${storagePath || 'latest'}`;
  if (pdfBlobUrlCache.has(cacheKey)) {
    onProgress?.(100);
    return pdfBlobUrlCache.get(cacheKey)!;
  }

  const readerToken = await auth.currentUser?.getIdToken().catch(() => '');

  const readChunkOnce = async (
    idx: number,
  ): Promise<{ data: string; totalChunks: number; mimeType: string } | null> => {
    const chunkId = `pdf_${padChunkIndex(idx)}`;

    const rest = await fetchRestDocFields(
      `catalogue/${safeItemId}/mediaChunks/${chunkId}`,
      readerToken || undefined,
    );
    if (typeof rest?.data === 'string' && rest.data.length > 0) {
      return {
        data: rest.data,
        totalChunks: Number(rest.totalChunks) || 1,
        mimeType:
          typeof rest.mimeType === 'string' ? rest.mimeType : 'application/pdf',
      };
    }

    try {
      const snap = await getDoc(
        doc(db, 'catalogue', safeItemId, 'mediaChunks', chunkId),
      );
      if (snap.exists()) {
        const d = snap.data();
        if (typeof d?.data === 'string' && d.data.length > 0) {
          return {
            data: d.data,
            totalChunks: Number(d.totalChunks) || 1,
            mimeType: typeof d.mimeType === 'string' ? d.mimeType : 'application/pdf',
          };
        }
      }
    } catch {
      // Ignore fallback error
    }
    return null;
  };

  const readChunkWithRetry = async (idx: number) => {
    for (let attempt = 1; attempt <= 4; attempt++) {
      const res = await readChunkOnce(idx);
      if (res) return res;
      if (attempt < 4) await sleep(350 * attempt);
    }
    return null;
  };

  let totalChunks = 0;
  if (storagePath && storagePath.startsWith('fschunk:')) {
    const parts = storagePath.split('|');
    const parsedCount = Number(parts[2]);
    if (Number.isFinite(parsedCount) && parsedCount > 0) {
      totalChunks = parsedCount;
    }
  }

  const firstChunk = await readChunkWithRetry(0);
  if (!firstChunk) {
    throw new Error('Could not find the uploaded PDF segments in cloud storage.');
  }
  totalChunks = Math.max(totalChunks, firstChunk.totalChunks || 1);
  const parts: Uint8Array<ArrayBuffer>[] = new Array(totalChunks);
  parts[0] = base64ToUint8(firstChunk.data);

  let loadedCount = 1;
  onProgress?.(Math.min(99, Math.round((loadedCount / totalChunks) * 100)));

  for (let start = 1; start < totalChunks; start += PARALLEL_DOWNLOAD_BATCH_SIZE) {
    const batch: Promise<void>[] = [];
    for (
      let idx = start;
      idx < Math.min(totalChunks, start + PARALLEL_DOWNLOAD_BATCH_SIZE);
      idx++
    ) {
      batch.push(
        readChunkWithRetry(idx).then((chunk) => {
          if (!chunk) {
            throw new Error(
              `Missing PDF segment ${idx + 1} of ${totalChunks}. Ask the creator to finish re-uploading this PDF edition.`,
            );
          }
          parts[idx] = base64ToUint8(chunk.data);
          loadedCount += 1;
          onProgress?.(Math.min(99, Math.round((loadedCount / totalChunks) * 100)));
        }),
      );
    }
    await Promise.all(batch);
  }

  const blob = new Blob(parts, { type: firstChunk.mimeType || 'application/pdf' });
  if (blob.size === 0) {
    throw new Error('Reassembled PDF is empty.');
  }
  const blobUrl = URL.createObjectURL(blob);
  pdfBlobUrlCache.set(cacheKey, blobUrl);
  onProgress?.(100);
  return blobUrl;
}

/**
 * Compresses and stores a manga page image inside catalogue/{itemId}/mediaChunks/pg_{pageId}_000.
 * Returns `fschunkpage:{itemId}|{pageId}`.
 */
export async function uploadPageImageToFirestore(
  itemId: string,
  pageId: string,
  dataUrl: string,
  uid: string,
): Promise<string> {
  const safeItemId = sanitizeFsId(itemId);
  const safePageId = sanitizeFsId(pageId);
  const { dataUrl: compressed, mimeType } = await compressDataUrlForFirestore(
    dataUrl,
    MAX_PAGE_MEDIA_CHARS,
    1300,
  );
  const chunkId = `pg_${safePageId}_000`.slice(0, 128);

  await runWithRetry(() =>
    setDoc(doc(db, 'catalogue', safeItemId, 'mediaChunks', chunkId), {
      itemId: safeItemId,
      kind: 'page',
      assetKey: safePageId,
      chunkIndex: 0,
      totalChunks: 1,
      mimeType,
      data: compressed,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    }),
  );

  const refUrl = `fschunkpage:${safeItemId}|${safePageId}`;
  pageDataUrlCache.set(refUrl, compressed);
  return refUrl;
}

/**
 * Resolves `fschunkpage:{itemId}|{pageId}` to a displayable data URL.
 */
export async function fetchPageDataUrlFromFirestore(refUrl: string): Promise<string> {
  if (!refUrl || !refUrl.startsWith('fschunkpage:')) return refUrl;
  if (pageDataUrlCache.has(refUrl)) {
    return pageDataUrlCache.get(refUrl)!;
  }

  const raw = refUrl.slice('fschunkpage:'.length);
  const [rawItemId, rawPageId] = raw.split('|');
  if (!rawItemId || !rawPageId) return '';

  const safeItemId = sanitizeFsId(rawItemId);
  const safePageId = sanitizeFsId(rawPageId);
  const chunkId = `pg_${safePageId}_000`.slice(0, 128);

  try {
    const snap = await getDoc(
      doc(db, 'catalogue', safeItemId, 'mediaChunks', chunkId),
    );
    if (snap.exists()) {
      const data = snap.data()?.data;
      if (typeof data === 'string' && data.startsWith('data:')) {
        pageDataUrlCache.set(refUrl, data);
        return data;
      }
    }
  } catch {
    // Fall back to public REST GET
  }

  const restFields = await fetchRestDocFields(
    `catalogue/${safeItemId}/mediaChunks/${chunkId}`,
  );
  if (typeof restFields?.data === 'string' && restFields.data.startsWith('data:')) {
    pageDataUrlCache.set(refUrl, restFields.data);
    return restFields.data;
  }

  return '';
}

/**
 * Invalidates cached PDF object URL for an item after re-upload.
 */
export function invalidatePdfBlobCache(itemId: string): void {
  const safeItemId = sanitizeFsId(itemId);
  for (const key of Array.from(pdfBlobUrlCache.keys())) {
    if (key === safeItemId || key.startsWith(`${safeItemId}:`)) {
      pdfBlobUrlCache.delete(key);
    }
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed reading file blob.'));
    reader.readAsDataURL(blob);
  });
}
