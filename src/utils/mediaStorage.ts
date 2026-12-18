import type { CatalogueContent, MangaPageAsset } from '../types';

const DB_NAME = 'tmt_universe_media_db';
const DB_VERSION = 1;
const STORE_MEDIA = 'media_files';
const STORE_CONTENT = 'catalogue_content';

interface StoredMediaRecord {
  id: string;
  itemId: string;
  targetType: 'page' | 'cover' | 'pdf';
  fileName: string;
  mimeType: string;
  blob?: Blob;
  dataUrl?: string;
  createdAt: number;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function getDB(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.resolve(null);
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = window.indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_MEDIA)) {
            db.createObjectStore(STORE_MEDIA, { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains(STORE_CONTENT)) {
            db.createObjectStore(STORE_CONTENT, { keyPath: 'itemId' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => {
          console.warn('IndexedDB open error, falling back to memory/local storage');
          resolve(null);
        };
      } catch (err) {
        console.warn('IndexedDB unavailable:', err);
        resolve(null);
      }
    });
  }
  return dbPromise;
}

// In-memory fallback cache for blob URLs and documents
const inMemoryBlobUrls = new Map<string, string>();
const inMemoryContent = new Map<string, CatalogueContent>();

/**
 * Optimizes an image (resizes huge 12MP camera/phone screenshots to max 1800px)
 * and returns a high-fidelity data URL.
 */
export async function optimizeImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    // If small SVG or already small image (< 400KB), read directly
    if (file.type === 'image/svg+xml' || file.size < 400 * 1024) {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error('Failed reading image file.'));
      reader.readAsDataURL(file);
      return;
    }

    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      try {
        const MAX_DIM = 1800;
        let { width, height } = img;

        if (width > MAX_DIM || height > MAX_DIM) {
          if (width > height) {
            height = Math.round((height * MAX_DIM) / width);
            width = MAX_DIM;
          } else {
            width = Math.round((width * MAX_DIM) / height);
            height = MAX_DIM;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          // Fallback to direct FileReader
          const fallbackReader = new FileReader();
          fallbackReader.onload = () => resolve(fallbackReader.result as string);
          fallbackReader.readAsDataURL(file);
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);

        // Try WebP encoding first, fallback to JPEG
        let dataUrl = canvas.toDataURL('image/webp', 0.85);
        if (!dataUrl.startsWith('data:image/webp')) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        }
        resolve(dataUrl);
      } catch {
        // Fallback to direct FileReader
        const fallbackReader = new FileReader();
        fallbackReader.onload = () => resolve(fallbackReader.result as string);
        fallbackReader.readAsDataURL(file);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      // Fallback to direct FileReader
      const fallbackReader = new FileReader();
      fallbackReader.onload = () => resolve(fallbackReader.result as string);
      fallbackReader.onerror = () => reject(new Error('Failed reading image file.'));
      fallbackReader.readAsDataURL(file);
    };

    img.src = objectUrl;
  });
}

/**
 * Saves a file (image, cover, or PDF) to browser IndexedDB and returns a reliable URL.
 * Works completely client-side with zero server dependency (eliminates 404 on Vercel).
 */
export async function saveMediaFileClientSide(
  itemId: string,
  targetType: 'page' | 'cover' | 'pdf',
  file: File,
  onProgress?: (pct: number) => void,
): Promise<{ url: string; storagePath: string }> {
  const safeId = `${itemId}_${targetType}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const storagePath = `client:${itemId}/${targetType}/${file.name}`;

  onProgress?.(25);

  let displayUrl = '';
  let dataUrl: string | undefined;

  if (targetType === 'pdf') {
    // For PDFs, create an Object URL and retain blob in IndexedDB
    displayUrl = URL.createObjectURL(file);
    inMemoryBlobUrls.set(storagePath, displayUrl);
  } else {
    // For images, generate an optimized Data URL
    dataUrl = await optimizeImageFile(file);
    displayUrl = dataUrl;
  }

  onProgress?.(70);

  const db = await getDB();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_MEDIA, 'readwrite');
        const store = tx.objectStore(STORE_MEDIA);
        const record: StoredMediaRecord = {
          id: safeId,
          itemId,
          targetType,
          fileName: file.name,
          mimeType: file.type || (targetType === 'pdf' ? 'application/pdf' : 'image/jpeg'),
          blob: file,
          dataUrl,
          createdAt: Date.now(),
        };
        store.put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve(); // Non-blocking
      });
    } catch (err) {
      console.warn('Could not write to IndexedDB STORE_MEDIA:', err);
    }
  }

  onProgress?.(100);
  return { url: displayUrl, storagePath };
}

/**
 * Persists catalogue content (pages sequence, PDF url) locally
 * so it stays available across sessions and tabs on static hosts.
 */
export async function saveCatalogueContentLocal(
  itemId: string,
  content: CatalogueContent,
): Promise<void> {
  inMemoryContent.set(itemId, content);

  try {
    const serialized = JSON.stringify(content);
    // Try localStorage for fast lightweight sync
    try {
      localStorage.setItem(`tmt_content_${itemId}`, serialized);
    } catch {
      // localStorage may fail on quota if large dataUrls are included
    }

    const db = await getDB();
    if (db) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_CONTENT, 'readwrite');
        const store = tx.objectStore(STORE_CONTENT);
        store.put({ ...content, itemId });
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }
  } catch (err) {
    console.warn('Failed saving catalogue content locally:', err);
  }
}

/**
 * Retrieves stored catalogue content from memory, localStorage, or IndexedDB.
 */
export async function getCatalogueContentLocal(
  itemId: string,
): Promise<CatalogueContent | null> {
  if (inMemoryContent.has(itemId)) {
    return inMemoryContent.get(itemId)!;
  }

  // Check localStorage first
  try {
    const raw = localStorage.getItem(`tmt_content_${itemId}`);
    if (raw) {
      const parsed = JSON.parse(raw) as CatalogueContent;
      if (parsed && Array.isArray(parsed.pages)) {
        inMemoryContent.set(itemId, parsed);
        return parsed;
      }
    }
  } catch {
    // Continue to IndexedDB
  }

  // Check IndexedDB
  const db = await getDB();
  if (db) {
    try {
      const result = await new Promise<CatalogueContent | null>((resolve) => {
        const tx = db.transaction(STORE_CONTENT, 'readonly');
        const store = tx.objectStore(STORE_CONTENT);
        const req = store.get(itemId);
        req.onsuccess = () => resolve((req.result as CatalogueContent) || null);
        req.onerror = () => resolve(null);
      });
      if (result) {
        inMemoryContent.set(itemId, result);
        return result;
      }
    } catch {
      // Ignore
    }
  }

  return null;
}

/**
 * Ensures that any PDF object URLs are active or re-created from IndexedDB if expired.
 */
export async function resolveStoredPdfUrl(
  pdfUrl: string,
  storagePath: string,
): Promise<string> {
  if (!pdfUrl) return '';

  // If already a valid live data URL or http url
  if (pdfUrl.startsWith('data:') || pdfUrl.startsWith('http://') || pdfUrl.startsWith('https://')) {
    return pdfUrl;
  }

  // Check in-memory mapping
  if (storagePath && inMemoryBlobUrls.has(storagePath)) {
    return inMemoryBlobUrls.get(storagePath)!;
  }

  // Try retrieving blob from IndexedDB to recreate object URL
  const db = await getDB();
  if (db && storagePath) {
    try {
      const blob = await new Promise<Blob | null>((resolve) => {
        const tx = db.transaction(STORE_MEDIA, 'readonly');
        const store = tx.objectStore(STORE_MEDIA);
        // Find matching record
        const req = store.openCursor();
        req.onsuccess = () => {
          const cursor = req.result;
          if (cursor) {
            const val = cursor.value as StoredMediaRecord;
            if (val.targetType === 'pdf' && val.blob) {
              resolve(val.blob);
              return;
            }
            cursor.continue();
          } else {
            resolve(null);
          }
        };
        req.onerror = () => resolve(null);
      });

      if (blob) {
        const newObjUrl = URL.createObjectURL(blob);
        inMemoryBlobUrls.set(storagePath, newObjUrl);
        return newObjUrl;
      }
    } catch {
      // Fall through
    }
  }

  return pdfUrl;
}
