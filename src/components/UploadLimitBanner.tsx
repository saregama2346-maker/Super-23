import React, { useEffect, useState } from 'react';
import { AlertTriangle, Clock, ExternalLink, HardDrive, RefreshCw } from 'lucide-react';
import {
  FIREBASE_STORAGE_CONSOLE_URL,
  FIRESTORE_UPGRADE_URL,
  MAX_VAULT_STORAGE_BYTES,
  formatCountdown,
  formatOpeningTime,
  formatStorageBytes,
  getNextPacificMidnight,
  type UploadLimitState,
} from '../utils/storageQuota';

interface UploadLimitBannerProps {
  limitState: UploadLimitState;
  onResetExpired: () => void;
  onOpenStorageTab?: () => void;
  onRecheck?: () => void;
  vaultUsedBytes?: number;
}

export const UploadLimitBanner: React.FC<UploadLimitBannerProps> = ({
  limitState,
  onResetExpired,
  onOpenStorageTab,
  onRecheck,
  vaultUsedBytes,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());

  const targetResetMs =
    limitState.kind === 'firestore_daily_quota'
      ? limitState.resetAtMs ?? getNextPacificMidnight().getTime()
      : null;

  useEffect(() => {
    if (!targetResetMs) return;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= targetResetMs) {
        onResetExpired();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [targetResetMs, onResetExpired]);

  const isStorageCap = limitState.kind === 'storage_1gb_limit';
  const remainingMs = targetResetMs ? Math.max(0, targetResetMs - nowMs) : 0;
  const openingLabels = targetResetMs ? formatOpeningTime(targetResetMs) : null;
  const effectiveUsed = Math.max(limitState.usedBytes ?? 0, vaultUsedBytes ?? 0);
  const effectiveMax = limitState.maxBytes ?? MAX_VAULT_STORAGE_BYTES;
  const usedPct = Math.min(100, Math.round((effectiveUsed / effectiveMax) * 1000) / 10);

  return (
    <section
      role="alert"
      aria-live="polite"
      className="border border-[#B91C1C] bg-[#991B1B]/18 p-6 space-y-5"
    >
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <div className="flex items-center gap-2 text-[#B91C1C]">
            <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span className="text-xs font-mono uppercase tracking-widest text-[#F4F1EA]">
              Uploading Limit Has Been Crossed
            </span>
          </div>
          <h2 className="font-editorial text-2xl sm:text-3xl text-[#F4F1EA]">
            {isStorageCap
              ? '1 GB Max Storage Limit Reached'
              : 'Daily Cloud Database Upload Limit Crossed'}
          </h2>
          <p className="text-xs sm:text-sm text-[#F4F1EA]/85 leading-relaxed">
            {limitState.message}
          </p>
        </div>

        {/* Exact Opening Time & Live Countdown Box */}
        <div className="border border-[#F4F1EA]/20 bg-[#0E0E10] px-5 py-4 min-w-[260px] shrink-0 space-y-2">
          <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-[#A8A29E]">
            <Clock className="w-3.5 h-3.5 text-[#B91C1C]" aria-hidden="true" />
            <span>
              {isStorageCap ? 'When Uploading Opens' : 'Uploading Opens Again In'}
            </span>
          </div>

          {isStorageCap ? (
            <div className="space-y-1">
              <p className="font-mono text-base font-semibold text-[#F4F1EA]">
                Opens Immediately After Freeing Space
              </p>
              <p className="text-[11px] font-mono text-[#A8A29E] tabular-nums">
                {formatStorageBytes(effectiveUsed)} / {formatStorageBytes(effectiveMax)} used ({usedPct}%)
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              <p className="font-mono text-2xl font-semibold text-[#F4F1EA] tabular-nums">
                {formatCountdown(remainingMs)}
              </p>
              {openingLabels && (
                <div className="text-[11px] font-mono text-[#A8A29E] space-y-0.5">
                  <p className="text-[#F4F1EA]">
                    Opens: {openingLabels.localLabel}
                  </p>
                  <p>Reset clock: {openingLabels.pacificLabel}</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {isStorageCap && (
        <div className="space-y-1.5">
          <div className="h-2 w-full bg-[#0E0E10] overflow-hidden">
            <div
              className="h-full bg-[#B91C1C] transition-all"
              style={{ width: `${usedPct}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono text-[#A8A29E] tabular-nums">
            <span>Used: {formatStorageBytes(effectiveUsed)}</span>
            <span>Max Limit: {formatStorageBytes(effectiveMax)}</span>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 pt-1">
        {onOpenStorageTab && (
          <button
            type="button"
            onClick={onOpenStorageTab}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer"
          >
            <HardDrive className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Open 1 GB Storage Vault</span>
          </button>
        )}

        {onRecheck && (
          <button
            type="button"
            onClick={onRecheck}
            className="inline-flex items-center gap-2 px-4 py-2.5 border border-[#F4F1EA]/25 hover:border-[#F4F1EA] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Check Again Now</span>
          </button>
        )}

        {!isStorageCap && (
          <a
            href={FIRESTORE_UPGRADE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2.5 border border-[#F4F1EA]/20 hover:border-[#B91C1C] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Upgrade Database</span>
          </a>
        )}

        <a
          href={FIREBASE_STORAGE_CONSOLE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-4 py-2.5 border border-[#F4F1EA]/20 hover:border-[#B91C1C] text-[#A8A29E] hover:text-[#F4F1EA] text-xs font-medium uppercase tracking-wider"
        >
          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Firebase Storage Console</span>
        </a>
      </div>
    </section>
  );
};
