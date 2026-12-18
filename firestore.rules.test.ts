/**
 * Dirty Dozen Security Rule Verification Matrix for THE MEMORY THIEF
 * Covers all 12 adversarial payloads against DRAFT_firestore.rules / firestore.rules.
 */
export interface RuleTestCase {
  id: number;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  description: string;
}

export const DIRTY_DOZEN_TESTS: RuleTestCase[] = [
  {
    id: 1,
    name: 'Public Read of Draft Volume',
    path: '/catalogue/vol-02',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    description: 'Unauthenticated visitor attempts to fetch a DRAFT or PRIVATE catalogue record.',
  },
  {
    id: 2,
    name: 'Public Read of Locked Manga Pages',
    path: '/catalogue/vol-02/content/pages',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    description: 'Unauthenticated visitor attempts to read pages or PDF URLs of a LOCKED volume.',
  },
  {
    id: 3,
    name: 'Unscoped Public List Scraping',
    path: '/catalogue',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    description: 'Public list query missing isPublished == true and public status filter.',
  },
  {
    id: 4,
    name: 'Shadow Field Injection on Theory',
    path: '/readerTheories/theory-shadow',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Payload includes unallowed ghost key isVerified: true.',
  },
  {
    id: 5,
    name: 'Unverified Email Admin Spoof',
    path: '/catalogue/vol-01',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Token with admin email but email_verified == false attempts update.',
  },
  {
    id: 6,
    name: 'Self-Privilege Escalation',
    path: '/admins/attacker-uid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Non-admin verified user attempts to add self to admins collection.',
  },
  {
    id: 7,
    name: 'Theory Author Spoofing',
    path: '/readerTheories/theory-spoof',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'User uidA submits theory with authorId set to uidB.',
  },
  {
    id: 8,
    name: 'ID Poisoning Attack',
    path: '/readerTheories/bad..id..with$chars',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Document ID violates ^[a-zA-Z0-9_\\-]+$ regex guard.',
  },
  {
    id: 9,
    name: 'Resource Exhaustion (Oversized String)',
    path: '/readerTheories/theory-huge',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Theory body exceeds 2000 character size bound.',
  },
  {
    id: 10,
    name: 'Double Vote or Non-Atomic Poll Tampering',
    path: '/polls/poll-1/votes/uidA',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Vote created without atomic +1 increment on parent poll totalVotes.',
  },
  {
    id: 11,
    name: 'Timestamp Forgery',
    path: '/readerTheories/theory-time',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Client submits forged past timestamp instead of request.time.',
  },
  {
    id: 12,
    name: 'Unauthorized Site Config Deletion',
    path: '/siteConfig/universe',
    operation: 'delete',
    expected: 'PERMISSION_DENIED',
    description: 'Verified non-admin user attempts to delete global site configuration.',
  },
];
