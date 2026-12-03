/**
 * Content Script for YouTube AI Clip Maker
 * Detects YouTube video/live pages, extracts metadata, and communicates with background
 */

import type {
  YouTubeVideoInfo,
  ExtensionMessage,
  TranscriptSegment,
  Transcript,
} from '@shared/types.js';
import { extractVideoId, isYouTubeLive } from '@shared/utils.js';

// ============================================================================
// YouTube Page Detection
// ============================================================================

interface DetectedVideo {
  videoId: string;
  isLive: boolean;
  isShorts: boolean;
  url: string;
}

function detectVideo(): DetectedVideo | null {
  const url = window.location.href;
  const videoId = extractVideoId(url);
  if (!videoId) return null;

  const isLive = isYouTubeLive(url) || document.querySelector('ytd-live-chat-frame') !== null;
  const isShorts = url.includes('/shorts/');

  return { videoId, isLive, isShorts, url };
}

// ============================================================================
// Metadata Extraction from Page
// ============================================================================

function extractVideoInfo(): YouTubeVideoInfo | null {
  const detected = detectVideo();
  if (!detected) return null;

  // Try to get title
  const titleEl = document.querySelector('h1.ytd-video-primary-info-renderer, #title h1, #video-title') as HTMLElement;
  const title = titleEl?.textContent?.trim() ?? 'Unknown Title';

  // Try to get channel name
  const channelEl = document.querySelector('#channel-name a, ytd-channel-name a, #owner-name a') as HTMLElement;
  const channelName = channelEl?.textContent?.trim() ?? 'Unknown Channel';

  // Try to get channel ID
  const channelLink = channelEl?.getAttribute('href') ?? '';
  const channelIdMatch = channelLink.match(/channel\/([a-zA-Z0-9_-]+)/);
  const channelId = channelIdMatch?.[1] ?? '';

  // Try to get thumbnail
  const thumbnailEl = document.querySelector('link[rel="image_src"], meta[property="og:image"]') as HTMLLinkElement | HTMLMetaElement;
  const thumbnailUrl = thumbnailEl?.getAttribute('href') ?? thumbnailEl?.getAttribute('content') ?? '';

  // Check if live
  const isLive = detected.isLive || document.querySelector('#live-badge, .ytp-live-badge') !== null;

  // Try to get duration (for VODs)
  let durationSeconds: number | undefined;
  const durationEl = document.querySelector('.ytp-time-duration') as HTMLElement;
  if (durationEl?.textContent) {
    const parts = durationEl.textContent.split(':').map(Number);
    if (parts.length === 2) durationSeconds = parts[0] * 60 + parts[1];
    else if (parts.length === 3) durationSeconds = parts[0] * 3600 + parts[1] * 60 + parts[2];
  }

  return {
    videoId: detected.videoId,
    title,
    channelName,
    channelId,
    isLive,
    isUpcoming: false,
    durationSeconds,
    publishedAt: undefined,
    thumbnailUrl,
  };
}

// ============================================================================
// Transcript Extraction from Page
// ============================================================================

async function fetchTranscriptFromPage(videoId: string): Promise<Transcript | null> {
  // Method 1: Check for ytInitialData (embedded transcript)
  try {
    const scripts = document.querySelectorAll('script');
    for (const script of scripts) {
      const content = script.textContent ?? '';
      if (content.includes('captionTracks') || content.includes('transcript')) {
        const match = content.match(/captionTracks\s*:\s*(\[.*?\])/);
        if (match) {
          const tracks = JSON.parse(match[1]);
          const englishTrack = tracks.find((t: any) =>
            t.languageCode === 'en' || t.languageCode?.startsWith('en-')
          );
          if (englishTrack?.baseUrl) {
            const response = await fetch(englishTrack.baseUrl);
            const xml = await response.text();
            return parseTimedTextXml(xml, videoId);
          }
        }
      }
    }
  } catch {
    // Ignore, try next method
  }

  // Method 2: Try to get from ytInitialData
  try {
    const ytData = (window as any).ytInitialData;
    if (ytData?.engagementPanels) {
      for (const panel of ytData.engagementPanels) {
        if (panel.engagementPanelSectionListRenderer?.content?.transcriptRenderer) {
          const segments = panel.engagementPanelSectionListRenderer.content.transcriptRenderer.content
            .transcriptSearchPanelRenderer?.body?.transcriptSegmentListRenderer?.initialSegments ?? [];
          return parseTranscriptSegments(segments, videoId);
        }
      }
    }
  } catch {
    // Ignore
  }

  return null;
}

function parseTimedTextXml(xml: string, videoId: string): Transcript {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xml, 'text/xml');
  const segments: TranscriptSegment[] = [];

  const textElements = doc.querySelectorAll('text');
  for (const el of textElements) {
    const start = parseFloat(el.getAttribute('start') ?? '0') * 1000;
    const dur = parseFloat(el.getAttribute('dur') ?? '0') * 1000;
    const text = el.textContent?.replace(/\n/g, ' ').trim() ?? '';

    if (text && dur > 0) {
      segments.push({ text, startMs: start, endMs: start + dur, durationMs: dur });
    }
  }

  return {
    videoId,
    language: 'en',
    segments,
    isAutoGenerated: true,
    fetchedAt: Date.now(),
  };
}

function parseTranscriptSegments(segments: any[], videoId: string): Transcript {
  const result: TranscriptSegment[] = [];

  for (const seg of segments) {
    const renderer = seg.transcriptSegmentRenderer;
    if (!renderer) continue;

    const text = renderer.snippet?.runs?.map((r: any) => r.text).join('') ?? '';
    const startMs = renderer.startMs ?? 0;
    const endMs = renderer.endMs ?? startMs + 3000;

    if (text.trim()) {
      result.push({
        text: text.trim(),
        startMs,
        endMs,
        durationMs: endMs - startMs,
      });
    }
  }

  return {
    videoId,
    language: 'en',
    segments: result,
    isAutoGenerated: true,
    fetchedAt: Date.now(),
  };
}

// ============================================================================
// Message Handling
// ============================================================================

let videoInfoCache: YouTubeVideoInfo | null = null;
let lastDetectedUrl = '';

function sendToBackground(message: ExtensionMessage): void {
  chrome.runtime.sendMessage(message).catch(err => {
    console.debug('Failed to send to background:', err);
  });
}

chrome.runtime.onMessage.addListener((message: ExtensionMessage, sender, sendResponse) => {
  handleMessage(message, sender).then(sendResponse);
  return true;
});

async function handleMessage(message: ExtensionMessage, sender: chrome.runtime.MessageSender): Promise<unknown> {
  const { type, payload } = message;

  switch (type) {
    case 'GET_VIDEO_INFO': {
      const detected = detectVideo();
      if (!detected) return { error: { code: 'NOT_YOUTUBE_PAGE', message: 'Not a YouTube video page' } };

      // Re-extract if URL changed
      if (detected.url !== lastDetectedUrl) {
        videoInfoCache = extractVideoInfo();
        lastDetectedUrl = detected.url;
      }

      if (!videoInfoCache) return { error: { code: 'EXTRACTION_FAILED', message: 'Could not extract video info' } };

      return { videoInfo: videoInfoCache };
    }

    case 'GET_TRANSCRIPT': {
      const { videoId } = payload as { videoId: string };
      const transcript = await fetchTranscriptFromPage(videoId);
      if (!transcript) return { error: { code: 'TRANSCRIPT_NOT_FOUND', message: 'No transcript available on page' } };
      return { transcript };
    }

    case 'START_CAPTURE': {
      // Notify background to start tab capture
      sendToBackground({
        type: 'START_CAPTURE',
        payload: { tabId: (sender.tab?.id ?? 0), videoId: (payload as any).videoId },
        timestamp: Date.now(),
      });
      return { success: true };
    }

    default:
      return { error: { code: 'UNKNOWN_MESSAGE', message: `Unknown message type: ${type}` } };
  }
}

// ============================================================================
// Proactive Detection: Notify background when video page loads
// ============================================================================

function notifyVideoDetected(): void {
  const detected = detectVideo();
  if (detected && detected.url !== lastDetectedUrl) {
    videoInfoCache = extractVideoInfo();
    lastDetectedUrl = detected.url;

    if (videoInfoCache) {
      sendToBackground({
        type: 'VIDEO_DETECTED',
        payload: { videoInfo: videoInfoCache },
        timestamp: Date.now(),
      });
    }
  }
}

// Observe for navigation changes (YouTube is SPA)
let lastUrl = location.href;
const observer = new MutationObserver(() => {
  if (location.href !== lastUrl) {
    lastUrl = location.href;
    lastDetectedUrl = '';
    videoInfoCache = null;
    setTimeout(notifyVideoDetected, 500); // Wait for page to render
  }
});

observer.observe(document.body, { childList: true, subtree: true });

// Initial detection
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', notifyVideoDetected);
} else {
  notifyVideoDetected();
}

// ============================================================================
// Keyboard Shortcuts for Live Marking
// ============================================================================

document.addEventListener('keydown', e => {
  // Alt+M to mark highlight (configurable)
  if (e.altKey && e.key === 'm') {
    e.preventDefault();
    const video = document.querySelector('video') as HTMLVideoElement;
    if (video && !video.paused) {
      const timestampMs = video.currentTime * 1000;
      sendToBackground({
        type: 'MARK_HIGHLIGHT',
        payload: { timestampMs, label: 'Manual mark' },
        timestamp: Date.now(),
      });
    }
  }
});

console.log('YouTube AI Clip Maker content script loaded');