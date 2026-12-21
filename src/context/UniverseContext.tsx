import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  CREATOR_BOOTSTRAP_EMAIL,
  db,
  firebaseConfig,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import {
  buildCanonicalCatalogue,
  DEFAULT_SITE_CONFIG,
  LOCKED_MEMORY_MESSAGE,
  SAMPLE_ANNOUNCEMENTS,
  SAMPLE_ARCHIVE_FILES,
  SAMPLE_CHALLENGES,
  SAMPLE_CHARACTERS,
  SAMPLE_POLLS,
  SAMPLE_VOL1_CONTENT,
} from '../data/canonicalCatalogue';
import {
  applyCollectionOverrides,
  getCatalogueContentLocal,
  loadAllLocalOverrides,
  resolveStoredPdfUrl,
} from '../utils/mediaStorage';
import {
  fetchPageDataUrlFromFirestore,
  fetchPdfBlobUrlFromFirestore,
  fetchPublicMediaUrl,
  isCloudMediaRef,
} from '../utils/cloudMedia';
import type {
  Announcement,
  ArchiveFile,
  CatalogueContent,
  CatalogueItem,
  CharacterProfile,
  MysteryChallenge,
  ReaderPoll,
  ReaderTheory,
  SiteConfig,
} from '../types';

export interface ContentFetchResult {
  locked: boolean;
  message?: string;
  content?: CatalogueContent;
}

interface UniverseContextValue {
  authReady: boolean;
  user: User | null;
  isCreator: boolean;
  isCloudAdmin: boolean;
  loading: boolean;
  loadError: string | null;
  isUsingFallbackCatalogue: boolean;
  catalogue: CatalogueItem[];
  characters: CharacterProfile[];
  archiveFiles: ArchiveFile[];
  announcements: Announcement[];
  theories: ReaderTheory[];
  polls: ReaderPoll[];
  challenges: MysteryChallenge[];
  siteConfig: SiteConfig;
  signInWithGoogle: () => Promise<void>;
  signInWithPassword: (password: string) => Promise<{ success: boolean; error?: string }>;
  setCustomCreatorPassword: (newPass: string) => void;
  signOutUser: () => Promise<void>;
  reloadAllData: () => Promise<void>;
  fetchItemContent: (item: CatalogueItem) => Promise<ContentFetchResult>;
  seedCanonicalCatalogueToFirestore: () => Promise<void>;
}

const UniverseContext = createContext<UniverseContextValue | undefined>(undefined);

const DEFAULT_CREATOR_PASSWORD = 'daksh';

const CREATOR_MOCK_USER = {
  uid: 'creator-daksh-bootstrap',
  email: '',
  displayName: 'Creator Studio',
  emailVerified: true,
  getIdToken: async () => '',
} as unknown as User;

const PUBLIC_STATUSES = ['AVAILABLE', 'COMING SOON', 'LOCKED'];

const REST_BASE = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents`;

function withTimeout<T>(promise: Promise<T>, ms: number, label = 'timeout'): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(label)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function decodeRestValue(val: unknown): unknown {
  if (!val || typeof val !== 'object') return undefined;
  const v = val as Record<string, unknown>;
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) {
    const arr = (v.arrayValue as { values?: unknown[] })?.values || [];
    return arr.map((item) => decodeRestValue(item));
  }
  if ('mapValue' in v) {
    const fields = (v.mapValue as { fields?: Record<string, unknown> })?.fields || {};
    const out: Record<string, unknown> = {};
    for (const [k, fv] of Object.entries(fields)) {
      out[k] = decodeRestValue(fv);
    }
    return out;
  }
  return undefined;
}

function decodeRestDocument(docObj: { fields?: Record<string, unknown> }): Record<string, unknown> {
  const fields = docObj.fields || {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeRestValue(v);
  }
  return out;
}

async function firestoreRestPublicQuery<T>(
  collectionId: string,
  requirePublicStatus: boolean,
  rowLimit: number,
): Promise<T[] | null> {
  try {
    const pubFilter = {
      fieldFilter: {
        field: { fieldPath: 'isPublished' },
        op: 'EQUAL',
        value: { booleanValue: true },
      },
    };
    const statusFilter = {
      fieldFilter: {
        field: { fieldPath: 'status' },
        op: 'IN',
        value: {
          arrayValue: {
            values: PUBLIC_STATUSES.map((s) => ({ stringValue: s })),
          },
        },
      },
    };
    const res = await withTimeout(
      fetch(`${REST_BASE}:runQuery?key=${firebaseConfig.apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId }],
            where: requirePublicStatus
              ? { compositeFilter: { op: 'AND', filters: [pubFilter, statusFilter] } }
              : pubFilter,
            limit: rowLimit,
          },
        }),
      }),
      6000,
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ document?: { fields?: Record<string, unknown> } }>;
    return rows
      .filter((r) => Boolean(r.document))
      .map((r) => decodeRestDocument(r.document!) as T);
  } catch {
    return null;
  }
}

async function firestoreRestGetDoc<T>(docPath: string): Promise<T | null> {
  try {
    const res = await withTimeout(
      fetch(`${REST_BASE}/${docPath}?key=${firebaseConfig.apiKey}`),
      6000,
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { fields?: Record<string, unknown> };
    if (!json.fields) return null;
    return decodeRestDocument(json) as T;
  } catch {
    return null;
  }
}

function sortCatalogueItems(items: CatalogueItem[]): CatalogueItem[] {
  const rank: Record<string, number> = {
    volume: 1,
    spinoff: 2,
    oneshot: 3,
    ova: 4,
    archive: 5,
  };
  return [...items].sort((a, b) => {
    if (a.category !== b.category) {
      return (rank[a.category] ?? 9) - (rank[b.category] ?? 9);
    }
    return a.number - b.number;
  });
}

const mediaReachabilityCache = new Map<string, boolean>();

async function isMediaUrlReachable(url: string): Promise<boolean> {
  if (!url) return false;
  if (isCloudMediaRef(url)) return true;
  if (url.startsWith('/src/assets/')) return false;
  if (!url.startsWith('/api/media/')) return true;

  if (mediaReachabilityCache.has(url)) {
    return mediaReachabilityCache.get(url)!;
  }

  try {
    const res = await withTimeout(
      fetch(url, { method: 'GET', headers: { Range: 'bytes=0-0' } }),
      3000,
    );
    const contentType = (res.headers.get('Content-Type') || '').toLowerCase();
    const ok =
      (res.ok || res.status === 206) && !contentType.includes('text/html');
    mediaReachabilityCache.set(url, ok);
    return ok;
  } catch {
    mediaReachabilityCache.set(url, false);
    return false;
  }
}

export const UniverseProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isCreator, setIsCreator] = useState(false);
  const [loading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isUsingFallbackCatalogue, setIsUsingFallbackCatalogue] = useState(false);

  const [catalogue, setCatalogue] = useState<CatalogueItem[]>(() =>
    buildCanonicalCatalogue(),
  );
  const [characters, setCharacters] = useState<CharacterProfile[]>(SAMPLE_CHARACTERS);
  const [archiveFiles, setArchiveFiles] = useState<ArchiveFile[]>(SAMPLE_ARCHIVE_FILES);
  const [announcements, setAnnouncements] = useState<Announcement[]>(SAMPLE_ANNOUNCEMENTS);
  const [theories, setTheories] = useState<ReaderTheory[]>([]);
  const [polls, setPolls] = useState<ReaderPoll[]>(SAMPLE_POLLS);
  const [challenges, setChallenges] = useState<MysteryChallenge[]>(SAMPLE_CHALLENGES);
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);

  useEffect(() => {
    // Check if creator passcode session is active
    const savedPassAuth = localStorage.getItem('tmt_creator_pass_auth') === 'true';
    if (savedPassAuth) {
      setUser(CREATOR_MOCK_USER);
      setIsCreator(true);
      setAuthReady(true);
      return;
    }

    const fallbackTimer = setTimeout(() => {
      setAuthReady(true);
    }, 1500);

    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      // If a real verified creator Google session is active, prefer it over passcode mode
      if (
        nextUser &&
        nextUser.emailVerified &&
        nextUser.email?.toLowerCase() === CREATOR_BOOTSTRAP_EMAIL.toLowerCase()
      ) {
        localStorage.removeItem('tmt_creator_pass_auth');
        setUser(nextUser);
        setIsCreator(true);
        clearTimeout(fallbackTimer);
        setAuthReady(true);
        return;
      }

      // If creator passcode session is active, keep creator clearance
      if (localStorage.getItem('tmt_creator_pass_auth') === 'true') {
        setUser(CREATOR_MOCK_USER);
        setIsCreator(true);
        clearTimeout(fallbackTimer);
        setAuthReady(true);
        return;
      }

      setUser(nextUser);
      if (!nextUser) {
        setIsCreator(false);
        clearTimeout(fallbackTimer);
        setAuthReady(true);
        return;
      }

      if (
        nextUser.email?.toLowerCase() === CREATOR_BOOTSTRAP_EMAIL.toLowerCase()
      ) {
        setIsCreator(true);
        clearTimeout(fallbackTimer);
        setAuthReady(true);
        return;
      }

      try {
        const adminSnap = await withTimeout(
          getDoc(doc(db, 'admins', nextUser.uid)),
          3000,
        );
        setIsCreator(adminSnap.exists() && nextUser.emailVerified);
      } catch {
        setIsCreator(false);
      } finally {
        clearTimeout(fallbackTimer);
        setAuthReady(true);
      }
    });

    return () => {
      clearTimeout(fallbackTimer);
      unsubscribe();
    };
  }, []);

  const reloadAllData = useCallback(async () => {
    if (!authReady) return;
    setLoadError(null);

    const catQuery = isCreator
      ? query(collection(db, 'catalogue'), limit(200))
      : query(
          collection(db, 'catalogue'),
          where('isPublished', '==', true),
          where('status', 'in', PUBLIC_STATUSES),
          limit(200),
        );
    const charQuery = isCreator
      ? query(collection(db, 'characters'), limit(100))
      : query(
          collection(db, 'characters'),
          where('isPublished', '==', true),
          where('status', 'in', PUBLIC_STATUSES),
          limit(100),
        );
    const archQuery = isCreator
      ? query(collection(db, 'archiveFiles'), limit(150))
      : query(
          collection(db, 'archiveFiles'),
          where('isPublished', '==', true),
          where('status', 'in', PUBLIC_STATUSES),
          limit(150),
        );
    const newsQuery = isCreator
      ? query(collection(db, 'announcements'), limit(100))
      : query(
          collection(db, 'announcements'),
          where('isPublished', '==', true),
          limit(100),
        );
    const theoryQuery = isCreator
      ? query(
          collection(db, 'readerTheories'),
          orderBy('createdAt', 'desc'),
          limit(80),
        )
      : query(
          collection(db, 'readerTheories'),
          where('isPublished', '==', true),
          limit(80),
        );
    const pollQuery = isCreator
      ? query(collection(db, 'polls'), limit(30))
      : query(collection(db, 'polls'), where('isPublished', '==', true), limit(30));
    const challengeQuery = isCreator
      ? query(collection(db, 'challenges'), limit(40))
      : query(
          collection(db, 'challenges'),
          where('isPublished', '==', true),
          limit(40),
        );

    const fetchWithRestFallback = async <T,>(
      sdkPromise: Promise<T[]>,
      restLoader: () => Promise<T[] | null>,
    ): Promise<T[] | null> => {
      try {
        return await withTimeout(sdkPromise, 6000);
      } catch {
        if (!isCreator) {
          return await restLoader();
        }
        return null;
      }
    };

    const [
      catRes,
      charRes,
      archRes,
      newsRes,
      theoryRes,
      pollRes,
      challengeRes,
      configRes,
    ] = await Promise.allSettled([
      fetchWithRestFallback<CatalogueItem>(
        getDocs(catQuery).then((s) => s.docs.map((d) => d.data() as CatalogueItem)),
        () => firestoreRestPublicQuery<CatalogueItem>('catalogue', true, 200),
      ),
      fetchWithRestFallback<CharacterProfile>(
        getDocs(charQuery).then((s) => s.docs.map((d) => d.data() as CharacterProfile)),
        () => firestoreRestPublicQuery<CharacterProfile>('characters', true, 100),
      ),
      fetchWithRestFallback<ArchiveFile>(
        getDocs(archQuery).then((s) => s.docs.map((d) => d.data() as ArchiveFile)),
        () => firestoreRestPublicQuery<ArchiveFile>('archiveFiles', true, 150),
      ),
      fetchWithRestFallback<Announcement>(
        getDocs(newsQuery).then((s) => s.docs.map((d) => d.data() as Announcement)),
        () => firestoreRestPublicQuery<Announcement>('announcements', false, 100),
      ),
      fetchWithRestFallback<ReaderTheory>(
        getDocs(theoryQuery).then((s) => s.docs.map((d) => d.data() as ReaderTheory)),
        () => firestoreRestPublicQuery<ReaderTheory>('readerTheories', false, 80),
      ),
      fetchWithRestFallback<ReaderPoll>(
        getDocs(pollQuery).then((s) => s.docs.map((d) => d.data() as ReaderPoll)),
        () => firestoreRestPublicQuery<ReaderPoll>('polls', false, 30),
      ),
      fetchWithRestFallback<MysteryChallenge>(
        getDocs(challengeQuery).then((s) =>
          s.docs.map((d) => d.data() as MysteryChallenge),
        ),
        () => firestoreRestPublicQuery<MysteryChallenge>('challenges', false, 40),
      ),
      (async (): Promise<SiteConfig | null> => {
        try {
          const snap = await withTimeout(
            getDoc(doc(db, 'siteConfig', 'universe')),
            6000,
          );
          return snap.exists() ? (snap.data() as SiteConfig) : null;
        } catch {
          return await firestoreRestGetDoc<SiteConfig>('siteConfig/universe');
        }
      })(),
    ]);

    const localOverrides = await loadAllLocalOverrides();

    const loadedConfig =
      configRes.status === 'fulfilled' ? configRes.value : null;
    const hasSeededConfig = Boolean(loadedConfig);
    setSiteConfig(localOverrides.siteConfig || loadedConfig || DEFAULT_SITE_CONFIG);

    const catDocs =
      catRes.status === 'fulfilled' && Array.isArray(catRes.value)
        ? catRes.value
        : [];
    const canonicalCatalogue = buildCanonicalCatalogue();
    const canonicalMap = new Map<string, CatalogueItem>();
    for (const item of canonicalCatalogue) {
      canonicalMap.set(item.id, item);
    }

    let baseCatalogue: CatalogueItem[];
    if (catDocs.length === 0) {
      baseCatalogue = canonicalCatalogue;
      setIsUsingFallbackCatalogue(true);
    } else if (!hasSeededConfig && catDocs.length < 38) {
      // Merge partial Firestore uploads (e.g. Vol 01 PDF/cover) over the canonical 38-volume catalogue
      const mergedMap = new Map<string, CatalogueItem>();
      for (const item of canonicalCatalogue) {
        mergedMap.set(item.id, item);
      }
      for (const docItem of catDocs) {
        mergedMap.set(docItem.id, docItem);
      }
      baseCatalogue = Array.from(mergedMap.values());
      setIsUsingFallbackCatalogue(false);
    } else {
      baseCatalogue = catDocs;
      setIsUsingFallbackCatalogue(false);
    }

    // Replace dead /api/media/ or legacy /src/assets/ cover paths with bundled covers,
    // and resolve cross-device fsmedia: references stored in Firestore publicMedia.
    const sanitizedCatalogue = await Promise.all(
      baseCatalogue.map(async (item) => {
        if (!item.coverUrl) return item;
        if (item.coverUrl.startsWith('fsmedia:')) {
          const resolved = await fetchPublicMediaUrl(item.coverUrl);
          return {
            ...item,
            coverUrl: resolved || canonicalMap.get(item.id)?.coverUrl || '',
          };
        }
        if (item.coverUrl.startsWith('/src/assets/') || item.coverUrl.startsWith('/api/media/')) {
          const alive = await isMediaUrlReachable(item.coverUrl);
          if (!alive) {
            return {
              ...item,
              coverUrl: canonicalMap.get(item.id)?.coverUrl || '',
            };
          }
        }
        return item;
      }),
    );

    const mergedCatalogue = applyCollectionOverrides(
      sanitizedCatalogue,
      localOverrides.catalogue,
    );
    const resolvedMergedCatalogue = await Promise.all(
      mergedCatalogue.map(async (item) =>
        item.coverUrl?.startsWith('fsmedia:')
          ? {
              ...item,
              coverUrl:
                (await fetchPublicMediaUrl(item.coverUrl)) ||
                canonicalMap.get(item.id)?.coverUrl ||
                '',
            }
          : item,
      ),
    );
    setCatalogue(sortCatalogueItems(resolvedMergedCatalogue));

    const charDocs =
      charRes.status === 'fulfilled' && Array.isArray(charRes.value)
        ? charRes.value
        : [];
    // Always ensure the 9 official PDF characters are registered unless explicitly deleted by creator
    const nonPlaceholderChars = charDocs.filter(
      (c) => c.id !== 'char-sample-01' && c.id !== 'char-sample-02',
    );
    const officialCharMap = new Map<string, CharacterProfile>();
    for (const official of SAMPLE_CHARACTERS) {
      officialCharMap.set(official.id, official);
    }
    const charMap = new Map<string, CharacterProfile>(officialCharMap);
    for (const remote of nonPlaceholderChars) {
      const official = officialCharMap.get(remote.id);
      const imageNeedsFallback =
        !remote.imageUrl ||
        remote.imageUrl.startsWith('/src/assets/') ||
        remote.imageUrl.startsWith('/api/media/');
      charMap.set(remote.id, {
        ...remote,
        imageUrl:
          imageNeedsFallback && official
            ? official.imageUrl
            : remote.imageUrl.startsWith('/src/assets/')
              ? ''
              : remote.imageUrl,
      });
    }
    const mergedChars = applyCollectionOverrides(
      Array.from(charMap.values()),
      localOverrides.characters,
    );
    const resolvedChars = await Promise.all(
      mergedChars.map(async (ch) =>
        ch.imageUrl?.startsWith('fsmedia:')
          ? {
              ...ch,
              imageUrl:
                (await fetchPublicMediaUrl(ch.imageUrl)) ||
                officialCharMap.get(ch.id)?.imageUrl ||
                '',
            }
          : ch,
      ),
    );
    setCharacters([...resolvedChars].sort((a, b) => a.order - b.order));

    const archDocs =
      archRes.status === 'fulfilled' && Array.isArray(archRes.value)
        ? archRes.value
        : [];
    const baseArchive =
      archDocs.length > 0
        ? archDocs
        : !hasSeededConfig
          ? SAMPLE_ARCHIVE_FILES
          : [];
    const mergedArchive = applyCollectionOverrides(
      baseArchive,
      localOverrides.archiveFiles,
    );
    const resolvedArchive = await Promise.all(
      mergedArchive.map(async (af) =>
        af.imageUrl?.startsWith('fsmedia:')
          ? {
              ...af,
              imageUrl: (await fetchPublicMediaUrl(af.imageUrl)) || '',
            }
          : af,
      ),
    );
    setArchiveFiles([...resolvedArchive].sort((a, b) => a.order - b.order));

    const newsDocs =
      newsRes.status === 'fulfilled' && Array.isArray(newsRes.value)
        ? newsRes.value
        : [];
    const baseNews =
      newsDocs.length > 0
        ? newsDocs
        : !hasSeededConfig
          ? SAMPLE_ANNOUNCEMENTS
          : [];
    const mergedNews = applyCollectionOverrides(
      baseNews,
      localOverrides.announcements,
    );
    setAnnouncements(
      [...mergedNews].sort((a, b) => Number(b.isPinned) - Number(a.isPinned)),
    );

    if (theoryRes.status === 'fulfilled' && Array.isArray(theoryRes.value)) {
      setTheories(theoryRes.value);
    }

    const pollDocs =
      pollRes.status === 'fulfilled' && Array.isArray(pollRes.value)
        ? pollRes.value
        : [];
    const basePolls =
      pollDocs.length > 0 ? pollDocs : !hasSeededConfig ? SAMPLE_POLLS : [];
    setPolls(applyCollectionOverrides(basePolls, localOverrides.polls));

    const challengeDocs =
      challengeRes.status === 'fulfilled' && Array.isArray(challengeRes.value)
        ? challengeRes.value
        : [];
    const baseChallenges =
      challengeDocs.length > 0
        ? challengeDocs
        : !hasSeededConfig
          ? SAMPLE_CHALLENGES
          : [];
    setChallenges(
      applyCollectionOverrides(baseChallenges, localOverrides.challenges),
    );
  }, [authReady, isCreator]);

  useEffect(() => {
    if (authReady) {
      void reloadAllData();
    }
  }, [authReady, reloadAllData]);

  const signInWithGoogle = useCallback(async () => {
    let cred;
    try {
      cred = await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const msg = err instanceof Error ? err.message : '';
      if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'thememoryverse.vercel.app';
        throw new Error(
          `Add "${host}" in Firebase Console -> Authentication -> Settings -> Authorized domains to enable Cloud Publishing on this domain.`,
        );
      }
      throw err;
    }
    const signedUser = cred.user;
    const isBootstrap =
      signedUser.emailVerified &&
      signedUser.email?.toLowerCase() === CREATOR_BOOTSTRAP_EMAIL.toLowerCase();
    let isAuthorizedAdmin = isBootstrap;
    if (!isAuthorizedAdmin && signedUser.emailVerified) {
      try {
        const snap = await withTimeout(
          getDoc(doc(db, 'admins', signedUser.uid)),
          3000,
        );
        isAuthorizedAdmin = snap.exists();
      } catch {
        isAuthorizedAdmin = false;
      }
    }
    if (isAuthorizedAdmin) {
      localStorage.removeItem('tmt_creator_pass_auth');
      setUser(signedUser);
      setIsCreator(true);
      setAuthReady(true);
    } else if (localStorage.getItem('tmt_creator_pass_auth') === 'true') {
      // Keep local Creator Studio access active, but report clearly that this account lacks cloud publishing rights
      throw new Error('This account does not have cloud publishing permission. Sign in with the owner account.');
    } else {
      setUser(signedUser);
      setIsCreator(false);
    }
  }, []);

  const signInWithPassword = useCallback(
    async (password: string): Promise<{ success: boolean; error?: string }> => {
      const trimmed = (password || '').trim();
      if (!trimmed) {
        return { success: false, error: 'Please enter the password.' };
      }

      const isMatch = trimmed.toLowerCase() === DEFAULT_CREATOR_PASSWORD;

      if (isMatch) {
        localStorage.setItem('tmt_creator_pass_auth', 'true');
        setUser(CREATOR_MOCK_USER);
        setIsCreator(true);
        return { success: true };
      }

      return {
        success: false,
        error: 'Incorrect password. Access denied.',
      };
    },
    [],
  );

  const setCustomCreatorPassword = useCallback((_newPass: string) => {
    // Password is fixed per owner instruction
    localStorage.removeItem('tmt_custom_creator_pass');
  }, []);

  const signOutUser = useCallback(async () => {
    localStorage.removeItem('tmt_creator_pass_auth');
    setIsCreator(false);
    setUser(null);
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
  }, []);

  const fetchItemContent = useCallback(
    async (item: CatalogueItem): Promise<ContentFetchResult> => {
      const canRead =
        isCreator || (item.isPublished && item.status === 'AVAILABLE');
      if (!canRead) {
        return {
          locked: true,
          message: LOCKED_MEMORY_MESSAGE,
        };
      }

      const resolveContentMedia = async (
        content: CatalogueContent,
      ): Promise<CatalogueContent> => {
        const rawPages = Array.isArray(content.pages) ? content.pages : [];
        const resolvedPages = await Promise.all(
          rawPages.map(async (p) => {
            if (p.url?.startsWith('fschunkpage:')) {
              const resolvedUrl = await fetchPageDataUrlFromFirestore(p.url);
              return { ...p, url: resolvedUrl || p.url };
            }
            return p;
          }),
        );
        let resolvedPdfUrl = content.pdfUrl || '';
        if (resolvedPdfUrl.startsWith('fschunk:')) {
          resolvedPdfUrl = await fetchPdfBlobUrlFromFirestore(
            item.id,
            content.pdfStoragePath || '',
          );
        } else if (resolvedPdfUrl && resolvedPdfUrl.startsWith('/api/media/')) {
          const pdfAlive = await isMediaUrlReachable(resolvedPdfUrl);
          if (!pdfAlive) {
            resolvedPdfUrl = '';
          }
        } else if (resolvedPdfUrl.startsWith('blob:') || content.pdfStoragePath?.startsWith('client:')) {
          resolvedPdfUrl = await resolveStoredPdfUrl(
            resolvedPdfUrl,
            content.pdfStoragePath || '',
          );
        }
        return {
          ...content,
          pages: resolvedPages.filter((p) => Boolean(p.url) && !p.url.startsWith('fschunkpage:')),
          pdfUrl: resolvedPdfUrl,
        };
      };

      const contentPath = `catalogue/${item.id}/content/pages`;
      try {
        // 1. Check local / IndexedDB storage for uploaded chapters/pages
        const local = await getCatalogueContentLocal(item.id);
        if (local && (local.pages.length > 0 || local.pdfUrl)) {
          const resolvedLocal = await resolveContentMedia(local);
          if (resolvedLocal.pages.length > 0 || resolvedLocal.pdfUrl) {
            return {
              locked: false,
              content: resolvedLocal,
            };
          }
        }

        const snap = await withTimeout(
          getDoc(doc(db, 'catalogue', item.id, 'content', 'pages')),
          6000,
        );
        if (snap.exists()) {
          const remote = snap.data() as CatalogueContent;
          const resolvedRemote = await resolveContentMedia(remote);
          if (resolvedRemote.pages.length === 0 && !resolvedRemote.pdfUrl) {
            if (item.id === 'vol-01') {
              return {
                locked: false,
                content: {
                  ...SAMPLE_VOL1_CONTENT,
                  sampleNotice: remote.pdfUrl
                    ? 'The previously uploaded PDF is not available on this host. Re-upload it from Creator Studio with Cloud Publishing enabled.'
                    : SAMPLE_VOL1_CONTENT.sampleNotice,
                },
              };
            }
            return {
              locked: false,
              content: {
                ...resolvedRemote,
                sampleNotice: remote.pdfUrl
                  ? 'The previously uploaded PDF is not available on this host. Re-upload it from Creator Studio with Cloud Publishing enabled.'
                  : remote.sampleNotice || 'No pages have been uploaded to this edition yet.',
              },
            };
          }
          return {
            locked: false,
            content: resolvedRemote,
          };
        }
        if (item.id === 'vol-01') {
          return {
            locked: false,
            content: SAMPLE_VOL1_CONTENT,
          };
        }
        return {
          locked: false,
          content: {
            itemId: item.id,
            pages: [],
            pdfUrl: '',
            pdfStoragePath: '',
            sampleNotice:
              item.isSample
                ? 'Sample placeholder entry. No manga pages have been uploaded to this volume yet.'
                : 'No pages have been uploaded to this edition yet.',
            updatedBy: item.createdBy,
          },
        };
      } catch (error) {
        // Fallback: check local storage if Firestore errored or permissions denied
        try {
          const local = await getCatalogueContentLocal(item.id);
          if (local && (local.pages.length > 0 || local.pdfUrl)) {
            const resolvedLocal = await resolveContentMedia(local);
            if (resolvedLocal.pages.length > 0 || resolvedLocal.pdfUrl) {
              return {
                locked: false,
                content: resolvedLocal,
              };
            }
          }
        } catch {
          // ignore
        }

        if (
          error instanceof Error &&
          error.message.toLowerCase().includes('permission')
        ) {
          return {
            locked: true,
            message: LOCKED_MEMORY_MESSAGE,
          };
        }
        if (!isCreator) {
          const restContent = await firestoreRestGetDoc<CatalogueContent>(
            contentPath,
          );
          if (restContent) {
            const resolvedRest = await resolveContentMedia(restContent);
            if (resolvedRest.pages.length > 0 || resolvedRest.pdfUrl) {
              return {
                locked: false,
                content: resolvedRest,
              };
            }
            if (item.id === 'vol-01') {
              return {
                locked: false,
                content: {
                  ...SAMPLE_VOL1_CONTENT,
                  sampleNotice: restContent.pdfUrl
                    ? 'The previously uploaded PDF is not available on this host. Re-upload it from Creator Studio with Cloud Publishing enabled.'
                    : SAMPLE_VOL1_CONTENT.sampleNotice,
                },
              };
            }
          }
          if (item.id === 'vol-01') {
            return { locked: false, content: SAMPLE_VOL1_CONTENT };
          }
        }
        handleFirestoreError(error, OperationType.GET, contentPath);
      }
    },
    [isCreator],
  );

  const seedCanonicalCatalogueToFirestore = useCallback(async () => {
    if (!user || !isCreator) {
      throw new Error('Only an authenticated creator can initialize Firestore.');
    }

    const uid = user.uid;
    const canonical = buildCanonicalCatalogue(uid);
    const now = serverTimestamp();

    // Write in chunks of 40 operations (Firestore batch max is 500)
    const chunks: CatalogueItem[][] = [];
    for (let i = 0; i < canonical.length; i += 40) {
      chunks.push(canonical.slice(i, i + 40));
    }

    try {
      for (const chunk of chunks) {
        const batch = writeBatch(db);
        for (const item of chunk) {
          batch.set(doc(db, 'catalogue', item.id), {
            ...item,
            createdBy: uid,
            createdAt: now,
            updatedAt: now,
          });
        }
        await batch.commit();
      }

      // Sample Vol 1 content + Characters + Archive + Announcements + Polls + Challenges + SiteConfig
      const metaBatch = writeBatch(db);

      metaBatch.set(doc(db, 'catalogue', 'vol-01', 'content', 'pages'), {
        ...SAMPLE_VOL1_CONTENT,
        updatedBy: uid,
        updatedAt: now,
      });

      for (const ch of SAMPLE_CHARACTERS) {
        metaBatch.set(doc(db, 'characters', ch.id), {
          ...ch,
          createdBy: uid,
          createdAt: now,
          updatedAt: now,
        });
      }

      for (const af of SAMPLE_ARCHIVE_FILES) {
        metaBatch.set(doc(db, 'archiveFiles', af.id), {
          ...af,
          createdBy: uid,
          createdAt: now,
          updatedAt: now,
        });
      }

      for (const ann of SAMPLE_ANNOUNCEMENTS) {
        metaBatch.set(doc(db, 'announcements', ann.id), {
          ...ann,
          createdBy: uid,
          createdAt: now,
          updatedAt: now,
        });
      }

      for (const poll of SAMPLE_POLLS) {
        metaBatch.set(doc(db, 'polls', poll.id), {
          ...poll,
          createdBy: uid,
          createdAt: now,
          updatedAt: now,
        });
      }

      for (const ch of SAMPLE_CHALLENGES) {
        metaBatch.set(doc(db, 'challenges', ch.id), {
          ...ch,
          createdBy: uid,
          createdAt: now,
          updatedAt: now,
        });
      }

      metaBatch.set(doc(db, 'siteConfig', 'universe'), {
        ...DEFAULT_SITE_CONFIG,
        updatedBy: uid,
        updatedAt: now,
      });

      await metaBatch.commit();

      // Ensure creator bootstrap admin record exists if creator wants it visible
      if (user.email) {
        await setDoc(doc(db, 'admins', uid), {
          uid,
          email: user.email,
          label: 'Primary Creator',
          createdBy: uid,
          createdAt: now,
        });
      }

      await reloadAllData();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'catalogue');
    }
  }, [isCreator, reloadAllData, user]);

  const isCloudAdmin = Boolean(
    user && isCreator && user.uid !== 'creator-daksh-bootstrap',
  );

  const value = useMemo<UniverseContextValue>(
    () => ({
      authReady,
      user,
      isCreator,
      isCloudAdmin,
      loading,
      loadError,
      isUsingFallbackCatalogue,
      catalogue,
      characters,
      archiveFiles,
      announcements,
      theories,
      polls,
      challenges,
      siteConfig,
      signInWithGoogle,
      signInWithPassword,
      setCustomCreatorPassword,
      signOutUser,
      reloadAllData,
      fetchItemContent,
      seedCanonicalCatalogueToFirestore,
    }),
    [
      authReady,
      user,
      isCreator,
      isCloudAdmin,
      loading,
      loadError,
      isUsingFallbackCatalogue,
      catalogue,
      characters,
      archiveFiles,
      announcements,
      theories,
      polls,
      challenges,
      siteConfig,
      signInWithGoogle,
      signInWithPassword,
      setCustomCreatorPassword,
      signOutUser,
      reloadAllData,
      fetchItemContent,
      seedCanonicalCatalogueToFirestore,
    ],
  );

  return (
    <UniverseContext.Provider value={value}>{children}</UniverseContext.Provider>
  );
};

export function useUniverse(): UniverseContextValue {
  const ctx = useContext(UniverseContext);
  if (!ctx) {
    throw new Error('useUniverse must be used within UniverseProvider');
  }
  return ctx;
}
