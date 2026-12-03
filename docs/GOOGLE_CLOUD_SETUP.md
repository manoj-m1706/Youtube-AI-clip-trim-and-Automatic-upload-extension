# Google Cloud Setup for YouTube AI Clip Maker

This guide walks you through setting up a Google Cloud project, enabling the YouTube Data API v3, and configuring OAuth 2.0 for the Chrome extension.

---

## Prerequisites

- Google account
- Access to [Google Cloud Console](https://console.cloud.google.com/)
- Chrome extension ID (after loading unpacked extension)

---

## Step 1: Create or Select a Google Cloud Project

1. Open [Google Cloud Console](https://console.cloud.google.com/)
2. Click the project dropdown at the top
3. Click **New Project**
4. Enter project name: `YouTube AI Clip Maker` (or your preferred name)
5. Select organization/location as needed
6. Click **Create**
7. Wait for project creation, then select it

---

## Step 2: Enable YouTube Data API v3

1. In the left navigation, go to **APIs & Services** → **Library**
2. Search for "YouTube Data API v3"
3. Click on it, then click **Enable**
4. Wait for enablement to complete

---

## Step 3: Configure OAuth Consent Screen

1. Go to **APIs & Services** → **OAuth consent screen**
2. Select **External** user type (allows any Google account to sign in)
3. Click **Create**
4. Fill in required fields:
   - **App name**: `YouTube AI Clip Maker`
   - **User support email**: Your email
   - **Developer contact information**: Your email
5. Click **Save and Continue**
5. **Scopes** (optional but recommended):
   - Click **Add or Remove Scopes**
   - Add:
     - `https://www.googleapis.com/auth/youtube.upload`
     - `https://www.googleapis.com/auth/youtube.readonly`
     - `https://www.googleapis.com/auth/userinfo.profile`
   - Click **Update**, then **Save and Continue**
6. **Test Users** (required for testing mode):
   - Click **Add Users**
   - Add your Google account email(s) that will test the extension
   - Click **Save and Continue**
7. Review summary, click **Back to Dashboard**

> **Note**: While in "Testing" mode, only added test users can authenticate. For production, you'll need to submit for verification.

---

## Step 4: Create OAuth 2.0 Client ID

1. Go to **APIs & Services** → **Credentials**
2. Click **Create Credentials** → **OAuth client ID**
3. **Application type**: **Chrome Extension**
4. **Name**: `YouTube AI Clip Maker Extension`
5. **Application ID**: Enter your Chrome Extension ID
   - To get this: Open `chrome://extensions/`, enable **Developer mode**, find your extension, copy the **ID** (32-character string)
   - Example: `abcdefghijklmnopqrstuvwxyz123456`
6. Click **Create**
7. **Copy the Client ID** (format: `123456789-abcdefghijklmnopqrstuvwxyz.apps.googleusercontent.com`)
8. Click **OK**

> **Important**: The redirect URI is automatically generated as:
> `https://<your-extension-id>.chromiumapp.org/`
> Do NOT manually add redirect URIs for Chrome Extensions.

---

## Step 5: Update Extension Manifest

1. Open `extension/public/manifest.json`
2. Replace the placeholder Client ID:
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
3. Save the file
4. Rebuild the extension: `npm run build:extension`
5. Reload the extension in `chrome://extensions/`

---

## Step 6: Verify Extension ID Consistency

If you reload the unpacked extension and get a different ID:

1. The extension ID changes when loaded unpacked from a different folder
2. **Solution**: Always load from the same `extension/dist` folder
3. Or: Package the extension (`.crx`) for a stable ID
4. Update the OAuth Client ID in Google Cloud Console with the new extension ID if needed

---

## Step 7: Test the Setup

1. Open the extension popup
2. Go to **Settings** tab
3. Click **Connect YouTube Account**
4. You should see the Google OAuth consent screen
5. Select your test account
6. Grant permissions:
   - "Manage your YouTube videos" (upload)
   - "View your YouTube account" (readonly)
   - "See your personal info" (profile)
7. After approval, the extension should show your channel info

---

## Troubleshooting

### "Invalid Client" Error
- Verify Client ID in `manifest.json` exactly matches Google Cloud Console
- Ensure no extra spaces or line breaks
- Rebuild extension after changing manifest

### "Access Blocked: Authorization Error"
- Your account must be added as a **Test User** in OAuth consent screen
- Or: Publish the app (requires verification)

### "Redirect URI Mismatch"
- Don't manually add redirect URIs for Chrome Extension type
- Chrome Identity API handles this automatically
- The URI is always `https://<extension-id>.chromiumapp.org/`

### Extension ID Changed
- Update the Application ID in Google Cloud Console → Credentials → Your OAuth Client
- Or always load the extension from the same folder

### "Quota Exceeded" on Upload
- Default quota: 10,000 units/day
- Each upload costs ~1,600 units
- Request quota increase in Google Cloud Console → APIs & Services → YouTube Data API v3 → Quotas

---

## Production Deployment Checklist

Before publishing to Chrome Web Store:

- [ ] OAuth consent screen: Submit for verification (required for >100 users)
- [ ] Add privacy policy URL in OAuth consent screen
- [ ] Add terms of service URL in OAuth consent screen
- [ ] Verify domain ownership if using custom domain
- [ ] Update manifest with production Client ID
- [ ] Test with multiple accounts
- [ ] Request YouTube API quota increase (default 10k units/day)

---

## API Quota Reference

| Operation | Quota Cost | Daily Limit (10k) |
|-----------|------------|-------------------|
| `videos.insert` (upload) | ~1,600 | ~6 uploads |
| `channels.list` (my channel) | 1 | 10,000 |
| `videos.list` (check status) | 1 | 10,000 |
| `thumbnails.set` | ~50 | 200 |

**Quota Reset**: Daily at midnight Pacific Time

**Request Increase**: Google Cloud Console → APIs & Services → YouTube Data API v3 → Quotas → Edit Quotas

---

## Security Notes

- **Never commit** Client ID/Secret to public repositories
- **Client Secret** is NOT needed for Chrome Extension OAuth flow (uses Identity API)
- Tokens stored in `chrome.storage.session` (cleared on sign-out)
- Minimum scopes used: upload, readonly, profile
- No tokens sent to AI providers or external services

---

## Useful Links

- [Google Cloud Console](https://console.cloud.google.com/)
- [YouTube Data API v3 Documentation](https://developers.google.com/youtube/v3)
- [Chrome Identity API](https://developer.chrome.com/docs/extensions/reference/api/identity)
- [OAuth 2.0 for Chrome Extensions](https://developer.chrome.com/docs/extensions/mv3/tut_oauth/)
- [YouTube API Quota Calculator](https://developers.google.com/youtube/v3/determine_quota_cost)