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
import { db, firebaseConfig } from '../firebase';

const REST_BASE = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents`;

const MAX_PUBLIC_MEDIA_CHARS = 700_000;
const PDF_RAW_CHUNK_BYTES = 360 * 1024; // ~480KB base64, safely below 750KB rule cap & 1MB Firestore doc limit
const MAX_PDF_CHUNKS = 500;
const PARALLEL_UPLOAD_BATCH_SIZE = 2; // Gentle concurrency prevents Firestore WebChannel drops on large PDFs
const PARALLEL_DOWNLOAD_BATCH_SIZE = 4;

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
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      // Do not retry deterministic permission or validation rejections
      if (
        msg.includes('permission') ||
        msg.includes('insufficient permissions') ||
        msg.includes('invalid argument')
      ) {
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

async function fetchRestDocFields(docPath: string): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(`${REST_BASE}/${docPath}?key=${firebaseConfig.apiKey}`);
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
  maxChars = MAX_PUBLIC_MEDIA_CHARS,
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
    MAX_PUBLIC_MEDIA_CHARS,
    kind === 'character' ? 960 : 1100,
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
 * Splits a PDF Blob/File into <=360KB raw chunks (~480KB base64), resumes any
 * already-uploaded matching segments, uploads missing chunks to
 * `catalogue/{itemId}/mediaChunks/pdf_000..NNN`, and verifies ALL chunk indices
 * 0..totalChunks-1 exist remotely before completing.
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

  // Inspect existing chunks so interrupted uploads of the same file can resume cleanly
  const alreadyUploaded = new Set<number>();
  try {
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
  } catch {
    // Upload full set if initial scan fails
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

  for (let start = 0; start < pendingIndices.length; start += PARALLEL_UPLOAD_BATCH_SIZE) {
    const batchSlice = pendingIndices.slice(start, start + PARALLEL_UPLOAD_BATCH_SIZE);
    await Promise.all(
      batchSlice.map((idx) =>
        uploadSingleChunk(idx).then(() => {
          completed += 1;
          onProgress?.(Math.min(97, Math.round((completed / totalChunks) * 100)));
        }),
      ),
    );
  }

  // Strict full verification: check EVERY chunk index 0..totalChunks-1 exists remotely
  const verifyPresentIndices = async (): Promise<{
    missing: number[];
    staleDocRefs: Array<ReturnType<typeof doc>>;
  }> => {
    const remoteSnap = await runWithRetry(() =>
      getDocs(query(chunksCol, where('kind', '==', 'pdf'))),
    );
    const presentSet = new Set<number>();
    const staleDocRefs: Array<ReturnType<typeof doc>> = [];

    for (const d of remoteSnap.docs) {
      const data = d.data();
      const cIdx = Number(data?.chunkIndex);
      const validIndex = !Number.isNaN(cIdx) && cIdx >= 0 && cIdx < totalChunks;
      if (
        validIndex &&
        d.id === `pdf_${padChunkIndex(cIdx)}` &&
        data?.assetKey === fileSignature &&
        Number(data?.totalChunks) === totalChunks &&
        typeof data?.data === 'string' &&
        data.data.length > 0
      ) {
        presentSet.add(cIdx);
      } else if (!Number.isNaN(cIdx) && cIdx >= totalChunks) {
        staleDocRefs.push(d.ref);
      }
    }

    const missing: number[] = [];
    for (let idx = 0; idx < totalChunks; idx++) {
      if (!presentSet.has(idx)) {
        missing.push(idx);
      }
    }
    return { missing, staleDocRefs };
  };

  let verification = await verifyPresentIndices();
  if (verification.missing.length > 0) {
    // One targeted recovery pass for any dropped segments
    for (let start = 0; start < verification.missing.length; start += PARALLEL_UPLOAD_BATCH_SIZE) {
      const batch = verification.missing.slice(start, start + PARALLEL_UPLOAD_BATCH_SIZE);
      await Promise.all(batch.map((idx) => uploadSingleChunk(idx)));
    }
    verification = await verifyPresentIndices();
  }

  if (verification.missing.length > 0) {
    const presentCount = totalChunks - verification.missing.length;
    throw new Error(
      `Only ${presentCount} of ${totalChunks} PDF segments verified in Cloud. Keep this tab open and click Retry to resume cleanly.`,
    );
  }

  // Delete any leftover excess chunks from an older, larger PDF
  if (verification.staleDocRefs.length > 0) {
    try {
      await Promise.all(verification.staleDocRefs.map((refDoc) => deleteDoc(refDoc)));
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

  const readChunkOnce = async (
    idx: number,
  ): Promise<{ data: string; totalChunks: number; mimeType: string } | null> => {
    const chunkId = `pdf_${padChunkIndex(idx)}`;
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
      // Fall back to public REST GET
    }

    const rest = await fetchRestDocFields(
      `catalogue/${safeItemId}/mediaChunks/${chunkId}`,
    );
    if (typeof rest?.data === 'string' && rest.data.length > 0) {
      return {
        data: rest.data,
        totalChunks: Number(rest.totalChunks) || 1,
        mimeType:
          typeof rest.mimeType === 'string' ? rest.mimeType : 'application/pdf',
      };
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
    MAX_PUBLIC_MEDIA_CHARS,
    1400,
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
