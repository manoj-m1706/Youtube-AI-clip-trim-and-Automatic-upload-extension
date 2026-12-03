# Troubleshooting Guide

Common issues and solutions for YouTube AI Clip Maker.

---

## Extension Issues

### Extension Not Loading

**Symptoms**: Extension icon is gray, popup doesn't open, or shows error

**Solutions**:
1. Check `chrome://extensions/` - ensure extension is enabled
2. Click "Reload" button on extension card
3. Check for errors: Click "Details" → "Errors" button
4. Rebuild extension: `npm run build:extension`
4. Load unpacked again from `extension/dist/`

### Extension Not Detecting YouTube

**Symptoms**: "No video detected" on YouTube pages

**Solutions**:
1. Refresh the YouTube page (F5)
2. Check content script injection:
   - Open DevTools (F12) on YouTube
   - Go to **Sources** tab
   - Expand **Content scripts** → should see `youtube-ai-clip-maker`
3. Ensure URL matches: `https://www.youtube.com/*` or `https://youtu.be/*`
4. Try incognito mode (ensure extension is allowed in incognito)

### Popup Closes Immediately

**Symptoms**: Clicking extension icon opens and immediately closes popup

**Solutions**:
1. Check for errors in background script:
   - `chrome://extensions/` → Details → "Inspect views: Service worker"
   - Check Console tab for errors
2. Rebuild extension
3. Check if offscreen document is causing issues

---

## Recording Issues

### Capture Permission Denied

**Error**: `CAPTURE_PERMISSION_DENIED` or "User denied permission"

**Solutions**:
1. When Chrome prompts "Share your screen", select the **YouTube tab** specifically
2. Don't select "Entire Screen" or "Window"
3. Ensure YouTube tab is active and playing
4. Check Chrome site settings: `chrome://settings/content/screenCapture`

### "Tab Not Found" Error

**Error**: `CAPTURE_TAB_NOT_FOUND`

**Solutions**:
1. Ensure YouTube tab is open and active
2. Don't close or navigate away from the tab during capture
3. The tab must be a YouTube video/watch page

### "Not a Live Stream" Error

**Error**: `CAPTURE_NOT_LIVE` when trying to capture

**Solutions**:
1. Live capture only works on **active live streams** (`/live/` URLs)
2. For regular videos, use **AI Highlights** tab instead
3. Check if stream is actually live (not scheduled/ended)

### Buffer Full / Recording Stops

**Error**: `CAPTURE_BUFFER_FULL` or recording stops unexpectedly

**Solutions**:
1. Increase buffer size in Settings → **Rolling Buffer** (max 30 min)
2. Reduce chunk interval (Settings → Buffer → Chunk Interval)
3. Free up disk space
4. Mark highlights to protect chunks from cleanup

### No Audio in Recording

**Symptoms**: Video records but no sound

**Solutions**:
1. Ensure YouTube video has audio playing
2. Check system volume and YouTube player volume
3. Try different video to isolate issue
4. Check Chrome tab capture audio settings

---

## AI Highlight Issues

### "AI_API_KEY_MISSING" Error

**Error**: When clicking "Generate AI Highlights"

**Solutions**:
1. Go to Settings → AI Provider
2. Enter valid API key
3. Select provider (Gemini/OpenAI/Custom)
4. Check "Enabled" checkbox
5. Click "Test" to verify

### "TRANSCRIPT_NOT_FOUND" Error

**Error**: No captions available for video

**Solutions**:
1. Video must have captions (auto-generated or manual)
2. Check YouTube video: Settings → Subtitles/CC → should show options
3. Some videos have disabled captions - try different video
4. For live streams, captions may not be available immediately

### "AI_RATE_LIMITED" Error

**Error**: Too many requests to AI provider

**Solutions**:
1. Wait 1-2 minutes before retrying
2. Check provider quota (Gemini: 15 RPM free tier)
3. Reduce `maxHighlights` in Settings → AI Highlight Config
4. Use faster model (Flash/4o-mini instead of Pro/4o)

### "AI_INVALID_RESPONSE" Error

**Error**: AI returned malformed response

**Solutions**:
1. Usually transient - click "Generate" again
2. If persistent, try different model
3. Check transcript isn't too long (max ~8000 tokens)
4. Report if consistent with specific videos

### Poor Highlight Quality

**Symptoms**: Irrelevant highlights, wrong timestamps, bad titles

**Solutions**:
1. Adjust **Highlight Sensitivity** (Settings): 0.5-0.9
2. Increase `minDurationMs` / `maxDurationMs` in Highlight Config
3. Use higher quality model (Pro/4o)
4. Ensure video has good captions
5. Longer videos may need more processing time

---

## Editing Issues

### Editor Not Loading

**Symptoms**: Editor tab shows blank or error

**Solutions**:
1. Ensure clip is selected (click clip in Clips tab → Edit)
2. Check clip status is "ready" (not "captured" or "processing")
3. Clip must have `videoBlob` data

### Preview Not Working

**Symptoms**: No video preview in editor

**Solutions**:
1. Clip must have `videoBlob` or `videoUrl`
2. Check browser supports video format (WebM/MP4)
3. Try "Generate Preview" button
4. Check console for errors

### Aspect Ratio Conversion Fails

**Error**: Processing job fails during aspect ratio change

**Solutions**:
1. Ensure companion app is running
2. Check FFmpeg is installed: `ffmpeg -version`
3. Check companion terminal for errors
4. Try "Fit" mode instead of "Crop" for problematic videos

### Text/Subtitles Not Rendering

**Symptoms**: Text overlays or subtitles missing in export

**Solutions**:
1. Check font availability (uses DejaVu Sans by default)
2. Verify start/end times are within clip duration
3. Ensure text isn't empty
3. For subtitles: check SRT format is valid

---

## Export/Processing Issues

### Companion App Not Connecting

**Symptoms**: "Companion not connected" in Settings

**Solutions**:
1. Start companion: `npm run dev:companion` (in project root)
2. Check port 8765: `lsof -i :8765`
3. No firewall blocking localhost:8765
4. Check companion terminal for errors

### FFmpeg Not Found

**Error**: `FFMPEG_NOT_FOUND` in processing jobs

**Solutions**:
1. Install FFmpeg:
   - macOS: `brew install ffmpeg`
   - Ubuntu: `sudo apt install ffmpeg`
   - Windows: Download from ffmpeg.org, add to PATH
2. Verify: `ffmpeg -version` in terminal
3. Restart companion app after installation

### Processing Timeout

**Error**: Job stuck at "processing" or times out

**Solutions**:
1. Large files take longer - wait or check progress
2. Reduce quality setting (1080p → 720p)
3. Use "Stream Copy" for simple trims (no re-encode)
4. Check disk space for temp files

### Export File Corrupt / Won't Play

**Symptoms**: Exported MP4 doesn't play or has glitches

**Solutions**:
1. Try different quality setting
2. Use "Fit" aspect mode instead of "Crop"
3. Ensure source video plays correctly
4. Check companion logs for FFmpeg errors
5. Re-export with stream copy if just trimming

---

## YouTube Upload Issues

### "Please connect your YouTube account"

**Error**: Upload button shows auth required

**Solutions**:
1. Settings tab → Click "Connect YouTube Account"
2. Complete OAuth flow
3. Verify channel info appears in Settings

### "Upload failed: Quota exceeded"

**Error**: `UPLOAD_QUOTA_EXCEEDED`

**Solutions**:
1. Default quota: ~6 uploads/day (10k units)
2. Wait until midnight Pacific Time for reset
3. Request increase: Google Cloud Console → YouTube Data API → Quotas
4. Typical approved: 100k-1M units/day

### "Invalid video format"

**Error**: YouTube rejects video format

**Solutions**:
1. Use Editor to convert to MP4 (H.264/AAC)
2. Ensure video has audio track
3. Max: 256GB or 12 hours
4. Recommended: 720p or 1080p, H.264, AAC audio

### "Authentication expired"

**Error**: Token expired during upload

**Solutions**:
1. Extension auto-refreshes tokens
2. If persistent: Settings → Disconnect → Reconnect
3. Check Chrome sign-in status

### Upload Stuck at 99% / "Processing"

**Symptoms**: Upload completes but video not viewable

**Solutions**:
1. YouTube processing takes time (seconds to hours)
2. Check YouTube Studio → Content for status
3. Private/Unlisted: viewable immediately at direct URL
4. Public: may take hours to appear in search

### Video Not on YouTube After Upload

**Symptoms**: Upload succeeds but video not found

**Solutions**:
1. Check YouTube Studio → Content (not just channel page)
2. Verify privacy setting (Private = only you can see)
3. Check for processing errors in YouTube Studio
4. Video ID in upload history should match

---

## Performance Issues

### High Memory Usage

**Symptoms**: Browser slow, extension using lots of memory

**Solutions**:
1. Clear old clips in Clips tab
2. Reduce rolling buffer size
3. Don't keep too many clips in memory
4. Reload extension periodically

### Slow UI Response

**Symptoms**: Popup laggy, tabs slow to switch

**Solutions**:
1. Close other heavy extensions
2. Reduce number of stored clips
3. Clear storage: Settings → Clear All Data
4. Check for background processing jobs

### Large IndexedDB

**Symptoms**: Storage quota warnings

**Solutions**:
1. Settings → Storage → Clear expired
2. Delete old recordings/clips
3. Increase quota: Settings → Storage → Request persistent
4. Export important clips before clearing

---

## Companion App Issues

### Won't Start

**Error**: Various Node.js errors on startup

**Solutions**:
1. Node.js ≥ 20 required: `node --version`
2. Clean install: `rm -rf node_modules package-lock.json && npm install`
3. Check for port conflicts (8765)
4. Verify FFmpeg installed

### Jobs Not Processing

**Symptoms**: Jobs stay "pending" indefinitely

**Solutions**:
1. Check companion terminal for errors
2. Verify WebSocket connection (extension shows "Connected")
3. Restart companion app
4. Check FFmpeg works: `ffmpeg -version`

### Temp Files Not Cleaning Up

**Symptoms**: Disk space filling up in `companion/work/`

**Solutions**:
1. Companion cleans up on job completion
2. Manual cleanup: `rm -rf companion/work/* companion/output/*`
3. Restart companion to reset state

---

## Data Loss Prevention

### Clips Disappeared After Reload

**Solutions**:
1. Clips stored in IndexedDB - should persist
2. Check Settings → Storage for clip count
3. If using "Clear All Data", it removes everything
4. Export important clips: Clips tab → Download

### Upload History Lost

**Solutions**:
1. Upload history in IndexedDB (`upload_jobs` store)
2. Should persist across reloads
3. Only cleared by "Delete" button in History tab

### Settings Reset

**Solutions**:
1. Settings in `chrome.storage.local`
2. Survives extension reload/reinstall
3. Only cleared by "Clear All Data" or manual reset

---

## Getting Help

### Debug Information to Collect

When reporting issues, include:
1. Chrome version: `chrome://version/`
2. Extension version: `chrome://extensions/` → Details
3. Error messages (exact text)
4. Steps to reproduce
5. Console logs (background + popup)
6. Companion terminal output

### Where to Check Logs

| Component | Location |
|-----------|----------|
| Background | `chrome://extensions/` → Details → "Inspect views: Service worker" |
| Popup | Right-click popup → Inspect |
| Content Script | YouTube page DevTools → Console |
| Companion | Terminal where `npm run dev:companion` runs |

### Useful Commands

```bash
# Check extension storage usage
chrome.storage.local.getBytesInUse(null, console.log)

# View all stored data
chrome.storage.local.get(null, console.log)

# Clear all data (nuclear option)
chrome.storage.local.clear()

# Check IndexedDB
# In DevTools → Application → IndexedDB → YoutubeClipMakerDB
```

---

## Known Limitations

| Limitation | Workaround |
|------------|------------|
| No direct stream access | Use `chrome.tabCapture` with user permission |
| DRM-protected content | Cannot capture; use local file fallback |
| Browser FFmpeg slow | Use WebCodecs or companion app |
| YouTube API quota (10k/day) | ~6 uploads/day; request quota increase |
| No rolling buffer in browser | Companion app for true rolling buffer |
| 30s offscreen CPU limit | Chunk processing or companion app |
| Live captions not always available | AI needs captions; try different streams |

---

## Contact

If issue persists after trying solutions:
1. Check existing GitHub Issues
2. Create new issue with debug information
3. Include steps to reproduce