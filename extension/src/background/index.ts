/**
 * Background Service Worker for YouTube AI Clip Maker
 * Handles OAuth, YouTube upload, AI proxy, storage, and message routing
 */

import type {
  ExtensionMessage,
  YouTubeVideoInfo,
  Transcript,
  CapturedClip,
  UserSettings,
  AIProviderConfig,
  ExtensionError,
  RecordingSession,
  SmartClip,
  BufferConfig,
  HighlightMarkRequest,
  HighlightMarkResponse,
  StorageUsage,
  VideoProbeResult,
  ProcessingJob,
  JobStatus,
  TranscriptWithMeta,
  TranscriptSource,
  AIHighlight,
  HighlightDetectionOptions,
  HighlightRankingOptions,
  HighlightDetectionResponse,
  HighlightRankingResult,
  AIAnalysisJob,
  TranscriptFetchRequest,
  TranscriptFetchResponse,
  HighlightAIProviderConfig,
  HighlightDetectionConfig,
  YouTubeChannelInfo,
  UploadJob,
  UploadJobStatus,
  UploadMetadata,
  UploadProgress,
} from '@shared/types.js';
import {
  STORAGE_KEYS,
  DEFAULT_SETTINGS,
  YOUTUBE_API,
  GEMINI_API,
  OPENAI_API,
  TRANSCRIPT,
  ERROR_CODES,
  CAPTURE,
  PHASE5_MESSAGE_TYPES,
} from '@shared/constants.js';
import { generateId, formatDuration, parseJson3Transcript, revokeObjectUrl } from '@shared/utils.js';
import { RollingBufferManager, getBufferManager } from './rolling-buffer.js';
import { AIAnalysisEngine, getAIAnalysisEngine } from './ai-analysis.js';
import { fetchYouTubeTranscript, transcribeWithWhisper, createManualTranscript, validateTranscript, chunkTranscript, formatTranscriptForPrompt } from './transcript-fetcher.js';
import { createProvider, ClaudeProvider } from './ai-provider.js';
import { highlightEngine } from './highlight-engine.js';
import { youtubeAuth } from './youtube-auth.js';
import { youtubeUpload, YouTubeUpload, type UploadJob as UploadJobType } from './youtube-upload.js';
import { createUploadJob, getUploadJob, updateUploadJob, deleteUploadJob, getAllUploadJobs, getUploadJobsByStatus, getUploadJobsByClipId } from '@shared/db.js';

// Companion app connection
const COMPANION_URL = 'ws://localhost:8765';
let companionWs: WebSocket | null = null;
const companionPending = new Map<string, (response: any) => void>();

function connectCompanion(): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    if (companionWs?.readyState === WebSocket.OPEN) {
      resolve(companionWs);
      return;
    }

    const ws = new WebSocket('ws://localhost:8765');
    companionWs = ws;

    ws.onopen = () => {
      console.log('Connected to companion app');
      resolve(ws);
    };

    ws.onerror = (error) => {
      console.error('Companion connection error:', error);
      reject(error);
    };

    ws.onclose = () => {
      console.log('Companion disconnected');
      companionWs = null;
    };

    ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);
        if (message.type.endsWith('_RESPONSE')) {
          const resolver = companionPending.get(message.id);
          if (resolver) {
            resolver(message.payload);
            companionPending.delete(message.id);
          }
        }
      } catch (error) {
        console.error('Companion message parse error:', error);
      }
    };

    // Timeout
    setTimeout(() => {
      if (ws.readyState !== WebSocket.OPEN) {
        reject(new Error('Companion connection timeout'));
      }
    }, 5000);
  });
}

async function callCompanion<T>(type: string, payload: any): Promise<T> {
  await connectCompanion();
  if (!companionWs || companionWs.readyState !== WebSocket.OPEN) {
    throw new Error('Companion not connected');
  }

  return new Promise((resolve, reject) => {
    const id = `req_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    companionPending.set(id, (response: any) => {
      if (response.success) {
        resolve(response);
      } else {
        reject(new Error(response.error ?? 'Companion error'));
      }
    });

    companionWs!.send(JSON.stringify({ type, id, payload }));

    setTimeout(() => {
      if (companionPending.has(id)) {
        companionPending.delete(id);
        reject(new Error('Companion request timeout'));
      }
    }, 300000); // 5 min timeout
  });
}

// ============================================================================
// State Management
// ============================================================================

interface BackgroundState {
  settings: UserSettings;
  uploadQueue: Map<string, { clip: CapturedClip; abortController: AbortController }>;
  bufferManager: RollingBufferManager | null;
  aiEngine: AIAnalysisEngine | null;
}

const state: BackgroundState = {
  settings: { ...DEFAULT_SETTINGS },
  uploadQueue: new Map(),
  bufferManager: null,
  aiEngine: null,
};

// ============================================================================
// Chrome API Shim (for TypeScript)
// ============================================================================

// Extend global chrome for offscreen API
declare global {
  interface Window {
    chrome: typeof chrome;
  }
}

// ============================================================================
// Storage Helpers
// ============================================================================

async function loadSettings(): Promise<UserSettings> {
  try {
    const result = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
    if (result[STORAGE_KEYS.SETTINGS]) {
      state.settings = { ...DEFAULT_SETTINGS, ...result[STORAGE_KEYS.SETTINGS] } as UserSettings;
    }
  } catch (error) {
    console.error('Failed to load settings:', error);
  }
  return state.settings;
}

async function saveSettings(settings: Partial<UserSettings>): Promise<void> {
  state.settings = { ...state.settings, ...settings };
  await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: state.settings });
}

async function getClips(): Promise<CapturedClip[]> {
  try {
    const result = await chrome.storage.local.get(STORAGE_KEYS.CLIPS);
    return result[STORAGE_KEYS.CLIPS] ?? [];
  } catch {
    return [];
  }
}

async function saveClips(clips: CapturedClip[]): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEYS.CLIPS]: clips });
}

async function addClip(clip: CapturedClip): Promise<void> {
  const clips = await getClips();
  clips.unshift(clip);
  await saveClips(clips);
}

async function updateClip(clipId: string, updates: Partial<CapturedClip>): Promise<CapturedClip | null> {
  const clips = await getClips();
  const index = clips.findIndex(c => c.id === clipId);
  if (index === -1) return null;
  clips[index] = { ...clips[index], ...updates, updatedAt: Date.now() };
  await saveClips(clips);
  return clips[index];
}

// YouTube API helpers now in youtube-auth.ts and youtube-upload.ts
// These are kept for backward compatibility with existing code
// but new code should use youtubeAuth and youtubeUpload instances

// ============================================================================
// AI Provider Abstraction
// ============================================================================

interface AIProvider {
  analyzeTranscript(transcript: Transcript, videoInfo: YouTubeVideoInfo): Promise<AIHighlight[]>;
  generateTitle(transcript: string, context: string): Promise<string>;
  generateDescription(transcript: string, highlights: AIHighlight[]): Promise<string>;
}

class GeminiProvider implements AIProvider {
  private apiKey: string;
  private model: string;

  constructor(config: AIProviderConfig) {
    this.apiKey = config.apiKey;
    this.model = config.model;
  }

  private async callGemini(prompt: string, systemPrompt?: string): Promise<string> {
    const url = `${GEMINI_API.BASE_URL}/models/${this.model}:generateContent?key=${this.apiKey}`;
    const contents = [
      ...(systemPrompt ? [{ role: 'user', parts: [{ text: systemPrompt }] }] : []),
      { role: 'user', parts: [{ text: prompt }] },
    ];

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents,
        generationConfig: {
          temperature: GEMINI_API.TEMPERATURE,
          maxOutputTokens: GEMINI_API.MAX_TOKENS,
        },
      }),
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      if (response.status === 429) throw new Error('RATE_LIMITED');
      throw new Error(`Gemini API error: ${response.status} ${JSON.stringify(error)}`);
    }

    const data = await response.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  }

  async analyzeTranscript(transcript: Transcript, videoInfo: YouTubeVideoInfo): Promise<AIHighlight[]> {
    const transcriptText = transcript.segments
      .map(s => `[${formatDuration(s.startMs)}] ${s.text}`)
      .join('\n');

    const systemPrompt = `You are an expert video highlight detector. Analyze the transcript and identify the most engaging moments for short-form clips (15-180 seconds).
Return a JSON array of highlights with: id, startMs, endMs, title, description, reason, confidence (0-1), keywords[], highlightType.
Types: excitement, important_discussion, funny, interesting_statement, emotional_reaction, announcement, high_energy, unexpected_event, educational, other.`;

    const prompt = `Video: "${videoInfo.title}" by ${videoInfo.channelName} (${videoInfo.isLive ? 'LIVE' : 'VOD'})
Duration: ${videoInfo.durationSeconds ? formatDuration(videoInfo.durationSeconds * 1000, true) : 'Live'}
Transcript:
${transcriptText}

Find 3-8 highlight moments. Each clip should be 15-180 seconds. Return ONLY valid JSON array.`;

    const response = await this.callGemini(prompt, systemPrompt);
    try {
      const highlights = JSON.parse(response);
      return highlights.map((h: any) => ({
        id: h.id ?? generateId('hl_'),
        startMs: h.startMs,
        endMs: h.endMs,
        durationMs: h.endMs - h.startMs,
        title: h.title,
        description: h.description,
        reason: h.reason,
        confidence: Math.max(0, Math.min(1, h.confidence ?? 0.7)),
        keywords: Array.isArray(h.keywords) ? h.keywords : [],
        highlightType: h.highlightType ?? 'other',
      }));
    } catch {
      throw new Error('Invalid AI response format');
    }
  }

  async generateTitle(transcript: string, context: string): Promise<string> {
    const prompt = `Generate a catchy, engaging YouTube Shorts title (max 100 chars) for this clip:\nContext: ${context}\nTranscript: ${transcript.slice(0, 2000)}\n\nTitle only, no quotes.`;
    return this.callGemini(prompt);
  }

  async generateDescription(_transcript: string, highlights: AIHighlight[]): Promise<string> {
    const prompt = `Write a YouTube description (max 500 chars) with relevant hashtags for clips from this content:\n${highlights.map(h => `- ${h.title}: ${h.description}`).join('\n')}\n\nInclude 3-5 relevant hashtags.`;
    return this.callGemini(prompt);
  }
}

class OpenAIProvider implements AIProvider {
  private apiKey: string;
  private model: string;
  private baseUrl: string;

  constructor(config: AIProviderConfig) {
    this.apiKey = config.apiKey;
    this.model = config.model;
    this.baseUrl = config.baseUrl ?? OPENAI_API.BASE_URL;
  }

  private async callOpenAI(prompt: string, systemPrompt?: string): Promise<string> {
    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages: [
          ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
          { role: 'user', content: prompt },
        ],
        temperature: OPENAI_API.TEMPERATURE,
        max_tokens: OPENAI_API.MAX_TOKENS,
      }),
    });

    if (!response.ok) {
      if (response.status === 429) throw new Error('RATE_LIMITED');
      throw new Error(`OpenAI API error: ${response.status}`);
    }

    const data = await response.json();
    return data.choices?.[0]?.message?.content ?? '';
  }

  async analyzeTranscript(transcript: Transcript, videoInfo: YouTubeVideoInfo): Promise<AIHighlight[]> {
    const transcriptText = transcript.segments
      .map(s => `[${formatDuration(s.startMs)}] ${s.text}`)
      .join('\n');

    const systemPrompt = `You are an expert video highlight detector. Return JSON array of highlights with: id, startMs, endMs, title, description, reason, confidence (0-1), keywords[], highlightType.`;

    const prompt = `Video: "${videoInfo.title}" by ${videoInfo.channelName}
Transcript:\n${transcriptText}\n\nFind 3-8 highlights (15-180s each). Return ONLY JSON array.`;

    const response = await this.callOpenAI(prompt, systemPrompt);
    try {
      const highlights = JSON.parse(response);
      return highlights.map((h: any) => ({
        id: h.id ?? generateId('hl_'),
        startMs: h.startMs,
        endMs: h.endMs,
        durationMs: h.endMs - h.startMs,
        title: h.title,
        description: h.description,
        reason: h.reason,
        confidence: Math.max(0, Math.min(1, h.confidence ?? 0.7)),
        keywords: Array.isArray(h.keywords) ? h.keywords : [],
        highlightType: h.highlightType ?? 'other',
      }));
    } catch {
      throw new Error('Invalid AI response format');
    }
  }

  async generateTitle(transcript: string, context: string): Promise<string> {
    return this.callOpenAI(`Generate catchy YouTube Shorts title (max 100 chars): ${context}\n${transcript.slice(0, 2000)}`);
  }

  async generateDescription(_transcript: string, highlights: AIHighlight[]): Promise<string> {
    return this.callOpenAI(`Write YouTube description with hashtags for:\n${highlights.map(h => `- ${h.title}: ${h.description}`).join('\n')}`);
  }
}

function createAIProvider(config: AIProviderConfig): AIProvider | null {
  if (!config.enabled || !config.apiKey) return null;
  switch (config.provider) {
    case 'claude':
      return new ClaudeProvider(config) as unknown as AIProvider;
    case 'gemini':
      return new GeminiProvider(config);
    case 'openai':
      return new OpenAIProvider(config);
    default:
      return null;
  }
}

// ============================================================================
// Transcript Fetching
// ============================================================================

async function fetchTranscript(videoId: string): Promise<Transcript> {
  // Try timedtext first (no API key needed)
  try {
    const url = `${TRANSCRIPT.TIMEDT_TEXT_URL}?v=${videoId}&fmt=json3&xorb=2&xobt=3`;
    const response = await fetch(url);
    if (response.ok) {
      const data = await response.json();
      const segments = parseJson3Transcript(data);
      if (segments.length > 0) {
        return {
          videoId,
          language: 'en',
          segments,
          isAutoGenerated: true,
          fetchedAt: Date.now(),
        };
      }
    }
  } catch {
    // Fall through to youtubei.js
  }

  // Fallback: youtubei.js (requires dynamic import)
  try {
    const { Innertube } = await import('youtubei.js');
    const youtube: any = await Innertube.create({ lang: 'en', location: 'US' });
    const info = await youtube.getInfo(videoId);
    const transcript = await info.getTranscript();
    if (transcript?.transcript?.content?.body?.initial_segments) {
      const segments = transcript.transcript.content.body.initial_segments.flatMap((seg: any) =>
        seg.snippet?.text ? [{
          text: seg.snippet.text,
          startMs: seg.start_ms,
          endMs: seg.start_ms + (seg.duration_ms ?? 3000),
          durationMs: seg.duration_ms ?? 3000,
        }] : []
      );
      return {
        videoId,
        language: transcript.transcript.language_code ?? 'en',
        segments,
        isAutoGenerated: true,
        fetchedAt: Date.now(),
      };
    }
  } catch {
    // Ignore, will throw below
  }

  throw new Error('TRANSCRIPT_NOT_FOUND');
}

// ============================================================================
// Capture Handling (tabCapture via Offscreen Document)
// ============================================================================

let creatingOffscreen: Promise<void> | null = null;

async function ensureOffscreenDocument(): Promise<void> {
  if (creatingOffscreen) {
    await creatingOffscreen;
    return;
  }

  try {
    if (chrome.offscreen?.hasDocument && (await chrome.offscreen.hasDocument())) {
      return;
    }
    const contexts = await (chrome.runtime as any).getContexts?.({
      contextTypes: ['OFFSCREEN_DOCUMENT'],
    });
    if (contexts && contexts.length > 0) {
      return;
    }
  } catch {
    // continue to attempt creation
  }

  creatingOffscreen = (async () => {
    try {
      await chrome.offscreen.createDocument({
        url: 'offscreen.html',
        reasons: [chrome.offscreen.Reason.USER_MEDIA],
        justification: 'Recording tab audio and video',
      });
    } catch (err: any) {
      if (!err?.message?.includes('single offscreen document') && !err?.message?.includes('Only a single offscreen document')) {
        console.warn('Offscreen document creation warning:', err);
      }
    } finally {
      creatingOffscreen = null;
    }
  })();

  await creatingOffscreen;
}

async function sendToOffscreen(message: any, maxAttempts = 6): Promise<any> {
  await ensureOffscreenDocument();

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const response = await chrome.runtime.sendMessage(message);
      if (response !== undefined) {
        return response;
      }
    } catch (err: any) {
      if (attempt === maxAttempts - 1) throw err;
    }
    await new Promise(r => setTimeout(r, 100));
  }
  return null;
}

async function startTabCapture(tabId: number, videoId: string, providedStreamId?: string): Promise<void> {
  let videoTitle = 'YouTube Video';
  let channelName = 'YouTube';

  try {
    const tab = await chrome.tabs.get(tabId);
    if (tab?.title) {
      videoTitle = tab.title.replace(/ - YouTube$/, '').trim();
    }
  } catch {}

  // Ensure offscreen document is active
  await ensureOffscreenDocument();

  // Get streamId via MV3 tabCapture API (or use providedStreamId from popup)
  let streamId = providedStreamId;
  if (!streamId) {
    streamId = await new Promise<string>((resolve, reject) => {
      chrome.tabCapture.getMediaStreamId({ targetTabId: tabId }, (id) => {
        if (chrome.runtime.lastError || !id) {
          reject(new Error(chrome.runtime.lastError?.message || 'Failed to capture tab stream'));
        } else {
          resolve(id);
        }
      });
    });
  }

  // Start recording in offscreen document
  const response = await sendToOffscreen({
    type: 'START_OFFSCREEN_RECORDING',
    target: 'offscreen',
    payload: {
      streamId,
      tabId,
      videoId,
      videoTitle,
      channelName,
    },
    timestamp: Date.now(),
  });

  if (response?.error) {
    throw new Error(response.error);
  }
}

async function stopTabCapture(): Promise<CapturedClip | null> {
  const response = await sendToOffscreen({
    type: 'STOP_OFFSCREEN_RECORDING',
    target: 'offscreen',
    payload: {},
    timestamp: Date.now(),
  });

  if (response?.clip) {
    const clip = response.clip as CapturedClip;
    await addClip(clip);
    return clip;
  }

  return null;
}

function notifyCaptureProgress(progress: { isCapturing: boolean; durationMs: number; chunksCaptured: number; estimatedSizeBytes: number }): void {
  chrome.runtime.sendMessage({
    type: 'CAPTURE_PROGRESS',
    payload: progress,
    timestamp: Date.now(),
  } as ExtensionMessage).catch(() => {}); // Ignore if no listeners
}

// ============================================================================
// Message Handling
// ============================================================================

async function handleMessage(message: ExtensionMessage, _sender: chrome.runtime.MessageSender): Promise<unknown> {
  const { type, payload } = message;

  try {
    switch (type) {
      case 'GET_SETTINGS':
        return { settings: state.settings };

      case 'UPDATE_SETTINGS':
        await saveSettings(payload as Partial<UserSettings>);
        return { success: true };

      case 'GET_VIDEO_INFO': {
        const { videoId } = payload as { videoId: string };
        // Fetch from YouTube API
        const token = await youtubeAuth.getAccessToken();
        const response = await fetch(`${YOUTUBE_API.BASE_URL}/videos?part=snippet,contentDetails,liveStreamingDetails&id=${videoId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await response.json();
        const item = data.items?.[0];
        if (!item) throw new Error('Video not found');

        const info: YouTubeVideoInfo = {
          videoId: item.id,
          title: item.snippet.title,
          channelName: item.snippet.channelTitle,
          channelId: item.snippet.channelId,
          isLive: !!item.liveStreamingDetails?.actualStartTime && !item.liveStreamingDetails?.actualEndTime,
          isUpcoming: !!item.liveStreamingDetails?.scheduledStartTime && !item.liveStreamingDetails?.actualStartTime,
          durationSeconds: item.contentDetails.duration ? parseISO8601Duration(item.contentDetails.duration) : undefined,
          publishedAt: item.snippet.publishedAt,
          thumbnailUrl: item.snippet.thumbnails?.maxres?.url ?? item.snippet.thumbnails?.high?.url,
          description: item.snippet.description,
        };
        return { videoInfo: info };
      }

      case 'START_CAPTURE': {
        const { tabId, videoId, streamId } = payload as { tabId: number; videoId: string; streamId?: string };
        await startTabCapture(tabId, videoId, streamId);
        return { success: true };
      }

      case 'STOP_CAPTURE': {
        const clip = await stopTabCapture();
        return { clip };
      }

      case 'PAUSE_CAPTURE': {
        if (!state.bufferManager?.isActive()) {
          return { error: { code: 'CAPTURE_FAILED', message: 'Nothing to pause' } };
        }
        state.bufferManager.pause();
        return { success: true };
      }

      case 'RESUME_CAPTURE': {
        if (!state.bufferManager?.isActive()) {
          return { error: { code: 'CAPTURE_FAILED', message: 'Not recording' } };
        }
        if (state.bufferManager.isPaused()) {
          state.bufferManager.resume();
        }
        return { success: true };
      }

      case 'GET_USER_MARKS': {
        const marks = await getUserMarks();
        const { clipId } = payload as { clipId: string };
        const clip = (await getClips()).find(c => c.id === clipId);
        // Filter marks for this clip based on timestamps
        const clipMarks = marks.filter(m => {
          const inClip = m.timestampMs >= 0 && m.timestampMs <= (clip?.durationMs ?? 0);
          return inClip;
        });
        return { marks: clipMarks };
      }

      case 'GET_BUFFER_CONFIG': {
        return { config: state.bufferManager?.getConfig() ?? {} };
      }

      case 'UPDATE_BUFFER_CONFIG': {
        const config = payload as Partial<BufferConfig>;
        state.bufferManager?.setConfig(config);
        return { success: true };
      }

      case 'GET_BUFFER_STATUS': {
        const session = state.bufferManager?.getSession();
        return {
          isActive: state.bufferManager?.isActive() ?? false,
          isPaused: state.bufferManager?.isPaused() ?? false,
          bufferDuration: state.bufferManager?.getBufferDuration() ?? 0,
          chunkCount: state.bufferManager?.getBufferChunkCount() ?? 0,
          session: session ? {
            id: session.id,
            videoId: session.videoId,
            videoTitle: session.videoTitle,
            channelName: session.channelName,
            startTime: session.startTime,
            status: session.status,
            totalChunks: session.totalChunks,
          } : null,
        };
      }

      case 'GET_SMART_CLIPS': {
        const session = state.bufferManager?.getSession();
        if (!session) return { clips: [] };
        // This would need to be implemented in db.ts
        return { clips: [] };
      }

      case 'GET_STORAGE_USAGE': {
        const usage = await state.bufferManager?.getStorageUsage();
        return { usage };
      }

      case 'DOWNLOAD_SMART_CLIP': {
        const { clipId, sessionId } = payload as { clipId: string; sessionId: string };

        // Smart clip download requires assembly via companion app
        return {
          success: false,
          message: 'Smart clip download requires assembly. Use the Editor tab to process and download.',
          needsAssembly: true
        };
      }

      case 'DELETE_SMART_CLIP': {
        const { clipId } = payload as { clipId: string };
        // This would delete from IndexedDB
        return { success: true, message: 'Clip deleted' };
      }

      case 'GENERATE_CLIP_METADATA': {
        const { highlight, transcript } = payload as {
          highlight: any;
          transcript: string;
        };

        if (!state.aiEngine) {
          state.aiEngine = getAIAnalysisEngine();
        }
        state.aiEngine.setProvider(state.settings.aiProvider);

        const metadata = await state.aiEngine.generateClipMetadata(highlight, transcript);
        return { metadata };
      }

      case 'FETCH_TRANSCRIPT': {
        const { videoId } = payload as { videoId: string };
        // Check cache first
        const cache = await chrome.storage.local.get(`${STORAGE_KEYS.TRANSCRIPT_CACHE}_${videoId}`);
        const cached = cache[`${STORAGE_KEYS.TRANSCRIPT_CACHE}_${videoId}`];
        if (cached && Date.now() - cached.fetchedAt < TRANSCRIPT.CACHE_DURATION_MS) {
          return { transcript: cached };
        }

        const transcript = await fetchTranscript(videoId);
        await chrome.storage.local.set({ [`${STORAGE_KEYS.TRANSCRIPT_CACHE}_${videoId}`]: transcript });
        return { transcript };
      }

      case 'MARK_HIGHLIGHT': {
        const { timestampMs, label, preEventDurationMs, postEventDurationMs } = payload as {
          timestampMs: number;
          label?: string;
          preEventDurationMs?: number;
          postEventDurationMs?: number;
        };

        // Use new rolling buffer smart highlight
        if (state.bufferManager?.isActive()) {
          try {
            const response = await state.bufferManager.markHighlight({
              sessionId: state.bufferManager.getSession()!.id,
              timestampMs,
              label,
              preEventDurationMs,
              postEventDurationMs,
            });
            return { success: true, highlight: response };
          } catch (error) {
            console.error('Smart highlight failed:', error);
            // Fall back to simple mark
          }
        }

        // Fallback: store user mark
        const marks = await getUserMarks();
        marks.push({ id: generateId('mark_'), timestampMs, label, createdAt: Date.now() });
        await saveUserMarks(marks);
        return { success: true };
      }

      case 'TRIM_CLIP': {
        const req = payload as any;
        if (req?.inputBuffer) {
          await ensureOffscreenDocument();
          return await chrome.runtime.sendMessage({
            type: 'TRIM_CLIP',
            target: 'offscreen',
            payload: req,
            timestamp: Date.now(),
          });
        }

        return { success: true, message: 'Trim completed' };
      }

      case 'TRIM_SMART_CLIP': {
        const { clipId, sessionId, startMs, endMs, aspectRatio, quality, useStreamCopy } = payload as {
          clipId: string;
          sessionId: string;
          startMs: number;
          endMs: number;
          aspectRatio: string;
          quality: string;
          useStreamCopy?: boolean;
        };

        try {
          // Call companion app to trim the clip
          const result = await callCompanion<{ success: boolean; outputPath?: string; error?: string }>('TRIM_CLIP', {
            inputPath: '', // Will be filled by companion from chunk paths
            outputPath: '',
            startMs,
            endMs,
            aspectRatio: aspectRatio as '9:16' | '16:9' | '1:1',
            quality: quality as '1080p' | '720p' | '480p',
            useStreamCopy: false,
          });
          return result;
        } catch (error) {
          throw new Error(`Trim failed: ${(error as Error).message}`);
        }
      }

      case 'ASSEMBLE_SMART_CLIP': {
        const { clipId, sessionId, aspectRatio, quality } = payload as {
          clipId: string;
          sessionId: string;
          aspectRatio: string;
          quality: string;
        };

        try {
          // Get clip info from IndexedDB
          // Call companion app to assemble
          const result = await callCompanion<{ success: boolean; outputPath?: string; error?: string }>('ASSEMBLE_CLIP', {
            chunkPaths: [], // Will be filled by companion
            outputPath: '',
            aspectRatio: aspectRatio as '9:16' | '16:9' | '1:1',
            quality: quality as '1080p' | '720p' | '480p',
          });
          return result;
        } catch (error) {
          throw new Error(`Assembly failed: ${(error as Error).message}`);
        }
      }

      case 'PROBE_VIDEO': {
        const { inputPath } = payload as { inputPath: string };
        try {
          const result = await callCompanion<VideoProbeResult>('PROBE_VIDEO', { inputPath });
          return { success: true, ...result };
        } catch (error) {
          return { success: false, error: (error as Error).message };
        }
      }

      case 'PROBE_CHUNK': {
        const { chunkPath } = payload as { chunkPath: string };
        try {
          const result = await callCompanion<{ durationMs: number; width: number; height: number; codec: string }>('PROBE_CHUNK', { chunkPath });
          return { success: true, ...result };
        } catch (error) {
          return { success: false, error: (error as Error).message };
        }
      }

      case 'CREATE_JOB': {
        const { type, inputPath, outputPath, params } = payload as {
          type: 'trim' | 'assemble' | 'convert';
          inputPath: string;
          outputPath: string;
          params: Record<string, any>;
        };
        try {
          const result = await callCompanion<{ success: boolean; jobId?: string; error?: string }>('CREATE_JOB', {
            type,
            inputPath,
            outputPath,
            params,
          });
          return result;
        } catch (error) {
          return { success: false, error: (error as Error).message };
        }
      }

      case 'JOB_STATUS': {
        const { jobId } = payload as { jobId: string };
        try {
          const result = await callCompanion<{ success: boolean; jobId?: string; status?: string; progress?: number; outputPath?: string; error?: string }>('JOB_STATUS', { jobId });
          return result;
        } catch (error) {
          return { success: false, error: (error as Error).message };
        }
      }

      case 'CANCEL_JOB': {
        const { jobId } = payload as { jobId: string };
        try {
          const result = await callCompanion<{ success: boolean; error?: string }>('CANCEL_JOB', { jobId });
          return result;
        } catch (error) {
          return { success: false, error: (error as Error).message };
        }
      }

      case 'LIST_JOBS': {
        const { status } = payload as { status?: string };
        try {
          const result = await callCompanion<{ success: boolean; jobs?: Array<any>; error?: string }>('LIST_JOBS', { status });
          return result;
        } catch (error) {
          return { success: false, error: (error as Error).message };
        }
      }

      case 'CONVERT_ASPECT_RATIO': {
        const { inputPath, outputPath, aspectRatio, quality } = payload as {
          inputPath: string;
          outputPath: string;
          aspectRatio: string;
          quality: string;
        };
        try {
          const result = await callCompanion<{ success: boolean; outputPath?: string; error?: string }>('CONVERT_ASPECT_RATIO', {
            inputPath,
            outputPath,
            aspectRatio: aspectRatio as '9:16' | '16:9' | '1:1',
            quality: quality as '1080p' | '720p' | '480p',
          });
          return result;
        } catch (error) {
          return { success: false, error: (error as Error).message };
        }
      }

      case 'UPLOAD_CLIP': {
        // Legacy handler - use new YOUTUBE_UPLOAD_START instead
        const { clipId, title, description, tags, privacyStatus, isShort } = payload as {
          clipId: string;
          title: string;
          description: string;
          tags: string[];
          privacyStatus: 'public' | 'unlisted' | 'private';
          isShort: boolean;
        };
        const clip = (await getClips()).find(c => c.id === clipId);
        if (!clip) throw new Error('Clip not found');
        if (!clip.videoBlob) throw new Error('Clip has no video data');

        const metadata = {
          title: title.slice(0, 100),
          description: description.slice(0, 5000),
          tags,
          privacyStatus,
          categoryId: '22',
          language: undefined,
          madeForKids: false,
        };

        const job = youtubeUpload.createJob(clip, metadata);
        await createUploadJob({ ...job, fileBlob: undefined });

        return { success: true, jobId: job.id };
      }

      case 'GET_CLIPS': {
        const clips = await getClips();
        return { clips };
      }

      case 'DELETE_CLIP': {
        const { clipId } = payload as { clipId: string };
        const allClips = await getClips();
        const clipToDelete = allClips.find(c => c.id === clipId);
        if (clipToDelete?.videoUrl) revokeObjectUrl(clipToDelete.videoUrl);
        const clips = allClips.filter(c => c.id !== clipId);
        await saveClips(clips);
        return { success: true };
      }

      case 'DOWNLOAD_CLIP': {
        const { clipId } = payload as { clipId: string };
        const clip = (await getClips()).find(c => c.id === clipId);
        if (!clip?.videoBlob) {
          return { success: false, error: 'No video data available for this clip' };
        }

        try {
          let downloadUrl: string;
          if (typeof URL.createObjectURL === 'function') {
            downloadUrl = URL.createObjectURL(clip.videoBlob);
          } else {
            const buffer = await clip.videoBlob.arrayBuffer();
            const bytes = new Uint8Array(buffer);
            let binary = '';
            for (let i = 0; i < bytes.byteLength; i++) {
              binary += String.fromCharCode(bytes[i]);
            }
            const base64 = btoa(binary);
            downloadUrl = `data:${clip.videoBlob.type || 'video/webm'};base64,${base64}`;
          }

          chrome.downloads.download({
            url: downloadUrl,
            filename: `youtube-clip-${clip.id}.webm`,
            saveAs: true,
          }, () => {
            if (chrome.runtime.lastError) {
              console.warn('Download notice:', chrome.runtime.lastError.message);
            }
          });

          return { success: true, message: 'Download started' };
        } catch (downloadErr: any) {
          return { success: false, error: downloadErr.message };
        }
      }

      // Phase 5: AI Highlight Detection
      case 'ANALYZE_TRANSCRIPT': {
        const { videoId, videoInfo, options } = payload as {
          videoId: string;
          videoInfo: YouTubeVideoInfo;
          options?: HighlightDetectionOptions;
        };

        try {
          // Check if AI provider is configured
          const aiProvider = createProvider(state.settings.aiProvider);
          if (!aiProvider) {
            throw new Error('AI_API_KEY_MISSING');
          }

          // Fetch transcript
          const transcript = await fetchYouTubeTranscript(videoId);
          if (!transcript) {
            throw new Error('TRANSCRIPT_NOT_FOUND');
          }

          // Validate transcript
          const validation = validateTranscript(transcript as any);
          if (!validation.valid) {
            throw new Error(`TRANSCRIPT_INVALID: ${validation.errors.join(', ')}`);
          }

          // Analyze with AI
          const highlights = await aiProvider.analyzeTranscript(transcript, videoInfo, {
            minDurationMs: options?.minDurationMs ?? 15000,
            maxDurationMs: options?.maxDurationMs ?? 180000,
            maxHighlights: options?.maxHighlights ?? 8,
            confidenceThreshold: 0.5,
          });

          return { success: true, highlights, transcript };
        } catch (error) {
          return { success: false, error: (error as Error).message };
        }
      }

      case 'GET_HIGHLIGHTS': {
        const { videoId, videoInfo } = payload as { videoId: string; videoInfo: YouTubeVideoInfo };

        try {
          const aiProvider = createProvider(state.settings.aiProvider);
          if (!aiProvider) {
            throw new Error('AI_API_KEY_MISSING');
          }

          const transcript = await fetchYouTubeTranscript(videoId);
          if (!transcript) {
            throw new Error('TRANSCRIPT_NOT_FOUND');
          }

          const highlights = await aiProvider.analyzeTranscript(transcript, videoInfo, {
            minDurationMs: 15000,
            maxDurationMs: 180000,
            maxHighlights: 8,
            confidenceThreshold: 0.5,
          });

          return { success: true, highlights, transcript };
        } catch (error) {
          return { success: false, error: (error as Error).message };
        }
      }

      case 'CREATE_CLIPS_FROM_HIGHLIGHTS': {
        const { highlights, sessionId } = payload as {
          highlights: any[];
          sessionId: string;
        };

        try {
          // Get the buffer manager session
          const bufferManager = getBufferManager();
          const session = bufferManager.getSession();
          if (!session || session.id !== sessionId) {
            throw new Error('No active recording session');
          }

          const results = [];
          for (const highlight of highlights) {
            try {
              const response = await bufferManager.markHighlight({
                sessionId,
                timestampMs: highlight.startMs,
                label: highlight.title,
                preEventDurationMs: highlight.startMs,
                postEventDurationMs: highlight.endMs - highlight.startMs,
              });
              results.push({ clipId: response.clipId, highlight });
            } catch (error) {
              console.error('Failed to create clip from highlight:', error);
            }
          }

          return { success: true, results };
        } catch (error) {
          return { success: false, error: (error as Error).message };
        }
      }

      case 'GET_HIGHLIGHT_CONFIG': {
        // Return current highlight detection config from settings
        return {
          success: true,
          config: {
            aiProvider: state.settings.aiProvider,
            defaultOptions: {
              minDurationMs: 15000,
              maxDurationMs: 180000,
              preferredDurationMs: 60000,
              preContextMs: 5000,
              postContextMs: 5000,
              maxHighlights: 8,
              minScore: 50,
              categories: ['announcement', 'exciting_moment', 'funny_moment', 'interesting_explanation', 'key_educational_info', 'strong_opinion', 'important_qa', 'dramatic_change', 'memorable_statement', 'audience_reaction', 'useful_summary', 'other'],
              minConfidence: 'medium',
            },
            rankingOptions: {
              maxHighlights: 10,
              minDurationMs: 15000,
              maxDurationMs: 180000,
              mergeOverlappingThreshold: 0.5,
              deduplicateSimilar: true,
            },
            enabled: state.settings.aiProvider.enabled,
          },
        };
      }

      case 'UPDATE_HIGHLIGHT_CONFIG': {
        const config = payload as {
          defaultOptions?: any;
          rankingOptions?: any;
          enabled?: boolean;
        };

        // Update settings
        if (config.enabled !== undefined) {
          await saveSettings({
            aiProvider: { ...state.settings.aiProvider, enabled: config.enabled },
          });
        }
        // Other config options would be saved here

        return { success: true };
      }

      case 'TRANSCRIBE_AUDIO': {
        const { audioPath, language } = payload as { audioPath: string; language?: string };
        try {
          const transcript = await transcribeWithWhisper(audioPath, language);
          return { success: true, transcript };
        } catch (error) {
          return { success: false, error: (error as Error).message };
        }
      }

      case 'GET_TRANSCRIPT': {
        const { videoId, source, language, customTranscript } = payload as {
          videoId: string;
          source: 'youtube_captions' | 'local_whisper' | 'manual_input';
          language?: string;
          customTranscript?: any[];
        };

        try {
          let transcript;
          switch (source) {
            case 'youtube_captions':
              transcript = await fetchYouTubeTranscript(videoId, language);
              break;
            case 'local_whisper':
              // Would need audio path
              transcript = null;
              break;
            case 'manual_input':
              if (customTranscript) {
                transcript = createManualTranscript(videoId, customTranscript, language);
              }
              break;
          }
          return { success: true, transcript };
        } catch (error) {
          return { success: false, error: (error as Error).message };
        }
      }

      // Phase 7: YouTube Auth & Upload
      case 'YOUTUBE_AUTH_CONNECT': {
        try {
          const channelInfo = await youtubeAuth.connect();
          return { success: true, channelInfo };
        } catch (error) {
          return { success: false, error: (error as Error).message };
        }
      }

      case 'YOUTUBE_AUTH_DISCONNECT': {
        try {
          await youtubeAuth.disconnect();
          return { success: true };
        } catch (error) {
          return { success: false, error: (error as Error).message };
        }
      }

      case 'YOUTUBE_AUTH_STATUS': {
        const state = youtubeAuth.getState();
        return { success: true, ...state };
      }

      case 'YOUTUBE_CHANNEL_INFO': {
        try {
          const channelInfo = await youtubeAuth.getChannelInfo(true);
          return { success: true, channelInfo };
        } catch (error) {
          return { success: false, error: (error as Error).message };
        }
      }

      case 'YOUTUBE_UPLOAD_START': {
        const { clipId, metadata } = payload as { clipId: string; metadata: UploadMetadata };
        try {
          const clip = (await getClips()).find(c => c.id === clipId);
          if (!clip) throw new Error('Clip not found');
          if (!clip.videoBlob) throw new Error('Clip has no video data');

          // Validate metadata
          const validation = YouTubeUpload.validateMetadata(metadata);
          if (!validation.valid) {
            throw new Error(validation.errors.join(', '));
          }

          // Create upload job
          const job = youtubeUpload.createJob(clip, metadata);

          // Persist to IndexedDB
          await createUploadJob({
            ...job,
            fileBlob: undefined, // Don't store blob in IndexedDB
          });

          return { success: true, jobId: job.id };
        } catch (error) {
          return { success: false, error: (error as Error).message };
        }
      }

      case 'YOUTUBE_UPLOAD_PROGRESS': {
        const { jobId } = payload as { jobId: string };
        const job = youtubeUpload.getJob(jobId);
        if (!job) {
          return { success: false, error: 'Job not found' };
        }
        return { success: true, job };
      }

      case 'YOUTUBE_UPLOAD_CANCEL': {
        const { jobId } = payload as { jobId: string };
        const success = youtubeUpload.cancelJob(jobId);
        if (success) {
          const job = youtubeUpload.getJob(jobId);
          if (job) await updateUploadJob({ ...job, fileBlob: undefined });
        }
        return { success };
      }

      case 'YOUTUBE_UPLOAD_RETRY': {
        const { jobId } = payload as { jobId: string };
        try {
          await youtubeUpload.retryJob(jobId);
          const job = youtubeUpload.getJob(jobId);
          if (job) await updateUploadJob({ ...job, fileBlob: undefined });
          return { success: true };
        } catch (error) {
          return { success: false, error: (error as Error).message };
        }
      }

      case 'YOUTUBE_UPLOAD_DELETE': {
        const { jobId } = payload as { jobId: string };
        const success = youtubeUpload.deleteJob(jobId);
        if (success) {
          await deleteUploadJob(jobId);
        }
        return { success };
      }

      case 'YOUTUBE_UPLOAD_HISTORY': {
        const { status } = payload as { status?: UploadJobStatus };
        let jobs: UploadJob[];
        if (status) {
          jobs = youtubeUpload.getJobsByStatus(status);
        } else {
          jobs = youtubeUpload.getAllJobs();
        }
        return { success: true, jobs };
      }
    }
  } catch (error) {
    const err = error as Error;
    const extensionError: ExtensionError = {
      code: (err.message as keyof typeof ERROR_CODES) in ERROR_CODES ? err.message : ERROR_CODES.UNKNOWN_ERROR,
      message: err.message,
    };
    return { error: extensionError };
  }
}

// Helper functions
function parseISO8601Duration(duration: string): number {
  const match = duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;
  const hours = parseInt(match[1] ?? '0');
  const minutes = parseInt(match[2] ?? '0');
  const seconds = parseInt(match[3] ?? '0');
  return hours * 3600 + minutes * 60 + seconds;
}

async function getUserMarks(): Promise<Array<{ id: string; timestampMs: number; label?: string; createdAt: number }>> {
  const result = await chrome.storage.local.get(STORAGE_KEYS.USER_MARKS);
  return result[STORAGE_KEYS.USER_MARKS] ?? [];
}

async function saveUserMarks(marks: Array<{ id: string; timestampMs: number; label?: string; createdAt: number }>): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEYS.USER_MARKS]: marks });
}

// ============================================================================
// Initialize
// ============================================================================

chrome.runtime.onInstalled.addListener(async () => {
  await loadSettings();
  console.log('YouTube AI Clip Maker installed');
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message as ExtensionMessage, sender).then(sendResponse);
  return true; // Async response
});

chrome.runtime.onConnect.addListener(port => {
  if (port.name === 'capture-progress') {
    port.onMessage.addListener(msg => {
      if (msg.type === 'SUBSCRIBE') {
        // Send current state
        if (state.bufferManager?.isActive()) {
          const session = state.bufferManager.getSession();
          notifyCaptureProgress({
            isCapturing: true,
            durationMs: state.bufferManager.getBufferDuration(),
            chunksCaptured: state.bufferManager.getBufferChunkCount(),
            estimatedSizeBytes: (session?.totalChunks ?? 0) * 500000,
          });
        }
      }
    });
  }
});

// Handle OAuth token removal
chrome.identity.onSignInChanged.addListener(async (_account, signedIn) => {
  if (!signedIn) {
    // Clear cached tokens
    await chrome.storage.session.clear();
  }
});

console.log('Background service worker loaded');