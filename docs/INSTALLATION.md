# Installation Guide

Complete installation instructions for YouTube AI Clip Maker.

## Prerequisites

### System Requirements

- **Node.js** ≥ 20.0.0
- **npm** ≥ 10.0.0
- **Chrome** ≥ 119 (for Manifest V3 support)
- **FFmpeg** ≥ 6.0 (for companion app video processing)
- **Git** (for cloning the repository)

### Platform-Specific Requirements

#### Windows
- Windows 10/11
- Visual Studio Build Tools (for native npm modules)
- FFmpeg added to PATH

#### macOS
- macOS 12+ (Monterey or later)
- Xcode Command Line Tools: `xcode-select --install`
- Homebrew for FFmpeg: `brew install ffmpeg`

#### Linux
- Ubuntu 22.04+ / Debian 12+ / Fedora 38+
- Build tools: `sudo apt install build-essential python3` (Ubuntu/Debian)
- FFmpeg: `sudo apt install ffmpeg` (Ubuntu/Debian)

---

## Quick Start

```bash
# 1. Clone the repository
git clone https://github.com/yourusername/youtube-ai-clip-maker.git
cd youtube-ai-clip-maker

# 2. Install all dependencies (root + extension + companion)
npm install

# 3. Configure environment variables
cd extension
cp .env.example .env
# Edit .env with your API keys

# 4. Set up Google OAuth (see GOOGLE_OAUTH_SETUP.md)
# Update extension/public/manifest.json with your Client ID

# 5. Build the extension
cd ..
npm run build:extension

# 6. Build the companion app
npm run build:companion

# 7. Load extension in Chrome
# Open chrome://extensions/
# Enable Developer mode
# Click "Load unpacked"
# Select the extension/dist folder

# 8. Start companion app (in separate terminal)
npm run dev:companion
```

---

## Detailed Installation Steps

### Step 1: Clone Repository

```bash
git clone https://github.com/yourusername/youtube-ai-clip-maker.git
cd youtube-ai-clip-maker
```

### Step 2: Install Dependencies

The project uses npm workspaces. Install from the root:

```bash
npm install
```

This installs dependencies for:
- Root workspace
- `extension/` - Chrome extension
- `companion/` - Node.js companion app

#### If installation fails:

```bash
# Clean install
rm -rf node_modules package-lock.json
cd extension && rm -rf node_modules package-lock.json
cd ../companion && rm -rf node_modules package-lock.json
cd ../..
npm install
```

### Step 3: Configure Environment Variables

Create `.env` in the extension directory:

```bash
cd extension
cp .env.example .env
```

Edit `.env` with your API keys:

```env
# Google Gemini API (recommended - free tier available)
# Get key at: https://makersuite.google.com/app/apikey
VITE_GEMINI_API_KEY=your_gemini_api_key_here

# OpenAI API (alternative)
# Get key at: https://platform.openai.com/api-keys
VITE_OPENAI_API_KEY=your_openai_api_key_here

# Custom OpenAI-compatible endpoint (optional)
VITE_OPENAI_BASE_URL=https://api.openai.com/v1
```

**Important**: Never commit `.env` to version control. It's in `.gitignore`.

### Step 4: Set Up Google OAuth

Required for YouTube uploads. See [GOOGLE_OAUTH_SETUP.md](./GOOGLE_OAUTH_SETUP.md) for detailed instructions.

Quick summary:
1. Create Google Cloud project
2. Enable YouTube Data API v3
3. Configure OAuth consent screen (External, add test users)
4. Create OAuth 2.0 Client ID (Chrome Extension type)
5. Copy Client ID and update `extension/public/manifest.json`:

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

### Step 5: Build the Extension

```bash
cd ..  # back to root
npm run build:extension
```

Output: `extension/dist/` - load this folder in Chrome.

### Step 6: Build the Companion App

```bash
npm run build:companion
```

Output: `companion/dist/` - compiled JavaScript for Node.js.

### Step 7: Load Extension in Chrome

1. Open `chrome://extensions/`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked**
4. Select `extension/dist` folder
5. Extension should appear with "YouTube AI Clip Maker" name

### Step 8: Start Companion App

In a separate terminal:

```bash
cd youtube-ai-clip-maker
npm run dev:companion
```

The companion runs on `ws://localhost:8765` and connects automatically when the extension needs video processing.

---

## Verification

### Test Extension Load
1. Click extension icon in Chrome toolbar
2. Popup should open with "AI Clip Maker" header
3. Go to Settings tab → should see AI Provider and YouTube Account sections

### Test Companion Connection
1. In Settings tab, companion status should show "Connected" (green)
2. If "Disconnected", check:
   - Companion terminal shows "Extension connected"
   - No firewall blocking port 8765
   - No other app using port 8765

### Test AI Provider
1. In Settings tab, select "Google Gemini" provider
2. Enter your API key
3. Click "Test" button
4. Should show "Connection successful!"

### Test YouTube OAuth
1. In Settings tab, click "Connect YouTube Account"
2. Sign in with Google account
3. Grant permissions
4. Should show your channel name and thumbnail

---

## Development Mode

For development with hot reload:

```bash
# Terminal 1: Extension dev build (watch mode)
npm run dev:extension

# Terminal 2: Companion dev (watch mode)
npm run dev:companion
```

Then reload extension in `chrome://extensions/` after changes.

---

## Troubleshooting Installation

### npm install fails with EACCES/EACCESS
```bash
# Fix npm permissions (macOS/Linux)
mkdir -p ~/.npm-global
npm config set prefix '~/.npm-global'
echo 'export PATH=~/.npm-global/bin:$PATH' >> ~/.bashrc
source ~/.bashrc
npm install -g npm@latest
```

### FFmpeg not found
```bash
# Ubuntu/Debian
sudo apt update && sudo apt install ffmpeg

# macOS
brew install ffmpeg

# Windows (using chocolatey)
choco install ffmpeg
# Or download from https://ffmpeg.org/download.html and add to PATH
```

### Port 8765 already in use
```bash
# Find and kill process
lsof -i :8765
kill -9 <PID>

# Or change port in companion/src/index.ts and extension/src/background/index.ts
```

### Extension not detecting YouTube
- Refresh the YouTube page
- Check content script is injected (DevTools → Sources → Content scripts)
- Ensure URL matches `*://*.youtube.com/*`

### Companion app won't start
- Check Node.js version: `node --version` (must be ≥ 20)
- Verify FFmpeg: `ffmpeg -version`
- Check for syntax errors in companion output

---

## Next Steps

After successful installation:
1. Read [CONFIGURATION.md](./CONFIGURATION.md) for detailed settings
2. Read [YOUTUBE_UPLOAD_GUIDE.md](./YOUTUBE_UPLOAD_GUIDE.md) for upload workflow
3. Start with a test YouTube video or live stream