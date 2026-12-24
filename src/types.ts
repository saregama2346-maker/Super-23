export type ContentStatus =
  | 'LOCKED'
  | 'COMING SOON'
  | 'AVAILABLE'
  | 'DRAFT'
  | 'PRIVATE';

export type CatalogueCategory =
  | 'volume'
  | 'spinoff'
  | 'oneshot'
  | 'ova'
  | 'archive';

export interface MangaPageAsset {
  id: string;
  index: number;
  url: string;
  storagePath: string;
  label: string;
}

export interface CatalogueItem {
  id: string;
  category: CatalogueCategory;
  number: number;
  arcNumber: number;
  arcTitle: string;
  title: string;
  subtitle?: string;
  description: string;
  status: ContentStatus;
  isPublished: boolean;
  isSample: boolean;
  coverUrl: string;
  coverStoragePath?: string;
  releaseDate: string;
  scheduledAt?: string;
  pageCount: number;
  hasPdf: boolean;
  authorName?: string;
  uploadedAt?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CatalogueContent {
  itemId: string;
  pages: MangaPageAsset[];
  pdfUrl: string;
  pdfStoragePath: string;
  sampleNotice: string;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface CharacterProfile {
  id: string;
  name: string;
  designation: string;
  role: string;
  affiliation: string;
  summary: string;
  spoilerWarning: boolean;
  spoilerDetails: string;
  imageUrl: string;
  status: ContentStatus;
  isPublished: boolean;
  isSample: boolean;
  order: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ArchiveCategory =
  | 'subject'
  | 'evidence'
  | 'timeline'
  | 'location'
  | 'document';

export type ArchiveClassification = 'DECLASSIFIED' | 'REDACTED' | 'EYES ONLY';

export interface ArchiveFile {
  id: string;
  code: string;
  category: ArchiveCategory;
  title: string;
  dateLabel: string;
  classification: ArchiveClassification;
  summary: string;
  details: string;
  imageUrl: string;
  status: ContentStatus;
  isPublished: boolean;
  isSample: boolean;
  order: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AnnouncementCategory =
  | 'RELEASE'
  | 'ANNOUNCEMENT'
  | 'PRODUCTION'
  | 'EVENT';

export interface Announcement {
  id: string;
  category: AnnouncementCategory;
  title: string;
  excerpt: string;
  body: string;
  releaseDate: string;
  isPinned: boolean;
  isPublished: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ReaderTheory {
  id: string;
  authorId: string;
  authorName: string;
  category: 'THEORY' | 'FEEDBACK';
  relatedVolume: string;
  title: string;
  body: string;
  hasSpoilers: boolean;
  isPublished: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PollOption {
  id: string;
  label: string;
}

export interface ReaderPoll {
  id: string;
  question: string;
  options: PollOption[];
  voteCounts: Record<string, number>;
  totalVotes: number;
  isActive: boolean;
  isPublished: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MysteryChallenge {
  id: string;
  code: string;
  title: string;
  prompt: string;
  hint: string;
  answerHash: string;
  isPublished: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SiteConfig {
  creatorPenName: string;
  creatorRole: string;
  creatorBio: string;
  creatorStatement: string;
  publisherImprint: string;
  featuredVolumeId: string;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface EditionRating {
  id: string;
  itemId: string;
  userId?: string;
  authorName: string;
  rating: number;
  comment: string;
  isPublished?: boolean;
  source?: 'firestore' | 'public';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EditionMetricSummary {
  views: number;
  uniqueViewers: number;
  lastViewedAt: string;
  ratingCount: number;
  averageRating: number;
}

export type RoutePath =
  | '/'
  | '/library'
  | '/reader'
  | '/characters'
  | '/archive'
  | '/universe'
  | '/newsroom'
  | '/reader-zone'
  | '/about'
  | '/creator'
  | '/creator/dashboard';
