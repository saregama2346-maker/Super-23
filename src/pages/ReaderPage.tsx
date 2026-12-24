import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileText,
  Lock,
  Maximize2,
  Minimize2,
  RefreshCw,
  Star,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { db } from '../firebase';
import { ArtworkImage } from '../components/ArtworkImage';
import { BookOpenTransition } from '../components/BookOpenTransition';
import { MemoryLoadingScreen } from '../components/MemoryLoadingScreen';
import { useUniverse } from '../context/UniverseContext';
import { LOCKED_MEMORY_MESSAGE } from '../data/canonicalCatalogue';
import type {
  CatalogueContent,
  EditionMetricSummary,
  EditionRating,
} from '../types';

const PdfMangaViewer = lazy(() =>
  import('../components/PdfMangaViewer').then((m) => ({
    default: m.PdfMangaViewer,
  })),
);

interface ReaderPageProps {
  itemId: string;
  onNavigate: (path: string) => void;
}

export const ReaderPage: React.FC<ReaderPageProps> = ({
  itemId,
  onNavigate,
}) => {
  const { catalogue, isCreator, user, signInWithGoogle, fetchItemContent } = useUniverse();

  const item =
    catalogue.find((c) => c.id === itemId) ||
    catalogue.find((c) => c.id === 'vol-01') ||
    catalogue[0];

  const itemRef = useRef(item);
  itemRef.current = item;

  const [loadingContent, setLoadingContent] = useState(true);
  const [loadingProgress, setLoadingProgress] = useState<number | undefined>(undefined);
  const [showBookOpening, setShowBookOpening] = useState(true);
  const [lockedMessage, setLockedMessage] = useState<string | null>(null);
  const [pdfLoadError, setPdfLoadError] = useState<string | null>(null);
  const [content, setContent] = useState<CatalogueContent | null>(null);
  const [contentReloadNonce, setContentReloadNonce] = useState(0);

  useEffect(() => {
    setShowBookOpening(true);
  }, [itemId]);

  const handleFinishBookOpening = useCallback(() => {
    setShowBookOpening(false);
  }, []);

  const [pageIndex, setPageIndex] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [viewMode, setViewMode] = useState<'rtl-single' | 'vertical' | 'pdf'>(
    'rtl-single',
  );
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [metricsSummary, setMetricsSummary] = useState<EditionMetricSummary>({
    views: 0,
    uniqueViewers: 0,
    lastViewedAt: '',
    ratingCount: 0,
    averageRating: 0,
  });
  const [recentRatings, setRecentRatings] = useState<EditionRating[]>([]);
  const [selectedStars, setSelectedStars] = useState(5);
  const [hoverStars, setHoverStars] = useState(0);
  const [reviewerName, setReviewerName] = useState('');
  const [ratingComment, setRatingComment] = useState('');
  const [submittingRating, setSubmittingRating] = useState(false);
  const [ratingStatus, setRatingStatus] = useState<string | null>(null);

  const readerContainerRef = useRef<HTMLDivElement>(null);
  const touchStartX = useRef<number | null>(null);

  const getDeviceReaderId = useCallback(() => {
    try {
      const existing = localStorage.getItem('tmt_reader_device_id');
      if (existing) return existing;
      const created = `rdr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      localStorage.setItem('tmt_reader_device_id', created);
      return created;
    } catch {
      return `rdr-${Date.now()}`;
    }
  }, []);

  useEffect(() => {
    if (user?.displayName && !reviewerName) {
      setReviewerName(user.displayName);
    }
  }, [reviewerName, user]);

  const loadItemMetrics = useCallback(async (targetId: string) => {
    let publicViews = 0;
    let publicUnique = 0;
    let publicLastViewed = '';
    let serverRatings: EditionRating[] = [];

    try {
      const res = await fetch(`/api/metrics/public/${encodeURIComponent(targetId)}`);
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && ct.includes('application/json')) {
        const data = (await res.json()) as EditionMetricSummary & {
          recentRatings?: Array<{
            id: string;
            itemId: string;
            reviewerName: string;
            rating: number;
            comment: string;
            createdAt: string;
          }>;
        };
        publicViews = data.views || 0;
        publicUnique = data.uniqueViewers || 0;
        publicLastViewed = data.lastViewedAt || '';
        serverRatings = (data.recentRatings || []).map((r) => ({
          id: r.id,
          itemId: r.itemId,
          authorName: r.reviewerName,
          rating: r.rating,
          comment: r.comment,
          source: 'public',
          createdAt: r.createdAt,
        }));
      }
    } catch {
      // Non-fatal metrics read failure
    }

    let firestoreRatings: EditionRating[] = [];
    try {
      const snap = await getDocs(
        query(
          collection(db, 'editionRatings'),
          where('itemId', '==', targetId),
          where('isPublished', '==', true),
          limit(50),
        ),
      );
      firestoreRatings = snap.docs.map((d) => ({
        ...(d.data() as EditionRating),
        source: 'firestore',
      }));
    } catch {
      // Ignore if offline or restricted
    }

    const merged = [...firestoreRatings];
    const seenIds = new Set(
      firestoreRatings.map((r) => `${r.authorName.toLowerCase()}::${r.rating}::${r.comment}`),
    );
    for (const sr of serverRatings) {
      const sig = `${sr.authorName.toLowerCase()}::${sr.rating}::${sr.comment}`;
      if (!seenIds.has(sig)) {
        merged.push(sr);
        seenIds.add(sig);
      }
    }

    const ratingCount = merged.length;
    const ratingSum = merged.reduce((sum, r) => sum + (Number(r.rating) || 0), 0);
    const averageRating =
      ratingCount > 0 ? Math.round((ratingSum / ratingCount) * 10) / 10 : 0;

    setRecentRatings(merged);
    setMetricsSummary({
      views: publicViews,
      uniqueViewers: publicUnique,
      lastViewedAt: publicLastViewed,
      ratingCount,
      averageRating,
    });
  }, []);

  const targetItemId = item?.id || '';
  const targetStatus = item?.status || '';
  const targetIsPublished = Boolean(item?.isPublished);
  const targetHasPdf = Boolean(item?.hasPdf);
  const targetPageCount = item?.pageCount || 0;
  const userUid = user?.uid || '';

  useEffect(() => {
    let active = true;
    async function load() {
      const activeItem = itemRef.current;
      if (!activeItem || !targetItemId) {
        setLoadingContent(false);
        return;
      }
      setLoadingContent(true);
      setLoadingProgress(undefined);
      setLockedMessage(null);
      setPdfLoadError(null);
      setPageIndex(0);

      try {
        const res = await fetchItemContent(activeItem, (pct) => {
          if (active) setLoadingProgress(pct);
        });
        if (!active) return;
        if (res.locked) {
          setLockedMessage(res.message || LOCKED_MEMORY_MESSAGE);
          setContent(null);
        } else {
          setPdfLoadError(res.pdfLoadError || null);
          let loadedContent = res.content || null;
          if (loadedContent && isCreator && user) {
            const vaultPaths = [
              ...loadedContent.pages.map((p) => p.url),
              ...(loadedContent.pdfUrl ? [loadedContent.pdfUrl] : []),
            ].filter((u) => u.startsWith('/api/media/vault/'));
            if (vaultPaths.length > 0) {
              try {
                const token = await user.getIdToken();
                if (token) {
                  const signRes = await fetch('/api/vault-sign', {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      Authorization: `Bearer ${token}`,
                    },
                    body: JSON.stringify({ paths: vaultPaths }),
                  });
                  const signCt = (signRes.headers.get('content-type') || '').toLowerCase();
                  if (signRes.ok && signCt.includes('application/json')) {
                    const signData = (await signRes.json()) as {
                      signed?: Record<string, string>;
                    };
                    const signed = signData.signed || {};
                    loadedContent = {
                      ...loadedContent,
                      pages: loadedContent.pages.map((p) => ({
                        ...p,
                        url: signed[p.url] || p.url,
                      })),
                      pdfUrl: signed[loadedContent.pdfUrl] || loadedContent.pdfUrl,
                    };
                  }
                }
              } catch {
                // Keep original paths if signing call fails
              }
            }
          }
          if (!active) return;
          setContent(loadedContent);
          const hasOnlySamplePages =
            !loadedContent ||
            loadedContent.pages.length === 0 ||
            loadedContent.pages.every((p) => p.id.startsWith('sample-'));
          if (loadedContent && loadedContent.pdfUrl && hasOnlySamplePages) {
            setViewMode('pdf');
          } else {
            setViewMode('rtl-single');
          }

          // Track public watch/view once per session per edition (silent if no Express server)
          if (!isCreator) {
            try {
              const seenKey = `tmt_viewed_${activeItem.id}`;
              if (!sessionStorage.getItem(seenKey)) {
                sessionStorage.setItem(seenKey, '1');
                await fetch('/api/metrics/view', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    itemId: activeItem.id,
                    viewerKey: getDeviceReaderId(),
                  }),
                });
              }
            } catch {
              // Ignore telemetry failure
            }
          }
          void loadItemMetrics(activeItem.id);
        }
      } catch (err) {
        if (!active) return;
        setLockedMessage(
          err instanceof Error ? err.message : LOCKED_MEMORY_MESSAGE,
        );
      } finally {
        if (active) setLoadingContent(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
    // Depend on primitive identity/state fields rather than mutable `item` reference from onSnapshot
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    targetItemId,
    targetStatus,
    targetIsPublished,
    targetHasPdf,
    targetPageCount,
    isCreator,
    userUid,
    contentReloadNonce,
    fetchItemContent,
    getDeviceReaderId,
    loadItemMetrics,
  ]);

  const handleSubmitRating = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item) return;
    setRatingStatus(null);
    setSubmittingRating(true);

    const cleanName =
      reviewerName.trim().slice(0, 60) ||
      user?.displayName ||
      'Reader';
    const cleanComment = ratingComment.trim().slice(0, 400);
    const voterKey = user?.uid || getDeviceReaderId();

    try {
      let savedToFirestore = false;
      let savedToServer = false;

      if (user && user.emailVerified && !user.uid.startsWith('creator-daksh')) {
        try {
          const ratingDocId = `${item.id}_${user.uid}`.replace(/[^a-zA-Z0-9_-]/g, '_');
          await setDoc(doc(db, 'editionRatings', ratingDocId), {
            id: ratingDocId,
            itemId: item.id,
            userId: user.uid,
            authorName: cleanName.slice(0, 80),
            rating: selectedStars,
            comment: cleanComment,
            isPublished: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          savedToFirestore = true;
        } catch {
          // Fall back to Express endpoint if available
        }
      }

      try {
        const res = await fetch('/api/metrics/rate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            itemId: item.id,
            rating: selectedStars,
            reviewerName: cleanName,
            comment: cleanComment,
            voterKey,
          }),
        });
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (res.ok && ct.includes('application/json')) {
          savedToServer = true;
        }
      } catch {
        // Express backend optional on static Vercel deploys
      }

      if (!savedToFirestore && !savedToServer) {
        throw new Error(
          'Sign in with Google to submit a verified rating across devices.',
        );
      }

      setRatingComment('');
      setRatingStatus('Thank you — your rating has been recorded.');
      await loadItemMetrics(item.id);
    } catch (err) {
      setRatingStatus(
        err instanceof Error ? err.message : 'Unable to submit rating right now.',
      );
    } finally {
      setSubmittingRating(false);
    }
  };

  const pages = content?.pages || [];
  const totalPages = pages.length;

  const goToNextPage = useCallback(() => {
    setPageIndex((prev) => (prev + 1 < totalPages ? prev + 1 : prev));
  }, [totalPages]);

  const goToPrevPage = useCallback(() => {
    setPageIndex((prev) => (prev - 1 >= 0 ? prev - 1 : prev));
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const el = readerContainerRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };

    const nativeFsEl = document.fullscreenElement || doc.webkitFullscreenElement;
    if (!nativeFsEl && el && !isFullscreen) {
      if (typeof el.requestFullscreen === 'function') {
        try {
          await el.requestFullscreen();
          return;
        } catch {
          // Fall back to viewport-fill mode on iOS Safari / strict iframes
        }
      } else if (typeof el.webkitRequestFullscreen === 'function') {
        try {
          await el.webkitRequestFullscreen();
          return;
        } catch {
          // Fall back to viewport-fill mode
        }
      }
      setIsFullscreen(true);
      return;
    }

    if (nativeFsEl) {
      try {
        if (typeof document.exitFullscreen === 'function') {
          await document.exitFullscreen();
        } else if (typeof doc.webkitExitFullscreen === 'function') {
          await doc.webkitExitFullscreen();
        }
      } catch {
        // Ignore exit error
      }
    }
    setIsFullscreen(false);
  }, [isFullscreen]);

  useEffect(() => {
    const onFsChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(document.fullscreenElement || doc.webkitFullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);

  // Right-to-Left keyboard navigation: ArrowLeft advances forward, ArrowRight returns
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToNextPage();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToPrevPage();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setZoom((z) => Math.min(200, z + 25));
      } else if (e.key === '-') {
        e.preventDefault();
        setZoom((z) => Math.max(50, z - 25));
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        void toggleFullscreen();
      } else if (e.key === 'Escape' && isFullscreen && !document.fullscreenElement) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goToNextPage, goToPrevPage, isFullscreen, toggleFullscreen]);

  if (!item) {
    return (
      <div className="max-w-[900px] mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="font-editorial text-3xl text-[#F4F1EA]">
          Catalogue item not found
        </h1>
        <button
          type="button"
          onClick={() => onNavigate('/library')}
          className="px-5 py-2.5 bg-[#B91C1C] text-[#F4F1EA] text-sm cursor-pointer"
        >
          Return to Manga Library
        </button>
      </div>
    );
  }

  return (
    <div
      ref={readerContainerRef}
      className={`${
        isFullscreen && !document.fullscreenElement
          ? 'fixed inset-0 z-[70] overflow-y-auto'
          : 'min-h-[calc(100vh-4rem)]'
      } bg-[#0A0A0C] text-[#F4F1EA] flex flex-col`}
    >
      {/* Reader Control Bar */}
      <div className="border-b border-[#F4F1EA]/10 bg-[#121215] px-4 sm:px-6 py-3">
        <div className="max-w-[1320px] mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigate('/library')}
              className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-[#A8A29E] hover:text-[#F4F1EA] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Library</span>
            </button>
            <div className="h-4 w-px bg-[#F4F1EA]/15" />
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <p className="text-xs font-mono text-[#A8A29E] tabular-nums">
                  {item.arcTitle}
                  {item.authorName ? ` · By ${item.authorName}` : ''}
                  {' · '}
                  {item.status}
                  {item.isSample ? ' · Sample' : ''}
                  {' · '}
                  {metricsSummary.views} {metricsSummary.views === 1 ? 'watch' : 'watches'}
                  {metricsSummary.ratingCount > 0
                    ? ` · ${metricsSummary.averageRating.toFixed(1)}/5 (${metricsSummary.ratingCount})`
                    : ''}
                </p>
                <h1 className="font-editorial text-lg sm:text-xl font-semibold text-[#F4F1EA]">
                  {item.category === 'volume'
                    ? `Vol. ${String(item.number).padStart(2, '0')} — ${item.title}`
                    : item.title}
                </h1>
              </div>
              <select
                aria-label="Select edition to read"
                value={item.id}
                onChange={(e) => onNavigate(`/reader?id=${e.target.value}`)}
                className="px-2.5 py-1.5 bg-[#0E0E10] border border-[#F4F1EA]/15 text-xs text-[#F4F1EA] max-w-[240px]"
              >
                {catalogue
                  .filter(
                    (c) =>
                      isCreator ||
                      (c.isPublished && c.status === 'AVAILABLE') ||
                      c.id === item.id,
                  )
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.category === 'volume'
                        ? `Vol. ${String(c.number).padStart(2, '0')} — ${c.title}`
                        : c.title}
                      {c.hasPdf ? ' [PDF]' : c.pageCount > 0 ? ` [${c.pageCount}p]` : ''}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {!lockedMessage && content && (
            <div className="flex flex-wrap items-center gap-2">
              {totalPages > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => setViewMode('rtl-single')}
                    className={`px-3 py-1.5 text-xs font-medium border cursor-pointer ${
                      viewMode === 'rtl-single'
                        ? 'bg-[#B91C1C] border-[#B91C1C] text-[#F4F1EA]'
                        : 'border-[#F4F1EA]/15 text-[#A8A29E] hover:text-[#F4F1EA]'
                    }`}
                  >
                    RTL Single
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('vertical')}
                    className={`px-3 py-1.5 text-xs font-medium border cursor-pointer ${
                      viewMode === 'vertical'
                        ? 'bg-[#B91C1C] border-[#B91C1C] text-[#F4F1EA]'
                        : 'border-[#F4F1EA]/15 text-[#A8A29E] hover:text-[#F4F1EA]'
                    }`}
                  >
                    Vertical Strip
                  </button>
                </>
              )}

              {content.pdfUrl && (
                <button
                  type="button"
                  onClick={() => setViewMode('pdf')}
                  className={`px-3 py-1.5 text-xs font-medium border inline-flex items-center gap-1.5 cursor-pointer ${
                    viewMode === 'pdf'
                      ? 'bg-[#B91C1C] border-[#B91C1C] text-[#F4F1EA]'
                      : 'border-[#F4F1EA]/15 text-[#A8A29E] hover:text-[#F4F1EA]'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>PDF Edition</span>
                </button>
              )}

              <div className="flex items-center border border-[#F4F1EA]/15 bg-[#0E0E10]">
                <button
                  type="button"
                  aria-label="Zoom out"
                  onClick={() => setZoom((z) => Math.max(50, z - 25))}
                  className="p-2 text-[#A8A29E] hover:text-[#F4F1EA] cursor-pointer"
                >
                  <ZoomOut className="w-4 h-4" aria-hidden="true" />
                </button>
                <span className="px-2 text-xs font-mono tabular-nums text-[#F4F1EA]">
                  {zoom}%
                </span>
                <button
                  type="button"
                  aria-label="Zoom in"
                  onClick={() => setZoom((z) => Math.min(200, z + 25))}
                  className="p-2 text-[#A8A29E] hover:text-[#F4F1EA] cursor-pointer"
                >
                  <ZoomIn className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <button
                type="button"
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                onClick={() => void toggleFullscreen()}
                className="p-2 border border-[#F4F1EA]/15 text-[#A8A29E] hover:text-[#F4F1EA] cursor-pointer"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Maximize2 className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Private Creator Preview Banner */}
      {isCreator && item.status !== 'AVAILABLE' && (
        <div className="bg-[#991B1B]/25 border-b border-[#B91C1C]/40 px-4 py-2 text-center text-xs font-mono text-[#F4F1EA]">
          CREATOR PRIVATE PREVIEW — This item has status &ldquo;{item.status}&rdquo;
          and remains restricted from public visitors.
        </div>
      )}

      {/* 3D Hardcover Book Opening Transition */}
      {showBookOpening && (
        <BookOpenTransition
          key={item.id}
          title={item.title}
          code={
            item.category === 'volume'
              ? `VOL. ${String(item.number).padStart(2, '0')}`
              : item.category.toUpperCase()
          }
          coverUrl={item.coverUrl}
          onComplete={handleFinishBookOpening}
        />
      )}

      {/* Main Reader Viewport */}
      <div className="flex-1 flex flex-col items-center justify-center p-4 sm:p-6">
        {loadingContent ? (
          <MemoryLoadingScreen
            title="NEW MEMORY LOADING"
            subtitle={`Opening ${item.title}`}
            progress={loadingProgress}
            className="w-full max-w-2xl min-h-[420px]"
          />
        ) : lockedMessage ? (
          <div className="max-w-2xl w-full border border-[#F4F1EA]/15 bg-[#161619] p-6 sm:p-10 grid grid-cols-1 sm:grid-cols-12 gap-6 items-center">
            <div className="sm:col-span-4 max-w-[200px] mx-auto w-full">
              <ArtworkImage
                src={item.coverUrl}
                alt={item.title}
                title={item.title}
                code={
                  item.category === 'volume'
                    ? `VOL. ${String(item.number).padStart(2, '0')}`
                    : item.category.toUpperCase()
                }
                locked
                aspectClassName="aspect-[3/4]"
              />
            </div>
            <div className="sm:col-span-8 text-center sm:text-left space-y-4">
              <div className="inline-flex items-center gap-2 text-xs font-mono tracking-widest uppercase text-[#B91C1C]">
                <Lock className="w-3.5 h-3.5 text-[#B91C1C]" aria-hidden="true" />
                <span>Restricted Record · {item.status}</span>
              </div>
              <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#F4F1EA]">
                {LOCKED_MEMORY_MESSAGE}
              </h2>
              <p className="text-sm text-[#A8A29E] leading-relaxed">
                {item.description}
              </p>
              <div className="pt-2 flex flex-wrap items-center justify-center sm:justify-start gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('/library')}
                  className="px-5 py-2.5 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer"
                >
                  Return to Catalogue
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/newsroom')}
                  className="px-5 py-2.5 border border-[#F4F1EA]/20 hover:border-[#F4F1EA]/50 text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer"
                >
                  Check Release News
                </button>
              </div>
            </div>
          </div>
        ) : content ? (
          <div className="w-full max-w-[1100px] space-y-6">
            {pdfLoadError && (
              <div className="border border-[#B91C1C]/50 bg-[#161619] px-5 py-4 text-xs text-[#F4F1EA] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span className="text-[#A8A29E] leading-relaxed">{pdfLoadError}</span>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setContentReloadNonce((n) => n + 1)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-[11px] font-medium uppercase tracking-wider cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" aria-hidden="true" />
                    <span>Retry Loading PDF</span>
                  </button>
                  {isCreator && (
                    <button
                      type="button"
                      onClick={() => onNavigate('/creator/dashboard?tab=upload')}
                      className="px-3 py-1.5 border border-[#F4F1EA]/25 hover:border-[#F4F1EA]/60 text-[#F4F1EA] text-[11px] font-medium uppercase tracking-wider cursor-pointer"
                    >
                      Upload PDF in Studio
                    </button>
                  )}
                </div>
              </div>
            )}

            {content.sampleNotice && (
              <div className="border border-[#F4F1EA]/15 bg-[#161619] px-5 py-3 text-xs text-[#A8A29E] text-center">
                {content.sampleNotice}
              </div>
            )}

            {viewMode === 'pdf' && content.pdfUrl ? (
              <Suspense
                fallback={
                  <MemoryLoadingScreen
                    title="NEW MEMORY LOADING"
                    subtitle={`Preparing PDF edition — ${item.title}`}
                    className="w-full min-h-[380px]"
                  />
                }
              >
                <PdfMangaViewer
                  pdfUrl={content.pdfUrl}
                  title={item.title}
                  zoom={zoom}
                  isFullscreen={isFullscreen}
                  onToggleFullscreen={() => void toggleFullscreen()}
                  onSwitchToPages={
                    totalPages > 0 ? () => setViewMode('rtl-single') : undefined
                  }
                  onOpenCreatorUpload={() =>
                    onNavigate('/creator/dashboard?tab=upload')
                  }
                  isCreator={isCreator}
                />
              </Suspense>
            ) : totalPages === 0 ? (
              <div className="max-w-xl mx-auto border border-[#F4F1EA]/15 bg-[#161619] p-8 sm:p-10 text-center space-y-5">
                <div className="w-36 mx-auto">
                  <ArtworkImage
                    src={item.coverUrl}
                    alt={item.title}
                    title={item.title}
                    code={
                      item.category === 'volume'
                        ? `VOL. ${String(item.number).padStart(2, '0')}`
                        : item.category.toUpperCase()
                    }
                    aspectClassName="aspect-[3/4]"
                  />
                </div>
                <div className="space-y-2">
                  <p className="font-editorial text-2xl text-[#F4F1EA]">
                    No manga pages uploaded yet
                  </p>
                  <p className="text-sm text-[#A8A29E]">
                    This edition is marked {item.status}, and pages or a PDF edition
                    can be uploaded from the Creator Studio.
                  </p>
                </div>
                {isCreator && (
                  <button
                    type="button"
                    onClick={() => onNavigate('/creator/dashboard?tab=upload')}
                    className="px-5 py-2.5 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer"
                  >
                    Upload Pages or PDF
                  </button>
                )}
              </div>
            ) : viewMode === 'vertical' ? (
              <div className="flex flex-col items-center space-y-6">
                {pages.map((page) => (
                  <div
                    key={page.id}
                    style={{ width: `${Math.min(100, zoom)}%` }}
                    className="max-w-full border border-[#F4F1EA]/10 bg-[#161619]"
                  >
                    <img
                      src={page.url}
                      alt={`${item.title} page ${page.index + 1}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-auto block"
                    />
                  </div>
                ))}
              </div>
            ) : (
              /* Right-to-Left Single Page Reader */
              <div className="space-y-4">
                <div
                  onTouchStart={(e) => {
                    touchStartX.current = e.touches[0].clientX;
                  }}
                  onTouchEnd={(e) => {
                    if (touchStartX.current === null) return;
                    const deltaX = e.changedTouches[0].clientX - touchStartX.current;
                    touchStartX.current = null;
                    // In RTL manga: swipe left-to-right (positive delta) advances to next page
                    if (deltaX > 45) {
                      goToNextPage();
                    } else if (deltaX < -45) {
                      goToPrevPage();
                    }
                  }}
                  className="relative flex justify-center select-none"
                >
                  <div
                    style={{ width: `${zoom}%`, maxWidth: '880px' }}
                    className="relative border border-[#F4F1EA]/15 bg-[#161619]"
                  >
                    <img
                      src={pages[pageIndex]?.url}
                      alt={`${item.title} page ${pageIndex + 1}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-auto block"
                    />

                    {/* Invisible RTL click zones: Left half = Next Page, Right half = Prev Page */}
                    <button
                      type="button"
                      aria-label="Next page (Right-to-Left)"
                      onClick={goToNextPage}
                      disabled={pageIndex + 1 >= totalPages}
                      className="absolute inset-y-0 left-0 w-1/2 cursor-w-resize disabled:cursor-default focus:outline-none"
                    />
                    <button
                      type="button"
                      aria-label="Previous page (Right-to-Left)"
                      onClick={goToPrevPage}
                      disabled={pageIndex <= 0}
                      className="absolute inset-y-0 right-0 w-1/2 cursor-e-resize disabled:cursor-default focus:outline-none"
                    />
                  </div>
                </div>

                {/* RTL Navigation Footer */}
                <div className="border border-[#F4F1EA]/12 bg-[#121215] px-4 py-3 flex flex-wrap items-center justify-between gap-4">
                  <button
                    type="button"
                    onClick={goToNextPage}
                    disabled={pageIndex + 1 >= totalPages}
                    className="inline-flex items-center gap-2 px-4 py-2 border border-[#F4F1EA]/15 text-xs font-medium disabled:opacity-35 hover:border-[#B91C1C] cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                    <span>Next Page (RTL)</span>
                  </button>

                  <div className="text-center space-y-0.5">
                    <p className="text-xs font-mono tabular-nums text-[#F4F1EA]">
                      Page {String(pageIndex + 1).padStart(2, '0')} /{' '}
                      {String(totalPages).padStart(2, '0')}
                    </p>
                    <p className="text-[11px] font-mono text-[#A8A29E]">
                      Right-to-Left · Left Arrow = Next · Right Arrow = Previous
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={goToPrevPage}
                    disabled={pageIndex <= 0}
                    className="inline-flex items-center gap-2 px-4 py-2 border border-[#F4F1EA]/15 text-xs font-medium disabled:opacity-35 hover:border-[#B91C1C] cursor-pointer disabled:cursor-not-allowed"
                  >
                    <span>Previous Page</span>
                    <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>

                {/* Page Selector Strip */}
                {totalPages > 1 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto py-2">
                    {pages.map((p, idx) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setPageIndex(idx)}
                        className={`px-3 py-1.5 text-xs font-mono tabular-nums border shrink-0 cursor-pointer ${
                          idx === pageIndex
                            ? 'bg-[#B91C1C] border-[#B91C1C] text-[#F4F1EA]'
                            : 'bg-[#161619] border-[#F4F1EA]/12 text-[#A8A29E] hover:text-[#F4F1EA]'
                        }`}
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Reader Rating & Watch Summary Section */}
            <section className="border-t border-[#F4F1EA]/10 pt-8 mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
              <form
                onSubmit={(e) => void handleSubmitRating(e)}
                className="lg:col-span-6 border border-[#F4F1EA]/12 bg-[#161619] p-6 space-y-4"
              >
                <div className="flex items-center justify-between gap-4 border-b border-[#F4F1EA]/10 pb-3">
                  <div>
                    <p className="text-xs font-mono uppercase tracking-wider text-[#B91C1C]">
                      Reader Reception
                    </p>
                    <h2 className="font-editorial text-2xl text-[#F4F1EA]">
                      Rate this Edition
                    </h2>
                  </div>
                  <div className="text-right text-xs font-mono tabular-nums text-[#A8A29E]">
                    <p className="inline-flex items-center gap-1.5 text-[#F4F1EA]">
                      <Eye className="w-3.5 h-3.5 text-[#B91C1C]" aria-hidden="true" />
                      <span>{metricsSummary.views} watches</span>
                    </p>
                    <p className="mt-0.5">
                      {metricsSummary.ratingCount > 0
                        ? `${metricsSummary.averageRating.toFixed(1)} / 5.0 (${metricsSummary.ratingCount})`
                        : 'No ratings yet'}
                    </p>
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-mono text-[#A8A29E] mb-2">
                    Your Rating ({selectedStars} / 5)
                  </span>
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((starValue) => {
                      const active = (hoverStars || selectedStars) >= starValue;
                      return (
                        <button
                          key={starValue}
                          type="button"
                          aria-label={`Rate ${starValue} out of 5 stars`}
                          onMouseEnter={() => setHoverStars(starValue)}
                          onMouseLeave={() => setHoverStars(0)}
                          onClick={() => setSelectedStars(starValue)}
                          className="p-2 border border-[#F4F1EA]/12 bg-[#0E0E10] hover:border-[#B91C1C] transition-colors cursor-pointer"
                        >
                          <Star
                            className={`w-5 h-5 ${
                              active
                                ? 'fill-[#B91C1C] text-[#B91C1C]'
                                : 'text-[#A8A29E]/50'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-3">
                  <input
                    type="text"
                    maxLength={60}
                    placeholder="Your name (optional)"
                    value={reviewerName}
                    onChange={(e) => setReviewerName(e.target.value)}
                    className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
                  />
                  <textarea
                    rows={2}
                    maxLength={400}
                    placeholder="Share a quick thought on this chapter or volume (optional)..."
                    value={ratingComment}
                    onChange={(e) => setRatingComment(e.target.value)}
                    className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
                  />
                </div>

                {ratingStatus && (
                  <div className="flex flex-wrap items-center gap-3 text-xs text-[#F4F1EA]">
                    <span>{ratingStatus}</span>
                    {!user && (
                      <button
                        type="button"
                        onClick={() => void signInWithGoogle()}
                        className="underline text-[#B91C1C] hover:text-[#F4F1EA] cursor-pointer"
                      >
                        Sign in with Google
                      </button>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submittingRating}
                  className="px-5 py-2.5 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider disabled:opacity-50 cursor-pointer"
                >
                  {submittingRating ? 'Submitting...' : 'Submit Rating'}
                </button>
              </form>

              <div className="lg:col-span-6 border border-[#F4F1EA]/12 bg-[#161619] p-6 space-y-4">
                <div className="border-b border-[#F4F1EA]/10 pb-3 flex items-center justify-between">
                  <h3 className="font-editorial text-2xl text-[#F4F1EA]">
                    Recent Reader Ratings
                  </h3>
                  <span className="text-xs font-mono tabular-nums text-[#A8A29E]">
                    {metricsSummary.ratingCount} total
                  </span>
                </div>

                {recentRatings.length === 0 ? (
                  <p className="text-sm text-[#A8A29E] py-6">
                    Be the first reader to rate this edition.
                  </p>
                ) : (
                  <div className="divide-y divide-[#F4F1EA]/10 max-h-72 overflow-y-auto">
                    {recentRatings.slice(0, 12).map((r) => (
                      <div key={r.id} className="py-3 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-[#F4F1EA]">
                            {r.authorName}
                          </span>
                          <span className="font-mono tabular-nums text-[#B91C1C]">
                            {'★'.repeat(Math.max(1, Math.min(5, Math.round(r.rating))))}
                            <span className="text-[#A8A29E] ml-1.5">
                              {r.rating}/5
                            </span>
                          </span>
                        </div>
                        {r.comment && (
                          <p className="text-xs text-[#A8A29E] leading-relaxed">
                            {r.comment}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        ) : null}
      </div>
    </div>
  );
};
