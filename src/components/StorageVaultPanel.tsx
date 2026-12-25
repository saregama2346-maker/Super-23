import React, { useEffect, useState } from 'react';
import {
  Clock,
  Database,
  ExternalLink,
  FileText,
  HardDrive,
  Image as ImageIcon,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  FIREBASE_STORAGE_CONSOLE_URL,
  FIRESTORE_UPGRADE_URL,
  MAX_VAULT_STORAGE_BYTES,
  formatCountdown,
  formatOpeningTime,
  formatStorageBytes,
  getNextPacificMidnight,
  type ServerVaultStatus,
  type UploadLimitState,
} from '../utils/storageQuota';
import type { LocalVaultSummary } from '../utils/mediaStorage';
import { UploadLimitBanner } from './UploadLimitBanner';

interface StorageVaultPanelProps {
  serverVault: ServerVaultStatus | null;
  localVault: LocalVaultSummary | null;
  loadingVault: boolean;
  firebaseStorageActive: boolean | null;
  isCloudAdmin: boolean;
  uploadLimitState: UploadLimitState | null;
  onRefresh: () => void;
  onDeleteServerFile: (storagePath: string) => Promise<void>;
  onDeleteLocalFile: (id: string) => Promise<void>;
  onResetLimitExpired: () => void;
  onRecheckLimit: () => void;
  onGoToUpload: () => void;
}

type FileFilter = 'all' | 'pdf' | 'page' | 'cover';
type VaultSource = 'server' | 'local';

export const StorageVaultPanel: React.FC<StorageVaultPanelProps> = ({
  serverVault,
  localVault,
  loadingVault,
  firebaseStorageActive,
  isCloudAdmin,
  uploadLimitState,
  onRefresh,
  onDeleteServerFile,
  onDeleteLocalFile,
  onResetLimitExpired,
  onRecheckLimit,
  onGoToUpload,
}) => {
  const [source, setSource] = useState<VaultSource>(isCloudAdmin ? 'server' : 'local');
  const [filter, setFilter] = useState<FileFilter>('all');
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const activeServerUsed = serverVault?.usedBytes ?? 0;
  const activeLocalUsed = localVault?.usedBytes ?? 0;
  const shownUsed = source === 'server' ? activeServerUsed : activeLocalUsed;
  const shownMax = MAX_VAULT_STORAGE_BYTES;
  const shownRemaining = Math.max(0, shownMax - shownUsed);
  const shownPct = Math.min(100, Math.round((shownUsed / shownMax) * 1000) / 10);

  const pdfBytes =
    source === 'server'
      ? serverVault?.breakdown.pdfBytes ?? 0
      : localVault?.breakdown.pdfBytes ?? 0;
  const pageBytes =
    source === 'server'
      ? serverVault?.breakdown.pageBytes ?? 0
      : localVault?.breakdown.pageBytes ?? 0;
  const coverBytes =
    source === 'server'
      ? serverVault?.breakdown.coverBytes ?? 0
      : localVault?.breakdown.coverBytes ?? 0;

  const pdfPct = Math.min(100, (pdfBytes / shownMax) * 100);
  const pagePct = Math.min(100 - pdfPct, (pageBytes / shownMax) * 100);
  const coverPct = Math.min(100 - pdfPct - pagePct, (coverBytes / shownMax) * 100);

  const nextResetMs =
    uploadLimitState?.kind === 'firestore_daily_quota' && uploadLimitState.resetAtMs
      ? uploadLimitState.resetAtMs
      : getNextPacificMidnight().getTime();
  const nextResetLabels = formatOpeningTime(nextResetMs);
  const nextResetCountdown = formatCountdown(Math.max(0, nextResetMs - nowMs));

  const serverFiles = (serverVault?.files ?? []).filter((f) =>
    filter === 'all' ? true : f.targetType === filter,
  );
  const localFiles = (localVault?.files ?? []).filter((f) => {
    if (filter === 'all') return true;
    if (filter === 'cover') {
      return f.targetType === 'cover' || f.targetType === 'character' || f.targetType === 'archive';
    }
    return f.targetType === filter;
  });

  const handleDeleteServer = async (storagePath: string) => {
    setDeletingKey(storagePath);
    try {
      await onDeleteServerFile(storagePath);
    } finally {
      setDeletingKey(null);
    }
  };

  const handleDeleteLocal = async (id: string) => {
    setDeletingKey(id);
    try {
      await onDeleteLocalFile(id);
    } finally {
      setDeletingKey(null);
    }
  };

  return (
    <div className="space-y-8">
      {uploadLimitState && (
        <UploadLimitBanner
          limitState={uploadLimitState}
          vaultUsedBytes={activeServerUsed || activeLocalUsed}
          onResetExpired={onResetLimitExpired}
          onRecheck={onRecheckLimit}
        />
      )}

      {/* 1 GB Max Storage Hero Meter */}
      <div className="border border-[#F4F1EA]/12 bg-[#161619] p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#A8A29E]">
              <HardDrive className="w-4 h-4 text-[#B91C1C]" aria-hidden="true" />
              <span>Built-In Storage Vault · 1 GB Maximum Capacity</span>
            </div>
            <h2 className="font-editorial text-3xl text-[#F4F1EA] tabular-nums">
              {formatStorageBytes(shownUsed)}{' '}
              <span className="text-[#A8A29E] text-xl font-normal">
                / {formatStorageBytes(shownMax)}
              </span>
            </h2>
            <p className="text-xs text-[#A8A29E] tabular-nums">
              {formatStorageBytes(shownRemaining)} free ({shownPct}% used) ·{' '}
              {source === 'server'
                ? `${serverVault?.fileCount ?? 0} server files`
                : `${localVault?.fileCount ?? 0} browser files`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onGoToUpload}
              className="px-4 py-2 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer"
            >
              Upload Files
            </button>
            <button
              type="button"
              disabled={loadingVault}
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#F4F1EA]/20 hover:border-[#F4F1EA] text-xs text-[#F4F1EA] cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loadingVault ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Segmented Bar */}
        <div className="space-y-2.5">
          <div className="h-3 w-full bg-[#0E0E10] border border-[#F4F1EA]/10 flex overflow-hidden">
            {pdfPct > 0 && (
              <div
                className="h-full bg-[#B91C1C] transition-all"
                style={{ width: `${Math.max(pdfPct, 0.8)}%` }}
                title={`PDF Editions: ${formatStorageBytes(pdfBytes)}`}
              />
            )}
            {pagePct > 0 && (
              <div
                className="h-full bg-[#F4F1EA] transition-all"
                style={{ width: `${Math.max(pagePct, 0.8)}%` }}
                title={`Manga Pages: ${formatStorageBytes(pageBytes)}`}
              />
            )}
            {coverPct > 0 && (
              <div
                className="h-full bg-amber-500 transition-all"
                style={{ width: `${Math.max(coverPct, 0.8)}%` }}
                title={`Covers & Art: ${formatStorageBytes(coverBytes)}`}
              />
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
            <div className="border border-[#F4F1EA]/10 bg-[#0E0E10] px-3.5 py-2.5 flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-[#A8A29E]">
                <span className="w-2.5 h-2.5 bg-[#B91C1C] shrink-0" />
                PDF Editions
              </span>
              <span className="text-[#F4F1EA] tabular-nums">{formatStorageBytes(pdfBytes)}</span>
            </div>
            <div className="border border-[#F4F1EA]/10 bg-[#0E0E10] px-3.5 py-2.5 flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-[#A8A29E]">
                <span className="w-2.5 h-2.5 bg-[#F4F1EA] shrink-0" />
                Manga Pages
              </span>
              <span className="text-[#F4F1EA] tabular-nums">{formatStorageBytes(pageBytes)}</span>
            </div>
            <div className="border border-[#F4F1EA]/10 bg-[#0E0E10] px-3.5 py-2.5 flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-[#A8A29E]">
                <span className="w-2.5 h-2.5 bg-amber-500 shrink-0" />
                Covers &amp; Art
              </span>
              <span className="text-[#F4F1EA] tabular-nums">{formatStorageBytes(coverBytes)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Upload Availability / Reset Time & Storage Engines Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Card 1: Built-in 1 GB Server Vault */}
        <div className="border border-[#F4F1EA]/12 bg-[#161619] p-5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#F4F1EA]">
              <HardDrive className="w-4 h-4 text-[#B91C1C]" aria-hidden="true" />
              Built-In 1 GB Vault
            </span>
            <span
              className={`text-[11px] font-mono uppercase ${
                serverVault && !serverVault.limitCrossed
                  ? 'text-emerald-400'
                  : serverVault?.limitCrossed
                    ? 'text-[#B91C1C]'
                    : 'text-[#A8A29E]'
              }`}
            >
              {serverVault?.limitCrossed
                ? 'Limit Crossed'
                : serverVault
                  ? 'Ready'
                  : isCloudAdmin
                    ? 'Offline / Static Host'
                    : 'Sign In Needed'}
            </span>
          </div>
          <p className="text-xs text-[#A8A29E] leading-relaxed">
            Stores PDFs (up to 80 MB each) and images (up to 25 MB each) with a{' '}
            <strong className="text-[#F4F1EA]">1 GB max vault cap</strong> and automatic
            public/private locking. Used automatically if Firebase Storage isn&apos;t turned on or
            database daily writes hit their cap.
          </p>
          <p className="text-[11px] font-mono text-amber-300/90 leading-relaxed">
            Note: Server disk files persist while the server is running; enable Firebase Storage
            below for permanent multi-redeploy backups.
          </p>
        </div>

        {/* Card 2: Daily Database Upload Clock */}
        <div className="border border-[#F4F1EA]/12 bg-[#161619] p-5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#F4F1EA]">
              <Clock className="w-4 h-4 text-[#B91C1C]" aria-hidden="true" />
              Database Reset Clock
            </span>
            <span
              className={`text-[11px] font-mono uppercase ${
                uploadLimitState?.kind === 'firestore_daily_quota'
                  ? 'text-[#B91C1C]'
                  : 'text-emerald-400'
              }`}
            >
              {uploadLimitState?.kind === 'firestore_daily_quota' ? 'Limit Crossed' : 'Open'}
            </span>
          </div>
          <p className="font-mono text-xl font-semibold text-[#F4F1EA] tabular-nums">
            {nextResetCountdown}
          </p>
          <p className="text-xs text-[#A8A29E] leading-relaxed">
            Next daily Firestore write reset (40,000 units/day):{' '}
            <strong className="text-[#F4F1EA]">{nextResetLabels.localLabel}</strong> (
            {nextResetLabels.pacificLabel}).
          </p>
          <a
            href={FIRESTORE_UPGRADE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[#F4F1EA] hover:text-[#B91C1C]"
          >
            <ExternalLink className="w-3 h-3" aria-hidden="true" />
            <span>Open Database Plan</span>
          </a>
        </div>

        {/* Card 3: Firebase Storage Bucket */}
        <div className="border border-[#F4F1EA]/12 bg-[#161619] p-5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#F4F1EA]">
              <ShieldCheck className="w-4 h-4 text-[#B91C1C]" aria-hidden="true" />
              Firebase Cloud Bucket
            </span>
            <span
              className={`text-[11px] font-mono uppercase ${
                firebaseStorageActive === true
                  ? 'text-emerald-400'
                  : firebaseStorageActive === false
                    ? 'text-amber-300'
                    : 'text-[#A8A29E]'
              }`}
            >
              {firebaseStorageActive === true
                ? 'Active'
                : firebaseStorageActive === false
                  ? 'Not Enabled'
                  : 'Checking...'}
            </span>
          </div>
          <p className="text-xs text-[#A8A29E] leading-relaxed">
            {firebaseStorageActive
              ? 'Connected directly to your permanent Firebase Storage bucket. All new PDFs and pages upload permanently there first.'
              : 'Activate Firebase Storage once in the console and this site switches over automatically with zero code changes for permanent CDN storage.'}
          </p>
          <a
            href={FIREBASE_STORAGE_CONSOLE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[#F4F1EA] hover:text-[#B91C1C]"
          >
            <ExternalLink className="w-3 h-3" aria-hidden="true" />
            <span>Open Firebase Storage</span>
          </a>
        </div>
      </div>

      {/* Permanent Bundled App Editions */}
      <div className="border border-emerald-500/25 bg-[#121614] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs font-mono uppercase tracking-wider text-emerald-400">
            Permanent Bundled Editions · Zero Database Limits
          </p>
          <p className="text-xs text-[#A8A29E] leading-relaxed">
            <strong className="text-[#F4F1EA]">Volume 1 (45-page PDF &amp; official cover)</strong>{' '}
            is built directly into this published website so every reader sees it permanently with{' '}
            <strong className="text-[#F4F1EA]">0 daily write quota used</strong>. For new volumes
            until Firebase Storage is turned on, you can attach the PDF directly in chat to embed it
            permanently the same way.
          </p>
        </div>
        <span className="text-[11px] font-mono uppercase tracking-wider text-emerald-300 shrink-0">
          Vol. 01 Live
        </span>
      </div>

      {/* Vault File Browser */}
      <div className="border border-[#F4F1EA]/12 bg-[#161619] p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#F4F1EA]/10 pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSource('server')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border cursor-pointer ${
                source === 'server'
                  ? 'bg-[#B91C1C] border-[#B91C1C] text-[#F4F1EA]'
                  : 'bg-[#0E0E10] border-[#F4F1EA]/15 text-[#A8A29E] hover:text-[#F4F1EA]'
              }`}
            >
              <Database className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Built-In Server Vault ({serverVault?.fileCount ?? 0})</span>
            </button>
            <button
              type="button"
              onClick={() => setSource('local')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border cursor-pointer ${
                source === 'local'
                  ? 'bg-[#B91C1C] border-[#B91C1C] text-[#F4F1EA]'
                  : 'bg-[#0E0E10] border-[#F4F1EA]/15 text-[#A8A29E] hover:text-[#F4F1EA]'
              }`}
            >
              <HardDrive className="w-3.5 h-3.5" aria-hidden="true" />
              <span>This Browser ({localVault?.fileCount ?? 0})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'pdf', 'page', 'cover'] as FileFilter[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-3 py-1.5 text-[11px] font-mono uppercase border cursor-pointer ${
                  filter === key
                    ? 'border-[#F4F1EA] text-[#F4F1EA] bg-[#0E0E10]'
                    : 'border-[#F4F1EA]/12 text-[#A8A29E] hover:text-[#F4F1EA]'
                }`}
              >
                {key === 'all' ? 'All' : key === 'pdf' ? 'PDFs' : key === 'page' ? 'Pages' : 'Covers'}
              </button>
            ))}
          </div>
        </div>

        {source === 'server' ? (
          serverFiles.length === 0 ? (
            <p className="text-sm text-[#A8A29E] py-8 text-center">
              {isCloudAdmin
                ? 'No files stored in the Built-In 1 GB Server Vault yet.'
                : 'Sign in with your Google Creator account to view and manage Built-In 1 GB Server Vault files.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#F4F1EA]/10 text-[11px] font-mono uppercase text-[#A8A29E]">
                    <th className="py-2.5 pr-4">File</th>
                    <th className="py-2.5 px-3">Edition</th>
                    <th className="py-2.5 px-3">Access</th>
                    <th className="py-2.5 px-3 text-right">Size</th>
                    <th className="py-2.5 pl-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F4F1EA]/8">
                  {serverFiles.map((file) => (
                    <tr key={file.storagePath} className="hover:bg-[#1A1A1F]">
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-2 min-w-0">
                          {file.targetType === 'pdf' ? (
                            <FileText className="w-3.5 h-3.5 text-[#B91C1C] shrink-0" />
                          ) : (
                            <ImageIcon className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />
                          )}
                          <span className="text-[#F4F1EA] truncate max-w-[260px]">
                            {file.fileName}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-[#A8A29E]">{file.itemId}</td>
                      <td className="py-3 px-3 font-mono uppercase text-[11px]">
                        <span
                          className={
                            file.visibility === 'vault' ? 'text-amber-300' : 'text-emerald-400'
                          }
                        >
                          {file.visibility}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#F4F1EA]">
                        {formatStorageBytes(file.sizeBytes)}
                      </td>
                      <td className="py-3 pl-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {file.visibility !== 'vault' && (
                            <a
                              href={file.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2 py-1 border border-[#F4F1EA]/15 hover:border-[#F4F1EA] text-[11px] font-mono text-[#F4F1EA]"
                            >
                              Open
                            </a>
                          )}
                          <button
                            type="button"
                            disabled={deletingKey === file.storagePath}
                            onClick={() => void handleDeleteServer(file.storagePath)}
                            aria-label={`Delete ${file.fileName}`}
                            className="p-1.5 border border-[#F4F1EA]/15 hover:border-[#B91C1C] text-[#A8A29E] hover:text-[#B91C1C] cursor-pointer disabled:opacity-40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : localFiles.length === 0 ? (
          <p className="text-sm text-[#A8A29E] py-8 text-center">
            No offline media files stored in this browser yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#F4F1EA]/10 text-[11px] font-mono uppercase text-[#A8A29E]">
                  <th className="py-2.5 pr-4">File</th>
                  <th className="py-2.5 px-3">Edition</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3 text-right">Size</th>
                  <th className="py-2.5 pl-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F4F1EA]/8">
                {localFiles.map((file) => (
                  <tr key={file.id} className="hover:bg-[#1A1A1F]">
                    <td className="py-3 pr-4">
                      <div className="flex items-center gap-2 min-w-0">
                        {file.targetType === 'pdf' ? (
                          <FileText className="w-3.5 h-3.5 text-[#B91C1C] shrink-0" />
                        ) : (
                          <ImageIcon className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />
                        )}
                        <span className="text-[#F4F1EA] truncate max-w-[260px]">
                          {file.fileName}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono text-[#A8A29E]">{file.itemId}</td>
                    <td className="py-3 px-3 font-mono uppercase text-[11px] text-[#A8A29E]">
                      {file.targetType}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#F4F1EA]">
                      {formatStorageBytes(file.sizeBytes)}
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <button
                        type="button"
                        disabled={deletingKey === file.id}
                        onClick={() => void handleDeleteLocal(file.id)}
                        aria-label={`Delete ${file.fileName}`}
                        className="p-1.5 border border-[#F4F1EA]/15 hover:border-[#B91C1C] text-[#A8A29E] hover:text-[#B91C1C] cursor-pointer disabled:opacity-40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
