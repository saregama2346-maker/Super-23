import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  authPersistenceReady,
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
  VOL1_OFFICIAL_COVER_URL,
  VOL1_OFFICIAL_PDF_URL,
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
  pdfLoadError?: string;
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
  fetchItemContent: (
    item: CatalogueItem,
    onProgress?: (pct: number) => void,
  ) => Promise<ContentFetchResult>;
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

async function resolveCloudAdminStatus(nextUser: User): Promise<boolean> {
  if (
    nextUser.emailVerified &&
    nextUser.email?.toLowerCase() === CREATOR_BOOTSTRAP_EMAIL.toLowerCase()
  ) {
    return true;
  }
  if (!nextUser.emailVerified) return false;
  try {
    const adminSnap = await withTimeout(
      getDoc(doc(db, 'admins', nextUser.uid)),
      3000,
    );
    return adminSnap.exists();
  } catch {
    return false;
  }
}

export const UniverseProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isCreator, setIsCreator] = useState(false);
  const [loading, setLoading] = useState(true);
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

  const isCloudAdmin = Boolean(
    user && isCreator && user.uid !== 'creator-daksh-bootstrap',
  );

  useEffect(() => {
    let cancelled = false;
    let settled = false;
    let unsubscribeAuth: (() => void) | null = null;

    const applyLocalFallbackIfEnabled = () => {
      if (cancelled) return;
      if (localStorage.getItem('tmt_creator_pass_auth') === 'true') {
        setUser(CREATOR_MOCK_USER);
        setIsCreator(true);
      } else {
        setUser(null);
        setIsCreator(false);
      }
      setAuthReady(true);
    };

    const fallbackTimer = setTimeout(() => {
      if (!settled && !cancelled) {
        applyLocalFallbackIfEnabled();
      }
    }, 6000);

    const applyAuthorizedUser = (authorizedUser: User) => {
      if (cancelled) return;
      localStorage.removeItem('tmt_creator_pass_auth');
      settled = true;
      clearTimeout(fallbackTimer);
      setUser(authorizedUser);
      setIsCreator(true);
      setAuthReady(true);
    };

    const bootstrapAuth = async () => {
      await authPersistenceReady;
      if (cancelled) return;

      // Subscribe immediately so already-signed-in Cloud sessions restore in <100ms
      // without ever being blocked behind a slow iframe getRedirectResult() call.
      unsubscribeAuth = onAuthStateChanged(auth, async (nextUser) => {
        if (cancelled) return;

        if (nextUser) {
          const cloudAdmin = await resolveCloudAdminStatus(nextUser);
          if (cloudAdmin && !cancelled) {
            applyAuthorizedUser(nextUser);
            return;
          }
        }

        settled = true;
        clearTimeout(fallbackTimer);

        if (localStorage.getItem('tmt_creator_pass_auth') === 'true') {
          setUser(CREATOR_MOCK_USER);
          setIsCreator(true);
          setAuthReady(true);
          return;
        }

        setUser(nextUser);
        setIsCreator(false);
        setAuthReady(true);
      });

      // Handle returning Google OAuth redirect flows concurrently in the background
      void getRedirectResult(auth)
        .then(async (redirectCred) => {
          if (redirectCred?.user && !cancelled) {
            const cloudAdmin = await resolveCloudAdminStatus(redirectCred.user);
            if (cloudAdmin && !cancelled) {
              applyAuthorizedUser(redirectCred.user);
            }
          }
        })
        .catch(() => {
          // Ignore transient redirect errors; onAuthStateChanged handles active session
        });
    };

    void bootstrapAuth();

    return () => {
      cancelled = true;
      clearTimeout(fallbackTimer);
      unsubscribeAuth?.();
    };
  }, []);

  const applyCatalogueSnapshot = useCallback(
    async (catDocs: CatalogueItem[], allowLocalSessionOverrides: boolean) => {
      const canonicalCatalogue = buildCanonicalCatalogue();
      const canonicalMap = new Map<string, CatalogueItem>();
      for (const item of canonicalCatalogue) {
        canonicalMap.set(item.id, item);
      }

      let baseCatalogue: CatalogueItem[];
      if (catDocs.length === 0) {
        baseCatalogue = canonicalCatalogue;
        setIsUsingFallbackCatalogue(true);
      } else if (catDocs.length < canonicalCatalogue.length) {
        // Merge partial Firestore uploads (e.g. Vol 01 PDF/cover or newly created books) over canonical slots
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

      let finalList = baseCatalogue;
      if (allowLocalSessionOverrides) {
        const localOverrides = await loadAllLocalOverrides();
        finalList = applyCollectionOverrides(
          baseCatalogue,
          localOverrides.catalogue,
        );
      }

      const sanitized = await Promise.all(
        finalList.map(async (item) => {
          let current = item;

          // Ensure official bundled Volume 1 (45-page PDF + cover) isn't masked by stale sample Firestore metadata
          if (current.id === 'vol-01') {
            const isStalePlaceholder =
              current.isSample ||
              current.releaseDate === 'Sample Preview' ||
              !current.hasPdf ||
              (current.pageCount || 0) < 45;
            if (isStalePlaceholder) {
              current = {
                ...current,
                status: current.status === 'DRAFT' || current.status === 'PRIVATE' ? current.status : 'AVAILABLE',
                isPublished: true,
                isSample: false,
                hasPdf: true,
                pageCount: Math.max(current.pageCount || 0, 45),
                releaseDate:
                  !current.releaseDate || current.releaseDate === 'Sample Preview'
                    ? 'Official Release'
                    : current.releaseDate,
                description:
                  !current.description || current.description.includes('Sample opening volume preview')
                    ? canonicalMap.get('vol-01')?.description || current.description
                    : current.description,
                authorName:
                  !current.authorName || current.authorName.includes('[Creator Pen Name')
                    ? 'Daksh Sharma'
                    : current.authorName,
                coverUrl: VOL1_OFFICIAL_COVER_URL,
              };
            } else if (!current.coverUrl) {
              current = { ...current, coverUrl: VOL1_OFFICIAL_COVER_URL };
            }
          }

          if (!current.coverUrl) return current;
          if (current.coverUrl.startsWith('fsmedia:')) {
            const resolved = await fetchPublicMediaUrl(current.coverUrl);
            return {
              ...current,
              coverUrl: resolved || canonicalMap.get(current.id)?.coverUrl || '',
            };
          }
          if (
            current.coverUrl.startsWith('/src/assets/') ||
            current.coverUrl.startsWith('/api/media/')
          ) {
            const alive = await isMediaUrlReachable(current.coverUrl);
            if (!alive) {
              return {
                ...current,
                coverUrl: canonicalMap.get(current.id)?.coverUrl || '',
              };
            }
          }
          return current;
        }),
      );

      setCatalogue(sortCatalogueItems(sanitized));
    },
    [],
  );

  const applyCharacterSnapshot = useCallback(
    async (charDocs: CharacterProfile[], allowLocalSessionOverrides: boolean) => {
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
              : remote.imageUrl.startsWith('/src/assets/') ||
                  remote.imageUrl.startsWith('/api/media/')
                ? ''
                : remote.imageUrl,
        });
      }

      let finalChars = Array.from(charMap.values());
      if (allowLocalSessionOverrides) {
        const localOverrides = await loadAllLocalOverrides();
        finalChars = applyCollectionOverrides(finalChars, localOverrides.characters);
      }

      const resolvedChars = await Promise.all(
        finalChars.map(async (ch) =>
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
    },
    [],
  );

  const applyArchiveSnapshot = useCallback(
    async (archDocs: ArchiveFile[], allowLocalSessionOverrides: boolean) => {
      let baseArchive = archDocs.length > 0 ? archDocs : SAMPLE_ARCHIVE_FILES;
      if (allowLocalSessionOverrides) {
        const localOverrides = await loadAllLocalOverrides();
        baseArchive = applyCollectionOverrides(
          baseArchive,
          localOverrides.archiveFiles,
        );
      }
      const resolvedArchive = await Promise.all(
        baseArchive.map(async (af) =>
          af.imageUrl?.startsWith('fsmedia:')
            ? {
                ...af,
                imageUrl: (await fetchPublicMediaUrl(af.imageUrl)) || '',
              }
            : af.imageUrl?.startsWith('/api/media/')
              ? { ...af, imageUrl: '' }
              : af,
        ),
      );
      setArchiveFiles([...resolvedArchive].sort((a, b) => a.order - b.order));
    },
    [],
  );

  const applyAnnouncementSnapshot = useCallback(
    async (newsDocs: Announcement[], allowLocalSessionOverrides: boolean) => {
      let baseNews = newsDocs.length > 0 ? newsDocs : SAMPLE_ANNOUNCEMENTS;
      if (allowLocalSessionOverrides) {
        const localOverrides = await loadAllLocalOverrides();
        baseNews = applyCollectionOverrides(
          baseNews,
          localOverrides.announcements,
        );
      }
      setAnnouncements(
        [...baseNews].sort((a, b) => Number(b.isPinned) - Number(a.isPinned)),
      );
    },
    [],
  );

  const applyPollsSnapshot = useCallback(
    async (pollDocs: ReaderPoll[], allowLocalSessionOverrides: boolean) => {
      let basePolls = pollDocs.length > 0 ? pollDocs : SAMPLE_POLLS;
      if (allowLocalSessionOverrides) {
        const localOverrides = await loadAllLocalOverrides();
        basePolls = applyCollectionOverrides(basePolls, localOverrides.polls);
      }
      setPolls(basePolls);
    },
    [],
  );

  const applyChallengesSnapshot = useCallback(
    async (
      challengeDocs: MysteryChallenge[],
      allowLocalSessionOverrides: boolean,
    ) => {
      let baseChallenges =
        challengeDocs.length > 0 ? challengeDocs : SAMPLE_CHALLENGES;
      if (allowLocalSessionOverrides) {
        const localOverrides = await loadAllLocalOverrides();
        baseChallenges = applyCollectionOverrides(
          baseChallenges,
          localOverrides.challenges,
        );
      }
      setChallenges(baseChallenges);
    },
    [],
  );

  const reloadAllData = useCallback(async () => {
    if (!authReady) return;
    setLoadError(null);

    const allowLocalSessionOverrides = isCreator && !isCloudAdmin;

    const catQuery = isCloudAdmin
      ? query(collection(db, 'catalogue'), limit(200))
      : query(
          collection(db, 'catalogue'),
          where('isPublished', '==', true),
          where('status', 'in', PUBLIC_STATUSES),
          limit(200),
        );
    const charQuery = isCloudAdmin
      ? query(collection(db, 'characters'), limit(100))
      : query(
          collection(db, 'characters'),
          where('isPublished', '==', true),
          where('status', 'in', PUBLIC_STATUSES),
          limit(100),
        );
    const archQuery = isCloudAdmin
      ? query(collection(db, 'archiveFiles'), limit(150))
      : query(
          collection(db, 'archiveFiles'),
          where('isPublished', '==', true),
          where('status', 'in', PUBLIC_STATUSES),
          limit(150),
        );
    const newsQuery = isCloudAdmin
      ? query(collection(db, 'announcements'), limit(100))
      : query(
          collection(db, 'announcements'),
          where('isPublished', '==', true),
          limit(100),
        );
    const theoryQuery = isCloudAdmin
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
    const pollQuery = isCloudAdmin
      ? query(collection(db, 'polls'), limit(30))
      : query(collection(db, 'polls'), where('isPublished', '==', true), limit(30));
    const challengeQuery = isCloudAdmin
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
        return await restLoader();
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

    const loadedConfig =
      configRes.status === 'fulfilled' ? configRes.value : null;
    if (allowLocalSessionOverrides) {
      const localOverrides = await loadAllLocalOverrides();
      setSiteConfig(localOverrides.siteConfig || loadedConfig || DEFAULT_SITE_CONFIG);
    } else {
      setSiteConfig(loadedConfig || DEFAULT_SITE_CONFIG);
    }

    const catDocs =
      catRes.status === 'fulfilled' && Array.isArray(catRes.value)
        ? catRes.value
        : [];
    const charDocs =
      charRes.status === 'fulfilled' && Array.isArray(charRes.value)
        ? charRes.value
        : [];
    const archDocs =
      archRes.status === 'fulfilled' && Array.isArray(archRes.value)
        ? archRes.value
        : [];
    const newsDocs =
      newsRes.status === 'fulfilled' && Array.isArray(newsRes.value)
        ? newsRes.value
        : [];
    const pollDocs =
      pollRes.status === 'fulfilled' && Array.isArray(pollRes.value)
        ? pollRes.value
        : [];
    const challengeDocs =
      challengeRes.status === 'fulfilled' && Array.isArray(challengeRes.value)
        ? challengeRes.value
        : [];

    await Promise.all([
      applyCatalogueSnapshot(catDocs, allowLocalSessionOverrides),
      applyCharacterSnapshot(charDocs, allowLocalSessionOverrides),
      applyArchiveSnapshot(archDocs, allowLocalSessionOverrides),
      applyAnnouncementSnapshot(newsDocs, allowLocalSessionOverrides),
      applyPollsSnapshot(pollDocs, allowLocalSessionOverrides),
      applyChallengesSnapshot(challengeDocs, allowLocalSessionOverrides),
    ]);

    if (theoryRes.status === 'fulfilled' && Array.isArray(theoryRes.value)) {
      setTheories(theoryRes.value);
    }
    setLoading(false);
  }, [
    applyAnnouncementSnapshot,
    applyArchiveSnapshot,
    applyCatalogueSnapshot,
    applyChallengesSnapshot,
    applyCharacterSnapshot,
    applyPollsSnapshot,
    authReady,
    isCloudAdmin,
    isCreator,
  ]);

  // Initial load + Real-time cross-device onSnapshot subscriptions
  useEffect(() => {
    if (!authReady) return;
    void reloadAllData();

    const allowLocalSessionOverrides = isCreator && !isCloudAdmin;

    const catQuery = isCloudAdmin
      ? query(collection(db, 'catalogue'), limit(200))
      : query(
          collection(db, 'catalogue'),
          where('isPublished', '==', true),
          where('status', 'in', PUBLIC_STATUSES),
          limit(200),
        );
    const charQuery = isCloudAdmin
      ? query(collection(db, 'characters'), limit(100))
      : query(
          collection(db, 'characters'),
          where('isPublished', '==', true),
          where('status', 'in', PUBLIC_STATUSES),
          limit(100),
        );
    const archQuery = isCloudAdmin
      ? query(collection(db, 'archiveFiles'), limit(150))
      : query(
          collection(db, 'archiveFiles'),
          where('isPublished', '==', true),
          where('status', 'in', PUBLIC_STATUSES),
          limit(150),
        );
    const newsQuery = isCloudAdmin
      ? query(collection(db, 'announcements'), limit(100))
      : query(
          collection(db, 'announcements'),
          where('isPublished', '==', true),
          limit(100),
        );
    const pollQuery = isCloudAdmin
      ? query(collection(db, 'polls'), limit(30))
      : query(collection(db, 'polls'), where('isPublished', '==', true), limit(30));
    const challengeQuery = isCloudAdmin
      ? query(collection(db, 'challenges'), limit(40))
      : query(
          collection(db, 'challenges'),
          where('isPublished', '==', true),
          limit(40),
        );

    const unsubCat = onSnapshot(
      catQuery,
      (snap) => {
        const docs = snap.docs.map((d) => d.data() as CatalogueItem);
        void applyCatalogueSnapshot(docs, allowLocalSessionOverrides);
        setLoading(false);
      },
      () => {
        // Fallback REST data already populates initial catalogue
      },
    );

    const unsubChar = onSnapshot(
      charQuery,
      (snap) => {
        const docs = snap.docs.map((d) => d.data() as CharacterProfile);
        void applyCharacterSnapshot(docs, allowLocalSessionOverrides);
      },
      () => undefined,
    );

    const unsubArch = onSnapshot(
      archQuery,
      (snap) => {
        const docs = snap.docs.map((d) => d.data() as ArchiveFile);
        void applyArchiveSnapshot(docs, allowLocalSessionOverrides);
      },
      () => undefined,
    );

    const unsubNews = onSnapshot(
      newsQuery,
      (snap) => {
        const docs = snap.docs.map((d) => d.data() as Announcement);
        void applyAnnouncementSnapshot(docs, allowLocalSessionOverrides);
      },
      () => undefined,
    );

    const unsubPolls = onSnapshot(
      pollQuery,
      (snap) => {
        const docs = snap.docs.map((d) => d.data() as ReaderPoll);
        void applyPollsSnapshot(docs, allowLocalSessionOverrides);
      },
      () => undefined,
    );

    const unsubChallenges = onSnapshot(
      challengeQuery,
      (snap) => {
        const docs = snap.docs.map((d) => d.data() as MysteryChallenge);
        void applyChallengesSnapshot(docs, allowLocalSessionOverrides);
      },
      () => undefined,
    );

    const unsubConfig = onSnapshot(
      doc(db, 'siteConfig', 'universe'),
      (snap) => {
        if (snap.exists() && !allowLocalSessionOverrides) {
          setSiteConfig(snap.data() as SiteConfig);
        }
      },
      () => undefined,
    );

    return () => {
      unsubCat();
      unsubChar();
      unsubArch();
      unsubNews();
      unsubPolls();
      unsubChallenges();
      unsubConfig();
    };
  }, [
    applyAnnouncementSnapshot,
    applyArchiveSnapshot,
    applyCatalogueSnapshot,
    applyChallengesSnapshot,
    applyCharacterSnapshot,
    applyPollsSnapshot,
    authReady,
    isCloudAdmin,
    isCreator,
    reloadAllData,
  ]);

  const signInWithGoogle = useCallback(async () => {
    await authPersistenceReady;

    const runPopupOrRedirect = async (provider: GoogleAuthProvider) => {
      try {
        return await signInWithPopup(auth, provider);
      } catch (err) {
        const code = (err as { code?: string })?.code || '';
        const msg = err instanceof Error ? err.message : '';
        if (
          code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment'
        ) {
          await signInWithRedirect(auth, provider);
          return null;
        }
        if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
          const host =
            typeof window !== 'undefined'
              ? window.location.hostname
              : 'memoryverse-umber.vercel.app';
          throw new Error(
            `Add "${host}" in Firebase Console -> Authentication -> Settings -> Authorized domains to enable Cloud Publishing on this domain.`,
          );
        }
        throw err;
      }
    };

    let cred = await runPopupOrRedirect(googleProvider);
    if (!cred) return; // Redirect flow initiated

    let signedUser = cred.user;
    let isAuthorizedAdmin = await resolveCloudAdminStatus(signedUser);

    if (!isAuthorizedAdmin) {
      // Allow choosing the authorized creator Google account if Chrome auto-selected another Gmail
      const pickerProvider = new GoogleAuthProvider();
      pickerProvider.setCustomParameters({ prompt: 'select_account' });
      try {
        cred = await runPopupOrRedirect(pickerProvider);
        if (!cred) return;
        signedUser = cred.user;
        isAuthorizedAdmin = await resolveCloudAdminStatus(signedUser);
      } catch {
        // User cancelled or closed the account picker; report rejection below
      }
    }

    if (isAuthorizedAdmin) {
      localStorage.removeItem('tmt_creator_pass_auth');
      setUser(signedUser);
      setIsCreator(true);
      setAuthReady(true);
    } else {
      if (localStorage.getItem('tmt_creator_pass_auth') !== 'true') {
        setUser(null);
        setIsCreator(false);
        await signOut(auth).catch(() => undefined);
      }
      throw new Error(
        `Signed in as ${signedUser.email || 'another account'}, which does not have Cloud Publishing permission. Please sign in with ${CREATOR_BOOTSTRAP_EMAIL}.`,
      );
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
        await authPersistenceReady;
        const currentFirebaseUser = auth.currentUser;
        if (currentFirebaseUser && (await resolveCloudAdminStatus(currentFirebaseUser))) {
          localStorage.removeItem('tmt_creator_pass_auth');
          setUser(currentFirebaseUser);
          setIsCreator(true);
          setAuthReady(true);
          return { success: true };
        }

        localStorage.setItem('tmt_creator_pass_auth', 'true');
        setUser(CREATOR_MOCK_USER);
        setIsCreator(true);
        setAuthReady(true);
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
    async (
      item: CatalogueItem,
      onProgress?: (pct: number) => void,
    ): Promise<ContentFetchResult> => {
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
      ): Promise<{ resolved: CatalogueContent; pdfLoadError?: string }> => {
        const rawPages = Array.isArray(content.pages) ? content.pages : [];
        const resolvedPages = await Promise.all(
          rawPages.map(async (p) => {
            if (p.url?.startsWith('fschunkpage:')) {
              const resolvedUrl = await fetchPageDataUrlFromFirestore(p.url);
              return { ...p, url: resolvedUrl || '' };
            }
            if (p.url?.startsWith('/api/media/')) {
              const alive = await isMediaUrlReachable(p.url);
              return alive ? p : { ...p, url: '' };
            }
            return p;
          }),
        );

        let resolvedPdfUrl = content.pdfUrl || '';
        let pdfLoadError: string | undefined;

        if (resolvedPdfUrl.startsWith('fschunk:')) {
          try {
            resolvedPdfUrl = await fetchPdfBlobUrlFromFirestore(
              item.id,
              content.pdfStoragePath || '',
              onProgress,
            );
          } catch (chunkErr) {
            pdfLoadError =
              chunkErr instanceof Error
                ? chunkErr.message
                : 'Cloud PDF segments could not be assembled.';
            resolvedPdfUrl = '';
          }
        } else if (resolvedPdfUrl && resolvedPdfUrl.startsWith('/api/media/')) {
          const pdfAlive = await isMediaUrlReachable(resolvedPdfUrl);
          if (!pdfAlive) {
            pdfLoadError =
              'This edition points to a legacy local upload (/api/media/...) that was not synced to Cloud Storage. Please re-upload the full PDF from Creator Studio with Cloud Publishing enabled.';
            resolvedPdfUrl = '';
          }
        } else if (
          resolvedPdfUrl.startsWith('blob:') ||
          content.pdfStoragePath?.startsWith('client:')
        ) {
          resolvedPdfUrl = await resolveStoredPdfUrl(
            resolvedPdfUrl,
            content.pdfStoragePath || '',
          );
          if (resolvedPdfUrl.startsWith('blob:')) {
            onProgress?.(100);
          }
        }

        return {
          resolved: {
            ...content,
            pages: resolvedPages.filter((p) => Boolean(p.url)),
            pdfUrl: resolvedPdfUrl,
          },
          pdfLoadError,
        };
      };

      const contentPath = `catalogue/${item.id}/content/pages`;

      // Check local-only content first ONLY during local passcode session (not Cloud mode)
      if (isCreator && !isCloudAdmin) {
        try {
          const local = await getCatalogueContentLocal(item.id);
          if (local && (local.pages.length > 0 || local.pdfUrl)) {
            const { resolved } = await resolveContentMedia(local);
            if (resolved.pages.length > 0 || resolved.pdfUrl) {
              return {
                locked: false,
                content: resolved,
              };
            }
          }
        } catch {
          // Proceed to Firestore
        }
      }

      try {
        let remote: CatalogueContent | null = null;
        try {
          const snap = await withTimeout(
            getDoc(doc(db, 'catalogue', item.id, 'content', 'pages')),
            6000,
          );
          if (snap.exists()) {
            remote = snap.data() as CatalogueContent;
          }
        } catch (sdkErr) {
          if (
            sdkErr instanceof Error &&
            sdkErr.message.toLowerCase().includes('permission') &&
            !(item.isPublished && item.status === 'AVAILABLE')
          ) {
            return {
              locked: true,
              message: LOCKED_MEMORY_MESSAGE,
            };
          }
          remote = await firestoreRestGetDoc<CatalogueContent>(contentPath);
        }

        if (remote) {
          // If vol-01 points to an old ephemeral /api/media/ upload that is no longer reachable,
          // serve the official bundled 45-page PDF cleanly instead of showing a 404.
          if (
            item.id === 'vol-01' &&
            remote.pdfUrl &&
            remote.pdfUrl.startsWith('/api/media/')
          ) {
            const alive = await isMediaUrlReachable(remote.pdfUrl);
            if (!alive) {
              return {
                locked: false,
                content: SAMPLE_VOL1_CONTENT,
              };
            }
          }

          const { resolved, pdfLoadError } = await resolveContentMedia(remote);
          if (resolved.pages.length > 0 || resolved.pdfUrl) {
            return {
              locked: false,
              content: resolved,
              pdfLoadError,
            };
          }

          if (item.id === 'vol-01') {
            return {
              locked: false,
              content: {
                ...SAMPLE_VOL1_CONTENT,
                pdfUrl: VOL1_OFFICIAL_PDF_URL,
              },
            };
          }

          if (pdfLoadError) {
            return {
              locked: false,
              pdfLoadError,
              content: {
                ...resolved,
                sampleNotice: pdfLoadError,
              },
            };
          }

          return {
            locked: false,
            content: {
              ...resolved,
              sampleNotice:
                remote.sampleNotice ||
                (item.hasPdf
                  ? 'Full PDF file is missing or incomplete in Cloud. Re-upload it from Creator Studio with Cloud Publishing enabled.'
                  : 'No pages have been uploaded to this edition yet.'),
            },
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
            sampleNotice: item.hasPdf
              ? 'The PDF reference is set, but the PDF content record has not finished syncing to Cloud yet. Please upload it in Creator Studio.'
              : item.isSample
                ? 'Sample placeholder entry. No manga pages have been uploaded to this volume yet.'
                : 'No pages have been uploaded to this edition yet.',
            updatedBy: item.createdBy,
          },
        };
      } catch (error) {
        if (
          error instanceof Error &&
          error.message.toLowerCase().includes('permission')
        ) {
          return {
            locked: true,
            message: LOCKED_MEMORY_MESSAGE,
          };
        }

        // Offline fallback: check local cache only if remote failed completely
        try {
          const local = await getCatalogueContentLocal(item.id);
          if (local && (local.pages.length > 0 || local.pdfUrl)) {
            const { resolved } = await resolveContentMedia(local);
            if (resolved.pages.length > 0 || resolved.pdfUrl) {
              return {
                locked: false,
                content: resolved,
              };
            }
          }
        } catch {
          // ignore
        }

        handleFirestoreError(error, OperationType.GET, contentPath);
      }
    },
    [isCloudAdmin, isCreator],
  );

  const seedCanonicalCatalogueToFirestore = useCallback(async () => {
    if (!user || !isCreator) {
      throw new Error('Only an authenticated creator can initialize Firestore.');
    }

    const uid = user.uid;
    const canonical = buildCanonicalCatalogue(uid);
    const now = serverTimestamp();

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
