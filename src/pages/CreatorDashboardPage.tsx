import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  getDownloadURL,
  ref,
  uploadBytesResumable,
} from 'firebase/storage';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Check,
  Database,
  Eye,
  FileText,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Star,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import {
  db,
  firebaseConfig,
  handleFirestoreError,
  OperationType,
  storage,
} from '../firebase';
import { useUniverse } from '../context/UniverseContext';
import { MAIN_ARCS, sha256Hex } from '../data/canonicalCatalogue';
import {
  saveMediaFileClientSide,
  saveCatalogueContentLocal,
  getCatalogueContentLocal,
  resolveStoredPdfUrl,
  upsertLocalRecord,
  deleteLocalRecord,
  saveSiteConfigLocal,
  getStoredMediaRecord,
  listAllLocalContent,
  loadAllLocalOverrides,
} from '../utils/mediaStorage';
import {
  blobToDataUrl,
  fetchPageDataUrlFromFirestore,
  fetchPdfBlobUrlFromFirestore,
  fetchPublicMediaUrl,
  invalidatePdfBlobCache,
  uploadPageImageToFirestore,
  uploadPdfChunksToFirestore,
  uploadPublicMediaToFirestore,
} from '../utils/cloudMedia';
import type {
  Announcement,
  AnnouncementCategory,
  ArchiveCategory,
  ArchiveClassification,
  ArchiveFile,
  CatalogueCategory,
  CatalogueItem,
  CharacterProfile,
  ContentStatus,
  EditionMetricSummary,
  EditionRating,
  MangaPageAsset,
  SiteConfig,
} from '../types';

interface CreatorDashboardPageProps {
  initialTab?: string;
  onNavigate: (path: string) => void;
}

type StudioTab =
  | 'catalogue'
  | 'upload'
  | 'analytics'
  | 'characters'
  | 'archive'
  | 'newsroom'
  | 'reader-zone'
  | 'about';

interface UploadTaskState {
  id: string;
  fileName: string;
  progress: number;
  status: 'uploading' | 'done' | 'error';
  error?: string;
  file: File;
  targetType: 'page' | 'cover' | 'pdf';
}

const VALID_IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
const MAX_PDF_BYTES = 80 * 1024 * 1024;

export const CreatorDashboardPage: React.FC<CreatorDashboardPageProps> = ({
  initialTab = 'catalogue',
  onNavigate,
}) => {
  const {
    authReady,
    user,
    isCreator,
    isCloudAdmin,
    isUsingFallbackCatalogue,
    catalogue,
    characters,
    archiveFiles,
    announcements,
    polls,
    challenges,
    siteConfig,
    seedCanonicalCatalogueToFirestore,
    reloadAllData,
    signInWithGoogle,
    signOutUser,
  } = useUniverse();

  const isPasswordSession = !isCloudAdmin;

  const [tab, setTab] = useState<StudioTab>(
    ([
      'catalogue',
      'upload',
      'analytics',
      'characters',
      'archive',
      'newsroom',
      'reader-zone',
      'about',
    ].includes(initialTab)
      ? initialTab
      : 'catalogue') as StudioTab,
  );

  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [enablingCloud, setEnablingCloud] = useState(false);
  const [syncingCloud, setSyncingCloud] = useState(false);

  // Catalogue Editor State
  const [selectedItemId, setSelectedItemId] = useState<string>(
    catalogue[0]?.id || 'vol-01',
  );
  const [catFilter, setCatFilter] = useState<'all' | CatalogueCategory>('all');
  const [editItem, setEditItem] = useState<CatalogueItem | null>(null);
  const [newItemMode, setNewItemMode] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Upload Studio State
  const [uploadTargetId, setUploadTargetId] = useState<string>(
    catalogue[0]?.id || 'vol-01',
  );
  const [studioPages, setStudioPages] = useState<MangaPageAsset[]>([]);
  const [studioPdfUrl, setStudioPdfUrl] = useState('');
  const [studioPdfPath, setStudioPdfPath] = useState('');
  const [studioNotice, setStudioNotice] = useState('');
  const [loadingStudioContent, setLoadingStudioContent] = useState(false);
  const [uploadTasks, setUploadTasks] = useState<UploadTaskState[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const storageUnavailableRef = useRef(false);
  const serverUploadUnavailableRef = useRef(false);
  const storageProbePromiseRef = useRef<Promise<void> | null>(null);
  const studioPagesRef = useRef<MangaPageAsset[]>([]);
  const studioPdfUrlRef = useRef('');
  const studioPdfPathRef = useRef('');
  const studioNoticeRef = useRef('');
  const persistChainRef = useRef<Promise<void>>(Promise.resolve());
  const pageInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const editCoverInputRef = useRef<HTMLInputElement>(null);
  const charPortraitInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  // Character Editor State
  const [charForm, setCharForm] = useState<Partial<CharacterProfile>>({
    id: '',
    name: '',
    designation: 'SUBJECT — ',
    role: '',
    affiliation: '',
    summary: '',
    spoilerWarning: false,
    spoilerDetails: '',
    imageUrl: '',
    status: 'AVAILABLE',
    isPublished: true,
    isSample: false,
    order: 1,
  });

  // Archive Editor State
  const [archiveForm, setArchiveForm] = useState<Partial<ArchiveFile>>({
    id: '',
    code: 'MNM-DOC-',
    category: 'document',
    title: '',
    dateLabel: '',
    classification: 'DECLASSIFIED',
    summary: '',
    details: '',
    imageUrl: '',
    status: 'AVAILABLE',
    isPublished: true,
    isSample: false,
    order: 1,
  });

  // Newsroom Editor State
  const [newsForm, setNewsForm] = useState<Partial<Announcement>>({
    id: '',
    category: 'ANNOUNCEMENT',
    title: '',
    excerpt: '',
    body: '',
    releaseDate: '',
    isPinned: false,
    isPublished: true,
  });

  // Reader Zone Creator Tools State
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptionsText, setPollOptionsText] = useState(
    'Option 1\nOption 2\nOption 3',
  );
  const [challengeCode, setChallengeCode] = useState('CIPHER-002');
  const [challengeTitle, setChallengeTitle] = useState('');
  const [challengePrompt, setChallengePrompt] = useState('');
  const [challengeHint, setChallengeHint] = useState('');
  const [challengeAnswer, setChallengeAnswer] = useState('');

  // About & Settings State
  const [aboutForm, setAboutForm] = useState<SiteConfig>(siteConfig);
  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminLabel, setNewAdminLabel] = useState('Co-Creator');

  // Watch & Reader Ratings Analytics State
  const [editionMetrics, setEditionMetrics] = useState<
    Record<string, EditionMetricSummary>
  >({});
  const [readerRatings, setReaderRatings] = useState<EditionRating[]>([]);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [analyticsFilter, setAnalyticsFilter] = useState<'active' | 'all'>('active');

  useEffect(() => {
    setAboutForm(siteConfig);
  }, [siteConfig]);

  useEffect(() => {
    if (!newItemMode) {
      const found = catalogue.find((c) => c.id === selectedItemId) || catalogue[0];
      if (found) setEditItem({ ...found });
    }
  }, [catalogue, newItemMode, selectedItemId]);

  const signVaultUrlsIfNeeded = useCallback(
    async (paths: string[]): Promise<Record<string, string>> => {
      const vaultPaths = paths.filter((p) => p.startsWith('/api/media/vault/'));
      if (!user || vaultPaths.length === 0) return {};
      try {
        const token = await user.getIdToken();
        const res = await fetch('/api/vault-sign', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ paths: vaultPaths }),
        });
        if (!res.ok) return {};
        const data = (await res.json()) as { signed?: Record<string, string> };
        return data.signed || {};
      } catch {
        return {};
      }
    },
    [user],
  );

  const loadStudioContent = useCallback(async (itemId: string) => {
    if (!itemId) return;
    setLoadingStudioContent(true);
    try {
      // 1. Check local/IndexedDB storage first (ignore stale /api/media/ paths on static hosts)
      const local = await getCatalogueContentLocal(itemId);
      const hasStaleServerPath =
        Boolean(local?.pdfUrl?.startsWith('/api/media/')) ||
        Boolean(local?.pages?.some((p) => p.url?.startsWith('/api/media/')));
      if (local && !hasStaleServerPath && (local.pages.length > 0 || local.pdfUrl)) {
        const rawPages = Array.isArray(local.pages) ? local.pages : [];
        const resolvedLocalPages = await Promise.all(
          rawPages.map(async (p) =>
            p.url?.startsWith('fschunkpage:')
              ? { ...p, url: (await fetchPageDataUrlFromFirestore(p.url)) || p.url }
              : p,
          ),
        );
        const resolvedPdf = local.pdfUrl?.startsWith('fschunk:')
          ? await fetchPdfBlobUrlFromFirestore(itemId, local.pdfStoragePath || '').catch(() => '')
          : await resolveStoredPdfUrl(local.pdfUrl, local.pdfStoragePath);
        studioPagesRef.current = resolvedLocalPages;
        studioPdfUrlRef.current = local.pdfUrl?.startsWith('fschunk:')
          ? local.pdfUrl
          : resolvedPdf;
        studioPdfPathRef.current = local.pdfStoragePath;
        studioNoticeRef.current = local.sampleNotice || '';
        setStudioPages(resolvedLocalPages);
        setStudioPdfUrl(resolvedPdf);
        setStudioPdfPath(local.pdfStoragePath);
        setStudioNotice(local.sampleNotice || '');
        setLoadingStudioContent(false);
        return;
      }

      const snap = await getDoc(doc(db, 'catalogue', itemId, 'content', 'pages'));
      if (snap.exists()) {
        const data = snap.data();
        const rawPages = (data.pages as MangaPageAsset[]) || [];
        const rawPdf = (data.pdfUrl as string) || '';
        const loadedPdfPath = (data.pdfStoragePath as string) || '';
        const signedMap = await signVaultUrlsIfNeeded([
          ...rawPages.map((p) => p.url),
          ...(rawPdf ? [rawPdf] : []),
        ]);
        const loadedPages = await Promise.all(
          rawPages.map(async (p) => {
            if (p.url?.startsWith('fschunkpage:')) {
              return {
                ...p,
                url: (await fetchPageDataUrlFromFirestore(p.url)) || p.url,
              };
            }
            return { ...p, url: signedMap[p.url] || p.url };
          }),
        );
        const loadedPdfUrl = rawPdf.startsWith('fschunk:')
          ? await fetchPdfBlobUrlFromFirestore(itemId, loadedPdfPath)
          : signedMap[rawPdf] || rawPdf;
        const loadedNotice = (data.sampleNotice as string) || '';
        studioPagesRef.current = loadedPages;
        studioPdfUrlRef.current = rawPdf.startsWith('fschunk:')
          ? rawPdf
          : loadedPdfUrl;
        studioPdfPathRef.current = loadedPdfPath;
        studioNoticeRef.current = loadedNotice;
        setStudioPages(loadedPages);
        setStudioPdfUrl(loadedPdfUrl);
        setStudioPdfPath(loadedPdfPath);
        setStudioNotice(loadedNotice);
      } else {
        studioPagesRef.current = [];
        studioPdfUrlRef.current = '';
        studioPdfPathRef.current = '';
        studioNoticeRef.current = '';
        setStudioPages([]);
        setStudioPdfUrl('');
        setStudioPdfPath('');
        setStudioNotice('');
      }
    } catch (err) {
      console.error('Error loading studio content:', err);
      try {
        const local = await getCatalogueContentLocal(itemId);
        if (local) {
          studioPagesRef.current = local.pages;
          studioPdfUrlRef.current = local.pdfUrl;
          studioPdfPathRef.current = local.pdfStoragePath;
          studioNoticeRef.current = local.sampleNotice || '';
          setStudioPages(local.pages);
          setStudioPdfUrl(local.pdfUrl);
          setStudioPdfPath(local.pdfStoragePath);
          setStudioNotice(local.sampleNotice || '');
        }
      } catch {
        // ignore
      }
    } finally {
      setLoadingStudioContent(false);
    }
  }, [signVaultUrlsIfNeeded]);

  useEffect(() => {
    studioPagesRef.current = studioPages;
  }, [studioPages]);

  useEffect(() => {
    studioPdfUrlRef.current = studioPdfUrl;
  }, [studioPdfUrl]);

  useEffect(() => {
    studioPdfPathRef.current = studioPdfPath;
  }, [studioPdfPath]);

  useEffect(() => {
    studioNoticeRef.current = studioNotice;
  }, [studioNotice]);

  useEffect(() => {
    if (tab === 'upload' && uploadTargetId && isCreator) {
      void loadStudioContent(uploadTargetId);
    }
  }, [isCreator, loadStudioContent, tab, uploadTargetId]);

  useEffect(() => {
    const hasActiveUpload = uploadTasks.some((t) => t.status === 'uploading');
    if (!hasActiveUpload) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [uploadTasks]);

  const ensureStorageProbed = useCallback(async (): Promise<void> => {
    if (storageUnavailableRef.current) return;
    const bucket = firebaseConfig.storageBucket;
    if (!bucket) {
      storageUnavailableRef.current = true;
      return;
    }
    if (!storageProbePromiseRef.current) {
      storageProbePromiseRef.current = fetch(
        `https://firebasestorage.googleapis.com/v0/b/${bucket}/o`,
        { method: 'GET' },
      )
        .then((res) => {
          if (res.status === 404) {
            storageUnavailableRef.current = true;
          }
        })
        .catch(() => {
          // Fallback triggers inside runSingleUpload if Firebase Storage errors
        });
    }
    await Promise.race([
      storageProbePromiseRef.current,
      new Promise<void>((resolve) => setTimeout(resolve, 1500)),
    ]);
  }, []);

  useEffect(() => {
    if (isCreator) {
      void ensureStorageProbed();
    }
  }, [ensureStorageProbed, isCreator]);

  const loadCreatorAnalytics = useCallback(async () => {
    if (!user || !isCreator) return;
    setLoadingAnalytics(true);
    try {
      const serverItems: Record<string, EditionMetricSummary> = {};
      const serverRatings: EditionRating[] = [];

      if (!isPasswordSession) {
        try {
          const token = await user.getIdToken();
          const res = await fetch('/api/metrics/creator', {
            headers: { Authorization: `Bearer ${token}` },
          });
        if (res.ok) {
          const data = (await res.json()) as {
            items?: Record<string, EditionMetricSummary>;
            ratings?: Array<{
              id: string;
              itemId: string;
              reviewerName: string;
              rating: number;
              comment: string;
              createdAt: string;
              updatedAt: string;
            }>;
          };
          Object.assign(serverItems, data.items || {});
          for (const r of data.ratings || []) {
            serverRatings.push({
              id: r.id,
              itemId: r.itemId,
              authorName: r.reviewerName,
              rating: r.rating,
              comment: r.comment,
              source: 'public',
              createdAt: r.createdAt,
              updatedAt: r.updatedAt,
            });
          }
        }
        } catch {
          // Non-fatal server metrics error
        }
      }

      const firestoreRatings: EditionRating[] = [];
      try {
        const snap = await getDocs(query(collection(db, 'editionRatings'), limit(250)));
        for (const d of snap.docs) {
          firestoreRatings.push({
            ...(d.data() as EditionRating),
            source: 'firestore',
          });
        }
      } catch {
        // Non-fatal Firestore ratings query failure
      }

      // Merge deduplicated ratings (prefer Firestore record when both exist)
      const combinedRatings: EditionRating[] = [...firestoreRatings];
      const seenSignatures = new Set(
        firestoreRatings.map(
          (r) =>
            `${r.itemId}::${r.authorName.toLowerCase()}::${r.rating}::${r.comment}`,
        ),
      );
      for (const sr of serverRatings) {
        const sig = `${sr.itemId}::${sr.authorName.toLowerCase()}::${sr.rating}::${sr.comment}`;
        if (!seenSignatures.has(sig)) {
          combinedRatings.push(sr);
          seenSignatures.add(sig);
        }
      }

      // Recompute per-edition rating summaries from combinedRatings while preserving server view counts
      const mergedItems: Record<string, EditionMetricSummary> = { ...serverItems };
      const groupedByItem = new Map<string, EditionRating[]>();
      for (const r of combinedRatings) {
        const arr = groupedByItem.get(r.itemId) || [];
        arr.push(r);
        groupedByItem.set(r.itemId, arr);
      }

      for (const [id, list] of groupedByItem.entries()) {
        const existing = mergedItems[id] || {
          views: 0,
          uniqueViewers: 0,
          lastViewedAt: '',
          ratingCount: 0,
          averageRating: 0,
        };
        const count = list.length;
        const sum = list.reduce((acc, item) => acc + (Number(item.rating) || 0), 0);
        mergedItems[id] = {
          ...existing,
          ratingCount: count,
          averageRating: count > 0 ? Math.round((sum / count) * 10) / 10 : 0,
        };
      }

      setEditionMetrics(mergedItems);
      setReaderRatings(combinedRatings);
    } finally {
      setLoadingAnalytics(false);
    }
  }, [isCreator, user]);

  useEffect(() => {
    if (isCreator && user) {
      void loadCreatorAnalytics();
    }
  }, [isCreator, loadCreatorAnalytics, user]);

  const notify = (msg: string) => {
    setErrorBanner(null);
    setStatusBanner(msg);
  };

  const notifyError = (msg: string) => {
    setStatusBanner(null);
    setErrorBanner(msg);
  };

  if (!authReady) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-20">
        <div className="h-64 bg-[#161619] border border-[#F4F1EA]/10 animate-pulse" />
      </div>
    );
  }

  if (!user || !isCreator) {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center space-y-5">
        <Lock className="w-8 h-8 text-[#B91C1C] mx-auto" aria-hidden="true" />
        <h1 className="font-editorial text-3xl text-[#F4F1EA]">
          Creator Authorization Required
        </h1>
        <p className="text-sm text-[#A8A29E]">
          Sign in with an authorized creator account to access the publishing
          dashboard and upload studio.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('/creator')}
          className="px-6 py-3 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer"
        >
          Go to Creator Login
        </button>
      </div>
    );
  }

  const handleSeedCatalogue = async () => {
    setSeeding(true);
    setErrorBanner(null);
    try {
      await seedCanonicalCatalogueToFirestore();
      notify(
        'Canonical 38-volume catalogue, companion slots, and initial dossiers synced to Firestore.',
      );
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Initialization failed.');
    } finally {
      setSeeding(false);
    }
  };

  // ------------------------------------------------------------------
  // Catalogue Handlers
  // ------------------------------------------------------------------
  const handleStartNewCatalogueItem = () => {
    setNewItemMode(true);
    setEditItem({
      id: `custom-${Date.now()}`,
      category: 'spinoff',
      number: 1,
      arcNumber: 0,
      arcTitle: 'COMPANION SPIN-OFF SERIES',
      title: '',
      subtitle: '',
      description: '',
      status: 'DRAFT',
      isPublished: false,
      isSample: false,
      coverUrl: '',
      coverStoragePath: '',
      releaseDate: 'TBA',
      scheduledAt: '',
      pageCount: 0,
      hasPdf: false,
      createdBy: user.uid,
    });
  };

  const handleSaveCatalogueItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editItem) return;
    if (!editItem.title.trim()) {
      notifyError('Title is required.');
      return;
    }

    const cleanId = editItem.id.replace(/[^a-zA-Z0-9_-]/g, '-');
    const isDataCover = Boolean(editItem.coverUrl?.startsWith('data:'));
    const fullItem: CatalogueItem = {
      id: cleanId,
      category: editItem.category,
      number: Number(editItem.number) || 0,
      arcNumber: Number(editItem.arcNumber) || 0,
      arcTitle: editItem.arcTitle.slice(0, 120),
      title: editItem.title.trim().slice(0, 160),
      subtitle: (editItem.subtitle || '').slice(0, 200),
      description: editItem.description.slice(0, 2500),
      status: editItem.status,
      isPublished: Boolean(editItem.isPublished),
      isSample: Boolean(editItem.isSample),
      coverUrl: editItem.coverUrl || '',
      coverStoragePath: (editItem.coverStoragePath || '').slice(0, 500),
      releaseDate: (editItem.releaseDate || 'TBA').slice(0, 40),
      scheduledAt: (editItem.scheduledAt || '').slice(0, 40),
      pageCount: Number(editItem.pageCount) || 0,
      hasPdf: Boolean(editItem.hasPdf),
      createdBy: editItem.createdBy || user.uid,
    };

    try {
      let coverToPersist = fullItem.coverUrl || '';
      let coverPathToPersist = fullItem.coverStoragePath || '';

      // 1. If verified Cloud Admin and cover is a data URL, publish it to Firestore publicMedia
      if (isCloudAdmin && isDataCover) {
        coverToPersist = await uploadPublicMediaToFirestore(
          `cover_${cleanId}`,
          'cover',
          fullItem.coverUrl,
          Boolean(fullItem.isPublished),
          user.uid,
        );
        coverPathToPersist = `publicMedia/cover_${cleanId}`;
      }

      const itemForStore: CatalogueItem = {
        ...fullItem,
        coverUrl: coverToPersist,
        coverStoragePath: coverPathToPersist.slice(0, 500),
      };

      // 2. Always save locally
      await upsertLocalRecord('catalogue', itemForStore);

      // 3. Sync to Cloud Firestore when using verified Cloud Admin session
      if (isCloudAdmin) {
        const now = serverTimestamp();
        const existingSnap = await getDoc(doc(db, 'catalogue', cleanId));
        const mutableFields = {
          category: itemForStore.category,
          number: itemForStore.number,
          arcNumber: itemForStore.arcNumber,
          arcTitle: itemForStore.arcTitle,
          title: itemForStore.title,
          subtitle: itemForStore.subtitle,
          description: itemForStore.description,
          status: itemForStore.status,
          isPublished: itemForStore.isPublished,
          isSample: itemForStore.isSample,
          coverUrl: itemForStore.coverUrl.slice(0, 1200),
          coverStoragePath: itemForStore.coverStoragePath,
          releaseDate: itemForStore.releaseDate,
          scheduledAt: itemForStore.scheduledAt,
          pageCount: itemForStore.pageCount,
          hasPdf: itemForStore.hasPdf,
          updatedAt: now,
        };
        if (existingSnap.exists()) {
          await updateDoc(doc(db, 'catalogue', cleanId), mutableFields);
        } else {
          await setDoc(doc(db, 'catalogue', cleanId), {
            id: cleanId,
            ...mutableFields,
            createdBy: user.uid,
            createdAt: now,
          });
        }
        if (itemForStore.coverUrl.startsWith('fsmedia:')) {
          const mediaAssetId = itemForStore.coverUrl.slice('fsmedia:'.length);
          try {
            await updateDoc(doc(db, 'publicMedia', mediaAssetId), {
              isPublished: Boolean(itemForStore.isPublished),
              updatedBy: user.uid,
              updatedAt: now,
            });
          } catch {
            // Non-fatal if cover media doc not created yet
          }
        }
        if (fullItem.isPublished && fullItem.status === 'AVAILABLE') {
          await promoteVaultMediaIfNeeded(cleanId);
        }
      }

      setNewItemMode(false);
      setSelectedItemId(cleanId);
      setEditItem(fullItem);
      await reloadAllData();
      notify(
        isCloudAdmin
          ? `Published "${fullItem.title}" to Cloud — visible to all readers.`
          : `Saved "${fullItem.title}" locally. Enable Cloud Publishing to share with all readers.`,
      );
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Save failed.');
    }
  };

  const promoteVaultMediaIfNeeded = async (itemId: string) => {
    try {
      const token = await user.getIdToken();
      await fetch('/api/promote-media', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ itemId }),
      });

      const contentSnap = await getDoc(
        doc(db, 'catalogue', itemId, 'content', 'pages'),
      );
      if (contentSnap.exists()) {
        const data = contentSnap.data();
        const pages = (data.pages as MangaPageAsset[]) || [];
        const pdfUrl = (data.pdfUrl as string) || '';
        const pdfStoragePath = (data.pdfStoragePath as string) || '';
        const prefix = `/api/media/vault/${itemId}/`;
        const pubPrefix = `/api/media/published/${itemId}/`;
        const hasVaultPage = pages.some((p) => p.url.startsWith(prefix));
        const hasVaultPdf = pdfUrl.startsWith(prefix);

        if (hasVaultPage || hasVaultPdf) {
          await updateDoc(doc(db, 'catalogue', itemId, 'content', 'pages'), {
            pages: pages.map((p) => ({
              ...p,
              url: p.url.startsWith(prefix)
                ? p.url.replace(prefix, pubPrefix).split('?')[0]
                : p.url,
              storagePath: p.storagePath.replace(
                `server:vault/${itemId}/`,
                `server:published/${itemId}/`,
              ),
            })),
            pdfUrl: hasVaultPdf
              ? pdfUrl.replace(prefix, pubPrefix).split('?')[0]
              : pdfUrl,
            pdfStoragePath: pdfStoragePath.replace(
              `server:vault/${itemId}/`,
              `server:published/${itemId}/`,
            ),
            updatedBy: user.uid,
            updatedAt: serverTimestamp(),
          });
        }
      }
    } catch {
      // Non-fatal if files are stored in Firebase Storage or already published
    }
  };

  const handleQuickToggleStatus = async (
    item: CatalogueItem,
    nextStatus: ContentStatus,
    nextPublished: boolean,
  ) => {
    try {
      const updatedItem: CatalogueItem = {
        ...item,
        status: nextStatus,
        isPublished: nextPublished,
      };
      await upsertLocalRecord('catalogue', updatedItem);

      if (isCloudAdmin) {
        try {
          await ensureCatalogueDocExists(item);
          const now = serverTimestamp();
          await updateDoc(doc(db, 'catalogue', item.id), {
            status: nextStatus,
            isPublished: nextPublished,
            updatedAt: now,
          });
          if (item.coverStoragePath?.startsWith('publicMedia/')) {
            const assetId = item.coverStoragePath.slice('publicMedia/'.length);
            await updateDoc(doc(db, 'publicMedia', assetId), {
              isPublished: nextPublished,
              updatedBy: user.uid,
              updatedAt: now,
            }).catch(() => undefined);
          }
          if (nextPublished && nextStatus === 'AVAILABLE') {
            await promoteVaultMediaIfNeeded(item.id);
          }
        } catch (err) {
          console.warn('Firestore status sync skipped (saved locally):', err);
        }
      }

      await reloadAllData();
      notify(`Updated ${item.title} → ${nextStatus} (${nextPublished ? 'Published' : 'Unpublished'}).`);
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  const handleDeleteCatalogueItem = async (itemId: string) => {
    try {
      await deleteLocalRecord('catalogue', itemId);
      if (!isPasswordSession) {
        try {
          await deleteDoc(doc(db, 'catalogue', itemId));
        } catch (err) {
          console.warn('Firestore delete skipped (deleted locally):', err);
        }
      }
      setConfirmDeleteId(null);
      await reloadAllData();
      notify(`Deleted entry ${itemId}.`);
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  // ------------------------------------------------------------------
  // Upload Studio Handlers (Drag & Drop + Progress + Retry + RTL Reorder)
  // ------------------------------------------------------------------
  const uploadTargetItem =
    catalogue.find((c) => c.id === uploadTargetId) || catalogue[0];

  const inferMediaContentType = async (
    file: File,
    targetType: 'page' | 'cover' | 'pdf',
  ): Promise<string | null> => {
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const mime = (file.type || '').toLowerCase();
    if (targetType === 'pdf') {
      if (
        mime === 'application/pdf' ||
        mime === 'application/x-pdf' ||
        ext === 'pdf'
      ) {
        return 'application/pdf';
      }
      try {
        const header = await file.slice(0, 5).text();
        if (header === '%PDF-') {
          return 'application/pdf';
        }
      } catch {
        // Ignore slice read failure
      }
      return null;
    }
    if (VALID_IMAGE_TYPES.includes(mime)) {
      return mime === 'image/jpg' ? 'image/jpeg' : mime;
    }
    if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
    if (ext === 'png') return 'image/png';
    if (ext === 'webp') return 'image/webp';
    return null;
  };

  const formatStorageUploadError = (err: unknown): string => {
    const msg = err instanceof Error ? err.message : String(err);
    const lower = msg.toLowerCase();
    if (
      lower.includes('bucket-not-found') ||
      lower.includes('not found') ||
      lower.includes('404') ||
      lower.includes('retry-limit-exceeded')
    ) {
      return 'Firebase Storage is not activated yet on project mystic-axiom-8drm3. Open Firebase Console -> Build -> Storage -> Get started, then publish storage.rules.';
    }
    if (lower.includes('unauthorized') || lower.includes('403') || lower.includes('permission')) {
      return 'Firebase Storage denied this upload (storage/unauthorized). Open Firebase Console -> Storage -> Rules and publish the rules from storage.rules.';
    }
    return msg;
  };

  const ensureCatalogueDocExists = async (item: CatalogueItem) => {
    const refDoc = doc(db, 'catalogue', item.id);
    const snap = await getDoc(refDoc);
    if (!snap.exists()) {
      const now = serverTimestamp();
      await setDoc(refDoc, {
        id: item.id,
        category: item.category,
        number: Number(item.number) || 0,
        arcNumber: Number(item.arcNumber) || 0,
        arcTitle: (item.arcTitle || '').slice(0, 120),
        title: (item.title || 'Untitled').slice(0, 160),
        subtitle: (item.subtitle || '').slice(0, 200),
        description: (item.description || '').slice(0, 2500),
        status: item.status,
        isPublished: Boolean(item.isPublished),
        isSample: Boolean(item.isSample),
        coverUrl: item.coverUrl?.startsWith('data:')
          ? ''
          : (item.coverUrl || '').slice(0, 1200),
        coverStoragePath: (item.coverStoragePath || '').slice(0, 500),
        releaseDate: (item.releaseDate || 'TBA').slice(0, 40),
        scheduledAt: (item.scheduledAt || '').slice(0, 40),
        pageCount: Number(item.pageCount) || 0,
        hasPdf: Boolean(item.hasPdf),
        createdBy: user.uid,
        createdAt: now,
        updatedAt: now,
      });
    }
  };

  const normalizeCloudPageUrl = (itemId: string, page: MangaPageAsset): string => {
    if (page.url?.startsWith('fschunkpage:')) return page.url;
    if (page.storagePath?.startsWith('mediaChunks/pg_')) {
      const pageId = page.storagePath
        .slice('mediaChunks/pg_'.length)
        .replace(/_000$/, '');
      return `fschunkpage:${itemId}|${pageId}`;
    }
    return stripVaultSignature(page.url);
  };

  const persistStudioContentToFirestore = async (
    targetItem: CatalogueItem,
    pagesToSave: MangaPageAsset[],
    pdfUrlToSave: string,
    pdfPathToSave: string,
    noticeToSave: string,
  ) => {
    const normalizedPages = pagesToSave.map((p, idx) => ({
      ...p,
      index: idx,
      url: normalizeCloudPageUrl(targetItem.id, p),
    }));
    const normalizedPdfUrl =
      pdfPathToSave.startsWith('fschunk:')
        ? `fschunk:${targetItem.id}`
        : stripVaultSignature(pdfUrlToSave);

    // 1. Always save locally immediately
    await saveCatalogueContentLocal(targetItem.id, {
      itemId: targetItem.id,
      pages: normalizedPages,
      pdfUrl: normalizedPdfUrl,
      pdfStoragePath: pdfPathToSave,
      sampleNotice: noticeToSave.slice(0, 400),
      updatedBy: user?.uid || 'creator',
      updatedAt: Date.now(),
    });

    // 2. Sync to Firestore when Cloud Publishing is active
    if (!isCloudAdmin) return;

    await ensureCatalogueDocExists(targetItem);

    const now = serverTimestamp();
    await setDoc(doc(db, 'catalogue', targetItem.id, 'content', 'pages'), {
      itemId: targetItem.id,
      pages: normalizedPages,
      pdfUrl: normalizedPdfUrl.slice(0, 1200),
      pdfStoragePath: pdfPathToSave.slice(0, 500),
      sampleNotice: noticeToSave.slice(0, 400),
      updatedBy: user?.uid || 'creator',
      updatedAt: now,
    });

    await updateDoc(doc(db, 'catalogue', targetItem.id), {
      pageCount: normalizedPages.length,
      hasPdf: Boolean(normalizedPdfUrl),
      updatedAt: now,
    });

    await reloadAllData();
  };

  const enqueueStudioPersist = (
    targetItem: CatalogueItem,
    pagesToSave: MangaPageAsset[],
    pdfUrlToSave: string,
    pdfPathToSave: string,
    noticeToSave: string,
  ): Promise<void> => {
    const next = persistChainRef.current.then(() =>
      persistStudioContentToFirestore(
        targetItem,
        pagesToSave,
        pdfUrlToSave,
        pdfPathToSave,
        noticeToSave,
      ),
    );
    persistChainRef.current = next.catch(() => undefined);
    return next;
  };

  const finishCompletedUpload = async (
    url: string,
    storagePath: string,
    file: File,
    targetType: 'page' | 'cover' | 'pdf',
    taskId: string,
    displayOverrideUrl?: string,
    pinnedTarget?: CatalogueItem,
  ) => {
    const targetItem = pinnedTarget || uploadTargetItem;
    if (!targetItem) return;
    const signedMap = await signVaultUrlsIfNeeded([url]);
    const displayUrl = displayOverrideUrl || signedMap[url] || url;

    setUploadTasks((prev) =>
      prev.map((t) =>
        t.id === taskId ? { ...t, status: 'done', progress: 100 } : t,
      ),
    );

    if (targetType === 'page') {
      const extractedPageId = storagePath.startsWith('mediaChunks/pg_')
        ? storagePath.slice('mediaChunks/pg_'.length).replace(/_000$/, '')
        : `pg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      const nextPages: MangaPageAsset[] = [
        ...studioPagesRef.current,
        {
          id: extractedPageId,
          index: studioPagesRef.current.length,
          url: displayUrl,
          storagePath,
          label: file.name,
        },
      ];
      studioPagesRef.current = nextPages;
      setStudioPages(nextPages);
      await enqueueStudioPersist(
        targetItem,
        nextPages,
        studioPdfUrlRef.current,
        studioPdfPathRef.current,
        studioNoticeRef.current,
      );
      notify(
        isCloudAdmin
          ? `Uploaded and published "${file.name}" to Cloud for ${targetItem.title}. Visible to all readers.`
          : `Saved "${file.name}" locally for ${targetItem.title}. Enable Cloud Publishing to share with all readers.`,
      );
    } else if (targetType === 'cover') {
      const cleanCoverUrl =
        url.startsWith('data:') || url.startsWith('fsmedia:')
          ? url
          : url.split('?')[0];
      const updatedItem: CatalogueItem = {
        ...targetItem,
        coverUrl: cleanCoverUrl,
        coverStoragePath: storagePath,
      };
      await upsertLocalRecord('catalogue', updatedItem);
      if (editItem && editItem.id === targetItem.id) {
        setEditItem({ ...updatedItem, coverUrl: displayUrl });
      }
      if (isCloudAdmin) {
        try {
          await ensureCatalogueDocExists(targetItem);
          await updateDoc(doc(db, 'catalogue', targetItem.id), {
            coverUrl: cleanCoverUrl.slice(0, 1200),
            coverStoragePath: storagePath.slice(0, 500),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          console.warn('Cover remote sync error:', err);
          notifyError(err instanceof Error ? err.message : 'Failed saving cover to Cloud.');
          return;
        }
      }
      await reloadAllData();
      notify(
        isCloudAdmin
          ? `Cover published to Cloud for ${targetItem.title}. Visible to all readers.`
          : `Cover saved locally for ${targetItem.title}. Enable Cloud Publishing to share with all readers.`,
      );
    } else if (targetType === 'pdf') {
      studioPdfUrlRef.current = url;
      studioPdfPathRef.current = storagePath;
      setStudioPdfUrl(displayUrl);
      setStudioPdfPath(storagePath);
      await enqueueStudioPersist(
        targetItem,
        studioPagesRef.current,
        url,
        storagePath,
        studioNoticeRef.current,
      );
      await upsertLocalRecord('catalogue', {
        ...targetItem,
        hasPdf: true,
      });
      await reloadAllData();
      notify(
        isCloudAdmin
          ? `PDF edition published to Cloud for ${targetItem.title}. Visible to all readers on every device!`
          : `PDF saved locally for ${targetItem.title}. Enable Cloud Publishing so everyone can read it.`,
      );
    }
  };

  const uploadViaClientStorage = async (
    file: File,
    targetType: 'page' | 'cover' | 'pdf',
    taskId: string,
  ) => {
    if (!uploadTargetItem) return;
    try {
      const clientResult = await saveMediaFileClientSide(
        uploadTargetItem.id,
        targetType,
        file,
        (pct) => {
          setUploadTasks((prev) =>
            prev.map((t) => (t.id === taskId ? { ...t, progress: pct } : t)),
          );
        },
      );
      await finishCompletedUpload(
        clientResult.url,
        clientResult.storagePath,
        file,
        targetType,
        taskId,
      );
    } catch (clientErr) {
      const msg =
        clientErr instanceof Error ? clientErr.message : 'Upload failed.';
      setUploadTasks((prev) =>
        prev.map((t) =>
          t.id === taskId ? { ...t, status: 'error', error: msg } : t,
        ),
      );
      notifyError(msg);
    }
  };

  const uploadViaAppServer = async (
    file: File,
    targetType: 'page' | 'cover' | 'pdf',
    resolvedContentType: string,
    taskId: string,
  ) => {
    if (!uploadTargetItem) return;

    // If server upload was already found to be unavailable (e.g. on Vercel), save directly client-side
    if (serverUploadUnavailableRef.current) {
      await uploadViaClientStorage(file, targetType, taskId);
      return;
    }

    try {
      const idToken = await user.getIdToken();
      const isPubliclyAvailable =
        uploadTargetItem.isPublished && uploadTargetItem.status === 'AVAILABLE';
      const visibility =
        targetType === 'cover'
          ? 'covers'
          : isPubliclyAvailable
            ? 'published'
            : 'vault';
      const sanitizedName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const chunkThresholdBytes = 4 * 1024 * 1024;

      let result: { url: string; storagePath: string };

      if (file.size > chunkThresholdBytes) {
        const chunkSize = 4 * 1024 * 1024;
        const totalChunks = Math.ceil(file.size / chunkSize);
        const uploadId = `up-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        let finalResult: { url: string; storagePath: string } | null = null;

        for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
          const start = chunkIndex * chunkSize;
          const end = Math.min(file.size, start + chunkSize);
          const chunkBlob = file.slice(start, end);

          const chunkResp = await new Promise<{
            url?: string;
            storagePath?: string;
          }>((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open('POST', '/api/upload-chunk');
            xhr.setRequestHeader('Authorization', `Bearer ${idToken}`);
            xhr.setRequestHeader('Content-Type', 'application/octet-stream');
            xhr.setRequestHeader('X-Content-Type', resolvedContentType);
            xhr.setRequestHeader('X-Upload-Id', uploadId);
            xhr.setRequestHeader('X-Chunk-Index', String(chunkIndex));
            xhr.setRequestHeader('X-Total-Chunks', String(totalChunks));
            xhr.setRequestHeader('X-Target-Item', uploadTargetItem.id);
            xhr.setRequestHeader('X-Target-Type', targetType);
            xhr.setRequestHeader('X-Visibility', visibility);
            xhr.setRequestHeader('X-File-Name', sanitizedName);

            xhr.upload.onprogress = (evt) => {
              if (evt.lengthComputable) {
                const uploadedBytes = start + evt.loaded;
                const pct = Math.min(
                  99,
                  Math.round((uploadedBytes / file.size) * 100),
                );
                setUploadTasks((prev) =>
                  prev.map((t) => (t.id === taskId ? { ...t, progress: pct } : t)),
                );
              }
            };

            xhr.onload = () => {
              if (xhr.status >= 200 && xhr.status < 300) {
                try {
                  resolve(
                    JSON.parse(xhr.responseText) as {
                      url?: string;
                      storagePath?: string;
                    },
                  );
                } catch {
                  reject(new Error('Invalid upload server response.'));
                }
              } else {
                reject(new Error(`Server upload returned ${xhr.status}.`));
              }
            };

            xhr.onerror = () => reject(new Error('Network error during upload.'));
            xhr.send(chunkBlob);
          });

          if (chunkResp.url && chunkResp.storagePath) {
            finalResult = {
              url: chunkResp.url,
              storagePath: chunkResp.storagePath,
            };
          }
        }

        if (!finalResult) {
          throw new Error('Chunked upload did not complete.');
        }
        result = finalResult;
      } else {
        result = await new Promise<{ url: string; storagePath: string }>(
          (resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open('POST', '/api/upload');
            xhr.setRequestHeader('Authorization', `Bearer ${idToken}`);
            xhr.setRequestHeader('Content-Type', resolvedContentType);
            xhr.setRequestHeader('X-Content-Type', resolvedContentType);
            xhr.setRequestHeader('X-Target-Item', uploadTargetItem.id);
            xhr.setRequestHeader('X-Target-Type', targetType);
            xhr.setRequestHeader('X-Visibility', visibility);
            xhr.setRequestHeader('X-File-Name', sanitizedName);

            xhr.upload.onprogress = (evt) => {
              if (evt.lengthComputable) {
                const pct = Math.round((evt.loaded / evt.total) * 100);
                setUploadTasks((prev) =>
                  prev.map((t) => (t.id === taskId ? { ...t, progress: pct } : t)),
                );
              }
            };

            xhr.onload = () => {
              if (xhr.status >= 200 && xhr.status < 300) {
                try {
                  resolve(
                    JSON.parse(xhr.responseText) as {
                      url: string;
                      storagePath: string;
                    },
                  );
                } catch {
                  reject(new Error('Invalid upload server response.'));
                }
              } else {
                reject(new Error(`Server upload returned ${xhr.status}.`));
              }
            };

            xhr.onerror = () => reject(new Error('Network error during upload.'));
            xhr.send(file);
          },
        );
      }

      await finishCompletedUpload(
        result.url,
        result.storagePath,
        file,
        targetType,
        taskId,
      );
    } catch (err) {
      console.warn(
        'Server upload failed (likely static host such as Vercel). Falling back to universal client storage:',
        err,
      );
      serverUploadUnavailableRef.current = true;
      await uploadViaClientStorage(file, targetType, taskId);
    }
  };

  const runSingleUpload = async (
    file: File,
    targetType: 'page' | 'cover' | 'pdf',
    existingTaskId?: string,
  ) => {
    if (!uploadTargetItem) return;
    const resolvedContentType = await inferMediaContentType(file, targetType);
    if (!resolvedContentType) {
      notifyError(
        targetType === 'pdf'
          ? `Invalid file type for PDF (${file.name}). Please select a .pdf file.`
          : `Unsupported image format (${file.name}). Allowed: JPG, JPEG, PNG, WEBP.`,
      );
      return;
    }

    if (targetType === 'pdf' && file.size > MAX_PDF_BYTES) {
      notifyError(`PDF exceeds 80MB limit: ${file.name}`);
      return;
    }
    if (targetType !== 'pdf' && file.size > MAX_IMAGE_BYTES) {
      notifyError(`Image exceeds 25MB limit: ${file.name}`);
      return;
    }

    const taskId =
      existingTaskId ||
      `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    setUploadTasks((prev) => {
      const filtered = prev.filter((t) => t.id !== taskId);
      return [
        ...filtered,
        {
          id: taskId,
          fileName: file.name,
          progress: 0,
          status: 'uploading',
          file,
          targetType,
        },
      ];
    });

    const targetSnapshot = uploadTargetItem;

    if (isCloudAdmin) {
      void (async () => {
        try {
          await ensureCatalogueDocExists(targetSnapshot);
          if (targetType === 'pdf') {
            invalidatePdfBlobCache(targetSnapshot.id);
            const res = await uploadPdfChunksToFirestore(
              targetSnapshot.id,
              file,
              file.name,
              user.uid,
              (pct) => {
                setUploadTasks((prev) =>
                  prev.map((t) => (t.id === taskId ? { ...t, progress: pct } : t)),
                );
              },
            );
            const previewBlobUrl = URL.createObjectURL(file);
            await finishCompletedUpload(
              res.pdfUrl,
              res.pdfStoragePath,
              file,
              targetType,
              taskId,
              previewBlobUrl,
              targetSnapshot,
            );
          } else if (targetType === 'cover') {
            const clientSaved = await saveMediaFileClientSide(
              targetSnapshot.id,
              'cover',
              file,
              (pct) => {
                setUploadTasks((prev) =>
                  prev.map((t) =>
                    t.id === taskId ? { ...t, progress: Math.round(pct * 0.4) } : t,
                  ),
                );
              },
            );
            const refUrl = await uploadPublicMediaToFirestore(
              `cover_${targetSnapshot.id}`,
              'cover',
              clientSaved.url,
              Boolean(targetSnapshot.isPublished),
              user.uid,
            );
            await finishCompletedUpload(
              refUrl,
              `publicMedia/cover_${targetSnapshot.id}`,
              file,
              targetType,
              taskId,
              clientSaved.url,
              targetSnapshot,
            );
          } else {
            const clientSaved = await saveMediaFileClientSide(
              targetSnapshot.id,
              'page',
              file,
              (pct) => {
                setUploadTasks((prev) =>
                  prev.map((t) =>
                    t.id === taskId ? { ...t, progress: Math.round(pct * 0.4) } : t,
                  ),
                );
              },
            );
            const pageId = `pg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
            const refUrl = await uploadPageImageToFirestore(
              targetSnapshot.id,
              pageId,
              clientSaved.url,
              user.uid,
            );
            await finishCompletedUpload(
              refUrl,
              `mediaChunks/pg_${pageId}_000`,
              file,
              targetType,
              taskId,
              clientSaved.url,
              targetSnapshot,
            );
          }
        } catch (cloudErr) {
          const msg =
            cloudErr instanceof Error ? cloudErr.message : 'Cloud upload failed.';
          setUploadTasks((prev) =>
            prev.map((t) =>
              t.id === taskId ? { ...t, status: 'error', error: msg } : t,
            ),
          );
          notifyError(msg);
        }
      })();
      return;
    }

    if (isPasswordSession || serverUploadUnavailableRef.current) {
      void uploadViaClientStorage(file, targetType, taskId);
      return;
    }

    await ensureStorageProbed();

    if (storageUnavailableRef.current) {
      void uploadViaAppServer(file, targetType, resolvedContentType, taskId);
      return;
    }

    const isPubliclyAvailable =
      uploadTargetItem.isPublished && uploadTargetItem.status === 'AVAILABLE';
    const baseFolder =
      targetType === 'cover'
        ? `covers/${uploadTargetItem.id}`
        : isPubliclyAvailable
          ? `published/${uploadTargetItem.id}`
          : `vault/${uploadTargetItem.id}`;

    const safeFileName = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const storagePath = `${baseFolder}/${targetType}/${safeFileName}`;
    const storageRef = ref(storage, storagePath);

    const uploadTask = uploadBytesResumable(storageRef, file, {
      contentType: resolvedContentType,
    });

    uploadTask.on(
      'state_changed',
      (snapshot) => {
        const pct = snapshot.totalBytes
          ? Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100)
          : 0;
        setUploadTasks((prev) =>
          prev.map((t) => (t.id === taskId ? { ...t, progress: pct } : t)),
        );
      },
      (error) => {
        console.warn(
          'Direct Firebase Storage upload fallback triggered:',
          formatStorageUploadError(error),
        );
        storageUnavailableRef.current = true;
        void uploadViaAppServer(file, targetType, resolvedContentType, taskId);
      },
      async () => {
        let url = '';
        try {
          url = await getDownloadURL(uploadTask.snapshot.ref);
        } catch {
          storageUnavailableRef.current = true;
          void uploadViaAppServer(file, targetType, resolvedContentType, taskId);
          return;
        }
        try {
          await finishCompletedUpload(
            url,
            storagePath,
            file,
            targetType,
            taskId,
          );
        } catch (err) {
          const msg =
            err instanceof Error ? err.message : 'Failed saving uploaded asset.';
          setUploadTasks((prev) =>
            prev.map((t) =>
              t.id === taskId ? { ...t, status: 'error', error: msg } : t,
            ),
          );
          notifyError(msg);
        }
      },
    );
  };

  const handlePageFilesSelected = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const sorted = Array.from(files).sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true }),
    );
    for (const file of sorted) {
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      const mime = (file.type || '').toLowerCase();
      const isPdf =
        mime === 'application/pdf' ||
        mime === 'application/x-pdf' ||
        ext === 'pdf';
      void runSingleUpload(file, isPdf ? 'pdf' : 'page');
    }
  };

  const movePage = (idx: number, direction: -1 | 1) => {
    const nextIdx = idx + direction;
    if (nextIdx < 0 || nextIdx >= studioPages.length) return;
    const copy = [...studioPages];
    const [moved] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, moved);
    setStudioPages(copy.map((p, i) => ({ ...p, index: i })));
  };

  const reversePagesRtl = () => {
    const reversed = [...studioPages]
      .reverse()
      .map((p, i) => ({ ...p, index: i }));
    setStudioPages(reversed);
  };

  const removePage = (idx: number) => {
    setStudioPages((prev) =>
      prev.filter((_, i) => i !== idx).map((p, i) => ({ ...p, index: i })),
    );
  };

  const stripVaultSignature = (url: string) =>
    url.startsWith('/api/media/vault/') ? url.split('?')[0] : url;

  const handleSaveStudioContent = async () => {
    if (!uploadTargetItem) return;
    try {
      await enqueueStudioPersist(
        uploadTargetItem,
        studioPages,
        studioPdfUrl,
        studioPdfPath,
        studioNotice,
      );
      notify(
        `Saved ${studioPages.length} ordered pages${studioPdfUrl ? ' and PDF edition' : ''} for ${uploadTargetItem.title}.`,
      );
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Failed to save pages.');
    }
  };

  // ------------------------------------------------------------------
  // Characters, Archive, Newsroom, Polls, Challenges, About Handlers
  // ------------------------------------------------------------------
  const handleUploadEditCover = async (file: File) => {
    if (!editItem) return;
    const validType = await inferMediaContentType(file, 'cover');
    if (!validType) {
      notifyError('Unsupported cover image format. Allowed: JPG, JPEG, PNG, WEBP.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      notifyError(`Cover image exceeds 25MB limit: ${file.name}`);
      return;
    }
    try {
      const saved = await saveMediaFileClientSide(editItem.id, 'cover', file);
      let persistedCoverUrl = saved.url;
      let persistedStoragePath = saved.storagePath;

      if (isCloudAdmin) {
        await ensureCatalogueDocExists(editItem);
        persistedCoverUrl = await uploadPublicMediaToFirestore(
          `cover_${editItem.id}`,
          'cover',
          saved.url,
          Boolean(editItem.isPublished),
          user.uid,
        );
        persistedStoragePath = `publicMedia/cover_${editItem.id}`;
        await updateDoc(doc(db, 'catalogue', editItem.id), {
          coverUrl: persistedCoverUrl,
          coverStoragePath: persistedStoragePath,
          updatedAt: serverTimestamp(),
        });
      }

      const storedItem: CatalogueItem = {
        ...editItem,
        coverUrl: persistedCoverUrl,
        coverStoragePath: persistedStoragePath,
      };
      setEditItem({ ...storedItem, coverUrl: saved.url });
      await upsertLocalRecord('catalogue', storedItem);
      await reloadAllData();
      notify(
        isCloudAdmin
          ? `Cover published to Cloud for "${editItem.title || editItem.id}". Visible to all readers.`
          : `Cover saved locally for "${editItem.title || editItem.id}". Enable Cloud Publishing to share with all readers.`,
      );
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Cover upload failed.');
    }
  };

  const handleUploadCharacterPortrait = async (file: File) => {
    const validType = await inferMediaContentType(file, 'cover');
    if (!validType) {
      notifyError('Unsupported portrait format. Allowed: JPG, JPEG, PNG, WEBP.');
      return;
    }
    try {
      const targetId = charForm.id || `char-${Date.now()}`;
      const saved = await saveMediaFileClientSide(targetId, 'character', file);
      setCharForm((prev) => ({ ...prev, id: targetId, imageUrl: saved.url }));
      notify(`Portrait loaded for ${charForm.name || targetId}. Click Save Character Profile to apply.`);
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Portrait upload failed.');
    }
  };

  const handleSaveCharacter = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = (charForm.id || `char-${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '-');
    let persistedImageUrl = charForm.imageUrl || '';
    try {
      if (isCloudAdmin && persistedImageUrl.startsWith('data:')) {
        persistedImageUrl = await uploadPublicMediaToFirestore(
          `char_${id}`,
          'character',
          persistedImageUrl,
          charForm.isPublished !== false,
          user.uid,
        );
      }

      const payload: CharacterProfile = {
        id,
        name: (charForm.name || '').trim().slice(0, 120),
        designation: (charForm.designation || '').slice(0, 120),
        role: (charForm.role || '').slice(0, 120),
        affiliation: (charForm.affiliation || '').slice(0, 120),
        summary: (charForm.summary || '').slice(0, 2000),
        spoilerWarning: Boolean(charForm.spoilerWarning),
        spoilerDetails: (charForm.spoilerDetails || '').slice(0, 2500),
        imageUrl: persistedImageUrl,
        status: (charForm.status || 'AVAILABLE') as ContentStatus,
        isPublished: charForm.isPublished !== false,
        isSample: Boolean(charForm.isSample),
        order: Number(charForm.order) || characters.length + 1,
        createdBy: charForm.createdBy || user.uid,
      };
      await upsertLocalRecord('characters', payload);
      if (isCloudAdmin) {
        const now = serverTimestamp();
        const existingSnap = await getDoc(doc(db, 'characters', id));
        const mutableFields = {
          name: payload.name,
          designation: payload.designation,
          role: payload.role,
          affiliation: payload.affiliation,
          summary: payload.summary,
          spoilerWarning: payload.spoilerWarning,
          spoilerDetails: payload.spoilerDetails,
          imageUrl: payload.imageUrl.slice(0, 1200),
          status: payload.status,
          isPublished: payload.isPublished,
          isSample: payload.isSample,
          order: payload.order,
          updatedAt: now,
        };
        if (existingSnap.exists()) {
          await updateDoc(doc(db, 'characters', id), mutableFields);
        } else {
          await setDoc(doc(db, 'characters', id), {
            id,
            ...mutableFields,
            createdBy: user.uid,
            createdAt: now,
          });
        }
      }
      setCharForm({
        id: '',
        name: '',
        designation: 'SUBJECT — ',
        role: '',
        affiliation: '',
        summary: '',
        spoilerWarning: false,
        spoilerDetails: '',
        imageUrl: '',
        status: 'AVAILABLE',
        isPublished: true,
        isSample: false,
        order: characters.length + 1,
      });
      await reloadAllData();
      notify(
        isCloudAdmin
          ? `Published character "${payload.name}" to Cloud — visible to all readers.`
          : `Saved character "${payload.name}" locally.`,
      );
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Character save failed.');
    }
  };

  const handleSaveArchiveFile = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = (archiveForm.id || `arch-${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '-');
    let persistedImageUrl = archiveForm.imageUrl || '';
    try {
      if (isCloudAdmin && persistedImageUrl.startsWith('data:')) {
        persistedImageUrl = await uploadPublicMediaToFirestore(
          `arch_${id}`,
          'archive',
          persistedImageUrl,
          archiveForm.isPublished !== false,
          user.uid,
        );
      }

      const payload: ArchiveFile = {
        id,
        code: (archiveForm.code || 'MNM-000').slice(0, 64),
        category: (archiveForm.category || 'document') as ArchiveCategory,
        title: (archiveForm.title || '').trim().slice(0, 160),
        dateLabel: (archiveForm.dateLabel || 'TBA').slice(0, 64),
        classification: (archiveForm.classification || 'DECLASSIFIED') as ArchiveClassification,
        summary: (archiveForm.summary || '').slice(0, 2000),
        details: (archiveForm.details || '').slice(0, 4000),
        imageUrl: persistedImageUrl.slice(0, 1200),
        status: (archiveForm.status || 'AVAILABLE') as ContentStatus,
        isPublished: archiveForm.isPublished !== false,
        isSample: Boolean(archiveForm.isSample),
        order: Number(archiveForm.order) || archiveFiles.length + 1,
        createdBy: archiveForm.createdBy || user.uid,
      };
      await upsertLocalRecord('archiveFiles', payload);
      if (isCloudAdmin) {
        const now = serverTimestamp();
        const existingSnap = await getDoc(doc(db, 'archiveFiles', id));
        const mutableFields = {
          code: payload.code,
          category: payload.category,
          title: payload.title,
          dateLabel: payload.dateLabel,
          classification: payload.classification,
          summary: payload.summary,
          details: payload.details,
          imageUrl: payload.imageUrl,
          status: payload.status,
          isPublished: payload.isPublished,
          isSample: payload.isSample,
          order: payload.order,
          updatedAt: now,
        };
        if (existingSnap.exists()) {
          await updateDoc(doc(db, 'archiveFiles', id), mutableFields);
        } else {
          await setDoc(doc(db, 'archiveFiles', id), {
            id,
            ...mutableFields,
            createdBy: user.uid,
            createdAt: now,
          });
        }
      }
      setArchiveForm({
        id: '',
        code: 'MNM-DOC-',
        category: 'document',
        title: '',
        dateLabel: '',
        classification: 'DECLASSIFIED',
        summary: '',
        details: '',
        imageUrl: '',
        status: 'AVAILABLE',
        isPublished: true,
        isSample: false,
        order: archiveFiles.length + 1,
      });
      await reloadAllData();
      notify(`Saved archive dossier "${payload.title}".`);
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Archive save failed.');
    }
  };

  const handleSaveAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = (newsForm.id || `news-${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '-');
    const payload: Announcement = {
      id,
      category: (newsForm.category || 'ANNOUNCEMENT') as AnnouncementCategory,
      title: (newsForm.title || '').trim().slice(0, 180),
      excerpt: (newsForm.excerpt || '').slice(0, 500),
      body: (newsForm.body || '').slice(0, 5000),
      releaseDate: (newsForm.releaseDate || 'TBA').slice(0, 40),
      isPinned: Boolean(newsForm.isPinned),
      isPublished: newsForm.isPublished !== false,
      createdBy: newsForm.createdBy || user.uid,
    };
    try {
      await upsertLocalRecord('announcements', payload);
      if (isCloudAdmin) {
        try {
          const now = serverTimestamp();
          const existingSnap = await getDoc(doc(db, 'announcements', id));
          const mutableFields = {
            category: payload.category,
            title: payload.title,
            excerpt: payload.excerpt,
            body: payload.body,
            releaseDate: payload.releaseDate,
            isPinned: payload.isPinned,
            isPublished: payload.isPublished,
            updatedAt: now,
          };
          if (existingSnap.exists()) {
            await updateDoc(doc(db, 'announcements', id), mutableFields);
          } else {
            await setDoc(doc(db, 'announcements', id), {
              id,
              ...mutableFields,
              createdBy: user.uid,
              createdAt: now,
            });
          }
        } catch (err) {
          console.warn('Firestore news sync skipped (saved locally):', err);
        }
      }
      setNewsForm({
        id: '',
        category: 'ANNOUNCEMENT',
        title: '',
        excerpt: '',
        body: '',
        releaseDate: '',
        isPinned: false,
        isPublished: true,
      });
      await reloadAllData();
      notify(`Saved newsroom dispatch "${payload.title}".`);
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Announcement save failed.');
    }
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = pollOptionsText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 6);
    if (lines.length < 2) {
      notifyError('Polls require between 2 and 6 options.');
      return;
    }
    const id = `poll-${Date.now()}`;
    const options = lines.map((label, idx) => ({ id: `opt_${idx + 1}`, label }));
    const voteCounts: Record<string, number> = {};
    for (const o of options) voteCounts[o.id] = 0;

    const payload = {
      id,
      question: pollQuestion.trim().slice(0, 240),
      options,
      voteCounts,
      totalVotes: 0,
      isActive: true,
      isPublished: true,
      createdBy: user.uid,
    };

    try {
      await upsertLocalRecord('polls', payload);
      if (!isPasswordSession) {
        try {
          const now = serverTimestamp();
          await setDoc(doc(db, 'polls', id), { ...payload, createdAt: now, updatedAt: now });
        } catch (err) {
          console.warn('Firestore poll sync skipped (saved locally):', err);
        }
      }
      setPollQuestion('');
      await reloadAllData();
      notify('Published new Reader Zone poll.');
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Failed to create poll.');
    }
  };

  const handleCreateChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challengeAnswer.trim()) {
      notifyError('Please provide the expected answer to hash.');
      return;
    }
    const id = `challenge-${Date.now()}`;
    try {
      const answerHash = await sha256Hex(challengeAnswer);
      const payload = {
        id,
        code: challengeCode.trim().slice(0, 40),
        title: challengeTitle.trim().slice(0, 160),
        prompt: challengePrompt.trim().slice(0, 2000),
        hint: challengeHint.trim().slice(0, 500),
        answerHash,
        isPublished: true,
        createdBy: user.uid,
      };
      await upsertLocalRecord('challenges', payload);
      if (!isPasswordSession) {
        try {
          const now = serverTimestamp();
          await setDoc(doc(db, 'challenges', id), { ...payload, createdAt: now, updatedAt: now });
        } catch (err) {
          console.warn('Firestore challenge sync skipped (saved locally):', err);
        }
      }
      setChallengeTitle('');
      setChallengePrompt('');
      setChallengeHint('');
      setChallengeAnswer('');
      await reloadAllData();
      notify('Published new Mystery Challenge (answer stored as SHA-256 hash).');
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Failed to publish challenge.');
    }
  };

  const handleSaveAbout = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload: SiteConfig = {
      creatorPenName: aboutForm.creatorPenName.trim().slice(0, 100),
      creatorRole: aboutForm.creatorRole.trim().slice(0, 120),
      creatorBio: aboutForm.creatorBio.trim().slice(0, 3000),
      creatorStatement: aboutForm.creatorStatement.trim().slice(0, 2000),
      publisherImprint: aboutForm.publisherImprint.trim().slice(0, 120),
      featuredVolumeId: aboutForm.featuredVolumeId.slice(0, 128),
      updatedBy: user.uid,
    };
    try {
      await saveSiteConfigLocal(payload);
      if (!isPasswordSession) {
        try {
          await setDoc(doc(db, 'siteConfig', 'universe'), {
            ...payload,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          console.warn('Firestore siteConfig sync skipped (saved locally):', err);
        }
      }
      await reloadAllData();
      notify('Updated creator pen name, About page, and featured edition.');
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Failed to save About settings.');
    }
  };

  const handleGrantCoCreator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPasswordSession) {
      notifyError('Co-creator role grants require a verified Google admin session.');
      return;
    }
    const uid = newAdminUid.trim();
    if (!uid.match(/^[a-zA-Z0-9_-]+$/)) {
      notifyError('Invalid Firebase Auth UID format.');
      return;
    }
    try {
      await setDoc(doc(db, 'admins', uid), {
        uid,
        email: newAdminEmail.trim().slice(0, 254),
        label: newAdminLabel.trim().slice(0, 80) || 'Co-Creator',
        createdBy: user.uid,
        createdAt: serverTimestamp(),
      });
      setNewAdminUid('');
      setNewAdminEmail('');
      notify(`Granted creator permissions to UID ${uid}.`);
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Failed to add creator.');
    }
  };

  const handleDeleteReaderRating = async (rating: EditionRating) => {
    if (isPasswordSession) {
      notifyError('Removing reader ratings requires a verified Google admin session.');
      return;
    }
    try {
      if (rating.source === 'firestore') {
        await deleteDoc(doc(db, 'editionRatings', rating.id));
      } else {
        const token = await user.getIdToken();
        await fetch(`/api/metrics/rating/${encodeURIComponent(rating.id)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
      }
      await loadCreatorAnalytics();
      notify('Removed reader rating.');
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Unable to remove rating.');
    }
  };

  const totalWatchesCount = Object.values(editionMetrics).reduce(
    (sum, m) => sum + (m.views || 0),
    0,
  );
  const totalUniqueReaders = Object.values(editionMetrics).reduce(
    (sum, m) => sum + (m.uniqueViewers || 0),
    0,
  );
  const totalRatingsCount = readerRatings.length;
  const overallAvgRating =
    totalRatingsCount > 0
      ? readerRatings.reduce((sum, r) => sum + (Number(r.rating) || 0), 0) /
        totalRatingsCount
      : 0;

  const filteredCatalogue = catalogue.filter(
    (c) => catFilter === 'all' || c.category === catFilter,
  );

  const handleEnableCloudPublishing = async () => {
    setEnablingCloud(true);
    setErrorBanner(null);
    try {
      await signInWithGoogle();
      notify('Cloud Publishing enabled. Every upload is now visible to all readers on every device.');
    } catch (err) {
      notifyError(
        err instanceof Error
          ? err.message
          : 'Could not enable Cloud Publishing. Please try again.',
      );
    } finally {
      setEnablingCloud(false);
    }
  };

  const handleSyncLocalToCloud = async () => {
    if (!isCloudAdmin || !user) return;
    setSyncingCloud(true);
    setErrorBanner(null);
    let syncedCount = 0;
    try {
      const overrides = await loadAllLocalOverrides();
      const now = serverTimestamp();

      // 1. Sync catalogue overrides + covers
      for (const item of Object.values(overrides.catalogue.upserts)) {
        const cleanId = item.id.replace(/[^a-zA-Z0-9_-]/g, '-');
        let nextCoverUrl = item.coverUrl || '';
        let nextCoverPath = item.coverStoragePath || '';
        if (nextCoverUrl.startsWith('data:')) {
          nextCoverUrl = await uploadPublicMediaToFirestore(
            `cover_${cleanId}`,
            'cover',
            nextCoverUrl,
            Boolean(item.isPublished),
            user.uid,
          );
          nextCoverPath = `publicMedia/cover_${cleanId}`;
        } else if (nextCoverUrl.startsWith('fsmedia:')) {
          // Ensure already referenced
          await fetchPublicMediaUrl(nextCoverUrl);
        }
        const fsItem: CatalogueItem = {
          ...item,
          id: cleanId,
          coverUrl: nextCoverUrl.slice(0, 1200),
          coverStoragePath: nextCoverPath.slice(0, 500),
        };
        const mutableCatFields = {
          category: fsItem.category,
          number: Number(fsItem.number) || 0,
          arcNumber: Number(fsItem.arcNumber) || 0,
          arcTitle: (fsItem.arcTitle || '').slice(0, 120),
          title: (fsItem.title || 'Untitled').slice(0, 160),
          subtitle: (fsItem.subtitle || '').slice(0, 200),
          description: (fsItem.description || '').slice(0, 2500),
          status: fsItem.status,
          isPublished: Boolean(fsItem.isPublished),
          isSample: Boolean(fsItem.isSample),
          coverUrl: fsItem.coverUrl,
          coverStoragePath: fsItem.coverStoragePath || '',
          releaseDate: (fsItem.releaseDate || 'TBA').slice(0, 40),
          scheduledAt: (fsItem.scheduledAt || '').slice(0, 40),
          pageCount: Number(fsItem.pageCount) || 0,
          hasPdf: Boolean(fsItem.hasPdf),
          updatedAt: now,
        };
        const snap = await getDoc(doc(db, 'catalogue', cleanId));
        if (snap.exists()) {
          await updateDoc(doc(db, 'catalogue', cleanId), mutableCatFields);
        } else {
          await setDoc(doc(db, 'catalogue', cleanId), {
            id: cleanId,
            ...mutableCatFields,
            createdBy: user.uid,
            createdAt: now,
          });
        }
        await upsertLocalRecord('catalogue', fsItem);
        syncedCount += 1;
      }

      // 2. Sync characters + portraits
      for (const ch of Object.values(overrides.characters.upserts)) {
        let nextImg = ch.imageUrl || '';
        if (nextImg.startsWith('data:')) {
          nextImg = await uploadPublicMediaToFirestore(
            `char_${ch.id}`,
            'character',
            nextImg,
            Boolean(ch.isPublished),
            user.uid,
          );
        }
        const fsChar = { ...ch, imageUrl: nextImg.slice(0, 1200) };
        const mutableCharFields = {
          name: fsChar.name,
          designation: fsChar.designation,
          role: fsChar.role,
          affiliation: fsChar.affiliation,
          summary: fsChar.summary,
          spoilerWarning: Boolean(fsChar.spoilerWarning),
          spoilerDetails: fsChar.spoilerDetails,
          imageUrl: fsChar.imageUrl,
          status: fsChar.status,
          isPublished: Boolean(fsChar.isPublished),
          isSample: Boolean(fsChar.isSample),
          order: Number(fsChar.order) || 1,
          updatedAt: now,
        };
        const snap = await getDoc(doc(db, 'characters', ch.id));
        if (snap.exists()) {
          await updateDoc(doc(db, 'characters', ch.id), mutableCharFields);
        } else {
          await setDoc(doc(db, 'characters', ch.id), {
            id: ch.id,
            ...mutableCharFields,
            createdBy: user.uid,
            createdAt: now,
          });
        }
        await upsertLocalRecord('characters', fsChar);
        syncedCount += 1;
      }

      // 3. Sync archive files + images
      for (const af of Object.values(overrides.archiveFiles.upserts)) {
        let nextImg = af.imageUrl || '';
        if (nextImg.startsWith('data:')) {
          nextImg = await uploadPublicMediaToFirestore(
            `arch_${af.id}`,
            'archive',
            nextImg,
            Boolean(af.isPublished),
            user.uid,
          );
        }
        const fsArch = { ...af, imageUrl: nextImg.slice(0, 1200) };
        const mutableArchFields = {
          code: fsArch.code,
          category: fsArch.category,
          title: fsArch.title,
          dateLabel: fsArch.dateLabel,
          classification: fsArch.classification,
          summary: fsArch.summary,
          details: fsArch.details,
          imageUrl: fsArch.imageUrl,
          status: fsArch.status,
          isPublished: Boolean(fsArch.isPublished),
          isSample: Boolean(fsArch.isSample),
          order: Number(fsArch.order) || 1,
          updatedAt: now,
        };
        const snap = await getDoc(doc(db, 'archiveFiles', af.id));
        if (snap.exists()) {
          await updateDoc(doc(db, 'archiveFiles', af.id), mutableArchFields);
        } else {
          await setDoc(doc(db, 'archiveFiles', af.id), {
            id: af.id,
            ...mutableArchFields,
            createdBy: user.uid,
            createdAt: now,
          });
        }
        await upsertLocalRecord('archiveFiles', fsArch);
        syncedCount += 1;
      }

      // 4. Sync local PDFs & manga pages to catalogue/{itemId}/mediaChunks
      const localContents = await listAllLocalContent();
      for (const content of localContents) {
        const targetItem = catalogue.find((c) => c.id === content.itemId);
        if (!targetItem) continue;
        let changed = false;
        let nextPdfUrl = content.pdfUrl || '';
        let nextPdfPath = content.pdfStoragePath || '';

        if (nextPdfPath.startsWith('client:') && !nextPdfUrl.startsWith('fschunk:')) {
          const stored = await getStoredMediaRecord(nextPdfPath);
          if (stored?.blob) {
            await ensureCatalogueDocExists(targetItem);
            notify(`Uploading PDF for "${targetItem.title}" to Cloud...`);
            const uploaded = await uploadPdfChunksToFirestore(
              targetItem.id,
              stored.blob,
              stored.fileName || `${targetItem.id}.pdf`,
              user.uid,
            );
            nextPdfUrl = uploaded.pdfUrl;
            nextPdfPath = uploaded.pdfStoragePath;
            changed = true;
          }
        }

        const nextPages: MangaPageAsset[] = [];
        for (const p of content.pages || []) {
          if (p.url?.startsWith('data:')) {
            await ensureCatalogueDocExists(targetItem);
            const refUrl = await uploadPageImageToFirestore(
              targetItem.id,
              p.id,
              p.url,
              user.uid,
            );
            nextPages.push({
              ...p,
              url: refUrl,
              storagePath: `mediaChunks/pg_${p.id}_000`,
            });
            changed = true;
          } else if (p.storagePath?.startsWith('client:') && !p.url?.startsWith('fschunkpage:')) {
            const stored = await getStoredMediaRecord(p.storagePath);
            if (stored?.blob) {
              const dataUrl = stored.dataUrl || (await blobToDataUrl(stored.blob));
              await ensureCatalogueDocExists(targetItem);
              const refUrl = await uploadPageImageToFirestore(
                targetItem.id,
                p.id,
                dataUrl,
                user.uid,
              );
              nextPages.push({
                ...p,
                url: refUrl,
                storagePath: `mediaChunks/pg_${p.id}_000`,
              });
              changed = true;
            } else {
              nextPages.push(p);
            }
          } else {
            nextPages.push(p);
          }
        }

        if (changed) {
          await ensureCatalogueDocExists(targetItem);
          const cleanContent = {
            itemId: targetItem.id,
            pages: nextPages.map((p, idx) => ({ ...p, index: idx })),
            pdfUrl: nextPdfUrl,
            pdfStoragePath: nextPdfPath,
            sampleNotice: (content.sampleNotice || '').slice(0, 400),
            updatedBy: user.uid,
          };
          await setDoc(doc(db, 'catalogue', targetItem.id, 'content', 'pages'), {
            ...cleanContent,
            updatedAt: now,
          });
          await updateDoc(doc(db, 'catalogue', targetItem.id), {
            pageCount: nextPages.length,
            hasPdf: Boolean(nextPdfUrl),
            updatedAt: now,
          });
          await saveCatalogueContentLocal(targetItem.id, {
            ...cleanContent,
            updatedAt: Date.now(),
          });
          syncedCount += 1;
        }
      }

      await reloadAllData();
      notify(
        syncedCount > 0
          ? `Cloud sync complete! ${syncedCount} record${syncedCount === 1 ? '' : 's'} published for all readers on every device.`
          : 'Everything is already synced with Cloud.',
      );
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Cloud sync failed.');
    } finally {
      setSyncingCloud(false);
    }
  };

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Studio Top Header */}
      <div className="border-b border-[#F4F1EA]/10 pb-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-mono tracking-widest uppercase text-[#B91C1C]">
            Creator Publishing Console
          </p>
          <h1 className="font-editorial text-4xl font-semibold text-[#F4F1EA] mt-1">
            THE MEMORY THIEF — Studio
          </h1>
          <p className="text-xs font-mono text-[#A8A29E] mt-1">
            {isCloudAdmin
              ? 'Cloud Publishing Active — All uploads are visible to every reader'
              : 'Local Studio Session — Connect Cloud Publishing to share uploads publicly'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {!isCloudAdmin ? (
            <button
              type="button"
              disabled={enablingCloud}
              onClick={() => void handleEnableCloudPublishing()}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer disabled:opacity-50"
            >
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>{enablingCloud ? 'Connecting...' : 'Enable Cloud Publishing'}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={syncingCloud}
              onClick={() => void handleSyncLocalToCloud()}
              className="inline-flex items-center gap-2 px-4 py-2.5 border border-emerald-500/40 bg-emerald-950/30 hover:bg-emerald-950/50 text-emerald-200 text-xs font-medium uppercase tracking-wider cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${syncingCloud ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>
                {syncingCloud ? 'Syncing to Cloud...' : 'Sync Local Uploads to Cloud'}
              </span>
            </button>
          )}
          {isCloudAdmin && isUsingFallbackCatalogue && (
            <button
              type="button"
              disabled={seeding}
              onClick={() => void handleSeedCatalogue()}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer disabled:opacity-50"
            >
              <Database className="w-4 h-4" aria-hidden="true" />
              <span>
                {seeding
                  ? 'Syncing...'
                  : 'Initialize Official 65-Item Catalogue in Firestore'}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="inline-flex items-center gap-2 px-4 py-2.5 border border-[#F4F1EA]/20 hover:border-[#B91C1C] text-xs font-medium uppercase tracking-wider text-[#F4F1EA] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {!isCloudAdmin && (
        <div className="border border-amber-500/40 bg-amber-950/20 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-mono uppercase tracking-wider text-amber-300">
              Local Mode Active
            </p>
            <p className="text-xs text-[#F4F1EA]/85 leading-relaxed">
              Uploads made in Local Mode only stay on this browser. Click{' '}
              <strong className="text-[#F4F1EA]">Enable Cloud Publishing</strong> once so
              your uploaded covers, pages, and PDFs sync to Cloud and show up for every reader
              on every device.
            </p>
          </div>
          <button
            type="button"
            disabled={enablingCloud}
            onClick={() => void handleEnableCloudPublishing()}
            className="shrink-0 inline-flex items-center gap-2 px-4 py-2.5 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer disabled:opacity-50"
          >
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            <span>{enablingCloud ? 'Connecting...' : 'Enable Cloud Publishing'}</span>
          </button>
        </div>
      )}

      {statusBanner && (
        <div className="border border-[#F4F1EA]/20 bg-[#161619] px-5 py-3 text-xs text-[#F4F1EA] flex items-center justify-between gap-4">
          <span>{statusBanner}</span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-[#A8A29E] hover:text-[#F4F1EA] cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {errorBanner && (
        <div className="border border-[#B91C1C] bg-[#991B1B]/20 px-5 py-3 text-xs text-[#F4F1EA] flex items-center justify-between gap-4">
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="text-[#F4F1EA] cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Creator Watch & Rating KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="border border-[#F4F1EA]/12 bg-[#161619] p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#A8A29E]">
            Total Watches / Reads
          </p>
          <p className="font-editorial text-3xl font-semibold tabular-nums text-[#F4F1EA] mt-1">
            {totalWatchesCount}
          </p>
        </div>
        <div className="border border-[#F4F1EA]/12 bg-[#161619] p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#A8A29E]">
            Unique Readers
          </p>
          <p className="font-editorial text-3xl font-semibold tabular-nums text-[#F4F1EA] mt-1">
            {totalUniqueReaders}
          </p>
        </div>
        <div className="border border-[#F4F1EA]/12 bg-[#161619] p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#A8A29E]">
            Average Rating
          </p>
          <p className="font-editorial text-3xl font-semibold tabular-nums text-[#F4F1EA] mt-1">
            {totalRatingsCount > 0 ? `${overallAvgRating.toFixed(1)} / 5.0` : '—'}
          </p>
        </div>
        <div className="border border-[#F4F1EA]/12 bg-[#161619] p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#A8A29E]">
            Total Ratings
          </p>
          <p className="font-editorial text-3xl font-semibold tabular-nums text-[#F4F1EA] mt-1">
            {totalRatingsCount}
          </p>
        </div>
      </div>

      {/* Studio Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#F4F1EA]/10 pb-4">
        {(
          [
            { id: 'catalogue', label: 'Catalogue & Status' },
            { id: 'upload', label: 'Upload Studio (Pages & PDFs)' },
            { id: 'analytics', label: `Ratings & Views (${totalRatingsCount})` },
            { id: 'characters', label: 'Characters' },
            { id: 'archive', label: 'Mnemosyne Archive' },
            { id: 'newsroom', label: 'Newsroom' },
            { id: 'reader-zone', label: 'Polls & Challenges' },
            { id: 'about', label: 'About & Pen Name' },
          ] as { id: StudioTab; label: string }[]
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-4 py-2 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              tab === item.id
                ? 'bg-[#B91C1C] border-[#B91C1C] text-[#F4F1EA]'
                : 'bg-[#161619] border-[#F4F1EA]/12 text-[#A8A29E] hover:text-[#F4F1EA]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* TAB 1: CATALOGUE */}
      {tab === 'catalogue' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <select
                value={catFilter}
                onChange={(e) =>
                  setCatFilter(e.target.value as 'all' | CatalogueCategory)
                }
                aria-label="Filter studio catalogue"
                className="px-3 py-2 bg-[#161619] border border-[#F4F1EA]/15 text-xs text-[#F4F1EA]"
              >
                <option value="all">All 65+ Items</option>
                <option value="volume">38 Main Volumes</option>
                <option value="spinoff">Spin-offs</option>
                <option value="oneshot">One-shots</option>
                <option value="ova">OVAs &amp; Specials</option>
                <option value="archive">Archive Books</option>
              </select>

              <button
                type="button"
                onClick={handleStartNewCatalogueItem}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>New Companion / Volume</span>
              </button>
            </div>

            <div className="border border-[#F4F1EA]/12 divide-y divide-[#F4F1EA]/10 max-h-[680px] overflow-y-auto bg-[#161619]">
              {filteredCatalogue.map((item) => (
                <div
                  key={item.id}
                  className={`p-3.5 flex items-center justify-between gap-3 ${
                    selectedItemId === item.id && !newItemMode
                      ? 'bg-[#1F1F24]'
                      : 'hover:bg-[#1A1A1F]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setNewItemMode(false);
                      setSelectedItemId(item.id);
                    }}
                    className="text-left flex-1 min-w-0 cursor-pointer"
                  >
                    <p className="text-[11px] font-mono text-[#A8A29E] truncate">
                      {item.id} · {item.status} ·{' '}
                      {item.isPublished ? 'Published' : 'Unpublished'}
                    </p>
                    <p className="font-editorial text-lg text-[#F4F1EA] truncate">
                      {item.title}
                    </p>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      title={item.status === 'AVAILABLE' ? 'Lock' : 'Unlock'}
                      onClick={() =>
                        void handleQuickToggleStatus(
                          item,
                          item.status === 'AVAILABLE' ? 'LOCKED' : 'AVAILABLE',
                          true,
                        )
                      }
                      className="p-2 border border-[#F4F1EA]/15 text-[#A8A29E] hover:text-[#F4F1EA] cursor-pointer"
                    >
                      {item.status === 'AVAILABLE' ? (
                        <Unlock className="w-3.5 h-3.5 text-[#F4F1EA]" />
                      ) : (
                        <Lock className="w-3.5 h-3.5 text-[#B91C1C]" />
                      )}
                    </button>
                    <button
                      type="button"
                      title="Private Preview"
                      onClick={() =>
                        onNavigate(`/reader?id=${encodeURIComponent(item.id)}`)
                      }
                      className="p-2 border border-[#F4F1EA]/15 text-[#A8A29E] hover:text-[#F4F1EA] cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Upload Pages"
                      onClick={() => {
                        setUploadTargetId(item.id);
                        setTab('upload');
                      }}
                      className="p-2 border border-[#F4F1EA]/15 text-[#A8A29E] hover:text-[#B91C1C] cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6">
            {editItem && (
              <form
                onSubmit={handleSaveCatalogueItem}
                className="border border-[#F4F1EA]/12 bg-[#161619] p-6 space-y-4"
              >
                <div className="flex items-center justify-between border-b border-[#F4F1EA]/10 pb-3">
                  <h2 className="font-editorial text-2xl text-[#F4F1EA]">
                    {newItemMode ? 'Create Catalogue Entry' : `Edit: ${editItem.id}`}
                  </h2>
                  {!newItemMode && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(editItem.id)}
                      className="text-xs font-mono text-[#B91C1C] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Delete</span>
                    </button>
                  )}
                </div>

                {confirmDeleteId === editItem.id && (
                  <div className="border border-[#B91C1C] bg-[#991B1B]/20 p-4 space-y-3">
                    <p className="text-xs text-[#F4F1EA]">
                      Confirm permanent deletion of &ldquo;{editItem.title}&rdquo;?
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleDeleteCatalogueItem(editItem.id)}
                        className="px-3 py-1.5 bg-[#B91C1C] text-xs text-[#F4F1EA] cursor-pointer"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-3 py-1.5 border border-[#F4F1EA]/20 text-xs text-[#F4F1EA] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-mono text-[#A8A29E] mb-1">
                      Category
                    </label>
                    <select
                      value={editItem.category}
                      onChange={(e) =>
                        setEditItem({
                          ...editItem,
                          category: e.target.value as CatalogueCategory,
                        })
                      }
                      className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
                    >
                      <option value="volume">Main Volume</option>
                      <option value="spinoff">Spin-off</option>
                      <option value="oneshot">One-shot</option>
                      <option value="ova">OVA / Special</option>
                      <option value="archive">Archive Book</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-mono text-[#A8A29E] mb-1">
                      Access Status
                    </label>
                    <select
                      value={editItem.status}
                      onChange={(e) => {
                        const nextStatus = e.target.value as ContentStatus;
                        setEditItem({
                          ...editItem,
                          status: nextStatus,
                          isPublished:
                            nextStatus === 'AVAILABLE'
                              ? true
                              : nextStatus === 'PRIVATE' || nextStatus === 'DRAFT'
                                ? false
                                : editItem.isPublished,
                        });
                      }}
                      className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
                    >
                      <option value="AVAILABLE">AVAILABLE</option>
                      <option value="COMING SOON">COMING SOON</option>
                      <option value="LOCKED">LOCKED</option>
                      <option value="DRAFT">DRAFT</option>
                      <option value="PRIVATE">PRIVATE</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-mono text-[#A8A29E] mb-1">
                      Title
                    </label>
                    <input
                      type="text"
                      maxLength={160}
                      value={editItem.title}
                      onChange={(e) =>
                        setEditItem({ ...editItem, title: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-mono text-[#A8A29E] mb-1">
                      Number
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={999}
                      value={editItem.number}
                      onChange={(e) =>
                        setEditItem({
                          ...editItem,
                          number: Number(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-mono text-[#A8A29E] mb-1">
                      Arc Grouping
                    </label>
                    <select
                      value={editItem.arcNumber}
                      onChange={(e) => {
                        const arcNum = Number(e.target.value);
                        const arcObj = MAIN_ARCS.find((a) => a.arcNumber === arcNum);
                        setEditItem({
                          ...editItem,
                          arcNumber: arcNum,
                          arcTitle: arcObj ? arcObj.arcTitle : editItem.arcTitle,
                        });
                      }}
                      className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
                    >
                      <option value={0}>Companion / Special</option>
                      {MAIN_ARCS.map((arc) => (
                        <option key={arc.arcNumber} value={arc.arcNumber}>
                          {arc.arcTitle}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-mono text-[#A8A29E] mb-1">
                      Release Date Label
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      value={editItem.releaseDate}
                      onChange={(e) =>
                        setEditItem({ ...editItem, releaseDate: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-mono text-[#A8A29E] mb-1">
                    Scheduled Release Date (Optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={editItem.scheduledAt || ''}
                    onChange={(e) =>
                      setEditItem({ ...editItem, scheduledAt: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-mono text-[#A8A29E] mb-1">
                    Description / Synopsis
                  </label>
                  <textarea
                    rows={4}
                    maxLength={2500}
                    value={editItem.description}
                    onChange={(e) =>
                      setEditItem({ ...editItem, description: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
                  />
                </div>

                <div className="flex flex-wrap gap-6 text-xs text-[#F4F1EA]">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editItem.isPublished}
                      onChange={(e) =>
                        setEditItem({ ...editItem, isPublished: e.target.checked })
                      }
                      className="accent-[#B91C1C]"
                    />
                    <span>Published to Public Catalogue</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editItem.isSample}
                      onChange={(e) =>
                        setEditItem({ ...editItem, isSample: e.target.checked })
                      }
                      className="accent-[#B91C1C]"
                    />
                    <span>Mark as Sample / Placeholder</span>
                  </label>
                </div>

                <div className="border border-[#F4F1EA]/12 bg-[#0E0E10] p-4 flex flex-col sm:flex-row sm:items-center gap-4">
                  <div className="w-20 aspect-[3/4] bg-[#161619] border border-[#F4F1EA]/12 overflow-hidden flex items-center justify-center shrink-0">
                    {editItem.coverUrl ? (
                      <img
                        src={editItem.coverUrl}
                        alt={editItem.title || 'Book cover preview'}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-[10px] font-mono text-[#A8A29E] text-center px-1">
                        No Cover
                      </span>
                    )}
                  </div>
                  <div className="space-y-2 flex-1">
                    <p className="text-xs font-mono uppercase tracking-wider text-[#A8A29E]">
                      Book Cover / Poster
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <input
                        ref={editCoverInputRef}
                        type="file"
                        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void handleUploadEditCover(file);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => editCoverInputRef.current?.click()}
                        className="px-3.5 py-2 border border-[#F4F1EA]/25 hover:border-[#B91C1C] text-xs font-medium text-[#F4F1EA] cursor-pointer"
                      >
                        Upload Cover Image
                      </button>
                      {editItem.coverUrl && (
                        <button
                          type="button"
                          onClick={async () => {
                            const updated = {
                              ...editItem,
                              coverUrl: '',
                              coverStoragePath: '',
                            };
                            setEditItem(updated);
                            await upsertLocalRecord('catalogue', updated);
                            await reloadAllData();
                            notify(`Removed cover for "${editItem.title || editItem.id}".`);
                          }}
                          className="px-3 py-2 border border-[#F4F1EA]/15 hover:border-[#B91C1C] text-xs text-[#A8A29E] hover:text-[#F4F1EA] cursor-pointer"
                        >
                          Remove Cover
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="pt-2 flex flex-wrap gap-3">
                  <button
                    type="submit"
                    className="px-5 py-2.5 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer"
                  >
                    Save Entry
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUploadTargetId(editItem.id);
                      setTab('upload');
                    }}
                    className="px-5 py-2.5 border border-[#F4F1EA]/20 hover:border-[#F4F1EA]/50 text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer"
                  >
                    Manage Pages &amp; PDF →
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: UPLOAD STUDIO */}
      {tab === 'upload' && (
        <div className="space-y-8">
          <div className="border border-[#F4F1EA]/12 bg-[#161619] p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
            <div className="lg:col-span-6 space-y-1.5">
              <label className="block text-xs font-mono text-[#A8A29E]">
                Target Volume / Edition
              </label>
              <select
                value={uploadTargetId}
                onChange={(e) => setUploadTargetId(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
              >
                {catalogue.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.id} — {c.title} ({c.status})
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-6 flex flex-wrap items-center gap-3">
              {uploadTargetItem?.coverUrl && (
                <div className="w-10 h-14 bg-[#0E0E10] border border-[#F4F1EA]/15 overflow-hidden shrink-0">
                  <img
                    src={uploadTargetItem.coverUrl}
                    alt={uploadTargetItem.title}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <input
                ref={coverInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) runSingleUpload(file, 'cover');
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => coverInputRef.current?.click()}
                className="px-4 py-2.5 border border-[#F4F1EA]/20 hover:border-[#B91C1C] text-xs font-medium text-[#F4F1EA] cursor-pointer"
              >
                Upload Cover / Poster
              </button>
              {uploadTargetItem?.coverUrl && (
                <button
                  type="button"
                  onClick={async () => {
                    const updated = {
                      ...uploadTargetItem,
                      coverUrl: '',
                      coverStoragePath: '',
                    };
                    await upsertLocalRecord('catalogue', updated);
                    if (editItem?.id === updated.id) setEditItem(updated);
                    await reloadAllData();
                    notify(`Removed cover for "${uploadTargetItem.title}".`);
                  }}
                  className="px-3 py-2.5 border border-[#F4F1EA]/15 hover:border-[#B91C1C] text-xs text-[#A8A29E] hover:text-[#F4F1EA] cursor-pointer"
                >
                  Remove Cover
                </button>
              )}

              <input
                ref={pdfInputRef}
                type="file"
                accept=".pdf,application/pdf,application/x-pdf"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void runSingleUpload(file, 'pdf');
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => pdfInputRef.current?.click()}
                className="px-4 py-2.5 border border-[#F4F1EA]/20 hover:border-[#B91C1C] text-xs font-medium text-[#F4F1EA] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Upload PDF Edition</span>
              </button>

              {uploadTargetItem && (
                <button
                  type="button"
                  onClick={() => onNavigate(`/reader?id=${uploadTargetItem.id}`)}
                  className="px-4 py-2.5 bg-[#B91C1C] hover:bg-[#991B1B] text-xs font-medium text-[#F4F1EA] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Open in Reader</span>
                </button>
              )}
            </div>
          </div>

          {uploadTargetItem && (
            <div className="border border-[#F4F1EA]/12 bg-[#161619] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-mono uppercase tracking-wider text-[#A8A29E]">
                  Target Cross-Device Status ·{' '}
                  <span
                    className={
                      uploadTargetItem.status === 'AVAILABLE' && uploadTargetItem.isPublished
                        ? 'text-emerald-400'
                        : 'text-amber-300'
                    }
                  >
                    {uploadTargetItem.status === 'AVAILABLE' && uploadTargetItem.isPublished
                      ? 'LIVE ON ALL DEVICES'
                      : `${uploadTargetItem.status} · ${uploadTargetItem.isPublished ? 'Published' : 'Unpublished (Hidden)'}`}
                  </span>
                </p>
                <p className="text-xs text-[#A8A29E]">
                  {studioPdfUrl && !studioPdfUrl.startsWith('/api/media/')
                    ? 'Cloud PDF verified ready for readers.'
                    : studioPages.length > 0
                      ? `${studioPages.length} pages ready.`
                      : 'No Cloud PDF or manga pages uploaded yet for this entry (keep this tab open until 100%).'}
                </p>
              </div>
              {(uploadTargetItem.status !== 'AVAILABLE' || !uploadTargetItem.isPublished) && (
                <button
                  type="button"
                  onClick={() =>
                    void handleQuickToggleStatus(uploadTargetItem, 'AVAILABLE', true)
                  }
                  className="shrink-0 px-4 py-2 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer"
                >
                  Make Available &amp; Publish Live
                </button>
              )}
            </div>
          )}

          {/* Drag & Drop Page & PDF Uploader */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              handlePageFilesSelected(e.dataTransfer.files);
            }}
            className={`border-2 border-dashed p-10 text-center space-y-4 transition-colors ${
              dragActive
                ? 'border-[#B91C1C] bg-[#991B1B]/10'
                : 'border-[#F4F1EA]/20 bg-[#161619]'
            }`}
          >
            <Upload className="w-8 h-8 text-[#B91C1C] mx-auto" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-editorial text-2xl text-[#F4F1EA]">
                Drag and drop manga pages or a PDF edition here
              </p>
              <p className="text-xs text-[#A8A29E]">
                Supports JPG, JPEG, PNG, WEBP pages (max 25MB each) and PDF
                editions (max 80MB). Files for LOCKED/DRAFT/PRIVATE items
                upload to the restricted creator vault.
              </p>
            </div>
            <input
              ref={pageInputRef}
              type="file"
              multiple
              accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
              className="hidden"
              onChange={(e) => {
                handlePageFilesSelected(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => pageInputRef.current?.click()}
              className="px-6 py-2.5 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer"
            >
              Select Manga Pages or PDF
            </button>
          </div>

          {/* Active Upload Progress & Retry */}
          {uploadTasks.length > 0 && (
            <div className="border border-[#F4F1EA]/12 bg-[#161619] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-mono uppercase tracking-wider text-[#A8A29E]">
                  Upload Queue
                </h3>
                <button
                  type="button"
                  onClick={() => setUploadTasks([])}
                  className="text-xs text-[#A8A29E] hover:text-[#F4F1EA] cursor-pointer"
                >
                  Clear Queue
                </button>
              </div>
              {uploadTasks.map((task) => (
                <div key={task.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#F4F1EA] truncate">{task.fileName}</span>
                    <div className="flex items-center gap-3 font-mono tabular-nums">
                      {task.status === 'error' ? (
                        <button
                          type="button"
                          onClick={() =>
                            runSingleUpload(task.file, task.targetType, task.id)
                          }
                          className="text-[#B91C1C] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          Retry
                        </button>
                      ) : task.status === 'done' ? (
                        <span className="text-[#F4F1EA] inline-flex items-center gap-1">
                          <Check className="w-3 h-3 text-[#B91C1C]" />
                          100%
                        </span>
                      ) : (
                        <span className="text-[#A8A29E]">{task.progress}%</span>
                      )}
                    </div>
                  </div>
                  <div className="h-1 bg-[#0E0E10] w-full">
                    <div
                      className={`h-1 transition-all ${
                        task.status === 'error' ? 'bg-[#B91C1C]' : 'bg-[#F4F1EA]'
                      }`}
                      style={{ width: `${task.progress}%` }}
                    />
                  </div>
                  {task.error && (
                    <p className="text-[11px] text-[#B91C1C]">{task.error}</p>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Page Ordering & Right-to-Left Sequencer */}
          <div className="border border-[#F4F1EA]/12 bg-[#161619] p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#F4F1EA]/10 pb-4">
              <div>
                <h2 className="font-editorial text-2xl text-[#F4F1EA]">
                  Page Sequence (Right-to-Left Reading Order)
                </h2>
                <p className="text-xs text-[#A8A29E]">
                  Page 01 is the first page opened in the RTL reader.{' '}
                  {studioPdfUrl ? 'PDF Edition attached.' : 'No PDF attached.'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={reversePagesRtl}
                  disabled={studioPages.length < 2}
                  className="px-3.5 py-2 border border-[#F4F1EA]/20 text-xs text-[#F4F1EA] hover:border-[#B91C1C] disabled:opacity-40 cursor-pointer"
                >
                  Reverse RTL Order
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveStudioContent()}
                  className="px-5 py-2 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer"
                >
                  Save Manuscript Order &amp; PDF
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-mono text-[#A8A29E] mb-1">
                Reader Banner / Notice (Optional)
              </label>
              <input
                type="text"
                maxLength={400}
                value={studioNotice}
                onChange={(e) => setStudioNotice(e.target.value)}
                placeholder="e.g., Official digital edition or sample notice..."
                className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
              />
            </div>

            {loadingStudioContent ? (
              <div className="h-32 bg-[#0E0E10] animate-pulse" />
            ) : studioPages.length === 0 ? (
              <p className="text-sm text-[#A8A29E] py-6 text-center">
                No pages loaded for this edition yet. Drag and drop images above to
                begin.
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4">
                {studioPages.map((pg, idx) => (
                  <div
                    key={pg.id}
                    className="border border-[#F4F1EA]/15 bg-[#0E0E10] p-2 space-y-2"
                  >
                    <div className="aspect-[3/4] overflow-hidden bg-[#161619]">
                      <img
                        src={pg.url}
                        alt={`Page ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono text-[#A8A29E]">
                      <span>#{String(idx + 1).padStart(2, '0')}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label="Move page earlier"
                          onClick={() => movePage(idx, -1)}
                          className="p-1 hover:text-[#F4F1EA] cursor-pointer"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          aria-label="Move page later"
                          onClick={() => movePage(idx, 1)}
                          className="p-1 hover:text-[#F4F1EA] cursor-pointer"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          aria-label="Remove page"
                          onClick={() => removePage(idx)}
                          className="p-1 hover:text-[#B91C1C] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: CHARACTERS */}
      {tab === 'characters' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-5 space-y-3">
            <h2 className="font-editorial text-2xl text-[#F4F1EA]">
              Existing Profiles ({characters.length})
            </h2>
            <div className="border border-[#F4F1EA]/12 divide-y divide-[#F4F1EA]/10 bg-[#161619]">
              {characters.map((ch) => (
                <div
                  key={ch.id}
                  className="p-4 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => setCharForm(ch)}
                    className="text-left flex-1 cursor-pointer"
                  >
                    <p className="text-[11px] font-mono text-[#A8A29E]">
                      {ch.designation} · {ch.status}
                    </p>
                    <p className="font-editorial text-lg text-[#F4F1EA]">{ch.name}</p>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${ch.name}`}
                    onClick={async () => {
                      await deleteLocalRecord('characters', ch.id);
                      if (!isPasswordSession) {
                        try {
                          await deleteDoc(doc(db, 'characters', ch.id));
                        } catch (err) {
                          console.warn('Firestore character delete skipped:', err);
                        }
                      }
                      await reloadAllData();
                      notify(`Deleted character ${ch.name}.`);
                    }}
                    className="p-2 text-[#A8A29E] hover:text-[#B91C1C] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <form
            onSubmit={handleSaveCharacter}
            className="lg:col-span-7 border border-[#F4F1EA]/12 bg-[#161619] p-6 space-y-4"
          >
            <h2 className="font-editorial text-2xl text-[#F4F1EA]">
              {charForm.id ? `Edit Character: ${charForm.id}` : 'Add Character Profile'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <input
                type="text"
                placeholder="Character Name"
                value={charForm.name || ''}
                onChange={(e) => setCharForm({ ...charForm, name: e.target.value })}
                className="px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
                required
              />
              <input
                type="text"
                placeholder="Designation (e.g., SUBJECT — 01)"
                value={charForm.designation || ''}
                onChange={(e) =>
                  setCharForm({ ...charForm, designation: e.target.value })
                }
                className="px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
              />
              <input
                type="text"
                placeholder="Role"
                value={charForm.role || ''}
                onChange={(e) => setCharForm({ ...charForm, role: e.target.value })}
                className="px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
              />
              <input
                type="text"
                placeholder="Affiliation"
                value={charForm.affiliation || ''}
                onChange={(e) =>
                  setCharForm({ ...charForm, affiliation: e.target.value })
                }
                className="px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
              />
            </div>

            <textarea
              rows={3}
              placeholder="Public biography summary..."
              value={charForm.summary || ''}
              onChange={(e) =>
                setCharForm({ ...charForm, summary: e.target.value })
              }
              className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
            />

            <label className="flex items-center gap-2 text-xs text-[#F4F1EA] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(charForm.spoilerWarning)}
                onChange={(e) =>
                  setCharForm({ ...charForm, spoilerWarning: e.target.checked })
                }
                className="accent-[#B91C1C]"
              />
              <span>Enable Spoiler Warning Gate</span>
            </label>

            {charForm.spoilerWarning && (
              <textarea
                rows={3}
                placeholder="Spoiler-protected plot details..."
                value={charForm.spoilerDetails || ''}
                onChange={(e) =>
                  setCharForm({ ...charForm, spoilerDetails: e.target.value })
                }
                className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
              />
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <select
                value={charForm.status || 'AVAILABLE'}
                onChange={(e) =>
                  setCharForm({
                    ...charForm,
                    status: e.target.value as ContentStatus,
                  })
                }
                className="px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
              >
                <option value="AVAILABLE">AVAILABLE</option>
                <option value="COMING SOON">COMING SOON</option>
                <option value="LOCKED">LOCKED</option>
                <option value="DRAFT">DRAFT</option>
                <option value="PRIVATE">PRIVATE</option>
              </select>
              <div className="border border-[#F4F1EA]/12 bg-[#0E0E10] p-3 flex items-center gap-3">
                <div className="w-12 h-16 bg-[#161619] border border-[#F4F1EA]/12 overflow-hidden flex items-center justify-center shrink-0">
                  {charForm.imageUrl ? (
                    <img
                      src={charForm.imageUrl}
                      alt={charForm.name || 'Portrait preview'}
                      className="w-full h-full object-cover object-top"
                    />
                  ) : (
                    <span className="text-[9px] font-mono text-[#A8A29E] text-center">
                      No Img
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    ref={charPortraitInputRef}
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleUploadCharacterPortrait(file);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => charPortraitInputRef.current?.click()}
                    className="px-3 py-1.5 border border-[#F4F1EA]/25 hover:border-[#B91C1C] text-xs font-medium text-[#F4F1EA] cursor-pointer"
                  >
                    Upload Portrait
                  </button>
                  {charForm.imageUrl && (
                    <button
                      type="button"
                      onClick={() => setCharForm({ ...charForm, imageUrl: '' })}
                      className="px-2.5 py-1.5 border border-[#F4F1EA]/15 hover:border-[#B91C1C] text-xs text-[#A8A29E] hover:text-[#F4F1EA] cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </div>

            <input
              type="text"
              placeholder="Portrait Image URL (Optional)"
              value={charForm.imageUrl || ''}
              onChange={(e) =>
                setCharForm({ ...charForm, imageUrl: e.target.value })
              }
              className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
            />

            <button
              type="submit"
              className="px-5 py-2.5 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer"
            >
              Save Character Profile
            </button>
          </form>
        </div>
      )}

      {/* TAB 4: MNEMOSYNE ARCHIVE */}
      {tab === 'archive' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-5 space-y-3">
            <h2 className="font-editorial text-2xl text-[#F4F1EA]">
              Archive Dossiers ({archiveFiles.length})
            </h2>
            <div className="border border-[#F4F1EA]/12 divide-y divide-[#F4F1EA]/10 bg-[#161619]">
              {archiveFiles.map((af) => (
                <div
                  key={af.id}
                  className="p-4 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => setArchiveForm(af)}
                    className="text-left flex-1 cursor-pointer"
                  >
                    <p className="text-[11px] font-mono text-[#A8A29E]">
                      {af.code} · {af.classification} · {af.status}
                    </p>
                    <p className="font-editorial text-lg text-[#F4F1EA]">{af.title}</p>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${af.title}`}
                    onClick={async () => {
                      await deleteLocalRecord('archiveFiles', af.id);
                      if (!isPasswordSession) {
                        try {
                          await deleteDoc(doc(db, 'archiveFiles', af.id));
                        } catch (err) {
                          console.warn('Firestore archive delete skipped:', err);
                        }
                      }
                      await reloadAllData();
                      notify(`Deleted archive record ${af.code}.`);
                    }}
                    className="p-2 text-[#A8A29E] hover:text-[#B91C1C] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <form
            onSubmit={handleSaveArchiveFile}
            className="lg:col-span-7 border border-[#F4F1EA]/12 bg-[#161619] p-6 space-y-4"
          >
            <h2 className="font-editorial text-2xl text-[#F4F1EA]">
              {archiveForm.id ? `Edit Dossier: ${archiveForm.code}` : 'Add Archive Dossier'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <input
                type="text"
                placeholder="File Code (e.g., MNM-SUBJ-002)"
                value={archiveForm.code || ''}
                onChange={(e) =>
                  setArchiveForm({ ...archiveForm, code: e.target.value })
                }
                className="px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
                required
              />
              <input
                type="text"
                placeholder="Dossier Title"
                value={archiveForm.title || ''}
                onChange={(e) =>
                  setArchiveForm({ ...archiveForm, title: e.target.value })
                }
                className="px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
                required
              />
              <select
                value={archiveForm.category || 'document'}
                onChange={(e) =>
                  setArchiveForm({
                    ...archiveForm,
                    category: e.target.value as ArchiveCategory,
                  })
                }
                className="px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
              >
                <option value="subject">Subject File</option>
                <option value="evidence">Evidence</option>
                <option value="timeline">Timeline</option>
                <option value="location">Location</option>
                <option value="document">Classified Document</option>
              </select>
              <select
                value={archiveForm.classification || 'DECLASSIFIED'}
                onChange={(e) =>
                  setArchiveForm({
                    ...archiveForm,
                    classification: e.target.value as ArchiveClassification,
                  })
                }
                className="px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
              >
                <option value="DECLASSIFIED">DECLASSIFIED</option>
                <option value="REDACTED">REDACTED</option>
                <option value="EYES ONLY">EYES ONLY</option>
              </select>
            </div>

            <textarea
              rows={2}
              placeholder="Summary"
              value={archiveForm.summary || ''}
              onChange={(e) =>
                setArchiveForm({ ...archiveForm, summary: e.target.value })
              }
              className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
            />
            <textarea
              rows={3}
              placeholder="Detailed archival notes"
              value={archiveForm.details || ''}
              onChange={(e) =>
                setArchiveForm({ ...archiveForm, details: e.target.value })
              }
              className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <select
                value={archiveForm.status || 'AVAILABLE'}
                onChange={(e) =>
                  setArchiveForm({
                    ...archiveForm,
                    status: e.target.value as ContentStatus,
                  })
                }
                className="px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
              >
                <option value="AVAILABLE">AVAILABLE</option>
                <option value="LOCKED">LOCKED</option>
                <option value="COMING SOON">COMING SOON</option>
                <option value="DRAFT">DRAFT</option>
                <option value="PRIVATE">PRIVATE</option>
              </select>
              <input
                type="text"
                placeholder="Date Label"
                value={archiveForm.dateLabel || ''}
                onChange={(e) =>
                  setArchiveForm({ ...archiveForm, dateLabel: e.target.value })
                }
                className="px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
              />
            </div>

            <button
              type="submit"
              className="px-5 py-2.5 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer"
            >
              Save Archive Dossier
            </button>
          </form>
        </div>
      )}

      {/* TAB 5: NEWSROOM */}
      {tab === 'newsroom' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-5 space-y-3">
            <h2 className="font-editorial text-2xl text-[#F4F1EA]">
              Announcements ({announcements.length})
            </h2>
            <div className="border border-[#F4F1EA]/12 divide-y divide-[#F4F1EA]/10 bg-[#161619]">
              {announcements.map((a) => (
                <div
                  key={a.id}
                  className="p-4 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => setNewsForm(a)}
                    className="text-left flex-1 cursor-pointer"
                  >
                    <p className="text-[11px] font-mono text-[#A8A29E]">
                      {a.category} · {a.releaseDate}
                    </p>
                    <p className="font-editorial text-lg text-[#F4F1EA]">{a.title}</p>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${a.title}`}
                    onClick={async () => {
                      await deleteLocalRecord('announcements', a.id);
                      if (!isPasswordSession) {
                        try {
                          await deleteDoc(doc(db, 'announcements', a.id));
                        } catch (err) {
                          console.warn('Firestore announcement delete skipped:', err);
                        }
                      }
                      await reloadAllData();
                      notify('Deleted announcement.');
                    }}
                    className="p-2 text-[#A8A29E] hover:text-[#B91C1C] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <form
            onSubmit={handleSaveAnnouncement}
            className="lg:col-span-7 border border-[#F4F1EA]/12 bg-[#161619] p-6 space-y-4"
          >
            <h2 className="font-editorial text-2xl text-[#F4F1EA]">
              Publish Newsroom Dispatch
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <select
                value={newsForm.category || 'ANNOUNCEMENT'}
                onChange={(e) =>
                  setNewsForm({
                    ...newsForm,
                    category: e.target.value as AnnouncementCategory,
                  })
                }
                className="px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
              >
                <option value="ANNOUNCEMENT">ANNOUNCEMENT</option>
                <option value="RELEASE">RELEASE</option>
                <option value="PRODUCTION">PRODUCTION</option>
                <option value="EVENT">EVENT</option>
              </select>
              <input
                type="text"
                placeholder="Release / Dispatch Date"
                value={newsForm.releaseDate || ''}
                onChange={(e) =>
                  setNewsForm({ ...newsForm, releaseDate: e.target.value })
                }
                className="px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
              />
            </div>
            <input
              type="text"
              placeholder="Announcement Headline"
              value={newsForm.title || ''}
              onChange={(e) => setNewsForm({ ...newsForm, title: e.target.value })}
              className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
              required
            />
            <input
              type="text"
              placeholder="Short Excerpt"
              value={newsForm.excerpt || ''}
              onChange={(e) =>
                setNewsForm({ ...newsForm, excerpt: e.target.value })
              }
              className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
            />
            <textarea
              rows={4}
              placeholder="Full announcement body..."
              value={newsForm.body || ''}
              onChange={(e) => setNewsForm({ ...newsForm, body: e.target.value })}
              className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
            />
            <label className="flex items-center gap-2 text-xs text-[#F4F1EA] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(newsForm.isPinned)}
                onChange={(e) =>
                  setNewsForm({ ...newsForm, isPinned: e.target.checked })
                }
                className="accent-[#B91C1C]"
              />
              <span>Pin dispatch to top of Newsroom</span>
            </label>
            <button
              type="submit"
              className="px-5 py-2.5 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer"
            >
              Publish Dispatch
            </button>
          </form>
        </div>
      )}

      {/* TAB 6: READER ZONE ADMIN */}
      {tab === 'reader-zone' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <form
            onSubmit={handleCreatePoll}
            className="border border-[#F4F1EA]/12 bg-[#161619] p-6 space-y-4"
          >
            <h2 className="font-editorial text-2xl text-[#F4F1EA]">
              Create Community Poll ({polls.length} existing)
            </h2>
            <input
              type="text"
              placeholder="Poll Question"
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value)}
              className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
              required
            />
            <textarea
              rows={4}
              placeholder="One option per line (2–6 options)"
              value={pollOptionsText}
              onChange={(e) => setPollOptionsText(e.target.value)}
              className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
            />
            <button
              type="submit"
              className="px-5 py-2.5 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer"
            >
              Publish Poll
            </button>
          </form>

          <form
            onSubmit={handleCreateChallenge}
            className="border border-[#F4F1EA]/12 bg-[#161619] p-6 space-y-4"
          >
            <h2 className="font-editorial text-2xl text-[#F4F1EA]">
              Create Mystery Challenge ({challenges.length} existing)
            </h2>
            <div className="grid grid-cols-2 gap-4">
              <input
                type="text"
                placeholder="Cipher Code"
                value={challengeCode}
                onChange={(e) => setChallengeCode(e.target.value)}
                className="px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
                required
              />
              <input
                type="text"
                placeholder="Challenge Title"
                value={challengeTitle}
                onChange={(e) => setChallengeTitle(e.target.value)}
                className="px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
                required
              />
            </div>
            <textarea
              rows={3}
              placeholder="Mystery prompt..."
              value={challengePrompt}
              onChange={(e) => setChallengePrompt(e.target.value)}
              className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
              required
            />
            <input
              type="text"
              placeholder="Optional Hint"
              value={challengeHint}
              onChange={(e) => setChallengeHint(e.target.value)}
              className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
            />
            <input
              type="text"
              placeholder="Correct Answer (hashed with SHA-256 before saving)"
              value={challengeAnswer}
              onChange={(e) => setChallengeAnswer(e.target.value)}
              className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
              required
            />
            <button
              type="submit"
              className="px-5 py-2.5 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer"
            >
              Publish Mystery Challenge
            </button>
          </form>
        </div>
      )}

      {/* TAB: RATINGS & WATCH ANALYTICS */}
      {tab === 'analytics' && (
        <div className="space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-mono uppercase tracking-wider text-[#B91C1C] inline-flex items-center gap-1.5">
                <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Public Readership &amp; Reception</span>
              </p>
              <h2 className="font-editorial text-3xl text-[#F4F1EA]">
                Watches, Unique Readers &amp; Star Ratings
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setAnalyticsFilter('active')}
                className={`px-3.5 py-2 text-xs font-medium border cursor-pointer ${
                  analyticsFilter === 'active'
                    ? 'bg-[#B91C1C] border-[#B91C1C] text-[#F4F1EA]'
                    : 'bg-[#161619] border-[#F4F1EA]/15 text-[#A8A29E] hover:text-[#F4F1EA]'
                }`}
              >
                Watched / Available
              </button>
              <button
                type="button"
                onClick={() => setAnalyticsFilter('all')}
                className={`px-3.5 py-2 text-xs font-medium border cursor-pointer ${
                  analyticsFilter === 'all'
                    ? 'bg-[#B91C1C] border-[#B91C1C] text-[#F4F1EA]'
                    : 'bg-[#161619] border-[#F4F1EA]/15 text-[#A8A29E] hover:text-[#F4F1EA]'
                }`}
              >
                All Catalogue
              </button>
              <button
                type="button"
                disabled={loadingAnalytics}
                onClick={() => void loadCreatorAnalytics()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#F4F1EA]/20 hover:border-[#F4F1EA]/50 text-xs text-[#F4F1EA] cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{loadingAnalytics ? 'Refreshing...' : 'Refresh'}</span>
              </button>
            </div>
          </div>

          {/* Per-Edition Watch & Rating Table */}
          <div className="border border-[#F4F1EA]/12 bg-[#161619] overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#F4F1EA]/10 text-[11px] font-mono uppercase tracking-wider text-[#A8A29E]">
                  <th className="py-3 px-4">Edition</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Watches</th>
                  <th className="py-3 px-4 text-right">Unique Readers</th>
                  <th className="py-3 px-4 text-right">Rating</th>
                  <th className="py-3 px-4 text-right">Last Watched</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F4F1EA]/10 text-sm">
                {catalogue
                  .filter((item) => {
                    const stats = editionMetrics[item.id];
                    if (analyticsFilter === 'all') return true;
                    return (
                      item.status === 'AVAILABLE' ||
                      (stats && (stats.views > 0 || stats.ratingCount > 0))
                    );
                  })
                  .sort((a, b) => {
                    const sa = editionMetrics[a.id]?.views || 0;
                    const sb = editionMetrics[b.id]?.views || 0;
                    return sb - sa;
                  })
                  .map((item) => {
                    const stats = editionMetrics[item.id] || {
                      views: 0,
                      uniqueViewers: 0,
                      lastViewedAt: '',
                      ratingCount: 0,
                      averageRating: 0,
                    };
                    return (
                      <tr key={item.id} className="hover:bg-[#1A1A1F]">
                        <td className="py-3 px-4">
                          <p className="font-editorial text-lg text-[#F4F1EA]">
                            {item.category === 'volume'
                              ? `Vol. ${String(item.number).padStart(2, '0')} — ${item.title}`
                              : item.title}
                          </p>
                          <p className="text-[11px] font-mono text-[#A8A29E]">
                            {item.id} · {item.arcTitle}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs font-mono text-[#A8A29E]">
                          {item.status}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#F4F1EA]">
                          {stats.views}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#A8A29E]">
                          {stats.uniqueViewers}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#F4F1EA]">
                          {stats.ratingCount > 0 ? (
                            <span className="inline-flex items-center justify-end gap-1">
                              <Star className="w-3.5 h-3.5 fill-[#B91C1C] text-[#B91C1C]" aria-hidden="true" />
                              <span>
                                {stats.averageRating.toFixed(1)} ({stats.ratingCount})
                              </span>
                            </span>
                          ) : (
                            <span className="text-[#A8A29E]/60">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right text-xs font-mono tabular-nums text-[#A8A29E]">
                          {stats.lastViewedAt
                            ? new Date(stats.lastViewedAt).toLocaleDateString()
                            : '—'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              onNavigate(`/reader?id=${encodeURIComponent(item.id)}`)
                            }
                            className="inline-flex items-center gap-1 text-xs font-mono text-[#B91C1C] hover:underline cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Open</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>

          {/* Individual Reader Ratings Feed */}
          <div className="border border-[#F4F1EA]/12 bg-[#161619] p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#F4F1EA]/10 pb-3">
              <h3 className="font-editorial text-2xl text-[#F4F1EA]">
                Individual Reader Ratings ({readerRatings.length})
              </h3>
              <span className="text-xs font-mono text-[#A8A29E]">
                Newest submissions first
              </span>
            </div>

            {readerRatings.length === 0 ? (
              <p className="text-sm text-[#A8A29E] py-6">
                No reader ratings submitted yet. Public visitors can rate any edition directly inside the Reader page.
              </p>
            ) : (
              <div className="divide-y divide-[#F4F1EA]/10 max-h-[460px] overflow-y-auto">
                {readerRatings.map((r) => {
                  const matched = catalogue.find((c) => c.id === r.itemId);
                  return (
                    <div
                      key={r.id}
                      className="py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-medium text-[#F4F1EA]">
                            {r.authorName}
                          </span>
                          <span className="text-[#A8A29E]" aria-hidden="true">·</span>
                          <span className="font-mono text-[#A8A29E]">
                            {matched ? matched.title : r.itemId}
                          </span>
                          <span className="text-[#A8A29E]" aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-[#B91C1C]">
                            {'★'.repeat(Math.max(1, Math.min(5, Math.round(r.rating))))}{' '}
                            ({r.rating}/5)
                          </span>
                        </div>
                        {r.comment && (
                          <p className="text-sm text-[#F4F1EA]/85 leading-relaxed">
                            {r.comment}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleDeleteReaderRating(r)}
                        title="Remove rating"
                        className="p-2 border border-[#F4F1EA]/15 text-[#A8A29E] hover:text-[#B91C1C] shrink-0 self-start cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 7: ABOUT & PEN NAME */}
      {tab === 'about' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <form
            onSubmit={handleSaveAbout}
            className="lg:col-span-7 border border-[#F4F1EA]/12 bg-[#161619] p-6 space-y-4"
          >
            <h2 className="font-editorial text-2xl text-[#F4F1EA]">
              Editable Pen Name &amp; Universe Settings
            </h2>

            <div>
              <label className="block text-xs font-mono text-[#A8A29E] mb-1">
                Creator Pen Name
              </label>
              <input
                type="text"
                maxLength={100}
                value={aboutForm.creatorPenName}
                onChange={(e) =>
                  setAboutForm({ ...aboutForm, creatorPenName: e.target.value })
                }
                className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-mono text-[#A8A29E] mb-1">
                  Creator Role
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={aboutForm.creatorRole}
                  onChange={(e) =>
                    setAboutForm({ ...aboutForm, creatorRole: e.target.value })
                  }
                  className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
                />
              </div>
              <div>
                <label className="block text-xs font-mono text-[#A8A29E] mb-1">
                  Publisher Imprint
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={aboutForm.publisherImprint}
                  onChange={(e) =>
                    setAboutForm({
                      ...aboutForm,
                      publisherImprint: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-mono text-[#A8A29E] mb-1">
                Featured Volume on Home Page
              </label>
              <select
                value={aboutForm.featuredVolumeId}
                onChange={(e) =>
                  setAboutForm({
                    ...aboutForm,
                    featuredVolumeId: e.target.value,
                  })
                }
                className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
              >
                {catalogue.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.id} — {c.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-mono text-[#A8A29E] mb-1">
                Creator Biography
              </label>
              <textarea
                rows={4}
                maxLength={3000}
                value={aboutForm.creatorBio}
                onChange={(e) =>
                  setAboutForm({ ...aboutForm, creatorBio: e.target.value })
                }
                className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
              />
            </div>

            <div>
              <label className="block text-xs font-mono text-[#A8A29E] mb-1">
                Author Statement
              </label>
              <textarea
                rows={3}
                maxLength={2000}
                value={aboutForm.creatorStatement}
                onChange={(e) =>
                  setAboutForm({
                    ...aboutForm,
                    creatorStatement: e.target.value,
                  })
                }
                className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
              />
            </div>

            <button
              type="submit"
              className="px-5 py-2.5 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer"
            >
              Save About &amp; Settings
            </button>
          </form>

          <div className="lg:col-span-5 space-y-6">
            <div className="border border-[#F4F1EA]/12 bg-[#161619] p-6 space-y-3">
              <div className="flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-[#B91C1C]" aria-hidden="true" />
                <h2 className="font-editorial text-2xl text-[#F4F1EA]">
                  Creator Access
                </h2>
              </div>
              <p className="text-xs text-[#A8A29E] leading-relaxed">
                Password protection is active for Creator Studio. Changes made in this session are saved automatically for this browser.
              </p>
            </div>

            {!isPasswordSession && (
              <form
                onSubmit={handleGrantCoCreator}
                className="border border-[#F4F1EA]/12 bg-[#161619] p-6 space-y-4 h-fit"
              >
                <h2 className="font-editorial text-2xl text-[#F4F1EA]">
                  Authorize Co-Creator Account
                </h2>
                <p className="text-xs text-[#A8A29E] leading-relaxed">
                  Grant Firestore creator access to another verified Google user by
                  entering their Firebase Auth UID.
                </p>
                <input
                  type="text"
                  placeholder="Firebase Auth UID"
                  value={newAdminUid}
                  onChange={(e) => setNewAdminUid(e.target.value)}
                  className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
                  required
                />
                <input
                  type="email"
                  placeholder="Creator Email"
                  value={newAdminEmail}
                  onChange={(e) => setNewAdminEmail(e.target.value)}
                  className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
                  required
                />
                <input
                  type="text"
                  placeholder="Role Label"
                  value={newAdminLabel}
                  onChange={(e) => setNewAdminLabel(e.target.value)}
                  className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
                />
                <button
                  type="submit"
                  className="px-5 py-2.5 border border-[#B91C1C] hover:bg-[#B91C1C] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer"
                >
                  Grant Creator Role
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
