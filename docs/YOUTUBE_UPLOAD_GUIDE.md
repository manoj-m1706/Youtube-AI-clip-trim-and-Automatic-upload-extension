# YouTube Upload Guide

This guide explains how to connect your YouTube account and upload clips from the YouTube AI Clip Maker extension.

---

## Connecting Your YouTube Account

### First Time Setup

1. **Open the Extension**
   - Click the YouTube AI Clip Maker icon in your Chrome toolbar
   
2. **Go to Settings Tab**
   - Click the **Settings** tab (gear icon)

3. **Connect YouTube Account**
   - Click **Connect YouTube Account** button
   - A Google sign-in window will appear
   - Select the Google account linked to your YouTube channel
   - Grant the requested permissions:
     - ✅ **Manage your YouTube videos** - Required for uploading
     - ✅ **View your YouTube account** - Required to read channel info
     - ✅ **See your personal info** - Required for profile display

4. **Verify Connection**
   - After approval, you'll see your channel name and thumbnail
   - Status will show **"Connected"**

### Managing Your Connection

- **View Channel Info**: Channel name, ID, and thumbnail displayed in Settings
- **Disconnect**: Click **Disconnect Account** to revoke access
- **Reconnect**: Click **Connect YouTube Account** again if session expires

> **Note**: The extension uses Chrome's built-in Identity API. Your credentials are never stored by the extension - Chrome manages tokens securely.

---

## Uploading a Video

### Prerequisites

Before uploading, you need a **processed clip** with status "Ready":
- Created via **Capture** tab (live stream recording)
- Created via **AI Highlights** → **Create Clips**
- Processed via **Editor** tab (trimmed/converted)
- Or any clip showing **"Ready"** status in the Clips tab

### Step-by-Step Upload

1. **Go to Upload Tab**
   - Click the **Upload** tab (cloud icon)

2. **Select a Clip**
   - Choose from "Ready to Upload" list
   - Preview shows: thumbnail, duration, file size, resolution

3. **Fill in Video Details**

   **Title** (Required)
   - Maximum 100 characters
   - Character counter shows remaining
   - Auto-filled from clip title if available

   **Description** (Optional)
   - Maximum 5,000 characters
   - Supports hashtags, links, timestamps
   - Character counter shows remaining

   **Privacy** (Required)
   - **Public** - Anyone can find and view
   - **Unlisted** - Only people with link can view (recommended default)
   - **Private** - Only you can view

   **Tags** (Optional)
   - Comma-separated keywords
   - Default tags from settings auto-applied
   - Maximum 500 characters total

   **Category** (Optional)
   - YouTube category (default: People & Blogs)
   - Examples: Gaming, Education, Entertainment, etc.

   **Language** (Optional)
   - Video language (ISO 639-1 code, e.g., "en", "es")
   - Helps YouTube with captions and search

   **Made for Kids** (Required by COPPA)
   - **Yes** - Content directed at children under 13
   - **No** - General audience (default)
   - Affects personalized ads, comments, notifications

   **Custom Thumbnail** (Optional)
   - Upload a custom thumbnail image
   - Recommended: 1280×720px, <2MB, JPG/PNG
   - Auto-generated from video if not provided

4. **Review and Upload**
   - Verify all details are correct
   - Click **Upload to YouTube**
   - Confirm in the dialog

### Upload Progress

During upload you'll see:
- **Progress bar** with percentage
- **Upload speed** (MB/s)
- **Time remaining** estimate
- **Bytes uploaded** / **Total size**
- **Cancel** button to abort

> **Large Files**: Uploads use resumable protocol. If interrupted, you can retry from where it left off.

---

## After Upload

### Upload Complete

When upload finishes, you'll see:
- ✅ **Video ID** (e.g., `dQw4w9WgXcQ`)
- ✅ **Video Title**
- ✅ **Privacy Setting**
- ✅ **YouTube URL** (clickable)
- 🔗 **Open on YouTube** button

### YouTube Processing

After upload, YouTube processes the video:
- **Upload Completed** → **Processing** → **Published**
- Processing time varies (seconds to hours)
- **Private/Unlisted** videos are viewable immediately after processing
- **Public** videos may take longer to appear in search

> The extension shows "Upload Completed" when YouTube accepts the file. Final processing is handled by YouTube.

### Accessing Your Video

1. Click **Open on YouTube** to view the video page
2. Or copy the URL: `https://youtube.com/watch?v=<VIDEO_ID>`
3. Manage in YouTube Studio for analytics, editing, etc.

---

## YouTube Shorts Support

### Automatic Detection

The extension detects Shorts-eligible videos:
- **Aspect Ratio**: 9:16 (vertical)
- **Duration**: ≤ 60 seconds
- Shows **"Shorts Eligible"** badge on clip

### Important Notes

- **YouTube decides** if a video becomes a Short
- Adding `#Shorts` hashtag doesn't guarantee Shorts placement
- Vertical videos >60s upload as regular videos
- The extension preserves original dimensions - no forced conversion

---

## Upload History

### Viewing History

1. Go to **Upload** tab
2. Click **History** sub-tab (or separate History tab)
3. See all past uploads with:
   - Video title and thumbnail
   - Upload date/time
   - Status: Success / Failed / Cancelled / Processing
   - YouTube Video ID and URL (for successful)

### History Actions

- **Retry** - Re-upload failed/cancelled clips
- **Open Video** - View on YouTube (successful only)
- **Delete Entry** - Remove from history (doesn't delete YouTube video)
- **Filter** - All / Success / Failed / Pending / Cancelled

---

## Troubleshooting

### Upload Fails Immediately

| Error | Cause | Solution |
|-------|-------|----------|
| "Please connect your YouTube account" | Not authenticated | Go to Settings → Connect YouTube Account |
| "Invalid video format" | Unsupported codec/container | Use Editor to convert to MP4/WebM |
| "Video too large" | >256GB or >12 hours | Trim video in Editor |
| "Quota exceeded" | Daily API limit reached | Wait until midnight PT, or request quota increase |

### Upload Starts But Fails

| Error | Cause | Solution |
|-------|-------|----------|
| "Upload session expired" | Network interruption, session timeout | Click **Retry** - resumes automatically |
| "Authentication expired" | Token expired | Extension auto-refreshes; retry upload |
| "Network error" | Connection lost | Check internet; click **Retry** |
| "Processing failed" | YouTube couldn't process video | Verify video plays locally; try different format |

### Video Not Appearing on YouTube

- **Private/Unlisted**: Available immediately at direct URL
- **Public**: May take hours to appear in search/subscriptions
- Check **YouTube Studio** → **Content** for exact status
- Processing failures show in YouTube Studio with error details

---

## Settings Reference

### Default Upload Settings (Settings Tab)

- **Default Privacy**: Public / Unlisted / Private
- **Default Tags**: Comma-separated (applied to all uploads)
- **Auto-detect Shorts**: ≤60s vertical videos marked as Shorts-eligible

### Video Processing Settings (Affects Upload)

- **Aspect Ratio**: 9:16 (Shorts), 16:9, 1:1
- **Quality**: 1080p, 720p, 480p
- **Format**: MP4 (H.264/AAC) recommended for best compatibility

---

## API Quota Limits

### Default Quota: 10,000 units/day

| Action | Cost | Daily Max |
|--------|------|-----------|
| Upload video | ~1,600 | ~6 videos |
| Get channel info | 1 | 10,000 |
| Check video status | 1 | 10,000 |
| Set thumbnail | ~50 | 200 |

### Quota Exceeded?
- Wait until midnight Pacific Time for reset
- Request increase: Google Cloud Console → APIs & Services → YouTube Data API v3 → Quotas
- Typical approved increase: 100k-1M units/day

---

## Privacy & Security

### What We Store
- **OAuth Tokens**: In Chrome's secure session storage (cleared on sign-out)
- **Upload History**: Locally in browser IndexedDB (video IDs, titles, dates)
- **Video Files**: Only temporarily during upload (streamed, not stored)

### What We DON'T Store
- ❌ Google account password
- ❌ OAuth client secret
- ❌ Full video files after upload
- ❌ Any data sent to AI providers

### Data Control
- **Disconnect Account**: Revokes tokens, clears session
- **Clear History**: Removes local upload history
- **Uninstall Extension**: Removes all local data

---

## FAQ

**Q: Can I upload to multiple YouTube channels?**
A: Currently supports one channel per browser profile. Use Chrome profiles for multiple channels.

**Q: Does the extension work with Brand Accounts?**
A: Yes, if the Brand Account is linked to your Google account and you have upload permissions.

**Q: Can I schedule uploads?**
A: Not currently. Uploads happen immediately when you click Upload.

**Q: What video formats are supported?**
A: MP4 (H.264/AAC) and WebM (VP9/Opus) work best. Editor converts to MP4.

**Q: Is there a file size limit?**
A: YouTube limit: 256GB or 12 hours. Extension practical limit: ~2GB (browser memory).

**Q: Can I edit video after uploading?**
A: Use YouTube Studio to trim, add cards, end screens, change thumbnail, etc.

**Q: Why does my Short not appear in Shorts shelf?**
A: YouTube's algorithm decides Shorts placement. Vertical ≤60s is required but not guaranteed.

---

## Getting Help

- **Extension Issues**: Check console (right-click extension → Inspect)
- **Upload Errors**: View details in Upload History
- **YouTube Issues**: Check YouTube Studio for processing status
- **API Quota**: Google Cloud Console → APIs & Services → YouTube Data API v3

---

## Changelog

| Version | Changes |
|---------|---------|
| 0.7.0 | Initial YouTube upload support |
| 0.7.1 | Added Shorts detection, upload history |
| 0.7.2 | Resumable upload, progress tracking |
| 0.7.3 | Custom thumbnail, made-for-kids, categories |