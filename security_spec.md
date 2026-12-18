# Security Specification — THE MEMORY THIEF

## 1. Data Invariants
1. **Unpublished Content Isolation**: Items in `/catalogue/{itemId}` with `status` of `DRAFT` or `PRIVATE`, or `isPublished == false`, are strictly invisible to public readers (`get` and `list`).
2. **Locked/Coming Soon Content Protection**: Even when a catalogue entry is publicly visible (`LOCKED` or `COMING SOON`), its `/catalogue/{itemId}/content/{docId}` subdocument (containing manga page URLs and PDF URLs) MUST reject all public `get` and `list` requests unless the parent `/catalogue/{itemId}` document has `isPublished == true && status == 'AVAILABLE'`.
3. **Creator-Only Publishing & Administration**: Only verified Creator accounts (`isAdmin()`) can create, update, or delete catalogue items, content pages, characters, archive files, newsroom announcements, polls, challenges, site configuration, and admin records.
4. **Reader Identity Integrity**: Reader theories in `/readerTheories/{theoryId}` require a verified email (`email_verified == true`), `authorId == request.auth.uid`, and immutable `authorId`/`createdAt` after creation.
5. **Atomic Single-Vote Enforcement**: Each verified user can cast at most one vote per poll via an atomic write creating `/polls/{pollId}/votes/{uid}` and incrementing `/polls/{pollId}.totalVotes` by exactly `1`, verified via `existsAfter()` / `getAfter()`.
6. **Zero Trust Schema Enforcement**: Every write is validated by a dedicated `isValid[Entity]()` helper enforcing exact keys (`hasAll` + `hasOnly`), string length bounds, numeric bounds, array size bounds, and server timestamps (`request.time`).

## 2. The "Dirty Dozen" Attack Payloads
1. **Public Read of Draft Volume**: Unauthenticated `get` on `/catalogue/vol-02` where `status == 'DRAFT'`. -> **MUST DENY**.
2. **Public Read of Locked Manga Pages**: Unauthenticated `get` on `/catalogue/vol-02/content/pages` where parent `status == 'LOCKED'`. -> **MUST DENY**.
3. **Query Scraping Private Catalogue**: Public `list` on `/catalogue` attempting to read all documents without `where('isPublished', '==', true)`. -> **MUST DENY**.
4. **Shadow Field Injection on Theory**: Authenticated user creates `/readerTheories/t1` with extra ghost field `isVerified: true` or `role: 'admin'`. -> **MUST DENY**.
5. **Email Spoofing Attack**: User with `email: 'dakshsharma5b@gmail.com'` and `email_verified: false` attempts to write to `/catalogue/vol-01`. -> **MUST DENY**.
6. **Self-Privilege Escalation**: Verified non-admin user attempts `setDoc` on `/admins/{uid}` to grant themselves creator access. -> **MUST DENY**.
7. **Theory Author Spoofing**: Verified user `uidA` creates `/readerTheories/t2` with `authorId: 'uidB'`. -> **MUST DENY**.
8. **ID Poisoning Attack**: Attacker attempts to write `/readerTheories/..invalid..id..` or a 500-character document ID. -> **MUST DENY**.
9. **Resource Exhaustion (1MB String)**: User submits `/readerTheories/t3` with a 50,000-character `body`. -> **MUST DENY**.
10. **Double Vote / Orphaned Poll Vote**: User tries to create `/polls/poll-1/votes/{uid}` without atomically incrementing `/polls/poll-1.totalVotes`, or attempts to increment `totalVotes` by `+100`. -> **MUST DENY**.
11. **Timestamp Forgery**: Creator or reader submits `createdAt` or `updatedAt` with a forged client timestamp instead of `request.time`. -> **MUST DENY**.
12. **Non-Creator Admin Deletion**: Verified non-admin user attempts `deleteDoc` on `/announcements/post-1` or `/siteConfig/universe`. -> **MUST DENY**.

## 3. Red Team Audit Checklist
- [x] Global deny-all catch-all at top of `/databases/{database}/documents`.
- [x] All `isAdmin()` checks require `request.auth.token.email_verified == true`.
- [x] `isValidId()` applied on all single-doc operations, never on `list`.
- [x] Every `is string` check paired with `.size() <= MAX`.
- [x] Every `update` rule begins with `isValid[Entity](incoming())` and uses `affectedKeys().hasOnly(...)`.
- [x] No `allow list` delegates filtering to the client.
