export const MAX_VAULT_STORAGE_BYTES = 1024 * 1024 * 1024; // 1 GB (1,073,741,824 bytes)
export const MAX_VAULT_UPLOAD_CHUNK_BYTES = 2 * 1024 * 1024; // 2 MB chunk slices

export const FIRESTORE_UPGRADE_URL =
  'https://console.firebase.google.com/project/mystic-axiom-8drm3/firestore/databases/ai-studio-c398cc37-0c9a-4dc6-949e-ffa37c4dc1c9/data?openUpgradeDialog=true';

export const FIREBASE_STORAGE_CONSOLE_URL =
  'https://console.firebase.google.com/project/mystic-axiom-8drm3/storage';

const LIMIT_STATE_STORAGE_KEY = 'tmt_upload_limit_state_v1';

export type UploadLimitKind = 'firestore_daily_quota' | 'storage_1gb_limit';

export interface UploadLimitState {
  kind: UploadLimitKind;
  crossedAtMs: number;
  resetAtMs: number | null; // UTC ms when uploading reopens (null for 1 GB cap until user frees space)
  message: string;
  usedBytes?: number;
  maxBytes?: number;
}

export interface ServerVaultFileEntry {
  url: string;
  storagePath: string;
  visibility: 'published' | 'covers' | 'vault';
  itemId: string;
  targetType: 'pdf' | 'page' | 'cover';
  fileName: string;
  sizeBytes: number;
  updatedAtMs: number;
}

export interface ServerVaultStatus {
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
  files: ServerVaultFileEntry[];
}

export class StorageLimitExceededError extends Error {
  usedBytes: number;
  maxBytes: number;

  constructor(message: string, usedBytes: number, maxBytes: number) {
    super(message);
    this.name = 'StorageLimitExceededError';
    this.usedBytes = usedBytes;
    this.maxBytes = maxBytes;
  }
}

export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 1 : 2)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

function getTimeZoneOffsetMs(utcMs: number, timeZone: string): number {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = dtf.formatToParts(new Date(utcMs));
  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = Number(part.value);
    }
  }
  const asUtc = Date.UTC(
    map.year,
    (map.month || 1) - 1,
    map.day || 1,
    map.hour || 0,
    map.minute || 0,
    map.second || 0,
  );
  return asUtc - utcMs;
}

/**
 * Returns the exact UTC Date corresponding to the next midnight (00:00:00)
 * in America/Los_Angeles (Pacific Time, DST-safe), when Firestore daily free
 * write quota resets.
 */
export function getNextPacificMidnight(from: Date = new Date()): Date {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(from);

  const map: Record<string, number> = {};
  for (const p of parts) {
    if (p.type !== 'literal') {
      map[p.type] = Number(p.value);
    }
  }

  const nextDayUtcGuess = Date.UTC(map.year, (map.month || 1) - 1, (map.day || 1) + 1, 0, 0, 0);
  const offset1 = getTimeZoneOffsetMs(nextDayUtcGuess, 'America/Los_Angeles');
  let exactUtcMs = nextDayUtcGuess - offset1;
  // Re-evaluate once in case DST shifted right on that boundary
  const offset2 = getTimeZoneOffsetMs(exactUtcMs, 'America/Los_Angeles');
  exactUtcMs = nextDayUtcGuess - offset2;

  return new Date(exactUtcMs);
}

export function formatOpeningTime(resetAtMs: number): {
  localLabel: string;
  pacificLabel: string;
} {
  const target = new Date(resetAtMs);
  const localLabel = new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(target);

  const pacificLabel = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(target);

  return { localLabel, pacificLabel };
}

export function formatCountdown(msRemaining: number): string {
  const safe = Math.max(0, Math.floor(msRemaining / 1000));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return `${String(hrs).padStart(2, '0')}h : ${String(mins).padStart(2, '0')}m : ${String(secs).padStart(2, '0')}s`;
}

export function getActiveUploadLimitState(): UploadLimitState | null {
  try {
    const raw = localStorage.getItem(LIMIT_STATE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UploadLimitState;
    if (!parsed || !parsed.kind) return null;
    if (
      parsed.kind === 'firestore_daily_quota' &&
      typeof parsed.resetAtMs === 'number' &&
      Date.now() >= parsed.resetAtMs
    ) {
      localStorage.removeItem(LIMIT_STATE_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function recordUploadLimitCrossed(
  kind: UploadLimitKind,
  message?: string,
  usedBytes?: number,
  maxBytes?: number,
): UploadLimitState {
  const resetAtMs =
    kind === 'firestore_daily_quota' ? getNextPacificMidnight().getTime() : null;

  const state: UploadLimitState = {
    kind,
    crossedAtMs: Date.now(),
    resetAtMs,
    message:
      message ||
      (kind === 'storage_1gb_limit'
        ? 'Your 1 GB max built-in storage vault limit has been crossed. Delete older files in Storage Vault to free up space for new uploads.'
        : 'Daily cloud database write limit (40,000 write units/day) has been crossed. Uploads reopen automatically when the daily reset completes.'),
    usedBytes,
    maxBytes: maxBytes ?? MAX_VAULT_STORAGE_BYTES,
  };

  try {
    localStorage.setItem(LIMIT_STATE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage write errors
  }
  return state;
}

export function clearUploadLimitState(kind?: UploadLimitKind): void {
  try {
    if (!kind) {
      localStorage.removeItem(LIMIT_STATE_STORAGE_KEY);
      return;
    }
    const existing = getActiveUploadLimitState();
    if (!existing || existing.kind === kind) {
      localStorage.removeItem(LIMIT_STATE_STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
}

export async function fetchServerVaultStatus(
  token: string,
): Promise<ServerVaultStatus | null> {
  if (!token) return null;
  try {
    const res = await fetch('/api/storage/status', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok || !ct.includes('application/json')) return null;
    return (await res.json()) as ServerVaultStatus;
  } catch {
    return null;
  }
}

export async function deleteServerVaultFile(
  token: string,
  storagePath: string,
): Promise<ServerVaultStatus | null> {
  if (!token || !storagePath) return null;
  const res = await fetch('/api/storage/file', {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ storagePath }),
  });
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (!res.ok || !ct.includes('application/json')) {
    return null;
  }
  return (await res.json()) as ServerVaultStatus;
}

export async function uploadFileToServerVault(
  file: File,
  itemId: string,
  targetType: 'page' | 'cover' | 'pdf',
  visibility: 'published' | 'covers' | 'vault',
  contentType: string,
  token: string,
  onProgress?: (pct: number) => void,
): Promise<{ url: string; storagePath: string } | null> {
  if (!token) return null;

  const parseJsonSafe = async (res: Response): Promise<Record<string, unknown> | null> => {
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('application/json')) return null;
    return (await res.json().catch(() => null)) as Record<string, unknown> | null;
  };

  // Direct single POST for smaller files (<= 3 MB)
  if (file.size <= 3 * 1024 * 1024) {
    onProgress?.(20);
    const res = await fetch('/api/upload', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': contentType,
        'x-target-item': itemId,
        'x-target-type': targetType,
        'x-visibility': visibility,
        'x-file-name': file.name,
        'x-content-type': contentType,
      },
      body: file,
    });
    const json = await parseJsonSafe(res);
    if (!json) return null; // Not running on Express backend (e.g., static host)
    if (res.status === 413 && json.code === 'STORAGE_LIMIT_EXCEEDED') {
      throw new StorageLimitExceededError(
        String(json.error || '1 GB storage vault limit crossed.'),
        Number(json.usedBytes) || MAX_VAULT_STORAGE_BYTES,
        Number(json.maxBytes) || MAX_VAULT_STORAGE_BYTES,
      );
    }
    if (!res.ok) {
      throw new Error(String(json.error || `Vault upload failed (${res.status}).`));
    }
    onProgress?.(100);
    return {
      url: String(json.url || ''),
      storagePath: String(json.storagePath || ''),
    };
  }

  // Chunked upload (2 MB slices) for larger PDFs and high-res pages
  const totalChunks = Math.ceil(file.size / MAX_VAULT_UPLOAD_CHUNK_BYTES);
  const uploadId = `vlt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  for (let i = 0; i < totalChunks; i++) {
    const start = i * MAX_VAULT_UPLOAD_CHUNK_BYTES;
    const end = Math.min(file.size, start + MAX_VAULT_UPLOAD_CHUNK_BYTES);
    const slice = file.slice(start, end);

    const res = await fetch('/api/upload-chunk', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/octet-stream',
        'x-upload-id': uploadId,
        'x-chunk-index': String(i),
        'x-total-chunks': String(totalChunks),
        'x-target-item': itemId,
        'x-target-type': targetType,
        'x-visibility': visibility,
        'x-file-name': file.name,
        'x-content-type': contentType,
      },
      body: slice,
    });

    const json = await parseJsonSafe(res);
    if (!json) return null; // Static hosting without Express backend
    if (res.status === 413 && json.code === 'STORAGE_LIMIT_EXCEEDED') {
      throw new StorageLimitExceededError(
        String(json.error || '1 GB storage vault limit crossed.'),
        Number(json.usedBytes) || MAX_VAULT_STORAGE_BYTES,
        Number(json.maxBytes) || MAX_VAULT_STORAGE_BYTES,
      );
    }
    if (!res.ok) {
      throw new Error(String(json.error || `Vault chunk upload failed (${res.status}).`));
    }

    onProgress?.(Math.min(99, Math.round(((i + 1) / totalChunks) * 100)));
    if (i === totalChunks - 1) {
      onProgress?.(100);
      return {
        url: String(json.url || ''),
        storagePath: String(json.storagePath || ''),
      };
    }
  }

  return null;
}
