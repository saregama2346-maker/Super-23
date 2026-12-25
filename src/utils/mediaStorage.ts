import type {
  Announcement,
  ArchiveFile,
  CatalogueContent,
  CatalogueItem,
  CharacterProfile,
  MysteryChallenge,
  ReaderPoll,
  SiteConfig,
} from '../types';

const DB_NAME = 'tmt_universe_media_db';
const DB_VERSION = 2;
const STORE_MEDIA = 'media_files';
const STORE_CONTENT = 'catalogue_content';
const STORE_RECORDS = 'universe_records';

interface StoredMediaRecord {
  id: string;
  storagePath: string;
  itemId: string;
  targetType: 'page' | 'cover' | 'pdf' | 'character' | 'archive';
  fileName: string;
  mimeType: string;
  blob?: Blob;
  dataUrl?: string;
  createdAt: number;
}

export interface LocalCollectionState<T extends { id: string }> {
  upserts: Record<string, T>;
  deletedIds: string[];
}

export interface LocalUniverseOverrides {
  catalogue: LocalCollectionState<CatalogueItem>;
  characters: LocalCollectionState<CharacterProfile>;
  archiveFiles: LocalCollectionState<ArchiveFile>;
  announcements: LocalCollectionState<Announcement>;
  polls: LocalCollectionState<ReaderPoll>;
  challenges: LocalCollectionState<MysteryChallenge>;
  siteConfig?: SiteConfig;
}

function emptyCollection<T extends { id: string }>(): LocalCollectionState<T> {
  return { upserts: {}, deletedIds: [] };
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
          if (!db.objectStoreNames.contains(STORE_RECORDS)) {
            db.createObjectStore(STORE_RECORDS, { keyPath: 'key' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => {
          console.warn('IndexedDB open error, falling back to memory storage');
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

const inMemoryBlobUrls = new Map<string, string>();
const inMemoryContent = new Map<string, CatalogueContent>();
const inMemoryRecords = new Map<string, unknown>();

/**
 * Optimizes an image (resizes oversized photos to max 1600px)
 * and returns a crisp data URL.
 */
export async function optimizeImageFile(file: File, maxDim = 1600): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.type === 'image/svg+xml' || file.size < 300 * 1024) {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error('Failed reading image file.'));
      reader.readAsDataURL(file);
      return;
    }

    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    const fallbackRead = () => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error('Failed reading image file.'));
      reader.readAsDataURL(file);
    };

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      try {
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

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          fallbackRead();
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);

        let dataUrl = canvas.toDataURL('image/webp', 0.85);
        if (!dataUrl.startsWith('data:image/webp')) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        }
        resolve(dataUrl);
      } catch {
        fallbackRead();
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      fallbackRead();
    };

    img.src = objectUrl;
  });
}

/**
 * Saves an uploaded image, cover, portrait, or PDF in IndexedDB and returns a displayable URL.
 */
export async function saveMediaFileClientSide(
  itemId: string,
  targetType: 'page' | 'cover' | 'pdf' | 'character' | 'archive',
  file: File,
  onProgress?: (pct: number) => void,
): Promise<{ url: string; storagePath: string }> {
  const uniqueSuffix = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const safeId = `${itemId}_${targetType}_${uniqueSuffix}`;
  const storagePath = `client:${itemId}/${targetType}/${uniqueSuffix}_${safeName}`;

  onProgress?.(25);

  let displayUrl = '';
  let dataUrl: string | undefined;

  if (targetType === 'pdf') {
    displayUrl = URL.createObjectURL(file);
    inMemoryBlobUrls.set(storagePath, displayUrl);
  } else {
    const maxDim = targetType === 'cover' || targetType === 'character' ? 1200 : 1800;
    dataUrl = await optimizeImageFile(file, maxDim);
    displayUrl = dataUrl;
  }

  onProgress?.(75);

  const db = await getDB();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_MEDIA, 'readwrite');
        const store = tx.objectStore(STORE_MEDIA);
        const record: StoredMediaRecord = {
          id: safeId,
          storagePath,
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
        tx.onerror = () => resolve();
      });
    } catch (err) {
      console.warn('Could not write to IndexedDB STORE_MEDIA:', err);
    }
  }

  onProgress?.(100);
  return { url: displayUrl, storagePath };
}

/**
 * Persists catalogue content (pages sequence, PDF url) locally.
 */
export async function saveCatalogueContentLocal(
  itemId: string,
  content: CatalogueContent,
): Promise<void> {
  inMemoryContent.set(itemId, content);

  const db = await getDB();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_CONTENT, 'readwrite');
        const store = tx.objectStore(STORE_CONTENT);
        store.put({
          ...content,
          itemId,
          updatedAt: typeof content.updatedAt === 'number' ? content.updatedAt : Date.now(),
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch (err) {
      console.warn('Failed saving catalogue content to IndexedDB:', err);
    }
  }

  // Only mirror lightweight entries into localStorage to avoid quota overflow
  try {
    const serialized = JSON.stringify({
      ...content,
      updatedAt: typeof content.updatedAt === 'number' ? content.updatedAt : Date.now(),
    });
    if (serialized.length < 400_000) {
      localStorage.setItem(`tmt_content_${itemId}`, serialized);
    }
  } catch {
    // IndexedDB holds the full record
  }
}

export async function getCatalogueContentLocal(
  itemId: string,
): Promise<CatalogueContent | null> {
  if (inMemoryContent.has(itemId)) {
    return inMemoryContent.get(itemId)!;
  }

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
      // Fallback to localStorage
    }
  }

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
    // Ignore
  }

  return null;
}

/**
 * Re-creates a live Blob URL for the exact stored PDF matching `storagePath`.
 */
export async function resolveStoredPdfUrl(
  pdfUrl: string,
  storagePath: string,
): Promise<string> {
  if (!pdfUrl && !storagePath) return '';

  if (
    pdfUrl.startsWith('data:') ||
    pdfUrl.startsWith('http://') ||
    pdfUrl.startsWith('https://') ||
    pdfUrl.startsWith('/api/')
  ) {
    return pdfUrl;
  }

  if (storagePath && inMemoryBlobUrls.has(storagePath)) {
    return inMemoryBlobUrls.get(storagePath)!;
  }

  const db = await getDB();
  if (db && storagePath && storagePath.startsWith('client:')) {
    try {
      const blob = await new Promise<Blob | null>((resolve) => {
        const tx = db.transaction(STORE_MEDIA, 'readonly');
        const store = tx.objectStore(STORE_MEDIA);
        const req = store.openCursor();
        req.onsuccess = () => {
          const cursor = req.result;
          if (cursor) {
            const val = cursor.value as StoredMediaRecord;
            if (val.targetType === 'pdf' && val.blob && val.storagePath === storagePath) {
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

export async function getStoredMediaRecord(
  storagePath: string,
): Promise<{ blob: Blob; mimeType: string; fileName: string; dataUrl?: string } | null> {
  if (!storagePath) return null;
  const db = await getDB();
  if (!db) return null;
  try {
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_MEDIA, 'readonly');
      const store = tx.objectStore(STORE_MEDIA);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          const val = cursor.value as StoredMediaRecord;
          if (val.storagePath === storagePath && val.blob) {
            resolve({
              blob: val.blob,
              mimeType: val.mimeType,
              fileName: val.fileName,
              dataUrl: val.dataUrl,
            });
            return;
          }
          cursor.continue();
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function listAllLocalContent(): Promise<CatalogueContent[]> {
  const results = new Map<string, CatalogueContent>();
  for (const [itemId, content] of inMemoryContent.entries()) {
    results.set(itemId, content);
  }
  const db = await getDB();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_CONTENT, 'readonly');
        const store = tx.objectStore(STORE_CONTENT);
        const req = store.openCursor();
        req.onsuccess = () => {
          const cursor = req.result;
          if (cursor) {
            const val = cursor.value as CatalogueContent;
            if (val && val.itemId) {
              results.set(val.itemId, val);
            }
            cursor.continue();
          } else {
            resolve();
          }
        };
        req.onerror = () => resolve();
      });
    } catch {
      // ignore
    }
  }
  return Array.from(results.values());
}

// ------------------------------------------------------------------
// Generic Local Record Store (Catalogue Covers & Edits, Characters,
// Archive, Newsroom, Polls, Challenges, SiteConfig)
// ------------------------------------------------------------------
async function readRecord<T>(key: string): Promise<T | null> {
  if (inMemoryRecords.has(key)) {
    return inMemoryRecords.get(key) as T;
  }

  const db = await getDB();
  if (db) {
    try {
      const val = await new Promise<T | null>((resolve) => {
        const tx = db.transaction(STORE_RECORDS, 'readonly');
        const store = tx.objectStore(STORE_RECORDS);
        const req = store.get(key);
        req.onsuccess = () => {
          const row = req.result as { key: string; value: T } | undefined;
          resolve(row ? row.value : null);
        };
        req.onerror = () => resolve(null);
      });
      if (val !== null) {
        inMemoryRecords.set(key, val);
        return val;
      }
    } catch {
      // Fallback to localStorage
    }
  }

  try {
    const raw = localStorage.getItem(`tmt_rec_${key}`);
    if (raw) {
      const parsed = JSON.parse(raw) as T;
      inMemoryRecords.set(key, parsed);
      return parsed;
    }
  } catch {
    // Ignore
  }

  return null;
}

async function writeRecord<T>(key: string, value: T): Promise<void> {
  inMemoryRecords.set(key, value);

  const db = await getDB();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_RECORDS, 'readwrite');
        const store = tx.objectStore(STORE_RECORDS);
        store.put({ key, value });
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch (err) {
      console.warn(`Failed persisting record "${key}" to IndexedDB:`, err);
    }
  }

  try {
    const serialized = JSON.stringify(value);
    if (serialized.length < 500_000) {
      localStorage.setItem(`tmt_rec_${key}`, serialized);
    }
  } catch {
    // IndexedDB holds the full record
  }
}

type CollectionKey =
  | 'catalogue'
  | 'characters'
  | 'archiveFiles'
  | 'announcements'
  | 'polls'
  | 'challenges';

export async function loadCollectionOverrides<T extends { id: string }>(
  col: CollectionKey,
): Promise<LocalCollectionState<T>> {
  const existing = await readRecord<LocalCollectionState<T>>(`col_${col}`);
  if (!existing || typeof existing !== 'object') {
    return emptyCollection<T>();
  }
  return {
    upserts: existing.upserts && typeof existing.upserts === 'object' ? existing.upserts : {},
    deletedIds: Array.isArray(existing.deletedIds) ? existing.deletedIds : [],
  };
}

export async function upsertLocalRecord<T extends { id: string }>(
  col: CollectionKey,
  item: T,
): Promise<void> {
  const state = await loadCollectionOverrides<T>(col);
  const cleanItem = { ...item } as Record<string, unknown>;
  // Remove non-serializable Firestore FieldValue sentinels
  if (cleanItem.createdAt && typeof cleanItem.createdAt === 'object' && !('seconds' in cleanItem.createdAt)) {
    cleanItem.createdAt = Date.now();
  }
  if (cleanItem.updatedAt && typeof cleanItem.updatedAt === 'object' && !('seconds' in cleanItem.updatedAt)) {
    cleanItem.updatedAt = Date.now();
  }
  state.upserts[item.id] = cleanItem as T;
  state.deletedIds = state.deletedIds.filter((id) => id !== item.id);
  await writeRecord(`col_${col}`, state);
}

export async function deleteLocalRecord(
  col: CollectionKey,
  id: string,
): Promise<void> {
  const state = await loadCollectionOverrides<{ id: string }>(col);
  delete state.upserts[id];
  if (!state.deletedIds.includes(id)) {
    state.deletedIds.push(id);
  }
  await writeRecord(`col_${col}`, state);
}

export async function saveSiteConfigLocal(config: SiteConfig): Promise<void> {
  const cleanConfig = {
    ...config,
    updatedAt: Date.now(),
  };
  await writeRecord<SiteConfig>('siteConfig', cleanConfig);
}

export async function loadSiteConfigLocal(): Promise<SiteConfig | null> {
  return await readRecord<SiteConfig>('siteConfig');
}

export async function loadAllLocalOverrides(): Promise<LocalUniverseOverrides> {
  const [
    catalogue,
    characters,
    archiveFiles,
    announcements,
    polls,
    challenges,
    siteConfig,
  ] = await Promise.all([
    loadCollectionOverrides<CatalogueItem>('catalogue'),
    loadCollectionOverrides<CharacterProfile>('characters'),
    loadCollectionOverrides<ArchiveFile>('archiveFiles'),
    loadCollectionOverrides<Announcement>('announcements'),
    loadCollectionOverrides<ReaderPoll>('polls'),
    loadCollectionOverrides<MysteryChallenge>('challenges'),
    loadSiteConfigLocal(),
  ]);

  return {
    catalogue,
    characters,
    archiveFiles,
    announcements,
    polls,
    challenges,
    siteConfig: siteConfig || undefined,
  };
}

export function applyCollectionOverrides<T extends { id: string }>(
  baseItems: T[],
  overrides: LocalCollectionState<T>,
): T[] {
  const deletedSet = new Set(overrides.deletedIds || []);
  const map = new Map<string, T>();
  for (const item of baseItems) {
    if (!deletedSet.has(item.id)) {
      map.set(item.id, item);
    }
  }
  for (const [id, item] of Object.entries(overrides.upserts || {})) {
    if (!deletedSet.has(id)) {
      map.set(id, item);
    }
  }
  return Array.from(map.values());
}

export async function clearCollectionOverrideRecord(
  col: CollectionKey,
  id: string,
): Promise<void> {
  const state = await loadCollectionOverrides<{ id: string }>(col);
  if (!(id in state.upserts) && !state.deletedIds.includes(id)) return;
  delete state.upserts[id];
  state.deletedIds = state.deletedIds.filter((d) => d !== id);
  await writeRecord(`col_${col}`, state);
}

export async function clearCatalogueContentLocal(itemId: string): Promise<void> {
  inMemoryContent.delete(itemId);
  try {
    localStorage.removeItem(`tmt_content_${itemId}`);
  } catch {
    // ignore
  }
  const db = await getDB();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_CONTENT, 'readwrite');
        tx.objectStore(STORE_CONTENT).delete(itemId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {
      // ignore
    }
  }
}
export interface LocalVaultFileEntry {
  id: string;
  storagePath: string;
  itemId: string;
  targetType: 'page' | 'cover' | 'pdf' | 'character' | 'archive';
  fileName: string;
  sizeBytes: number;
  createdAt: number;
}

export interface LocalVaultSummary {
  usedBytes: number;
  fileCount: number;
  breakdown: {
    pdfBytes: number;
    pageBytes: number;
    coverBytes: number;
  };
  files: LocalVaultFileEntry[];
}

export async function getLocalVaultUsage(): Promise<LocalVaultSummary> {
  const db = await getDB();
  let usedBytes = 0;
  let pdfBytes = 0;
  let pageBytes = 0;
  let coverBytes = 0;
  const files: LocalVaultFileEntry[] = [];

  if (db) {
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_MEDIA, 'readonly');
        const store = tx.objectStore(STORE_MEDIA);
        const req = store.openCursor();
        req.onsuccess = () => {
          const cursor = req.result;
          if (cursor) {
            const val = cursor.value as StoredMediaRecord;
            const sizeBytes = val.blob
              ? val.blob.size
              : val.dataUrl
                ? Math.round((val.dataUrl.length * 3) / 4)
                : 0;
            usedBytes += sizeBytes;
            if (val.targetType === 'pdf') pdfBytes += sizeBytes;
            else if (val.targetType === 'page') pageBytes += sizeBytes;
            else coverBytes += sizeBytes;
            files.push({
              id: val.id,
              storagePath: val.storagePath,
              itemId: val.itemId,
              targetType: val.targetType,
              fileName: val.fileName,
              sizeBytes,
              createdAt: val.createdAt || Date.now(),
            });
            cursor.continue();
          } else {
            resolve();
          }
        };
        req.onerror = () => resolve();
      });
    } catch {
      // Ignore read errors
    }
  }

  files.sort((a, b) => b.createdAt - a.createdAt);
  return {
    usedBytes,
    fileCount: files.length,
    breakdown: { pdfBytes, pageBytes, coverBytes },
    files,
  };
}

export async function deleteLocalMediaRecord(id: string): Promise<void> {
  const db = await getDB();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_MEDIA, 'readwrite');
      tx.objectStore(STORE_MEDIA).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
}
