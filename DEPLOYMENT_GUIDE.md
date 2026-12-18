# THE MEMORY THIEF — Firebase Setup & Public Hosting Deployment Guide

Your project is already wired to Firebase Project **`mystic-axiom-8drm3`** (`firebase-applet-config.json`). Follow these steps to finalize Firebase Storage & Hosting and obtain your permanent public URL.

## 1. Enable Firebase Storage & Authentication Providers (Firebase Console)
1. Open the [Firebase Console](https://console.firebase.google.com/project/mystic-axiom-8drm3/overview).
2. **Authentication -> Sign-in method**:
   - Confirm **Google** sign-in is enabled.
   - Under **Settings -> Authorized domains**, verify your Firebase Hosting domains (`mystic-axiom-8drm3.web.app` and `mystic-axiom-8drm3.firebaseapp.com`) are listed (Firebase Hosting domains are added automatically when enabled).
3. **Storage**:
   - Click **Build -> Storage -> Get started** to initialize your Cloud Storage bucket (`mystic-axiom-8drm3.firebasestorage.app`) if not already activated.
4. **Hosting**:
   - Click **Build -> Hosting -> Get started** to activate Firebase Hosting on the project.

## 2. Firestore Database Structure
All collections are defined in `firebase-blueprint.json`:
- `/catalogue/{itemId}` — All 38 main volumes (5 arcs), 8 spin-offs, 10 one-shots, 6 OVAs/specials, and 3 archive books.
- `/catalogue/{itemId}/content/{docId}` — Protected page sequences and PDF edition URLs (readable publicly **only** when parent `status == 'AVAILABLE'` and `isPublished == true`).
- `/characters/{charId}` — Character profiles with spoiler flags.
- `/archiveFiles/{fileId}` — Mnemosyne Classified Archive records (`subject`, `evidence`, `timeline`, `location`, `document`).
- `/announcements/{postId}` — Newsroom dispatches.
- `/readerTheories/{theoryId}` — Reader Zone theories & feedback.
- `/polls/{pollId}` + `/polls/{pollId}/votes/{uid}` — Reader polls with 1-vote-per-user atomic rules.
- `/challenges/{challengeId}` — Mystery challenges (answers stored as SHA-256 hashes).
- `/siteConfig/universe` — Editable creator pen name, bio, author statement, and featured volume.
- `/admins/{uid}` — Authorized creator accounts.

## 3. Security Rules
- **Firestore**: `firestore.rules` (deployed to project database `ai-studio-c398cc37-0c9a-4dc6-949e-ffa37c4dc1c9`).
- **Storage**: `storage.rules` (enforces creator-only uploads up to 25MB JPG/JPEG/PNG/WEBP and 80MB PDF, isolates `/vault/**` strictly to the creator, and exposes `/published/**` and `/covers/**` for public releases).

## 4. Exact Public Deployment Commands
Run these commands from the project root on your local machine (or CI environment with Firebase CLI installed):

```bash
# 1. Install Firebase CLI globally (if not installed)
npm install -g firebase-tools

# 2. Authenticate with your Google account
firebase login

# 3. Install project dependencies and build production bundle
npm install
npm run build

# 4. Deploy Hosting, Firestore Rules, and Storage Rules together
firebase deploy --only hosting,firestore:rules,storage
```

## 5. Obtaining Your Public URL
After `firebase deploy` completes, the CLI outputs your live public URL:
- **`https://mystic-axiom-8drm3.web.app`** (and `https://mystic-axiom-8drm3.firebaseapp.com`)

You can share that single URL with anyone worldwide on mobile, tablet, or desktop.

## 6. First-Time Creator Initialization & Multi-Device Testing
1. Open your public URL (`https://mystic-axiom-8drm3.web.app/creator`) and sign in with your Creator Google account (`dakshsharma5b@gmail.com`).
2. In **Creator Studio**, click **Initialize Official 65-Item Catalogue in Firestore** to write all 38 volumes, companion slots, sample dossiers, and About settings into Cloud Firestore.
3. Upload pages/covers/PDFs in **Upload Studio**, unlock volumes when ready, and customize your **Pen Name** under **About & Pen Name**.
4. Open an incognito window or a second phone/browser on `https://mystic-axiom-8drm3.web.app` without logging in:
   - Verify published/available items appear identically.
   - Open a `LOCKED` volume and confirm `"THIS MEMORY IS NOT YET AVAILABLE. Access to this content has not been granted by the creator."` appears with zero leaked files.
   - Confirm `DRAFT` and `PRIVATE` items remain invisible to public visitors.
