/**
 * Application constants and configuration
 */

import type { UserSettings } from './types.js';

// Storage keys
export const STORAGE_KEYS = {
  SETTINGS: 'youtube_clip_maker_settings',
  CLIPS: 'youtube_clip_maker_clips',
  TRANSCRIPT_CACHE: 'youtube_clip_maker_transcripts',
  USER_MARKS: 'youtube_clip_maker_user_marks',
  OAUTH_TOKENS: 'youtube_clip_maker_oauth',
  CAPTURE_STATE: 'youtube_clip_maker_capture_state',
} as const;

// Default settings
export const DEFAULT_SETTINGS: UserSettings = {
  aiProvider: {
    provider: 'claude',
    apiKey: '',
    model: 'claude-3-5-sonnet-20241022',
    baseUrl: 'https://api.anthropic.com/v1',
    enabled: true,
  },
  defaultClipDurationMs: 60_000, // 60 seconds
  minClipDurationMs: 15_000, // 15 seconds
  maxClipDurationMs: 180_000, // 3 minutes
  defaultAspectRatio: '9:16',
  videoQuality: '720p',
  recordingBufferMs: 300_000, // 5 minutes rolling buffer
  autoMarkHighlights: false,
  highlightSensitivity: 0.7,
  youtubeUploadPrivacy: 'unlisted',
  uploadTags: ['Shorts', 'AIClips', 'Highlights'],
};

// YouTube API constants
export const YOUTUBE_API = {
  BASE_URL: 'https://www.googleapis.com/youtube/v3',
  UPLOAD_URL: 'https://www.googleapis.com/upload/youtube/v3/videos',
  SCOPES: [
    'https://www.googleapis.com/auth/youtube.upload',
    'https://www.googleapis.com/auth/youtube.readonly',
    'https://www.googleapis.com/auth/userinfo.profile',
  ],
  MAX_UPLOAD_RETRIES: 3,
  CHUNK_SIZE: 1024 * 1024 * 16, // 16MB chunks for resumable upload
} as const;

// Gemini API constants
export const GEMINI_API = {
  BASE_URL: 'https://generativelanguage.googleapis.com/v1beta',
  MODELS: {
    FLASH: 'gemini-1.5-flash',
    PRO: 'gemini-1.5-pro',
  },
  DEFAULT_MODEL: 'gemini-1.5-flash',
  MAX_TOKENS: 8192,
  TEMPERATURE: 0.3,
} as const;

// OpenAI API constants
export const OPENAI_API = {
  BASE_URL: 'https://api.openai.com/v1',
  MODELS: {
    GPT4O: 'gpt-4o',
    GPT4O_MINI: 'gpt-4o-mini',
  },
  DEFAULT_MODEL: 'gpt-4o-mini',
  MAX_TOKENS: 4096,
  TEMPERATURE: 0.3,
} as const;

// Claude API constants (supports Anthropic native and OpenAI-compatible free LLM APIs)
export const CLAUDE_API = {
  BASE_URL: 'https://api.anthropic.com/v1',
  MODELS: {
    SONNET_3_5: 'claude-3-5-sonnet-20241022',
    HAIKU_3_5: 'claude-3-5-haiku-20241022',
    OPUS_3: 'claude-3-opus-20240229',
  },
  DEFAULT_MODEL: 'claude-3-5-sonnet-20241022',
  MAX_TOKENS: 4096,
  TEMPERATURE: 0.3,
} as const;

// Transcript fetching
export const TRANSCRIPT = {
  CACHE_DURATION_MS: 24 * 60 * 60 * 1000, // 24 hours
  MAX_SEGMENTS_PER_REQUEST: 1000,
  TIMEDT_TEXT_URL: 'https://www.youtube.com/api/timedtext',
} as const;

// Capture constants
export const CAPTURE = {
  MIME_TYPE: 'video/webm;codecs=vp9,opus',
  CHUNK_INTERVAL_MS: 1000, // Request data every second
  MAX_BUFFER_CHUNKS: 300, // 5 minutes at 1s intervals
  MIN_CLIP_DURATION_MS: 5000, // 5 seconds minimum
} as const;

// Phase 3: Rolling Buffer Configuration
export const BUFFER_CONFIG = {
  DEFAULT_CHUNK_INTERVAL_MS: 2000, // 2 second chunks
  DEFAULT_PRE_EVENT_MS: 60000, // 60 seconds
  DEFAULT_POST_EVENT_MS: 30000, // 30 seconds
  DEFAULT_MAX_BUFFER_MS: 300000, // 5 minutes max buffer
  DEFAULT_MAX_STORAGE_MB: 500, // 500 MB max
  PRESET_DURATIONS_MS: [15000, 30000, 60000, 90000, 120000], // 15s, 30s, 60s, 90s, 120s
  MIN_CHUNK_INTERVAL_MS: 500,
  MAX_CHUNK_INTERVAL_MS: 10000,
  MIN_PRE_EVENT_MS: 5000,
  MAX_PRE_EVENT_MS: 300000,
  MIN_POST_EVENT_MS: 5000,
  MAX_POST_EVENT_MS: 300000,
} as const;

// IndexedDB Database Configuration
export const IDB_CONFIG = {
  DB_NAME: 'YoutubeClipMakerDB',
  DB_VERSION: 2,
  STORES: {
    SESSIONS: 'recording_sessions',
    CHUNKS: 'recording_chunks',
    CLIPS: 'smart_clips',
    CLIP_CHUNK_REFS: 'clip_chunk_refs',
    SETTINGS: 'buffer_settings',
    UPLOAD_JOBS: 'upload_jobs',
  },
  INDEXES: {
    SESSIONS_BY_VIDEO: 'by_video_id',
    SESSIONS_BY_STATUS: 'by_status',
    CHUNKS_BY_SESSION: 'by_session_id',
    CHUNKS_BY_SEQUENCE: 'by_sequence',
    CLIPS_BY_SESSION: 'by_session_id',
    CLIPS_BY_STATUS: 'by_status',
    REFS_BY_CLIP: 'by_clip_id',
    REFS_BY_CHUNK: 'by_chunk_id',
    UPLOAD_JOBS_BY_CLIP: 'by_clip_id',
    UPLOAD_JOBS_BY_STATUS: 'by_status',
    UPLOAD_JOBS_BY_CREATED: 'by_created_at',
  },
} as const;

// Storage Quota
export const STORAGE_QUOTA = {
  DEFAULT_MAX_MB: 500,
  MIN_MB: 50,
  MAX_MB: 5000,
  WARNING_THRESHOLD: 0.8, // 80%
  CRITICAL_THRESHOLD: 0.95, // 95%
} as const;

// Phase 3: Message types for new features
export const MESSAGE_TYPES = {
  GET_BUFFER_CONFIG: 'GET_BUFFER_CONFIG',
  BUFFER_CONFIG_RESPONSE: 'BUFFER_CONFIG_RESPONSE',
  UPDATE_BUFFER_CONFIG: 'UPDATE_BUFFER_CONFIG',
  GET_BUFFER_STATUS: 'GET_BUFFER_STATUS',
  BUFFER_STATUS_RESPONSE: 'BUFFER_STATUS_RESPONSE',
  GET_SMART_CLIPS: 'GET_SMART_CLIPS',
  SMART_CLIPS_RESPONSE: 'SMART_CLIPS_RESPONSE',
  GET_STORAGE_USAGE: 'GET_STORAGE_USAGE',
  STORAGE_USAGE_RESPONSE: 'STORAGE_USAGE_RESPONSE',
} as const;

// Phase 4 message types
export const PHASE4_MESSAGE_TYPES = {
  TRIM_SMART_CLIP: 'TRIM_SMART_CLIP',
  TRIM_SMART_CLIP_RESPONSE: 'TRIM_SMART_CLIP_RESPONSE',
  ASSEMBLE_SMART_CLIP: 'ASSEMBLE_SMART_CLIP',
  ASSEMBLE_SMART_CLIP_RESPONSE: 'ASSEMBLE_SMART_CLIP_RESPONSE',
  PROBE_VIDEO: 'PROBE_VIDEO',
  PROBE_VIDEO_RESPONSE: 'PROBE_VIDEO_RESPONSE',
  PROBE_CHUNK: 'PROBE_CHUNK',
  PROBE_CHUNK_RESPONSE: 'PROBE_CHUNK_RESPONSE',
  CREATE_JOB: 'CREATE_JOB',
  CREATE_JOB_RESPONSE: 'CREATE_JOB_RESPONSE',
  JOB_STATUS: 'JOB_STATUS',
  JOB_STATUS_RESPONSE: 'JOB_STATUS_RESPONSE',
  CANCEL_JOB: 'CANCEL_JOB',
  CANCEL_JOB_RESPONSE: 'CANCEL_JOB_RESPONSE',
  LIST_JOBS: 'LIST_JOBS',
  LIST_JOBS_RESPONSE: 'LIST_JOBS_RESPONSE',
  CONVERT_ASPECT_RATIO: 'CONVERT_ASPECT_RATIO',
  CONVERT_ASPECT_RATIO_RESPONSE: 'CONVERT_ASPECT_RATIO_RESPONSE',
} as const;

// Phase 5: AI Highlight Detection Message Types
export const PHASE5_MESSAGE_TYPES = {
  ANALYZE_TRANSCRIPT: 'ANALYZE_TRANSCRIPT',
  ANALYZE_TRANSCRIPT_RESPONSE: 'ANALYZE_TRANSCRIPT_RESPONSE',
  GET_HIGHLIGHTS: 'GET_HIGHLIGHTS',
  GET_HIGHLIGHTS_RESPONSE: 'GET_HIGHLIGHTS_RESPONSE',
  CREATE_CLIPS_FROM_HIGHLIGHTS: 'CREATE_CLIPS_FROM_HIGHLIGHTS',
  CREATE_CLIPS_FROM_HIGHLIGHTS_RESPONSE: 'CREATE_CLIPS_FROM_HIGHLIGHTS_RESPONSE',
  GET_HIGHLIGHT_CONFIG: 'GET_HIGHLIGHT_CONFIG',
  GET_HIGHLIGHT_CONFIG_RESPONSE: 'GET_HIGHLIGHT_CONFIG_RESPONSE',
  UPDATE_HIGHLIGHT_CONFIG: 'UPDATE_HIGHLIGHT_CONFIG',
  UPDATE_HIGHLIGHT_CONFIG_RESPONSE: 'UPDATE_HIGHLIGHT_CONFIG_RESPONSE',
  TRANSCRIBE_AUDIO: 'TRANSCRIBE_AUDIO',
  TRANSCRIBE_AUDIO_RESPONSE: 'TRANSCRIBE_AUDIO_RESPONSE',
  GET_TRANSCRIPT: 'GET_TRANSCRIPT',
  GET_TRANSCRIPT_RESPONSE: 'GET_TRANSCRIPT_RESPONSE',
} as const;

// Phase 6: Advanced Clip Editor Message Types
export const PHASE6_MESSAGE_TYPES = {
  EDIT_CLIP_ADVANCED: 'EDIT_CLIP_ADVANCED',
  EDIT_CLIP_ADVANCED_RESPONSE: 'EDIT_CLIP_ADVANCED_RESPONSE',
  PREVIEW_CLIP_ADVANCED: 'PREVIEW_CLIP_ADVANCED',
  PREVIEW_CLIP_ADVANCED_RESPONSE: 'PREVIEW_CLIP_ADVANCED_RESPONSE',
  SAVE_CLIP_EDIT_CONFIG: 'SAVE_CLIP_EDIT_CONFIG',
  SAVE_CLIP_EDIT_CONFIG_RESPONSE: 'SAVE_CLIP_EDIT_CONFIG_RESPONSE',
  GET_CLIP_EDIT_CONFIG: 'GET_CLIP_EDIT_CONFIG',
  GET_CLIP_EDIT_CONFIG_RESPONSE: 'GET_CLIP_EDIT_CONFIG_RESPONSE',
  RENDER_CLIP_ADVANCED: 'RENDER_CLIP_ADVANCED',
  RENDER_CLIP_ADVANCED_RESPONSE: 'RENDER_CLIP_ADVANCED_RESPONSE',
  PREVIEW_CLIP_REALTIME: 'PREVIEW_CLIP_REALTIME',
  PREVIEW_CLIP_REALTIME_RESPONSE: 'PREVIEW_CLIP_REALTIME_RESPONSE',
} as const;

// UI constants
export const UI = {
  POPUP_WIDTH: 420,
  POPUP_MAX_HEIGHT: 680,
  OFFSCREEN_WIDTH: 1920,
  OFFSCREEN_HEIGHT: 1080,
  DEBOUNCE_MS: 300,
  ANIMATION_DURATION_MS: 200,
} as const;

// Message ports
export const MESSAGE_PORTS = {
  POPUP: 'popup',
  CONTENT: 'content',
  BACKGROUND: 'background',
  OFFSCREEN: 'offscreen',
  COMPANION: 'companion',
} as const;

// Clip status transitions (valid next states)
export const CLIP_STATUS_TRANSITIONS: Record<string, string[]> = {
  capturing: ['captured', 'failed'],
  captured: ['processing', 'ready', 'failed'],
  processing: ['ready', 'failed'],
  ready: ['uploading', 'failed'],
  uploading: ['uploaded', 'failed'],
  uploaded: [],
  failed: ['processing', 'ready'], // Can retry
};

// Highlight type display names
export const HIGHLIGHT_TYPE_LABELS: Record<string, string> = {
  excitement: 'Excitement',
  important_discussion: 'Important Discussion',
  funny: 'Funny Moment',
  interesting_statement: 'Interesting Statement',
  emotional_reaction: 'Emotional Reaction',
  announcement: 'Announcement',
  high_energy: 'High Energy',
  unexpected_event: 'Unexpected Event',
  educational: 'Educational',
  other: 'Other',
};

// Phase 5: Highlight category display names
export const HIGHLIGHT_CATEGORY_LABELS: Record<string, string> = {
  announcement: 'Announcement',
  exciting_moment: 'Exciting Moment',
  funny_moment: 'Funny Moment',
  interesting_explanation: 'Interesting Explanation',
  key_educational_info: 'Key Educational Info',
  strong_opinion: 'Strong Opinion',
  important_qa: 'Important Q&A',
  dramatic_change: 'Dramatic Change',
  memorable_statement: 'Memorable Statement',
  audience_reaction: 'Audience Reaction',
  useful_summary: 'Useful Summary',
  other: 'Other',
};

// Confidence level labels
export const CONFIDENCE_LEVEL_LABELS: Record<string, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

// Transcript source labels
export const TRANSCRIPT_SOURCE_LABELS: Record<string, string> = {
  youtube_captions: 'YouTube Captions',
  local_whisper: 'Local Whisper',
  manual_input: 'Manual Input',
  ai_generated: 'AI Generated',
};

// AI Provider labels
export const AI_PROVIDER_LABELS: Record<string, string> = {
  claude: 'Claude (Anthropic API / Free LLM Proxy)',
  gemini: 'Google Gemini',
  openai: 'OpenAI',
  custom: 'Custom Provider',
};

// Aspect ratio display names and dimensions
export const ASPECT_RATIOS = {
  '9:16': { label: 'Vertical (9:16)', width: 1080, height: 1920, isShort: true },
  '16:9': { label: 'Landscape (16:9)', width: 1920, height: 1080, isShort: false },
  '1:1': { label: 'Square (1:1)', width: 1080, height: 1080, isShort: false },
} as const;

// Video quality bitrates (kbps)
export const VIDEO_QUALITY_BITRATES = {
  '1080p': 8000,
  '720p': 5000,
  '480p': 2500,
} as const;

// Error codes
export const ERROR_CODES = {
  // Capture errors
  CAPTURE_PERMISSION_DENIED: 'CAPTURE_PERMISSION_DENIED',
  CAPTURE_TAB_NOT_FOUND: 'CAPTURE_TAB_NOT_FOUND',
  CAPTURE_FAILED: 'CAPTURE_FAILED',
  CAPTURE_NOT_LIVE: 'CAPTURE_NOT_LIVE',
  CAPTURE_BUFFER_FULL: 'CAPTURE_BUFFER_FULL',

  // Transcript errors
  TRANSCRIPT_NOT_FOUND: 'TRANSCRIPT_NOT_FOUND',
  TRANSCRIPT_FETCH_FAILED: 'TRANSCRIPT_FETCH_FAILED',
  TRANSCRIPT_PARSE_FAILED: 'TRANSCRIPT_PARSE_FAILED',

  // AI errors
  AI_API_KEY_MISSING: 'AI_API_KEY_MISSING',
  AI_API_ERROR: 'AI_API_ERROR',
  AI_RATE_LIMITED: 'AI_RATE_LIMITED',
  AI_INVALID_RESPONSE: 'AI_INVALID_RESPONSE',

  // Processing errors
  PROCESSING_FAILED: 'PROCESSING_FAILED',
  PROCESSING_TIMEOUT: 'PROCESSING_TIMEOUT',
  FFMPEG_NOT_FOUND: 'FFMPEG_NOT_FOUND',
  COMPANION_NOT_CONNECTED: 'COMPANION_NOT_CONNECTED',

  // Upload errors
  UPLOAD_AUTH_FAILED: 'UPLOAD_AUTH_FAILED',
  UPLOAD_QUOTA_EXCEEDED: 'UPLOAD_QUOTA_EXCEEDED',
  UPLOAD_FAILED: 'UPLOAD_FAILED',
  UPLOAD_INVALID_CLIP: 'UPLOAD_INVALID_CLIP',

  // Settings errors
  SETTINGS_INVALID: 'SETTINGS_INVALID',
  SETTINGS_SAVE_FAILED: 'SETTINGS_SAVE_FAILED',

  // Generic
  UNKNOWN_ERROR: 'UNKNOWN_ERROR',
  NETWORK_ERROR: 'NETWORK_ERROR',
  PERMISSION_DENIED: 'PERMISSION_DENIED',
} as const;

// Phase 6: Advanced Clip Editor Constants
export const EDITOR_DEFAULTS = {
  // Aspect ratio modes
  ASPECT_MODES: {
    'fit': 'Fit (Letterbox)',
    'crop': 'Crop (Fill)',
  },
  // Font options for text overlays
  FONT_FAMILIES: [
    'Arial', 'Helvetica', 'Roboto', 'Open Sans', 'Montserrat',
    'Source Sans Pro', 'Lato', 'Nunito', 'Poppins', 'Inter',
    'Georgia', 'Times New Roman', 'Courier New', 'Monospace'
  ],
  // Subtitle formats
  SUBTITLE_FORMATS: ['srt', 'vtt', 'ass'] as const,
  // Default subtitle style
  DEFAULT_SUBTITLE_STYLE: {
    fontSize: 24,
    fontFamily: 'Arial',
    color: '#FFFFFF',
    backgroundColor: '#000000',
    backgroundOpacity: 0.7,
    outlineColor: '#000000',
    outlineWidth: 2,
    alignment: 'center',
    verticalPosition: 'bottom',
    verticalOffset: 5,
    opacity: 1,
  },
  // Default text overlay
  DEFAULT_TEXT_OVERLAY: {
    fontSize: 32,
    fontFamily: 'Arial',
    color: '#FFFFFF',
    backgroundColor: '#000000',
    backgroundOpacity: 0.5,
    outlineColor: '#000000',
    outlineWidth: 2,
    shadowColor: '#000000',
    shadowBlur: 4,
    shadowOffsetX: 2,
    shadowOffsetY: 2,
    x: 50,
    y: 90,
    startMs: 0,
    endMs: 0,
    alignment: 'center',
    rotation: 0,
    opacity: 1,
  },
  // Default crop settings
  DEFAULT_CROP: {
    enabled: false,
    x: 0,
    y: 0,
    width: 100,
    height: 100,
    unit: 'percent',
  },
  // Default audio settings
  DEFAULT_AUDIO: {
    volume: 1,
    mute: false,
    fadeInMs: 0,
    fadeOutMs: 0,
    normalizeAudio: false,
  },
  // Crop unit options
  CROP_UNITS: ['percent', 'pixels'] as const,
  // Default subtitle format
  DEFAULT_SUBTITLE_FORMAT: 'srt',
} as const;

export const ASPECT_MODES_LABELS = {
  fit: 'Fit (Letterbox)',
  crop: 'Crop (Fill)',
} as const;

export const FONT_FAMILIES = [
  'Arial', 'Helvetica', 'Roboto', 'Open Sans', 'Montserrat',
  'Source Sans Pro', 'Lato', 'Nunito', 'Poppins', 'Inter',
  'Georgia', 'Times New Roman', 'Courier New', 'Monospace'
] as const;

// Regex patterns
export const PATTERNS = {
  YOUTUBE_VIDEO_ID: /(?:youtube\.com\/(?:watch\?v=|embed\/|v\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/,
  YOUTUBE_CHANNEL_ID: /(?:youtube\.com\/(?:channel\/|c\/|user\/|@))([a-zA-Z0-9_-]+)/,
  YOUTUBE_LIVE: /youtube\.com\/live\/([a-zA-Z0-9_-]+)/,
  TIMESTAMP: /(\d{1,2}):(\d{2})(?::(\d{2}))?/,
} as const;