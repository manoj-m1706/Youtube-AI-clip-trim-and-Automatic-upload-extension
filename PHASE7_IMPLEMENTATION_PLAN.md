# Phase 7: YouTube OAuth Authentication and Video Uploading - Implementation Plan

## Overview
Implement complete YouTube account authentication and direct video uploading using Google OAuth 2.0 and YouTube Data API v3.

---

## Current State Analysis

### What Already Exists:
1. **Manifest V3 OAuth Config** - `identity` permission, `oauth2` with client_id placeholder, scopes for upload/readonly/profile
2. **Background Service Worker** - `getAccessToken()`, `refreshAccessToken()`, `youtubeApiRequest()` helpers
3. **Basic Upload Function** - `uploadToYouTube()` with resumable upload (16MB chunks)
4. **UploadQueue Component** - Basic UI for ready/uploading/uploaded clips
5. **Database** - IndexedDB for clips, chrome.storage for settings
6. **Companion App** - FFmpeg processing for video preparation

### Gaps to Fill:
1. **OAuth Configuration Guide** - Clear setup instructions for Google Cloud Console
2. **Channel Info Display** - Fetch and show authenticated user's channel
3. **Complete Upload Metadata UI** - Title, description, privacy, tags, category, language, made-for-kids
4. **Upload Progress Tracking** - Real progress (not simulated), cancel/retry/resume
5. **Upload History** - Persistent database of upload jobs
6. **Error Handling** - Comprehensive error handling for all failure modes
7. **Quota Management** - Respect API limits
8. **Shorts Support** - Proper handling of 9:16 vertical videos
8. **Tests** - Unit and integration tests

---

## Implementation Tasks

### Task 1: Google Cloud Configuration Documentation
- [ ] Create `docs/GOOGLE_CLOUD_SETUP.md` with step-by-step instructions
- [ ] Document OAuth consent screen configuration
- [ ] Document OAuth client ID creation (Chrome Extension type)
- [ ] Document authorized redirect URI: `https://<extension-id>.chromiumapp.org/`
- [ ] Document test user configuration for testing mode
- [ ] Document required API enablement (YouTube Data API v3)
- [ ] Document quota information

### Task 2: Enhanced OAuth Authentication Flow
- [ ] Create `YouTubeAuth` class in background for token management
- [ ] Add connection status UI in popup (Settings tab)
- [ ] Implement "Connect YouTube Account" button
- [ ] Handle user cancellation gracefully
- [ ] Handle OAuth errors (invalid client, access_denied, etc.)
- [ ] Implement token expiration detection and auto-refresh
- [ ] Add "Disconnect Account" functionality
- [ ] Display authentication status with channel info

### Task 3: YouTube Channel Information Retrieval
- [ ] Add `getChannelInfo()` to background using `channels.list` API
- [ ] Display: channel name, channel ID, thumbnail, subscriber count (optional)
- [ ] Handle accounts without channels (unlinked, brand accounts)
- [ ] Cache channel info to avoid repeated API calls
- [ ] Show connection status in UI

### Task 4: Complete Video Upload Interface
- [ ] Create new `YouTubeUpload` component (replace/enhance UploadQueue)
- [ ] **Video Selection** - List ready clips with preview, duration, resolution, file size
- [ ] **Title Field** - Required, validate ≤100 chars, character counter
- [ ] **Description Field** - Optional, validate ≤5000 chars, char counter
- [ ] **Privacy Selector** - Radio: Public / Unlisted / Private (with explanations)
- [ ] **Tags Input** - Comma-separated, max 500 chars total
- [ ] **Category Dropdown** - YouTube categories (22=People & Blogs default)
- [ ] **Language Selector** - ISO 639-1 codes
- [ ] **Made for Kids** - Yes/No toggle (required by COPPA)
- [ ] **Custom Thumbnail** - Optional file upload (image)
- [ ] **Shorts Detection** - Auto-detect 9:16 videos ≤60s, show badge
- [ ] **Preview** - Show video thumbnail and metadata before upload
- [ ] **Upload Button** - Disabled until all required fields valid

### Task 5: Official YouTube Data API Upload Implementation
- [ ] Refactor `uploadToYouTube()` to use proper resumable upload protocol
- [ ] Implement chunked upload with progress callbacks
- [ ] Handle video file streaming (don't load entire file into memory)
- [ ] Support resumable session recovery (store upload URL)
- [ ] Proper Content-Type handling (video/mp4, video/webm)
- [ ] Handle API responses: 200/201 (complete), 308 (continue), 404/400 (session expired)
- [ ] Implement exponential backoff for retries
- [ ] Validate video meets YouTube requirements before upload

### Task 6: Upload Progress and Management
- [ ] Real-time progress: percentage, bytes uploaded, speed, ETA
- [ ] **Cancel Upload** - AbortController, clean up resumable session
- [ ] **Retry Failed Upload** - Re-initiate with same or new session
- [ ] **Resume Interrupted Upload** - Use stored upload URL if session valid
- [ ] **Upload Queue** - Sequential upload of multiple clips
- [ ] **Queue Management** - Reorder, pause, remove from queue
- [ ] **Persist Upload State** - Save to IndexedDB so restarts don't lose state
- [ ] **Background Upload** - Continue if popup closes (service worker)

### Task 7: Upload Result Handling
- [ ] Parse successful response for video ID
- [ ] Construct video URL: `https://youtube.com/watch?v=<videoId>`
- [ ] Display: Video ID, Title, Privacy, URL, "Open on YouTube" button
- [ ] Handle YouTube processing states:
  - Upload completed → "Processing" → "Published/Failed"
  - Poll `videos.get` for processing status
  - Don't claim public visibility for private/unlisted/processing
- [ ] Store result in upload history

### Task 8: Short-Form Video Support
- [ ] Accept 9:16 exported videos without conversion
- [ ] Preserve dimensions and audio sync
- [ ] Display duration and dimensions before upload
- [ ] Don't force landscape conversion
- [ ] Don't claim guaranteed Shorts status (YouTube decides)
- [ ] Show "Shorts eligible" indicator for ≤60s vertical videos

### Task 9: Error Handling
- [ ] Map YouTube API errors to user-friendly messages:
  - `quotaExceeded` → "Daily upload limit reached. Try tomorrow."
  - `authError` → "Please reconnect your YouTube account."
  - `invalidMedia` → "Video format not supported. Use MP4/WebM."
  - `fileTooLarge` → "Video exceeds 256GB limit."
  - `insufficientPermissions` → "Grant YouTube upload permission."
  - `resumableUploadAborted` → "Upload session expired. Retry."
  - `networkError` → "Connection lost. Will retry automatically."
- [ ] Implement retry with exponential backoff for transient errors
- [ ] Don't retry permanent errors (invalid metadata, quota exceeded)
- [ ] Log errors for debugging (no tokens/secrets)

### Task 10: Quota and API Limits
- [ ] Document current YouTube Data API quota (10,000 units/day default)
- [ ] Upload costs: ~1600 units per video insert
- [ ] Channel info: 1 unit per request
- [ ] Avoid unnecessary API calls (cache channel info)
- [ ] Handle 403 quotaExceeded gracefully
- [ ] Make API usage configurable (optional: batch uploads)

### Task 11: Database and Upload History
- [ ] Extend IndexedDB with `upload_jobs` store
- [ ] Schema: jobId, clipId, fileRef, videoId, title, description, privacy, status, uploadedBytes, totalBytes, sessionUrl, createdAt, completedAt, error
- [ ] Never store OAuth tokens in history
- [ ] Upload History screen in popup
- [ ] Filter: All / Success / Failed / Pending / Cancelled
- [ ] Actions: Retry, Open Video, Delete History Entry

### Task 12: Security and Privacy
- [ ] HTTPS for all API calls (already enforced)
- [ ] Tokens in `chrome.storage.session` (ephemeral, cleared on sign-out)
- [ ] Never log tokens or secrets
- [ ] Minimum scopes: `youtube.upload`, `youtube.readonly`, `userinfo.profile`
- [ ] Validate local file paths before upload
- [ ] Companion app: CORS/origin validation
- [ ] Require explicit user confirmation before upload
- [ ] Don't expose credentials to AI providers

### Task 13: Testing
- [ ] Unit tests for OAuth flow (mock chrome.identity)
- [ ] Unit tests for upload metadata validation
- [ ] Unit tests for resumable upload logic (mock fetch)
- [ ] Unit tests for error handling
- [ ] Integration test: Upload Phase 4 exported clip
- [ ] Integration test: Upload Phase 6 edited clip
- [ ] Integration test: Upload vertical (9:16) clip
- [ ] Integration test: Verify returned video ID and URL
- [ ] Integration test: Upload history persistence
- [ ] E2E test with test YouTube account (when credentials available)
- [ ] Clearly mark mocked vs real tests

### Task 14: Build and Verification
- [ ] TypeScript strict mode checks pass
- [ ] ESLint passes
- [ ] Build Chrome extension (`npm run build:extension`)
- [ ] Build companion app (`npm run build:companion`)
- [ ] Verify OAuth configuration in manifest
- [ ] Verify account connection flow
- [ ] Verify channel info retrieval
- [ ] Verify upload metadata validation
- [ ] Verify upload progress tracking
- [ ] Verify resumable upload
- [ ] Verify upload history
- [ ] Verify video ID retrieval and URL construction

---

## File Changes Required

### New Files:
1. `extension/src/background/youtube-auth.ts` - OAuth management class
2. `extension/src/background/youtube-upload.ts` - Upload implementation
3. `extension/src/background/upload-history.ts` - Upload history DB
4. `extension/src/popup/components/YouTubeUpload.tsx` - Complete upload UI
5. `extension/src/popup/components/UploadHistory.tsx` - History screen
6. `extension/src/popup/components/YouTubeAuthStatus.tsx` - Auth status display
7. `docs/GOOGLE_CLOUD_SETUP.md` - Setup guide
8. `docs/YOUTUBE_UPLOAD_GUIDE.md` - User guide

### Modified Files:
1. `extension/public/manifest.json` - Update OAuth client_id placeholder docs
2. `extension/src/background/index.ts` - Integrate new auth/upload modules
3. `extension/src/shared/types.ts` - Add upload job types
4. `extension/src/shared/constants.ts` - Add upload constants
5. `extension/src/shared/db.ts` - Add upload_jobs store
6. `extension/src/popup/App.tsx` - Add upload history tab, auth status
7. `extension/src/popup/components/Settings.tsx` - Add YouTube auth section
8. `companion/src/index.ts` - Add upload support if needed

---

## OAuth Architecture Decision

**Chosen Approach: Chrome Identity API (`chrome.identity.getAuthToken`)**

Rationale:
- Native to Chrome Extensions MV3
- Handles token storage securely (encrypted, ephemeral)
- Automatic token refresh
- No need to handle PKCE, redirect URIs manually
- Works with `oauth2` manifest configuration
- User sees native Google OAuth dialog

**Flow:**
1. User clicks "Connect YouTube Account"
2. `chrome.identity.getAuthToken({interactive: true})` → opens Google OAuth dialog
3. User grants permissions (upload, readonly, profile)
4. Chrome returns access token
5. Background uses token for API calls
6. Token auto-refreshed by Chrome when expired
7. On disconnect: `chrome.identity.removeCachedAuthToken()`

**Required Manifest Config:**
```json
"oauth2": {
  "client_id": "YOUR_CLIENT_ID.apps.googleusercontent.com",
  "scopes": [
    "https://www.googleapis.com/auth/youtube.upload",
    "https://www.googleapis.com/auth/youtube.readonly",
    "https://www.googleapis.com/auth/userinfo.profile"
  ]
}
```

**Google Cloud Console Setup:**
1. Create project → Enable YouTube Data API v3
2. OAuth Consent Screen → External, add test users
3. Credentials → Create OAuth Client ID → Chrome Extension
4. Application ID = Chrome Extension ID (from `chrome://extensions`)
5. Authorized redirect URI auto-generated: `https://<extension-id>.chromiumapp.org/`

---

## API Endpoints Used

| Operation | Endpoint | Quota Cost |
|-----------|----------|------------|
| Upload Video | `POST /youtube/v3/videos?part=snippet,status&uploadType=resumable` | ~1600 |
| Get Channel | `GET /youtube/v3/channels?part=snippet,statistics&mine=true` | 1 |
| Get Video Status | `GET /youtube/v3/videos?part=status,processingDetails&id={id}` | 1 |
| Set Thumbnail | `POST /youtube/v3/thumbnails/set?videoId={id}` | ~50 |

---

## Upload Flow Details

### Resumable Upload Protocol:
1. **Initiate**: POST to `/videos?uploadType=resumable` with metadata → Get `Location` header (upload URL)
2. **Upload**: PUT chunks to upload URL with `Content-Range` header
3. **Progress**: Track bytes sent via response `Range` header
4. **Complete**: Final response 200/201 with video resource (contains `id`)
5. **Error Recovery**: On 308, continue from `Range`; on 404/400, restart from step 1

### Chunk Size: 16MB (configurable)
- Balance between memory usage and request overhead
- Stream from file/blob, don't load entirely

### Progress Calculation:
- `percentage = (bytesUploaded / totalBytes) * 100`
- `speed = bytesUploaded / elapsedSeconds`
- `eta = (totalBytes - bytesUploaded) / speed`

---

## Database Schema: upload_jobs

```typescript
interface UploadJob {
  id: string;                    // UUID
  clipId: string;                // Reference to CapturedClip
  filePath: string;              // Local file path or blob reference
  videoId?: string;              // YouTube video ID (after success)
  title: string;
  description: string;
  tags: string[];
  privacyStatus: 'public' | 'unlisted' | 'private';
  categoryId: string;            // Default '22'
  language?: string;
  madeForKids: boolean;
  thumbnailPath?: string;        // Optional custom thumbnail
  status: UploadStatus;
  uploadedBytes: number;
  totalBytes: number;
  uploadUrl?: string;            // Resumable session URL
  error?: string;
  createdAt: number;
  startedAt?: number;
  completedAt?: number;
}

type UploadStatus = 
  | 'pending' 
  | 'uploading' 
  | 'processing'  // YouTube processing after upload
  | 'completed' 
  | 'failed' 
  | 'cancelled';
```

---

## UI Components Structure

```
YouTubeUpload (main component)
├── YouTubeAuthStatus (shows connection state)
├── ClipSelector (pick from ready clips)
├── UploadMetadataForm (title, desc, privacy, tags, etc.)
├── UploadProgress (progress bar, speed, ETA, cancel)
├── UploadQueue (list of pending/uploading/completed)
└── UploadResult (video ID, URL, open button)

UploadHistory (separate tab)
├── FilterTabs (All/Success/Failed/Pending)
├── UploadHistoryList
│   └── UploadHistoryItem (status, title, date, actions)
└── EmptyState
```

---

## Error Handling Strategy

| Error Type | Detection | User Message | Recovery Action |
|------------|-----------|--------------|-----------------|
| Network | fetch throws / timeout | "Connection lost. Retrying..." | Auto-retry with backoff |
| Auth Expired | 401 response | "Session expired. Reconnecting..." | Auto-refresh token, retry |
| Quota Exceeded | 403 quotaExceeded | "Daily limit reached. Try tomorrow." | Disable upload until reset |
| Invalid Media | 400 invalidMedia | "Video format not supported." | Show requirements, don't retry |
| Session Expired | 404 on upload URL | "Upload session expired." | Restart upload from beginning |
| User Cancelled | AbortController | "Upload cancelled." | Clean up, allow retry |
| Processing Failed | videos.get status=failed | "YouTube processing failed." | Show error, allow re-upload |

---

## Testing Strategy

### Unit Tests (Jest + Mocking):
- `youtube-auth.test.ts` - OAuth flow, token refresh, disconnect
- `youtube-upload.test.ts` - Resumable upload logic, progress, errors
- `upload-history.test.ts` - DB operations, filtering
- `metadata-validation.test.ts` - Title/desc length, privacy values

### Integration Tests:
- Mock YouTube API responses
- Test full upload flow with mocked fetch
- Test queue management
- Test history persistence across reloads

### E2E Tests (Manual with Test Account):
- Connect test YouTube account
- Upload Phase 4 clip (WebM from tabCapture)
- Upload Phase 6 clip (MP4 from FFmpeg)
- Upload 9:16 vertical clip
- Verify video appears on YouTube
- Verify URL construction
- Verify history entry

---

## Build Commands

```bash
# Type checking
cd extension && npm run typecheck

# Linting
cd extension && npm run lint

# Build extension
cd extension && npm run build

# Build companion
cd companion && npm run build

# Run tests
cd extension && npm test
cd companion && npm test
```

---

## Known Limitations

1. **Chrome Identity API** requires published extension or unpacked with extension ID
2. **YouTube API Quota** default 10k units/day = ~6 uploads/day
3. **Resumable Sessions** expire after ~1 week of inactivity
4. **Large Files** >2GB may need chunked streaming (current: loads in memory)
5. **Brand Accounts** may need additional handling for channel selection
6. **Processing Polling** not implemented (would need background periodic check)

---

## Next Steps

1. Start with Task 1: Google Cloud Setup Documentation
2. Implement Task 2: Enhanced OAuth Authentication
3. Implement Task 3: Channel Info Retrieval
4. Implement Task 4: Complete Upload UI
5. Implement Task 5: Resumable Upload
6. Implement Task 6: Progress & Queue Management
7. Implement Task 7: Result Handling
8. Implement Task 8: Shorts Support
9. Implement Task 9: Error Handling
10. Implement Task 10: Quota Management
11. Implement Task 11: Database & History
12. Implement Task 12: Security
13. Implement Task 13: Testing
14. Implement Task 14: Verification