# Architecture Documentation

Technical architecture of YouTube AI Clip Maker.

## System Overview

```
┌─────────────────────────────────────────────────────────────────────┐
│                      Chrome Extension (MV3)                         │
├─────────────────────────────────────────────────────────────────────┤
│  ┌──────────────┐  ┌─────────────────┐  ┌───────────────────────┐  │
│  │   Popup      │  │  Content Script │  │  Background (SW)      │  │
│  │  (React)     │  │                 │  │                       │  │
│  │              │  │ - YouTube detect│  │ - OAuth & Upload      │  │
│  │ - Dashboard  │  │ - Transcript    │  │ - AI Proxy            │  │
│  │ - Capture    │  │ - Player hooks  │  │ - Storage (IndexedDB) │  │
│  │ - AI Highlights          │  │ - Message routing     │  │
│  │ - Trim Editor           │  │ - Rolling buffer mgmt │  │
│  │ - Upload Queue          │  │ - AI analysis engine  │  │
│  │ - Settings              │  │                       │  │
│  └──────┬───────┘  └────────┬──────────┘  └───────────┬───────────┘  │
│         │                   │                          │            │
│         ▼                   ▼                          ▼            │
│  ┌─────────────────┐ ┌──────────────┐           ┌───────────────┐  │
│  │ Offscreen Doc   │ │  Companion   │           │ External APIs │  │
│  │ (WebCodecs)     │ │  (Node.js)   │           │               │  │
│  │                 │ │              │           │ - YouTube Data│  │
│  │ - Trim/Convert  │ │ - FFmpeg     │           │ - Gemini      │  │
│  │ - Preview       │ │ - FFprobe    │           │ - OpenAI      │  │
│  └─────────────────┘ └──────────────┘           └───────────────┘  │
└─────────────────────────────────────────────────────────────────────┘
```

---

## Component Details

### 1. Popup (React Application)

**Location**: `extension/src/popup/`

**Structure**:
```
popup/
├── main.tsx              # Entry point
├── App.tsx               # Main app component, state management
├── hooks/
│   └── useToast.tsx      # Toast notifications
└── components/
    ├── Dashboard.tsx     # Overview, quick actions
    ├── CaptureControls.tsx  # Live capture UI
    ├── ClipList.tsx      # Clip management
    ├── AIHighlights.tsx  # AI highlight detection
    ├── TrimEditor.tsx    # Basic timeline editor
    ├── YouTubeUpload.tsx # Upload interface
    ├── YouTubeAuthStatus.tsx # Auth status display
    ├── Settings.tsx      # All settings
    ├── BufferSettings.tsx    # Rolling buffer config
    ├── ClipManager.tsx   # Smart clips from buffer
    ├── StorageDashboard.tsx  # Storage usage
    ├── ProcessingQueue.tsx   # FFmpeg jobs
    ├── HighlightSettings.tsx # AI config
    └── AdvancedEditor.tsx    # Full editor
```

**State Management**:
- Centralized in `App.tsx` using React `useState`
- Tab-based navigation (13 tabs)
- Message passing to background via `chrome.runtime.sendMessage`

**Communication**:
- `chrome.runtime.sendMessage` for background requests
- `chrome.runtime.onMessage` for progress updates (capture, upload)
- `chrome.tabs.sendMessage` for content script queries

---

### 2. Content Script

**Location**: `extension/src/content/index.ts`

**Responsibilities**:
- YouTube page detection
- Video metadata extraction
- Transcript fetching from YouTube captions
- Player event hooks (play, pause, seek)
- Video element reference for capture

**Injected Into**: `*://*.youtube.com/*` at `document_idle`

**API**:
```typescript
// Messages from background
'GET_VIDEO_INFO'     // Returns video metadata
'GET_TRANSCRIPT'     // Returns transcript segments

// Messages to background
'VIDEO_DETECTED'     // Auto-sent when YouTube video loads
```

---

### 3. Background Service Worker

**Location**: `extension/src/background/`

**Modules**:
```
background/
├── index.ts            # Main message router, state
├── youtube-auth.ts     # OAuth 2.0 via Chrome Identity API
├── youtube-upload.ts   # Resumable YouTube Data API upload
├── rolling-buffer.ts   # Live stream buffer management
├── ai-analysis.ts      # AI highlight detection engine
├── transcript-fetcher.ts # Transcript retrieval
├── ai-provider.ts      # AI provider abstraction
├── highlight-engine.ts # Highlight ranking/selection
└── rolling-buffer.ts   # IndexedDB chunk management
```

**Key Responsibilities**:
- OAuth token management (Chrome Identity API)
- YouTube Data API v3 communication
- Resumable video upload (16MB chunks)
- Rolling buffer with IndexedDB storage
- AI provider proxy (hides API keys from frontend)
- Message routing between popup, content, companion
- Storage management (IndexedDB + chrome.storage)

**Message Types** (70+):
- Capture: `START_CAPTURE`, `STOP_CAPTURE`, `MARK_HIGHLIGHT`
- Transcript: `GET_TRANSCRIPT`, `FETCH_TRANSCRIPT`
- AI: `ANALYZE_TRANSCRIPT`, `GET_HIGHLIGHTS`, `CREATE_CLIPS_FROM_HIGHLIGHTS`
- Buffer: `GET_BUFFER_STATUS`, `GET_BUFFER_CONFIG`, `GET_SMART_CLIPS`
- Upload: `YOUTUBE_AUTH_CONNECT`, `YOUTUBE_UPLOAD_START`, `YOUTUBE_UPLOAD_HISTORY`
- Processing: `CREATE_JOB`, `JOB_STATUS`, `CANCEL_JOB`
- Settings: `GET_SETTINGS`, `UPDATE_SETTINGS`

---

### 4. Offscreen Document

**Location**: `extension/src/offscreen/index.ts`

**Purpose**: WebCodecs API video processing (not blocked by service worker limits)

**Capabilities**:
- Video decoding/encoding with WebCodecs
- Frame-by-frame processing
- Real-time preview generation
- Aspect ratio conversion
- Thumbnail extraction

**Communication**: `chrome.runtime.sendMessage` / `onMessage`

---

### 5. Companion App (Node.js)

**Location**: `companion/src/index.ts`

**Purpose**: Heavy FFmpeg video processing

**Architecture**:
```
WebSocket Server (ws://localhost:8765)
├── Connection handling (auto-reconnect)
├── Job queue (sequential processing)
├── FFmpeg wrapper (fluent-ffmpeg)
└── File management (temp, output, chunks)
```

**Message Protocol**:
```typescript
// Request/Response pattern
{ type: 'TRIM_CLIP', id: 'uuid', payload: {...} }
{ type: 'TRIM_CLIP_RESPONSE', id: 'uuid', payload: {...} }

// Push notifications
{ type: 'JOB_PROGRESS', payload: { jobId, progress } }
```

**Operations**:
- `TRIM_CLIP` - Cut video with aspect ratio conversion
- `ASSEMBLE_CLIP` - Concatenate buffer chunks
- `CONVERT_ASPECT_RATIO` - Resize/pad/crop
- `ADD_TEXT_OVERLAY` - Burn text overlays
- `ADD_SUBTITLES` - Burn subtitles (SRT/ASS)
- `APPLY_CROP` - Custom crop/position
- `APPLY_AUDIO_SETTINGS` - Volume, fade, normalize
- `PROBE_VIDEO` / `PROBE_CHUNK` - FFprobe metadata
- `PREVIEW_CLIP_ADVANCED` - Quick preview generation

**File Structure**:
```
companion/
├── work/
│   ├── chunks/           # Buffer chunks from extension
│   │   └── <sessionId>/
│   │       ├── chunk_000000.webm
│   │       └── ...
│   └── jobs/             # Job metadata (JSON)
│       └── <jobId>.json
├── output/               # Final exports
└── src/
    └── index.ts
```

---

### 6. Shared Types & Constants

**Location**: `extension/src/shared/`

**Types** (`types.ts`):
- `YouTubeVideoInfo` - Video metadata
- `CapturedClip` - User clips
- `SmartClip` - Buffer-derived clips
- `RecordingSession` / `RecordingChunk` - Buffer data
- `AIHighlight` - AI-detected highlights
- `UploadJob` - Upload queue entries
- `ClipEditorConfig` - Advanced editor settings
- `ProcessingJob` - FFmpeg jobs

**Constants** (`constants.ts`):
- Storage keys
- API endpoints & scopes
- Default settings
- Error codes
- UI constants

**Database** (`db.ts`):
- IndexedDB wrapper with 6 stores:
  - `recording_sessions`
  - `recording_chunks`
  - `smart_clips`
  - `clip_chunk_refs`
  - `buffer_settings`
  - `upload_jobs` (Phase 7)

---

## Data Flow

### Live Stream Capture Flow

```
1. User clicks "Start Capture" on YouTube Live
       │
2. Background: chrome.tabCapture.capture() → MediaStream
       │
3. RollingBufferManager: Creates session in IndexedDB
       │
4. MediaRecorder: Records chunks every 2s
       │
5. Chunks → IndexedDB (recording_chunks store)
       │
6. User clicks "Mark Highlight" (or auto-mark)
       │
7. BufferManager: Creates SmartClip referencing chunks
       │
8. SmartClip stored in IndexedDB (smart_clips store)
       │
9. User opens Editor → trims clip
       │
10. Companion: FFmpeg processes → MP4 export
        │
11. Export stored → Upload tab → YouTube
```

### AI Highlight Flow

```
1. User opens AI Highlights tab on YouTube video
       │
2. Background: fetchTranscript() → YouTube captions / youtubei.js
       │
3. Transcript cached in chrome.storage.local (24h TTL)
       │
4. Background: AIProvider.analyzeTranscript(transcript, videoInfo)
       │
5. AI (Gemini/OpenAI) → structured highlights JSON
       │
6. Background: HighlightEngine.rankHighlights()
       │
7. Results sent to popup → displayed in AIHighlights component
       │
8. User selects highlights → "Create Clips"
       │
9. Background: BufferManager.markHighlight() for each
       │
10. SmartClips created → appear in Clips tab
```

### Upload Flow

```
1. User selects clip in Upload tab
       │
2. User fills metadata (title, desc, privacy, tags, etc.)
       │
3. Popup: YOUTUBE_UPLOAD_START → background
       │
4. Background: YouTubeUpload.createJob(clip, metadata)
       │
5. Job added to queue, persisted to IndexedDB
       │
6. Sequential processing:
   a) Initiate resumable upload (YouTube API)
   b) Upload chunks (16MB) with progress
   c) Finalize → get videoId
   d) Poll processing status
       │
7. Result: videoId, videoUrl stored in job
       │
8. Popup shows result + "Open on YouTube"
```

---

## Security Architecture

### OAuth 2.0 Flow
```
Chrome Identity API (native)
    │
    ├── getAuthToken({interactive: true}) → Google OAuth dialog
    │
    ├── Token stored in Chrome encrypted storage
    │
    ├── Auto-refresh on expiry
    │
    └── removeCachedAuthToken() on disconnect
```

### API Key Protection
```
Popup (UI)          Background (SW)          External API
    │                    │                        │
    │  Request AI      │                        │
    │─────────────────▶│                        │
    │                    │  API Key (from storage)│
    │                    │───────────────────────▶│
    │                    │                        │
    │  Response        │                        │
    │◀─────────────────│                        │
```

### File Access
```
Companion only accesses:
- ./work/ (chunks, temp)
- ./output/ (exports)
- No arbitrary file system access
- Path validation on all inputs
```

---

## Error Handling Strategy

### Retry Logic
| Operation | Retries | Backoff | Conditions |
|-----------|---------|---------|------------|
| YouTube Upload | 3 | Exponential (1s, 2s, 4s) | Network, 5xx, session expired |
| AI Analysis | 2 | Fixed (5s) | Rate limited, timeout |
| FFmpeg Jobs | 1 | - | Transient failures |
| Transcript Fetch | 2 | Fixed (2s) | Network, 404 |

### Error Classification
```typescript
// Recoverable (auto-retry)
- Network timeout
- 503/502/504
- Session expired
- Rate limited

// Non-recoverable (user action)
- Invalid credentials
- Quota exceeded
- Invalid media format
- Permission denied
```

---

## Performance Considerations

### Memory Management
- Video blobs: Streamed, not loaded fully
- Chunks: Stored in IndexedDB, loaded on demand
- Transcripts: Cached 24h, max ~1000 segments
- IndexedDB: Cleanup on buffer expiry

### Concurrency
- Upload queue: Sequential (1 at a time)
- Companion jobs: Sequential (1 at a time)
- AI requests: Parallel per video (single)
- Chunk recording: Continuous, non-blocking

### Storage
- IndexedDB: Primary for large binary data
- chrome.storage.local: Settings, small metadata
- chrome.storage.session: OAuth tokens (ephemeral)

---

## Extensibility Points

### Adding New AI Provider
1. Implement `AIProvider` interface in `ai-provider.ts`
2. Add to `createProvider()` factory
3. Add model constants in `constants.ts`

### Adding New Processing Operation
1. Add message types in `types.ts`
2. Add handler in companion `index.ts`
3. Add background message route in `index.ts`
4. Add UI in popup components

### Adding New Upload Metadata
1. Extend `UploadMetadata` in `types.ts`
2. Update `YouTubeUpload.initiateResumableUpload()`
3. Update `YouTubeUpload.tsx` form

---

## Testing Architecture

### Unit Tests
- `extension/src/__tests__/youtube-auth.test.ts`
- `extension/src/__tests__/youtube-upload.test.ts`
- `extension/src/__tests__/integration.test.ts`
- `extension/src/__tests__/error-recovery.test.ts`
- `extension/src/__tests__/security.test.ts`

### Integration Tests
- Mock Chrome APIs
- Mock fetch for YouTube/AI APIs
- Test full message flows

### E2E Tests (Manual)
- Live stream capture
- AI highlight detection
- Clip editing → export
- YouTube upload

---

## Deployment

### Build Output
```
extension/dist/           # Chrome extension (load unpacked)
├── manifest.json
├── popup.html
├── background.js
├── content.js
├── offscreen.html
├── options.html
└── icons/

companion/dist/           # Node.js companion
├── index.js
└── ...
```

### Version Management
- `manifest.json` version: Extension version
- `package.json` versions: Package versions
- Semantic versioning: MAJOR.MINOR.PATCH