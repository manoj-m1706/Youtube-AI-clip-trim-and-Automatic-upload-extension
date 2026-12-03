// Minimal chrome.* shim so the built popup can render outside a real extension.
// For local UI/a11y preview only — never load real API keys here.
(function () {
  const state = {
    settings: {
      aiProvider: {
        provider: 'claude',
        apiKey: '',
        model: 'claude-3-5-sonnet-20241022',
        baseUrl: 'https://api.anthropic.com/v1',
        enabled: true,
      },
      defaultClipDurationMs: 60000,
      minClipDurationMs: 15000,
      maxClipDurationMs: 180000,
      defaultAspectRatio: '9:16',
      videoQuality: '720p',
      recordingBufferMs: 300000,
      autoMarkHighlights: false,
      highlightSensitivity: 0.7,
      youtubeUploadPrivacy: 'unlisted',
      uploadTags: ['Shorts', 'AIClips', 'Highlights'],
    },
    clips: [],
  };

  const storageLocal = {
    get: async (keys) => {
      const out = {};
      if (typeof keys === 'string') keys = [keys];
      if (Array.isArray(keys)) {
        for (const k of keys) {
          if (k === 'youtube_clip_maker_settings') out[k] = state.settings;
          if (k === 'youtube_clip_maker_clips') out[k] = state.clips;
        }
      }
      return out;
    },
    set: async (obj) => {
      for (const [k, v] of Object.entries(obj)) state[k] = v;
    },
    clear: async () => {},
  };

  const listeners = new Set();
  const runtime = {
    sendMessage: async () => ({}),
    onMessage: {
      addListener: (fn) => listeners.add(fn),
      removeListener: (fn) => listeners.delete(fn),
    },
    lastError: null,
  };

  const tabs = {
    query: async () => [{ id: 1, url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: 'Example Video - YouTube' }],
    sendMessage: async () => ({
      videoInfo: {
        videoId: 'dQw4w9WgXcQ',
        title: 'Example Video',
        channelName: 'Example Channel',
        channelId: '',
        isLive: false,
        isUpcoming: false,
        durationSeconds: 600,
        thumbnailUrl: '',
      },
    }),
  };

  window.chrome = window.chrome || {};
  window.chrome.storage = { local: storageLocal };
  window.chrome.runtime = runtime;
  window.chrome.tabs = tabs;
})();