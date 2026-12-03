# YouTube AI Clip Maker

A Chrome Extension for extracting, trimming, and uploading clips from YouTube live streams and videos using AI-powered highlight detection.

## Features

- **Live Stream Capture** - Record YouTube live streams using `chrome.tabCapture`
- **VOD Support** - Analyze existing YouTube videos via transcript
- **AI Highlight Detection** - Automatically find engaging moments using Gemini/OpenAI
- **Manual Trimming** - Timeline-based editor with aspect ratio conversion
- **YouTube Upload** - Direct upload via YouTube Data API v3
- **Local Processing** - Optional Node.js companion app with FFmpeg for heavy processing

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    Chrome Extension (MV3)                       │
├─────────────────────────────────────────────────────────────────┤
│  Popup (React)  │  Content Script  │  Background (Service Worker) │
│  - Dashboard    │  - YouTube detect │  - OAuth & Upload           │
│  - Capture      │  - Transcript    │  - AI Proxy                 │
│  - AI Highlights│  - Player hooks  │  - Storage                  │
│  - Trim Editor  │                   │                             │
│  - Upload Queue │                   │                             │
│  - Settings     │                   │                             │
└────────┬────────┴────────┬──────────┴──────────┬─────────────────┘
         │                 │                     │
         ▼                 ▼                     ▼
┌─────────────────┐ ┌──────────────┐    ┌──────────────────┐
│ Offscreen Doc   │ │ Companion    │    │ External APIs    │
│ (WebCodecs)     │ │ (Node+FFmpeg)│    │ - YouTube Data   │
│ - Trim/Convert  │ │ - Heavy proc │    │ - Gemini/OpenAI  │
└─────────────────┘ └──────────────┘    └──────────────────┘
```

## Project Structure

```
youtube-ai-clip-maker/
├── extension/                 # Chrome Extension (MV3)
│   ├── public/
│   │   ├── manifest.json
│   │   ├── icons/
│   │   └── offscreen.html
│   ├── src/
│   │   ├── background/        # Service worker
│   │   ├── content/           # Content script
│   │   ├── popup/             # React popup UI
│   │   ├── offscreen/         # WebCodecs processing
│   │   ├── options/           # Settings page
│   │   └── shared/            # Types, constants, utils
│   ├── package.json
│   ├── vite.config.ts
│   └── tsconfig.json
│
├── companion/                 # Local Node.js service
│   ├── src/
│   │   └── index.ts           # WebSocket + FFmpeg
│   ├── package.json
│   └── tsconfig.json
│
├── docs/
│   ├── ARCHITECTURE.md
│   └── SETUP.md
│
├── package.json               # Root workspace
└── README.md
```

## Prerequisites

- **Node.js 20+** 
- **Chrome 119+** (for Manifest V3 and WebCodecs)
- **FFmpeg** (for companion app)
- **Google Cloud Project** with YouTube Data API v3 enabled
- **Gemini API Key** (from Google AI Studio) or **OpenAI API Key**

## Installation

### 1. Clone and Install Dependencies

```bash
cd youtube-ai-clip-maker
npm install
cd extension && npm install
cd ../companion && npm install
```

### 2. Configure Environment

Create `.env` in the extension directory:

```bash
# extension/.env
VITE_GEMINI_API_KEY=your_gemini_api_key
VITE_OPENAI_API_KEY=your_openai_api_key
```

### 3. Set Up Google OAuth

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a project or select existing
3. Enable **YouTube Data API v3**
4. Configure OAuth consent screen (External, add test users)
5. Create **OAuth 2.0 Client ID** (Chrome Extension type)
6. After loading extension, copy the extension ID from `chrome://extensions/`
7. Update `extension/public/manifest.json` with your Client ID:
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
   - For detailed setup, see `docs/GOOGLE_CLOUD_SETUP.md`

### 4. Build the Extension

```bash
# Development build (with watch)
npm run dev:extension

# Production build
npm run build:extension
```

Output will be in `extension/dist/`

### 5. Load in Chrome

1. Open `chrome://extensions/`
2. Enable **Developer mode** (top right)
3. Click **Load unpacked**
4. Select `extension/dist` folder

### 6. Start Companion App (Optional)

```bash
cd companion
npm run dev
```

The companion runs on `ws://localhost:8765` for heavy video processing.

## Usage

### Live Stream Clipping

1. Open a YouTube live stream
2. Click extension icon → **Capture** tab
3. Click **Start Capture** (select the YouTube tab when prompted)
4. Click **Mark Highlight** during interesting moments (or press `Alt+M`)
5. Click **Stop** when done
6. Go to **Clips** tab to review
7. Use **Editor** to trim, then **Upload** to YouTube

### VOD AI Highlights

1. Open any YouTube video
2. Click extension icon → **AI Highlights** tab
3. Click **Generate AI Highlights**
4. Review suggestions, select desired clips
4. Click **Create Clips** → they appear in **Clips** tab
5. Edit/trim in **Editor**, then **Upload**

### Local File Processing

1. Drag a video file to the popup (or use companion app directly)
2. Process with FFmpeg for high-quality output
3. Upload to YouTube

## Configuration

### AI Provider

- **Gemini** (recommended): Free tier, good for transcript analysis
  - Get key at [Google AI Studio](https://makersuite.google.com/app/apikey)
  - Models: `gemini-1.5-flash`, `gemini-1.5-pro`
- **OpenAI**: Alternative provider
  - Models: `gpt-4o`, `gpt-4o-mini`
- **Custom**: OpenAI-compatible endpoints

### Video Settings

| Setting | Options | Default |
|---------|---------|---------|
| Aspect Ratio | 9:16 (Shorts), 16:9, 1:1 | 9:16 |
| Quality | 1080p, 720p, 480p | 720p |
| Min Duration | 1-179s | 15s |
| Max Duration | 16-600s | 180s |

### Upload Settings

- **Privacy**: Public, Unlisted, Private
- **Tags**: Comma-separated default tags
- **Shorts Detection**: Auto-detect ≤60s clips

## Development

### Commands

```bash
# Root
npm run dev              # Start both extension and companion
npm run build            # Build all packages
npm run lint             # Lint all packages

# Extension
npm run dev:extension    # Vite dev build with watch
npm run build:extension  # Production build
npm run typecheck        # TypeScript check

# Companion
npm run dev:companion    # tsx watch
npm run build:companion  # TypeScript compile
```

### Adding Features

1. **New UI Component**: Add to `extension/src/popup/components/`
2. **Background Logic**: Modify `extension/src/background/index.ts`
3. **Content Script**: Modify `extension/src/content/index.ts`
4. **Video Processing**: Extend `extension/src/offscreen/index.ts` or `companion/src/index.ts`
5. **Types**: Update `extension/src/shared/types.ts`

## Technical Limitations

| Limitation | Workaround |
|------------|------------|
| No direct stream access | `chrome.tabCapture` with user permission |
| DRM-protected content | Cannot capture; use local file fallback |
| Browser FFmpeg slow | Use WebCodecs or companion app |
| YouTube API quota (10k/day) | ~6 uploads/day; request quota increase |
| No rolling buffer in browser | Companion app for true rolling buffer |
| 30s offscreen CPU limit | Chunk processing or companion app |

## Security

- API keys stored in `chrome.storage.local` (encrypted at rest)
- OAuth tokens in `chrome.storage.session` (ephemeral)
- No keys in source code or manifest
- Background script proxies AI calls

## Troubleshooting

### Extension not detecting YouTube
- Refresh the YouTube page
- Check content script is injected (DevTools → Sources → Content scripts)
- Ensure URL matches `*://*.youtube.com/*`

### Capture not working
- Must grant permission when Chrome prompts
- Select the YouTube tab in the capture dialog
- Some streams have DRM - try a different stream

### AI highlights not generating
- Check AI provider is configured in Settings
- Verify API key is valid (use Test button)
- Some videos lack transcripts - AI needs captions

### Upload fails
- Verify YouTube OAuth is connected
- Check API quota in Google Cloud Console
- Ensure video meets YouTube requirements

## License

MIT License - see LICENSE file for details.

## Contributing

1. Fork the repository
2. Create feature branch
3. Make changes with tests
4. Submit pull request

## Roadmap

- [x] Phase 1: YouTube video detection and transcript fetching
- [x] Phase 2: Live stream capture with rolling buffer
- [x] Phase 3: Persistent clip storage with thumbnails
- [x] Phase 4: FFmpeg processing via companion app
- [x] Phase 5: Full AI highlight pipeline
- [x] Phase 6: Aspect ratio conversion & preview
- [x] Phase 7: YouTube OAuth & resumable upload
- [ ] Phase 8: Integration testing & polish