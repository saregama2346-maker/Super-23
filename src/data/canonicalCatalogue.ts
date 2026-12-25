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

import heroArtwork from '../assets/images/hero_memory_thief_1797585320122.jpg';
import coverArc1Artwork from '../assets/images/cover_arc1_vol1_1797585317676.jpg';
import coverArc2Artwork from '../assets/images/cover_arc2_black_market_1797585320214.jpg';
import coverArc3Artwork from '../assets/images/cover_arc3_false_history_1797585321449.jpg';
import sampleMangaPage from '../assets/images/manga_sample_page_1_1797585320841.jpg';
import archiveDossierArtwork from '../assets/images/archive_mnemosyne_visual_1797585321188.jpg';
import vol01OfficialCover from '../assets/images/vol_01_official_cover.jpg';

import portraitAditya from '../assets/characters/aditya.jpg';
import portraitAman from '../assets/characters/aman.jpg';
import portraitArjun from '../assets/characters/arjun.jpg';
import portraitNyra from '../assets/characters/nyra.jpg';
import portraitKael from '../assets/characters/kael.jpg';
import portraitRudra from '../assets/characters/rudra.jpg';
import portraitAyan from '../assets/characters/ayan.jpg';
import portraitSubject001 from '../assets/characters/subject_001.jpg';
import portraitTheOriginal from '../assets/characters/the_original.jpg';

export const HERO_ARTWORK = heroArtwork;
export const COVER_ARC1_ARTWORK = coverArc1Artwork;
export const COVER_ARC2_ARTWORK = coverArc2Artwork;
export const COVER_ARC3_ARTWORK = coverArc3Artwork;
export const SAMPLE_MANGA_PAGE = sampleMangaPage;
export const ARCHIVE_DOSSIER_ARTWORK = archiveDossierArtwork;

export const VOL1_OFFICIAL_COVER_URL = vol01OfficialCover;
export const VOL1_OFFICIAL_PDF_URL =
  '/assets/aistudio/The_x5f_Memory_x5f_Thief_x5f_Vol1_x5f_Complete_x5f_Final_x5f_45__3__99d3a372.pdf';

export const LOCKED_MEMORY_MESSAGE =
  'THIS MEMORY IS NOT YET AVAILABLE. Access to this content has not been granted by the creator.';

export interface ArcDefinition {
  arcNumber: number;
  arcTitle: string;
  japaneseSub?: string;
  summary: string;
  volumes: { number: number; title: string }[];
}

export const MAIN_ARCS: ArcDefinition[] = [
  {
    arcNumber: 1,
    arcTitle: 'ARC 1 — THE LOST IDENTITY',
    summary:
      'Volumes 01–10. The opening movement of THE MEMORY THIEF, establishing the fracture between recorded recollection and lived identity.',
    volumes: [
      { number: 1, title: 'The Lost Identity' },
      { number: 2, title: 'The Third Subject' },
      { number: 3, title: 'The Hundred Minds' },
      { number: 4, title: 'The Forgotten Witness' },
      { number: 5, title: 'The Memory War' },
      { number: 6, title: 'The Last Original' },
      { number: 7, title: 'The False Reality' },
      { number: 8, title: 'The Memory Thief' },
      { number: 9, title: 'The Original Sin' },
      { number: 10, title: 'The Last Memory' },
    ],
  },
  {
    arcNumber: 2,
    arcTitle: 'ARC 2 — THE MEMORY BLACK MARKET',
    summary:
      'Volumes 11–17. An underground economy where extracted recollections are appraised, traded, and auctioned behind closed doors.',
    volumes: [
      { number: 11, title: 'The Forgotten Market' },
      { number: 12, title: 'The Price of Yesterday' },
      { number: 13, title: "The Collector's Game" },
      { number: 14, title: 'The Curator' },
      { number: 15, title: 'Borrowed Lives' },
      { number: 16, title: 'The Empty Archive' },
      { number: 17, title: 'The Final Auction' },
    ],
  },
  {
    arcNumber: 3,
    arcTitle: 'ARC 3 — THE FALSE HISTORY',
    summary:
      'Volumes 18–24. Investigative reckoning into erased calendar periods, forged photographic provenance, and the origins of Mnemosyne.',
    volumes: [
      { number: 18, title: 'The Missing Year' },
      { number: 19, title: 'The Witnesses' },
      { number: 20, title: 'The Unwritten Past' },
      { number: 21, title: 'The Original Photograph' },
      { number: 22, title: 'The People Who Never Existed' },
      { number: 23, title: 'The History of Lies' },
      { number: 24, title: 'The Day Before Mnemosyne' },
    ],
  },
  {
    arcNumber: 4,
    arcTitle: 'ARC 4 — THE LAST REALITY',
    summary:
      'Volumes 25–31. Colliding reconstructions of the world outside the archive as competing testimonies fracture consensus truth.',
    volumes: [
      { number: 25, title: 'The Other Version' },
      { number: 26, title: 'The Broken Witness' },
      { number: 27, title: 'The Unremembered World' },
      { number: 28, title: 'The Second Reconstruction' },
      { number: 29, title: 'The Person in the Recording' },
      { number: 30, title: 'The Truth Beneath Reality' },
      { number: 31, title: 'The Last Reality' },
    ],
  },
  {
    arcNumber: 5,
    arcTitle: 'ARC 5 — THE FINAL RECORD',
    summary:
      'Volumes 32–38. The culminating record of Mnemosyne and the final reckoning with what remains when memory ends.',
    volumes: [
      { number: 32, title: 'The Final Witness' },
      { number: 33, title: 'The First Memory' },
      { number: 34, title: 'The Man Behind the Record' },
      { number: 35, title: 'The Truth of Mnemosyne' },
      { number: 36, title: 'The Last Choice' },
      { number: 37, title: 'The Memory Thief' },
      { number: 38, title: 'The End of Remembering' },
    ],
  },
];

function coverForArc(arcNumber: number, volumeNumber: number): string {
  if (volumeNumber === 1) return VOL1_OFFICIAL_COVER_URL;
  if (arcNumber === 2) return COVER_ARC2_ARTWORK;
  if (arcNumber === 3) return COVER_ARC3_ARTWORK;
  return '';
}

export function buildCanonicalCatalogue(createdBy = 'system-catalog'): CatalogueItem[] {
  const items: CatalogueItem[] = [];

  for (const arc of MAIN_ARCS) {
    for (const vol of arc.volumes) {
      const padded = String(vol.number).padStart(2, '0');
      const isVol1 = vol.number === 1;
      items.push({
        id: `vol-${padded}`,
        category: 'volume',
        number: vol.number,
        arcNumber: arc.arcNumber,
        arcTitle: arc.arcTitle,
        title: vol.title,
        subtitle: `Volume ${padded} · ${arc.arcTitle}`,
        description: isVol1
          ? 'A city remembers everything — except the people it has erased. Aditya awakens inside a restricted laboratory, uncovering Project Mnemosyne, a vault beneath the facility, and a voice calling him by a name he has never heard: Aman.'
          : 'Official synopsis and manuscript pages have not yet been released by the creator.',
        status: isVol1 ? 'AVAILABLE' : vol.number <= 3 ? 'COMING SOON' : 'LOCKED',
        isPublished: true,
        isSample: false,
        coverUrl: coverForArc(arc.arcNumber, vol.number),
        releaseDate: isVol1 ? 'Official Release' : 'TBA',
        pageCount: isVol1 ? 45 : 0,
        hasPdf: isVol1,
        authorName: isVol1 ? 'Daksh Sharma' : undefined,
        createdBy,
      });
    }
  }

  for (let i = 1; i <= 8; i++) {
    const padded = String(i).padStart(2, '0');
    items.push({
      id: `spinoff-${padded}`,
      category: 'spinoff',
      number: i,
      arcNumber: 0,
      arcTitle: 'COMPANION SPIN-OFF SERIES',
      title: `Spin-off ${padded} — Unannounced Companion Title`,
      subtitle: 'Editable placeholder slot',
      description:
        'Unannounced spin-off companion work. Editable title, synopsis, artwork, and pages awaiting creator upload.',
      status: 'COMING SOON',
      isPublished: true,
      isSample: true,
      coverUrl: '',
      releaseDate: 'TBA',
      pageCount: 0,
      hasPdf: false,
      createdBy,
    });
  }

  for (let i = 1; i <= 10; i++) {
    const padded = String(i).padStart(2, '0');
    items.push({
      id: `oneshot-${padded}`,
      category: 'oneshot',
      number: i,
      arcNumber: 0,
      arcTitle: 'STANDALONE ONE-SHOTS',
      title: `One-shot ${padded} — Unannounced Short Work`,
      subtitle: 'Editable placeholder slot',
      description:
        'Unannounced standalone one-shot slot. Editable title, synopsis, and pages awaiting creator upload.',
      status: 'LOCKED',
      isPublished: true,
      isSample: true,
      coverUrl: '',
      releaseDate: 'TBA',
      pageCount: 0,
      hasPdf: false,
      createdBy,
    });
  }

  for (let i = 1; i <= 6; i++) {
    const padded = String(i).padStart(2, '0');
    items.push({
      id: `ova-${padded}`,
      category: 'ova',
      number: i,
      arcNumber: 0,
      arcTitle: 'OVAS & SPECIAL EDITIONS',
      title: `OVA / Special ${padded} — Unannounced Edition`,
      subtitle: 'Editable placeholder slot',
      description:
        'Unannounced OVA or special edition slot. Editable details and media awaiting creator publication.',
      status: 'LOCKED',
      isPublished: true,
      isSample: true,
      coverUrl: '',
      releaseDate: 'TBA',
      pageCount: 0,
      hasPdf: false,
      createdBy,
    });
  }

  for (let i = 1; i <= 3; i++) {
    const padded = String(i).padStart(3, '0');
    items.push({
      id: `archive-${padded}`,
      category: 'archive',
      number: i,
      arcNumber: 0,
      arcTitle: 'OFFICIAL ARCHIVE BOOKS',
      title: `Archive ${padded} — Official Universe Dossier`,
      subtitle: `Companion Archive Volume ${padded}`,
      description:
        'Unannounced companion archive book slot covering official timelines, production notes, and reference dossiers.',
      status: 'COMING SOON',
      isPublished: true,
      isSample: true,
      coverUrl: i === 1 ? ARCHIVE_DOSSIER_ARTWORK : '',
      releaseDate: 'TBA',
      pageCount: 0,
      hasPdf: false,
      createdBy,
    });
  }

  return items;
}

export const SAMPLE_VOL1_CONTENT: CatalogueContent = {
  itemId: 'vol-01',
  pages: [],
  pdfUrl: VOL1_OFFICIAL_PDF_URL,
  pdfStoragePath: 'bundled:vol-01-official-45p.pdf',
  sampleNotice: '',
  updatedBy: 'system-catalog',
};

export const SAMPLE_CHARACTERS: CharacterProfile[] = [
  {
    id: 'char-aditya',
    name: 'ADITYA',
    designation: 'MAIN PROTAGONIST · SUBJECT 042',
    role: 'Protagonist searching for identity (Alias: Subject 042; Current Holder)',
    affiliation: 'Main Characters · Age: TO BE REVEALED',
    summary:
      "Determined and questioning. Told 'You're late, Aman,' he answers 'My name is Aditya.' Railway memory matches Aman at 98%. Carries memories recognised as Aman's; other abilities TO BE REVEALED. Relationships: Arjun, Aman, Rudra, Kael, Nyra, Ayan.",
    spoilerWarning: true,
    spoilerDetails:
      'Story Importance: Central identity mystery. First Appearance: Vol.1/Ch.2 material; exact chapter TO BE REVEALED. Secrets & Mysteries: Which boy in the two-boys photograph is he? Character Development: From defending his name to questioning it.',
    imageUrl: portraitAditya,
    status: 'AVAILABLE',
    isPublished: true,
    isSample: false,
    order: 1,
    createdBy: 'system-catalog',
  },
  {
    id: 'char-aman',
    name: 'AMAN',
    designation: 'MAIN / MYSTERY · AMAN_ORIGINAL',
    role: 'Identity at centre of mystery (Alias: Original Owner; AMAN_ORIGINAL)',
    affiliation: 'Main Characters · Age: TO BE REVEALED',
    summary:
      'One of two identical-looking boys; photograph AMAN-2012; Nyra never forgot him. Personality and skills & abilities: TO BE REVEALED. Relationships: Nyra (sister), Aditya (98% match).',
    spoilerWarning: true,
    spoilerDetails:
      'Story Importance: Original-owner mystery. First Appearance: TO BE REVEALED. Secrets & Mysteries: Full truth TO BE REVEALED. Character Development: TO BE REVEALED.',
    imageUrl: portraitAman,
    status: 'AVAILABLE',
    isPublished: true,
    isSample: false,
    order: 2,
    createdBy: 'system-catalog',
  },
  {
    id: 'char-arjun',
    name: 'ARJUN',
    designation: 'MAIN CHARACTER',
    role: 'Loyal ally / investigator',
    affiliation: 'Main Characters · Age: TO BE REVEALED',
    summary:
      'Loyal and direct. Discovers scientist recording; enters secret laboratory with Aditya. Skills & Abilities: Investigation; other skills TO BE REVEALED. Relationships: Aditya, Ayan.',
    spoilerWarning: true,
    spoilerDetails:
      'Story Importance: Loyalty theme. First Appearance: Vol.1/Ch.2 material; exact TO BE REVEALED. Secrets & Mysteries: TO BE REVEALED. Character Development: Loyalty tested by betrayal.',
    imageUrl: portraitArjun,
    status: 'AVAILABLE',
    isPublished: true,
    isSample: false,
    order: 3,
    createdBy: 'system-catalog',
  },
  {
    id: 'char-nyra',
    name: 'NYRA',
    designation: 'MAIN CHARACTER',
    role: "Keeper of Aman's memory",
    affiliation: 'Main Characters · Age: TO BE REVEALED',
    summary:
      "Devoted, refuses to forget. Abandoned platform; counting-trains promise. Skills & Abilities: TO BE REVEALED. Relationships: Aman (brother).",
    spoilerWarning: true,
    spoilerDetails:
      'Story Importance: Emotional anchor. First Appearance: TO BE REVEALED. Secrets & Mysteries: TO BE REVEALED. Character Development: TO BE REVEALED.',
    imageUrl: portraitNyra,
    status: 'AVAILABLE',
    isPublished: true,
    isSample: false,
    order: 4,
    createdBy: 'system-catalog',
  },
  {
    id: 'char-kael',
    name: 'KAEL',
    designation: 'MAIN / MYSTERY',
    role: 'Guide who reframes questions',
    affiliation: 'Main Characters · Age: TO BE REVEALED',
    summary:
      "Cryptic and controlled. Knows why Aman's memory recognises Aditya; knows Subject 001. Skills & Abilities: Knowledge of erased subjects; abilities TO BE REVEALED. Relationships: Aditya, Subject 001.",
    spoilerWarning: true,
    spoilerDetails:
      'Story Importance: Reveals hidden framing. First Appearance: Ch.2 material; exact TO BE REVEALED. Secrets & Mysteries: What Kael knows: TO BE REVEALED. Character Development: TO BE REVEALED.',
    imageUrl: portraitKael,
    status: 'AVAILABLE',
    isPublished: true,
    isSample: false,
    order: 5,
    createdBy: 'system-catalog',
  },
  {
    id: 'char-rudra',
    name: 'RUDRA',
    designation: 'ANTAGONIST · DIRECTOR',
    role: 'Antagonist / authority (Director, Project Mnemosyne)',
    affiliation: 'Supporting & Antagonist · Age: TO BE REVEALED',
    summary:
      'Controlled. Directed identity-transfer experiment; gave two-boys photograph; was not working alone. Skills & Abilities: Authority over Mnemosyne, surveillance. Relationships: Aditya, Aman, Project Mnemosyne.',
    spoilerWarning: true,
    spoilerDetails:
      'Story Importance: Director of Mnemosyne. First Appearance: Vol.1/Ch.2 material; exact TO BE REVEALED. Secrets & Mysteries: Collaborator TO BE REVEALED. Character Development: TO BE REVEALED.',
    imageUrl: portraitRudra,
    status: 'AVAILABLE',
    isPublished: true,
    isSample: false,
    order: 6,
    createdBy: 'system-catalog',
  },
  {
    id: 'char-ayan',
    name: 'AYAN',
    designation: 'SUPPORTING / MYSTERY',
    role: 'Guide / betrayer (Presented role: Guide)',
    affiliation: 'Supporting & Antagonist · Age: TO BE REVEALED',
    summary:
      'Conflicted and secretive. Held Final Chamber access card; instructed to bring Aditya there. Skills & Abilities: Authorised Final Chamber access. Relationships: Aditya, Arjun, unknown caller.',
    spoilerWarning: true,
    spoilerDetails:
      'Story Importance: Delivers Aditya to truth. First Appearance: TO BE REVEALED. Secrets & Mysteries: Who instructed him: TO BE REVEALED. Character Development: Guide to betrayer.',
    imageUrl: portraitAyan,
    status: 'AVAILABLE',
    isPublished: true,
    isSample: false,
    order: 7,
    createdBy: 'system-catalog',
  },
  {
    id: 'char-subject-001',
    name: 'SUBJECT 001',
    designation: 'MYSTERY / PAST-GENERATION',
    role: 'First erased subject (First person they tried to erase)',
    affiliation: 'Mystery Characters · Age: TO BE REVEALED',
    summary:
      'Photographed in experiment room; name removed. Personality and skills & abilities: TO BE REVEALED. Relationships: Kael, Project Mnemosyne.',
    spoilerWarning: true,
    spoilerDetails:
      'Story Importance: Origin of erasure. First Appearance: Photograph reveal; exact TO BE REVEALED. Secrets & Mysteries: Original name TO BE REVEALED. Character Development: TO BE REVEALED.',
    imageUrl: portraitSubject001,
    status: 'AVAILABLE',
    isPublished: true,
    isSample: false,
    order: 8,
    createdBy: 'system-catalog',
  },
  {
    id: 'char-the-original',
    name: 'THE ORIGINAL',
    designation: 'MYSTERY · ORIGINAL IDENTITY',
    role: 'Original identity (Alias: Mysterious Voice; Original Identity)',
    affiliation: 'Mystery Characters · Age: TO BE REVEALED',
    summary:
      "Behind glass in Final Chamber; calls Aditya 'Aman... you finally came home.' Personality and skills & abilities: TO BE REVEALED. Relationships: Aditya/Aman, Ayan.",
    spoilerWarning: true,
    spoilerDetails:
      'Story Importance: Climax reveal. First Appearance: Final Chamber reveal; exact TO BE REVEALED. Secrets & Mysteries: Whose identity: TO BE REVEALED. Character Development: TO BE REVEALED.',
    imageUrl: portraitTheOriginal,
    status: 'AVAILABLE',
    isPublished: true,
    isSample: false,
    order: 9,
    createdBy: 'system-catalog',
  },
];

export interface RelationshipEntry {
  pair: string;
  detail: string;
}

export const OFFICIAL_RELATIONSHIPS: RelationshipEntry[] = [
  { pair: 'Aditya — Aman', detail: '98% memory match; Original Owner / Current Holder' },
  { pair: 'Nyra — Aman', detail: 'Sister / brother' },
  { pair: 'Arjun — Aditya', detail: 'Loyal ally' },
  { pair: 'Rudra — Project Mnemosyne', detail: 'Director' },
  { pair: 'Ayan — Aditya', detail: 'Guide who delivered him to Final Chamber' },
  { pair: 'Kael — Subject 001', detail: 'Knows erased history' },
];

export const SAMPLE_ARCHIVE_FILES: ArchiveFile[] = [
  {
    id: 'arch-sample-subject',
    code: 'MNM-SUBJ-001',
    category: 'subject',
    title: 'Sample Subject Dossier — Slot 01',
    dateLabel: 'SAMPLE RECORD',
    classification: 'DECLASSIFIED',
    summary:
      'Sample Mnemosyne subject entry demonstrating classified dossier layout. Official subject records are managed by the creator in Firestore.',
    details:
      'No official canon details have been invented here. Use the Creator Studio to author official subject files, attach evidence imagery, and control access status.',
    imageUrl: ARCHIVE_DOSSIER_ARTWORK,
    status: 'AVAILABLE',
    isPublished: true,
    isSample: true,
    order: 1,
    createdBy: 'system-catalog',
  },
  {
    id: 'arch-sample-evidence',
    code: 'MNM-EVD-014',
    category: 'evidence',
    title: 'Sample Evidence Exhibit — Uncatalogued Reel',
    dateLabel: 'SAMPLE RECORD',
    classification: 'REDACTED',
    summary:
      'Sample physical evidence entry demonstrating exhibition photography and classification markers.',
    details:
      'Creator-managed evidence log for artifacts, audio cassettes, photographs, and chain-of-custody records.',
    imageUrl: COVER_ARC2_ARTWORK,
    status: 'AVAILABLE',
    isPublished: true,
    isSample: true,
    order: 2,
    createdBy: 'system-catalog',
  },
  {
    id: 'arch-sample-timeline',
    code: 'MNM-TIME-000',
    category: 'timeline',
    title: 'Chronology Slot — The Day Before Mnemosyne',
    dateLabel: 'TBA',
    classification: 'EYES ONLY',
    summary:
      'Locked chronology marker referencing Volume 24. Official timeline dates are concealed until unlocked by the creator.',
    details: '',
    imageUrl: '',
    status: 'LOCKED',
    isPublished: true,
    isSample: true,
    order: 3,
    createdBy: 'system-catalog',
  },
  {
    id: 'arch-sample-location',
    code: 'MNM-LOC-009',
    category: 'location',
    title: 'Sample Location File — Subterranean Vault',
    dateLabel: 'SAMPLE RECORD',
    classification: 'DECLASSIFIED',
    summary:
      'Sample site survey slot for key locations across the five manga arcs.',
    details:
      'Official architectural descriptions and site notes can be added from the Creator Dashboard.',
    imageUrl: HERO_ARTWORK,
    status: 'AVAILABLE',
    isPublished: true,
    isSample: true,
    order: 4,
    createdBy: 'system-catalog',
  },
  {
    id: 'arch-sample-document',
    code: 'MNM-DOC-038',
    category: 'document',
    title: 'Sample Classified Memorandum — Protocol Zero',
    dateLabel: 'TBA',
    classification: 'EYES ONLY',
    summary:
      'Locked classified document entry reserved for official archive publication.',
    details: '',
    imageUrl: '',
    status: 'LOCKED',
    isPublished: true,
    isSample: true,
    order: 5,
    createdBy: 'system-catalog',
  },
];

export const SAMPLE_ANNOUNCEMENTS: Announcement[] = [
  {
    id: 'news-sample-01',
    category: 'ANNOUNCEMENT',
    title: 'Official Publishing Portal Initialized for THE MEMORY THIEF',
    excerpt:
      'Sample dispatch: The 38-volume catalogue across five arcs, Mnemosyne Classified Archive, and Creator Studio are ready for live publication.',
    body: 'This is a sample editorial announcement. Sign in via the Creator Portal to edit newsroom dispatches, announce volume release dates, and publish new announcements to all visitors in real time.',
    releaseDate: 'Sample Notice',
    isPinned: true,
    isPublished: true,
    createdBy: 'system-catalog',
  },
  {
    id: 'news-sample-02',
    category: 'RELEASE',
    title: 'Arc 1 — The Lost Identity Catalogue Index Live',
    excerpt:
      'Sample dispatch: Volumes 01 through 10 are indexed in the public library awaiting creator manuscript uploads.',
    body: 'Visitors can browse all 38 volumes and companion works. Volumes marked LOCKED or COMING SOON enforce server-side access restrictions until unlocked by the creator.',
    releaseDate: 'Sample Notice',
    isPinned: false,
    isPublished: true,
    createdBy: 'system-catalog',
  },
];

export const SAMPLE_POLLS: ReaderPoll[] = [
  {
    id: 'poll-sample-01',
    question: 'Sample Reader Poll: Which arc title intrigues you most?',
    options: [
      { id: 'arc1', label: 'Arc 1 — The Lost Identity' },
      { id: 'arc2', label: 'Arc 2 — The Memory Black Market' },
      { id: 'arc3', label: 'Arc 3 — The False History' },
      { id: 'arc4', label: 'Arc 4 — The Last Reality' },
      { id: 'arc5', label: 'Arc 5 — The Final Record' },
    ],
    voteCounts: { arc1: 0, arc2: 0, arc3: 0, arc4: 0, arc5: 0 },
    totalVotes: 0,
    isActive: true,
    isPublished: true,
    createdBy: 'system-catalog',
  },
];

// SHA-256 of normalized "mnemosyne"
export const SAMPLE_CHALLENGES: MysteryChallenge[] = [
  {
    id: 'challenge-sample-01',
    code: 'CIPHER-001',
    title: 'Sample Mystery Challenge: Name the Archive',
    prompt:
      'Sample cipher challenge for the Reader Zone. Identify the nine-letter name of the central classified archive referenced in Volume 24 and Volume 35.',
    hint: 'Greek personification of memory; begins with M.',
    answerHash: '85b865f4412361fa4861e523544348b0a149654b76e7f4830c028a21cb3126b8',
    isPublished: true,
    createdBy: 'system-catalog',
  },
];

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  creatorPenName: '[Creator Pen Name — Editable in Dashboard]',
  creatorRole: 'Creator & Mangaka of THE MEMORY THIEF',
  creatorBio:
    'Sample placeholder biography. Sign in to the Creator Studio to customize your pen name, official biography, and publishing imprint without touching code.',
  creatorStatement:
    'Some memories were never yours. Use this space in the Creator Dashboard to publish your official author note to readers worldwide.',
  publisherImprint: 'THE MEMORY THIEF OFFICIAL PRESS',
  featuredVolumeId: 'vol-01',
  updatedBy: 'system-catalog',
};

export async function sha256Hex(input: string): Promise<string> {
  const normalized = input.trim().toLowerCase();
  const data = new TextEncoder().encode(normalized);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
