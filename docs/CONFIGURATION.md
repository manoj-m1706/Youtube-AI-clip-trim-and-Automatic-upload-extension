# Configuration Guide

Complete configuration reference for YouTube AI Clip Maker.

## Settings Overview

All settings are accessible via the extension popup → **Settings** tab. Settings are stored in `chrome.storage.local` (encrypted at rest) and synced across browser restarts.

---

## AI Provider Configuration

### Provider Selection

| Provider | Description | Free Tier | Recommended Model |
|----------|-------------|-----------|-------------------|
| **Google Gemini** | Google's multimodal AI | ✅ Generous free tier | `gemini-1.5-flash` |
| **OpenAI** | OpenAI's GPT models | ❌ Pay per use | `gpt-4o-mini` |
| **Custom** | OpenAI-compatible endpoints | Varies | Any compatible model |

### Configuration Fields

| Field | Required | Description | Example |
|-------|----------|-------------|---------|
| **Provider** | ✅ | AI service to use | `gemini` / `openai` / `custom` |
| **Model** | ✅ | Model identifier | `gemini-1.5-flash` |
| **API Key** | ✅ | Authentication key | `AIza...` / `sk-...` |
| **Base URL** | Only for Custom | Custom endpoint URL | `https://api.example.com/v1` |
| **Enabled** | ✅ | Enable AI features | `true` / `false` |

### Getting API Keys

#### Google Gemini (Recommended)
1. Go to [Google AI Studio](https://makersuite.google.com/app/apikey)
2. Click "Create API Key"
3. Copy the key (starts with `AIza...`)

#### OpenAI
1. Go to [OpenAI Platform](https://platform.openai.com/api-keys)
2. Click "Create new secret key"
3. Copy the key (starts with `sk-...`)

#### Custom Provider
Any OpenAI-compatible API endpoint (e.g., Ollama, Together.ai, Azure OpenAI).

### Recommended Settings

```json
{
  "provider": "gemini",
  "model": "gemini-1.5-flash",
  "apiKey": "YOUR_KEY_HERE",
  "enabled": true
}
```

---

## Clip Defaults

### Duration Settings

| Setting | Range | Default | Description |
|---------|-------|---------|-------------|
| **Min Duration** | 1-179s | 15s | Minimum clip length |
| **Max Duration** | 16-600s | 180s | Maximum clip length |
| **Default Duration** | Min-Max | 60s | Default for new clips |

### Aspect Ratio

| Option | Label | Dimensions | Shorts Eligible |
|--------|-------|------------|-----------------|
| `9:16` | Vertical | 1080×1920 | ✅ |
| `16:9` | Landscape | 1920×1080 | ❌ |
| `1:1` | Square | 1080×1080 | ❌ |

**Default**: `9:16` (optimized for Shorts)

### Video Quality

| Option | Bitrate | Resolution | Use Case |
|--------|---------|------------|----------|
| `1080p` | 8000 kbps | 1920×1080 / 1080×1920 | High quality |
| `720p` | 5000 kbps | 1280×720 / 720×1280 | Balanced (default) |
| `480p` | 2500 kbps | 854×480 / 480×854 | Lower bandwidth |

**Default**: `720p`

### Live Capture Settings

| Setting | Range | Default | Description |
|---------|-------|---------|-------------|
| **Rolling Buffer** | 1-30 min | 5 min | Pre-event buffer |
| **Auto-mark Highlights** | true/false | false | Auto-detect highlights |
| **Highlight Sensitivity** | 0.0-1.0 | 0.7 | Detection threshold |

---

## YouTube Upload Defaults

### Privacy Settings

| Option | Visibility | Use Case |
|--------|------------|----------|
| **Private** | Only you | Drafts, personal |
| **Unlisted** | Link only | Sharing privately |
| **Public** | Searchable | Public content |

**Default**: `unlisted`

### Default Tags

Comma-separated tags applied to all uploads:
- Default: `Shorts, AIClips, Highlights`
- Max 500 characters total per upload

---

## Advanced Configuration

### Buffer Configuration (Rolling Buffer)

Stored in IndexedDB, configurable per session:

| Parameter | Range | Default | Description |
|-----------|-------|---------|-------------|
| **Chunk Interval** | 500-10000ms | 2000ms | Time per chunk |
| **Pre-event Duration** | 5000-300000ms | 60000ms | Buffer before mark |
| **Post-event Duration** | 5000-300000ms | 30000ms | Buffer after mark |
| **Max Buffer Duration** | 60000-600000ms | 300000ms | Max total buffer |
| **Max Storage** | 50-5000 MB | 500 MB | Storage limit |

### Storage Quota

| Setting | Default | Description |
|---------|---------|-------------|
| **Max Storage** | 500 MB | Total IndexedDB limit |
| **Warning Threshold** | 80% | Show warning |
| **Critical Threshold** | 95% | Block new recordings |

### AI Highlight Detection

| Setting | Default | Description |
|---------|---------|-------------|
| **Min Duration** | 15s | Minimum highlight |
| **Max Duration** | 180s | Maximum highlight |
| **Preferred Duration** | 60s | Target length |
| **Pre-context** | 5s | Context before |
| **Post-context** | 5s | Context after |
| **Max Highlights** | 8 | Per video |
| **Min Score** | 50 | 0-100 threshold |

### Highlight Ranking

| Setting | Default | Description |
|---------|---------|-------------|
| **Merge Overlapping** | 0.5 | Overlap threshold |
| **Deduplicate Similar** | true | Remove duplicates |
| **Min Confidence** | medium | Filter level |

---

## Environment Variables

### Extension (.env)

```env
# Required for AI features
VITE_GEMINI_API_KEY=your_gemini_key
VITE_OPENAI_API_KEY=your_openai_key

# Optional: Custom OpenAI endpoint
VITE_OPENAI_BASE_URL=https://api.openai.com/v1
```

### Companion App

No environment variables required. Configuration via:
- Port: `8765` (configurable in `companion/src/index.ts`)
- Work dir: `companion/work/` (auto-created)
- Output dir: `companion/output/` (auto-created)

---

## Manifest Configuration

### OAuth Client ID

Update `extension/public/manifest.json`:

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

### Permissions

Current permissions (minimal required):

```json
"permissions": [
  "storage",       // Settings, clips, history
  "scripting",     // Content script injection
  "activeTab",     // Current tab access
  "tabs",          // Tab querying
  "identity",      // OAuth authentication
  "offscreen",     // Video processing
  "downloads"      // Clip downloads
],
"host_permissions": [
  "*://*.youtube.com/*",           // YouTube pages
  "*://*.googleapis.com/*",        // YouTube API
  "*://*.google.com/*",            // OAuth
  "*://generativelanguage.googleapis.com/*"  // Gemini API
]
```

---

## Configuration Files

### Settings Schema (TypeScript)

```typescript
interface UserSettings {
  aiProvider: {
    provider: 'gemini' | 'openai' | 'custom';
    apiKey: string;
    model: string;
    baseUrl?: string;
    enabled: boolean;
  };
  defaultClipDurationMs: number;      // 60000
  minClipDurationMs: number;          // 15000
  maxClipDurationMs: number;          // 180000
  defaultAspectRatio: '9:16' | '16:9' | '1:1';  // '9:16'
  videoQuality: '1080p' | '720p' | '480p';       // '720p'
  recordingBufferMs: number;          // 300000
  autoMarkHighlights: boolean;        // false
  highlightSensitivity: number;       // 0.7
  youtubeUploadPrivacy: 'public' | 'unlisted' | 'private';  // 'unlisted'
  uploadTags: string[];               // ['Shorts', 'AIClips', 'Highlights']
}
```

### Buffer Config Schema

```typescript
interface BufferConfig {
  enabled: boolean;                   // true
  chunkIntervalMs: number;            // 2000
  preEventDurationMs: number;         // 60000
  postEventDurationMs: number;        // 30000
  maxBufferDurationMs: number;        // 300000
  maxStorageBytes: number;            // 524288000 (500 MB)
}
```

---

## Resetting Configuration

### Reset All Settings

1. Open Settings tab
2. Click **"Clear All Data"** button
3. Confirm deletion
4. Reload extension

### Reset via Console

```javascript
// In extension background console
chrome.storage.local.clear();
```

### Reset Companion App

```bash
# Stop companion, then:
rm -rf companion/work companion/output
# Restart companion
```

---

## Troubleshooting Configuration

### Settings Not Saving
- Check Chrome storage quota: `chrome.storage.local.getBytesInUse()`
- Ensure extension has storage permission
- Try disabling other extensions

### AI Provider Not Working
- Verify API key is correct
- Check "Test" button in Settings
- Ensure provider is enabled
- Check network connectivity

### YouTube OAuth Fails
- Verify Client ID in manifest.json
- Ensure extension ID matches Google Cloud Console
- Check test users are added (if in testing mode)
- Verify YouTube Data API v3 is enabled

### Companion Won't Connect
- Check port 8765 is free
- Verify FFmpeg installation: `ffmpeg -version`
- Check firewall/antivirus
- Look at companion terminal for errors

---

## Export/Import Settings

### Export Current Settings

```javascript
// In background console
chrome.storage.local.get(null, (data) => {
  console.log(JSON.stringify(data, null, 2));
});
```

### Import Settings

```javascript
// In background console
const settings = { /* your settings object */ };
chrome.storage.local.set(settings);
```