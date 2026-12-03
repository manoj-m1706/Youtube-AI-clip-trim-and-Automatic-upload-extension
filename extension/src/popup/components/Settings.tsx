/**
 * Settings Component - Extension configuration
 */

import { useState, useEffect, useCallback } from 'react';
import type { UserSettings, AIProviderConfig } from '@shared/types.js';
import { DEFAULT_SETTINGS, STORAGE_KEYS } from '@shared/constants.js';

interface SettingsProps {
  settings: UserSettings;
  onChange: (settings: UserSettings) => void;
}

export function Settings({ settings, onChange }: SettingsProps) {
  const currentAiProvider: AIProviderConfig = settings?.aiProvider || DEFAULT_SETTINGS.aiProvider;
  const [aiProvider, setAiProvider] = useState<AIProviderConfig>(currentAiProvider);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [isSaved, setIsSaved] = useState(false);

  // Sync with parent settings
  useEffect(() => {
    if (settings?.aiProvider) {
      setAiProvider(settings.aiProvider);
    }
  }, [settings?.aiProvider]);

  const updateSetting = useCallback(<K extends keyof UserSettings>(key: K, value: UserSettings[K]) => {
    const updated: UserSettings = {
      ...DEFAULT_SETTINGS,
      ...settings,
      [key]: value,
    };
    onChange(updated);
    chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: updated }).catch(() => {});
    chrome.runtime.sendMessage({
      type: 'UPDATE_SETTINGS',
      payload: updated,
      timestamp: Date.now(),
    }).catch(() => {});
  }, [settings, onChange]);

  const handleAiProviderChange = useCallback((provider: Partial<AIProviderConfig>) => {
    const newProvider = { ...aiProvider, ...provider };
    setAiProvider(newProvider);
    updateSetting('aiProvider', newProvider);
  }, [aiProvider, updateSetting]);

  const handleManualSave = useCallback(() => {
    const updated: UserSettings = {
      ...DEFAULT_SETTINGS,
      ...settings,
      aiProvider,
    };
    onChange(updated);
    chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: updated }).catch(() => {});
    chrome.runtime.sendMessage({
      type: 'UPDATE_SETTINGS',
      payload: updated,
      timestamp: Date.now(),
    }).catch(() => {});
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 2500);
  }, [settings, aiProvider, onChange]);

  const handleTestConnection = useCallback(async () => {
    if (!aiProvider.apiKey) {
      setTestResult({ success: false, message: 'Please enter an API key first' });
      return;
    }

    setIsTesting(true);
    setTestResult(null);

    try {
      let response: Response;
      if (aiProvider.provider === 'claude') {
        const baseUrl = (aiProvider.baseUrl || 'https://api.anthropic.com/v1').replace(/\/+$/, '');
        const isExplicitOpenAI =
          baseUrl.includes('chat/completions') ||
          baseUrl.includes('openrouter.ai') ||
          baseUrl.includes('openai');

        if (isExplicitOpenAI) {
          const url = baseUrl.endsWith('/chat/completions') ? baseUrl : `${baseUrl}/chat/completions`;
          response = await fetch(url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${aiProvider.apiKey}`,
            },
            body: JSON.stringify({
              model: aiProvider.model || 'claude-3-5-sonnet-20241022',
              messages: [{ role: 'user', content: 'Say OK' }],
              max_tokens: 10,
            }),
          });
        } else {
          let url = baseUrl;
          if (!url.endsWith('/messages')) {
            url = url.endsWith('/v1') ? `${url}/messages` : `${url}/v1/messages`;
          }
          response = await fetch(url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-api-key': aiProvider.apiKey,
              'anthropic-version': '2023-06-01',
              'anthropic-dangerous-direct-browser-access': 'true',
            },
            body: JSON.stringify({
              model: aiProvider.model || 'claude-3-5-sonnet-20241022',
              max_tokens: 10,
              messages: [{ role: 'user', content: 'Say OK' }],
            }),
          });
        }
      } else if (aiProvider.provider === 'gemini') {
        response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${aiProvider.model || 'gemini-1.5-flash'}:generateContent?key=${aiProvider.apiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: 'Test' }] }],
              generationConfig: { maxOutputTokens: 10 },
            }),
          }
        );
      } else if (aiProvider.provider === 'openai' || aiProvider.provider === 'custom') {
        const baseUrl = (aiProvider.baseUrl || (aiProvider.provider === 'openai' ? 'https://api.openai.com/v1' : 'http://localhost:11434/v1')).replace(/\/+$/, '');
        const url = baseUrl.endsWith('/chat/completions') ? baseUrl : `${baseUrl}/chat/completions`;
        response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${aiProvider.apiKey}`,
          },
          body: JSON.stringify({
            model: aiProvider.model || 'gpt-4o-mini',
            messages: [{ role: 'user', content: 'Test' }],
            max_tokens: 10,
          }),
        });
      } else {
        throw new Error('Unknown provider');
      }

      if (response.ok) {
        setTestResult({ success: true, message: 'Connection successful!' });
      } else if (response.status === 401 || response.status === 403) {
        setTestResult({ success: false, message: 'Invalid API key' });
      } else if (response.status === 429) {
        setTestResult({ success: false, message: 'Rate limited - try again later' });
      } else {
        const error = await response.json().catch(() => ({}));
        setTestResult({ success: false, message: `Error: ${response.status} ${JSON.stringify(error)}` });
      }
    } catch (error) {
      setTestResult({ success: false, message: error instanceof Error ? error.message : 'Connection failed' });
    } finally {
      setIsTesting(false);
    }
  }, [aiProvider]);

  const [authStatus, setAuthStatus] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
  const [channelInfo, setChannelInfo] = useState<{ name: string; thumbnail: string } | null>(null);

  useEffect(() => {
    // Subscribe to auth status updates
    const unsubscribe = subscribeToAuthStatus();
    return unsubscribe;
  }, []);

  const subscribeToAuthStatus = () => {
    const handleMessage = (message: any) => {
      if (message.type === 'YOUTUBE_AUTH_STATUS_RESPONSE' || message.type === 'AUTH_STATUS_UPDATE') {
        if (message.isConnected) {
          setAuthStatus('connected');
          setChannelInfo({
            name: message.channelInfo?.title ?? 'Unknown',
            thumbnail: message.channelInfo?.thumbnailUrl ?? '',
          });
        } else {
          setAuthStatus('disconnected');
          setChannelInfo(null);
        }
      }
    };
    chrome.runtime.onMessage.addListener(handleMessage);
    return () => chrome.runtime.onMessage.removeListener(handleMessage);
  };

  const handleAuthenticate = async () => {
    setAuthStatus('connecting');
    try {
      const response = await chrome.runtime.sendMessage({
        type: 'YOUTUBE_AUTH_CONNECT',
        payload: {},
        timestamp: Date.now(),
      });
      if (response?.success) {
        setAuthStatus('connected');
        setChannelInfo({
          name: response.channelInfo?.title ?? 'YouTube Account',
          thumbnail: response.channelInfo?.thumbnailUrl ?? '',
        });
      } else {
        setAuthStatus('disconnected');
        alert('Authentication failed: ' + (response?.error?.message ?? 'Unknown error'));
      }
    } catch (error) {
      setAuthStatus('disconnected');
      alert('Authentication failed: ' + (error as Error).message);
    }
  };

  const handleSignOut = async () => {
    setAuthStatus('connecting');
    try {
      const response = await chrome.runtime.sendMessage({
        type: 'YOUTUBE_AUTH_DISCONNECT',
        payload: {},
        timestamp: Date.now(),
      });
      if (response?.success) {
        setAuthStatus('disconnected');
        setChannelInfo(null);
      } else {
        alert('Sign out failed: ' + (response?.error?.message ?? 'Unknown error'));
      }
    } catch (error) {
      alert('Sign out failed: ' + (error as Error).message);
    }
  };

  return (
    <div className="space-y-6 max-h-[500px] overflow-y-auto">
      {/* Header with Save Button */}
      <div className="flex items-center justify-between pb-3 border-b border-dark-700">
        <div>
          <h3 className="font-semibold text-dark-100">Extension Settings</h3>
          <p className="text-xs text-dark-400">Configure AI keys and clip defaults</p>
        </div>
        <button
          onClick={handleManualSave}
          className={`btn text-xs px-3 py-1.5 flex items-center gap-1.5 ${isSaved ? 'bg-green-600 text-white hover:bg-green-700' : 'btn-primary'}`}
        >
          {isSaved ? '✅ Saved!' : '💾 Save Settings'}
        </button>
      </div>

      {isSaved && (
        <div className="px-3 py-2 bg-green-900/30 border border-green-600/50 rounded text-green-300 text-xs flex items-center justify-between">
          <span>Settings saved and synchronized with background worker.</span>
          <button onClick={() => setIsSaved(false)} className="text-green-400 hover:text-green-200">✕</button>
        </div>
      )}

      {/* AI Provider Settings */}
      <section className="settings-section">
        <h4 className="font-medium text-dark-100 mb-3 flex items-center gap-2">
          <span className="text-xl">🤖</span>
          AI Provider
        </h4>

        <div className="card space-y-4">
          <div>
            <label className="settings-label">Provider</label>
            <div className="dropdown">
              <select
                value={aiProvider.provider}
                onChange={e => {
                  const prov = e.target.value as AIProviderConfig['provider'];
                  const defaults: Record<string, { model: string; baseUrl: string }> = {
                    claude: { model: 'claude-3-5-sonnet-20241022', baseUrl: 'https://api.anthropic.com/v1' },
                    gemini: { model: 'gemini-1.5-flash', baseUrl: '' },
                    openai: { model: 'gpt-4o-mini', baseUrl: 'https://api.openai.com/v1' },
                    custom: { model: 'gpt-4o-mini', baseUrl: 'https://api.openai.com/v1' },
                  };
                  handleAiProviderChange({
                    provider: prov,
                    model: defaults[prov]?.model || aiProvider.model,
                    baseUrl: defaults[prov]?.baseUrl ?? aiProvider.baseUrl,
                  });
                }}
                className="dropdown-trigger appearance-none pr-8"
              >
                <option value="claude">Claude (Anthropic API / Free LLM Proxy)</option>
                <option value="gemini">Google Gemini</option>
                <option value="openai">OpenAI</option>
                <option value="custom">Custom (OpenAI-compatible)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="settings-label">Model</label>
            <input
              type="text"
              value={aiProvider.model}
              onChange={e => handleAiProviderChange({ model: e.target.value })}
              className="input"
              placeholder={
                aiProvider.provider === 'claude'
                  ? 'claude-3-5-sonnet-20241022'
                  : aiProvider.provider === 'gemini'
                  ? 'gemini-1.5-flash'
                  : 'gpt-4o-mini'
              }
            />
            {aiProvider.provider === 'claude' && (
              <p className="text-xs text-dark-400 mt-1">
                E.g. <code className="text-primary-400">claude-3-5-sonnet-20241022</code>, <code className="text-primary-400">claude-3-5-haiku-20241022</code>, or your proxy model name
              </p>
            )}
          </div>

          <div>
            <label className="settings-label">Base URL (API Route / Proxy)</label>
            <input
              type="text"
              value={aiProvider.baseUrl ?? ''}
              onChange={e => handleAiProviderChange({ baseUrl: e.target.value })}
              className="input"
              placeholder={
                aiProvider.provider === 'claude'
                  ? 'https://api.anthropic.com/v1 or https://openrouter.ai/api/v1'
                  : aiProvider.provider === 'gemini'
                  ? 'https://generativelanguage.googleapis.com/v1beta'
                  : 'https://api.openai.com/v1'
              }
            />
            <p className="text-xs text-dark-400 mt-1">
              {aiProvider.provider === 'claude'
                ? 'Supports official Anthropic API (https://api.anthropic.com/v1) and Free LLM API / OpenAI-compatible proxies (e.g. OpenRouter, LiteLLM, OneAPI).'
                : 'Custom API base URL or reverse proxy endpoint.'}
            </p>
          </div>

          <div>
            <label className="settings-label">API Key</label>
            <div className="relative">
              <input
                type="password"
                value={aiProvider.apiKey}
                onChange={e => handleAiProviderChange({ apiKey: e.target.value })}
                className="input pr-24"
                placeholder="Enter your API key"
              />
              <button
                onClick={handleTestConnection}
                disabled={isTesting || !aiProvider.apiKey}
                className="absolute right-2 top-1/2 -translate-y-1/2 btn btn-secondary text-xs px-2 py-1"
              >
                {isTesting ? '⏳' : 'Test'}
              </button>
            </div>
            {testResult && (
              <p className={`text-xs mt-1 ${testResult.success ? 'text-green-400' : 'text-red-400'}`}>
                {testResult.message}
              </p>
            )}
          </div>



          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={aiProvider.enabled}
              onChange={e => handleAiProviderChange({ enabled: e.target.checked })}
              className="rounded border-dark-600"
            />
            <span className="text-dark-300">Enable AI features</span>
          </label>
        </div>
      </section>

      {/* YouTube Authentication */}
      <section className="settings-section">
        <h4 className="font-medium text-dark-100 mb-3 flex items-center gap-2">
          <span className="text-xl">📺</span>
          YouTube Account
        </h4>

        <div className="card space-y-4">
          {authStatus === 'connected' && channelInfo ? (
            <div className="flex items-center gap-3 p-3 bg-green-900/20 rounded">
              {channelInfo.thumbnail && (
                <img
                  src={channelInfo.thumbnail}
                  alt=""
                  className="w-10 h-10 rounded-full object-cover"
                />
              )}
              <div className="flex-1">
                <p className="font-medium text-dark-100">{channelInfo.name}</p>
                <p className="text-xs text-dark-400">Connected</p>
              </div>
              <button
                onClick={handleSignOut}
                className="btn btn-secondary text-xs"
              >
                Sign Out
              </button>
            </div>
          ) : (
            <button
              onClick={handleAuthenticate}
              disabled={authStatus === 'connecting'}
              className="btn btn-primary w-full"
            >
              {authStatus === 'connecting' ? 'Connecting...' : 'Connect YouTube Account'}
            </button>
          )}
          <p className="text-xs text-dark-500">
            Required for uploading clips. Uses Google OAuth 2.0 securely.
          </p>
        </div>
      </section>

      {/* Clip Defaults */}
      <section className="settings-section">
        <h4 className="font-medium text-dark-100 mb-3 flex items-center gap-2">
          <span className="text-xl">⚙️</span>
          Clip Defaults
        </h4>

        <div className="card space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="settings-label">Min Duration (seconds)</label>
              <input
                type="number"
                value={settings.minClipDurationMs / 1000}
                onChange={e => updateSetting('minClipDurationMs', parseInt(e.target.value) * 1000)}
                className="input"
                min="1"
                max={settings.maxClipDurationMs / 1000 - 1}
              />
            </div>
            <div>
              <label className="settings-label">Max Duration (seconds)</label>
              <input
                type="number"
                value={settings.maxClipDurationMs / 1000}
                onChange={e => updateSetting('maxClipDurationMs', parseInt(e.target.value) * 1000)}
                className="input"
                min={settings.minClipDurationMs / 1000 + 1}
                max="600"
              />
            </div>
          </div>

          <div>
            <label className="settings-label">Default Duration (seconds)</label>
            <input
              type="number"
              value={settings.defaultClipDurationMs / 1000}
              onChange={e => updateSetting('defaultClipDurationMs', parseInt(e.target.value) * 1000)}
              className="input"
              min={settings.minClipDurationMs / 1000}
              max={settings.maxClipDurationMs / 1000}
            />
          </div>

          <div>
            <label className="settings-label">Default Aspect Ratio</label>
            <div className="flex gap-2">
              {(['9:16', '16:9', '1:1'] as const).map(ratio => (
                <button
                  key={ratio}
                  onClick={() => updateSetting('defaultAspectRatio', ratio)}
                  className={`flex-1 px-3 py-2 rounded-lg border-2 transition-colors ${
                    settings.defaultAspectRatio === ratio
                      ? 'border-primary-500 bg-primary-900/30'
                      : 'border-dark-600 hover:border-dark-500'
                  }`}
                >
                  {ratio}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="settings-label">Default Quality</label>
            <div className="flex gap-2">
              {(['1080p', '720p', '480p'] as const).map(q => (
                <button
                  key={q}
                  onClick={() => updateSetting('videoQuality', q)}
                  className={`flex-1 px-3 py-2 rounded-lg border-2 transition-colors ${
                    settings.videoQuality === q
                      ? 'border-primary-500 bg-primary-900/30'
                      : 'border-dark-600 hover:border-dark-500'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Capture Settings */}
      <section className="settings-section">
        <h4 className="font-medium text-dark-100 mb-3 flex items-center gap-2">
          <span className="text-xl">🔴</span>
          Live Capture
        </h4>

        <div className="card space-y-4">
          <div>
            <label className="settings-label">Rolling Buffer (minutes)</label>
            <input
              type="number"
              value={settings.recordingBufferMs / 60000}
              onChange={e => updateSetting('recordingBufferMs', parseInt(e.target.value) * 60000)}
              className="input"
              min="1"
              max="30"
            />
          </div>

          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.autoMarkHighlights}
              onChange={e => updateSetting('autoMarkHighlights', e.target.checked)}
              className="rounded border-dark-600"
            />
            <span className="text-dark-300">Auto-mark highlights during capture</span>
          </label>

          <div>
            <label className="settings-label">Highlight Sensitivity</label>
            <input
              type="range"
              min="0"
              max="1"
              step="0.1"
              value={settings.highlightSensitivity}
              onChange={e => updateSetting('highlightSensitivity', parseFloat(e.target.value))}
              className="w-full"
            />
            <p className="text-xs text-dark-500 mt-1">Higher = more highlights detected</p>
          </div>
        </div>
      </section>

      {/* AI Highlight Detection Settings */}
      <section className="settings-section">
        <h4 className="font-medium text-dark-100 mb-3 flex items-center gap-2">
          <span className="text-xl">🤖</span>
          AI Highlight Detection
        </h4>

        <div className="card space-y-4">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.aiProvider.enabled}
              onChange={e => handleAiProviderChange({ enabled: e.target.checked })}
              className="rounded border-dark-600"
            />
            <span className="text-dark-300">Enable AI Highlight Detection</span>
          </label>

          <p className="text-xs text-dark-500">
            Requires AI provider configured above. When enabled, AI can analyze transcripts to detect highlights automatically.
          </p>
        </div>
      </section>

      {/* Upload Settings */}
      <section className="settings-section">
        <h4 className="font-medium text-dark-100 mb-3 flex items-center gap-2">
          <span className="text-xl">📤</span>
          Upload Defaults
        </h4>

        <div className="card space-y-4">
          <div>
            <label className="settings-label">Default Privacy</label>
            <div className="dropdown">
              <select
                value={settings.youtubeUploadPrivacy}
                onChange={e => updateSetting('youtubeUploadPrivacy', e.target.value as 'public' | 'unlisted' | 'private')}
                className="dropdown-trigger appearance-none pr-8"
              >
                <option value="private">Private</option>
                <option value="unlisted">Unlisted</option>
                <option value="public">Public</option>
              </select>
            </div>
          </div>

          <div>
            <label className="settings-label">Default Tags (comma-separated)</label>
            <input
              type="text"
              value={(settings?.uploadTags || DEFAULT_SETTINGS.uploadTags || []).join(', ')}
              onChange={e => updateSetting('uploadTags', e.target.value.split(',').map(t => t.trim()).filter(Boolean))}
              className="input"
              placeholder="Shorts, AIClips, Highlights"
            />
          </div>
        </div>
      </section>

      {/* Data Management */}
      <section className="settings-section">
        <h4 className="font-medium text-dark-100 mb-3 flex items-center gap-2">
          <span className="text-xl">💾</span>
          Data Management
        </h4>

        <div className="card space-y-3">
          <button
            onClick={() => {
              if (confirm('Delete all clips and settings? This cannot be undone.')) {
                chrome.storage.local.clear();
                alert('All data cleared. Reload extension.');
              }
            }}
            className="btn btn-danger w-full"
          >
            Clear All Data
          </button>
          <button
            onClick={() => {
              chrome.runtime.sendMessage({ type: 'EXPORT_DATA' }, (response: any) => {
                if (response?.data) {
                  const blob = new Blob([JSON.stringify(response.data, null, 2)], { type: 'application/json' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `youtube-clip-maker-backup-${Date.now()}.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                }
              });
            }}
            className="btn btn-secondary w-full"
          >
            Export Data
          </button>
        </div>
      </section>

      {/* Version Info */}
      <div className="text-center text-xs text-dark-500 pt-4 border-t border-dark-700">
        YouTube AI Clip Maker v0.1.0
        <br />
        Manifest V3 • Chrome Extension
      </div>
    </div>
  );
}