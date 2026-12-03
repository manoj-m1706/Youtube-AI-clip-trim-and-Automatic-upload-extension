/**
 * Main Popup Application
 */

import { useState, useEffect, useCallback } from 'react';
import { Dashboard } from './components/Dashboard';
import { CaptureControls } from './components/CaptureControls';
import { ClipList } from './components/ClipList';
import { AIHighlights } from './components/AIHighlights';
import { TrimEditor } from './components/TrimEditor';
import { YouTubeUpload } from './components/YouTubeUpload';
import { Settings } from './components/Settings';
import { BufferSettings } from './components/BufferSettings';
import { ClipManager } from './components/ClipManager';
import { StorageDashboard } from './components/StorageDashboard';
import { ProcessingQueue } from './components/ProcessingQueue';
import { HighlightSettings } from './components/HighlightSettings';
import { AdvancedEditor } from './components/AdvancedEditor';
import { ToastContainer, useToast } from './hooks/useToast';
import type { YouTubeVideoInfo, CapturedClip, AIHighlight, UserSettings, BufferConfig, SmartClip, StorageUsage, ClipEditorConfig, UploadJob } from '@shared/types.js';
import { STORAGE_KEYS, DEFAULT_SETTINGS } from '@shared/constants.js';

type Tab = 'dashboard' | 'capture' | 'clips' | 'ai' | 'editor' | 'upload' | 'settings' | 'buffer' | 'manager' | 'storage' | 'queue' | 'highlights' | 'advanced';

interface AppState {
  activeTab: Tab;
  videoInfo: YouTubeVideoInfo | null;
  clips: CapturedClip[];
  highlights: AIHighlight[];
  settings: UserSettings;
  isLoading: boolean;
  error: string | null;
  selectedClip: CapturedClip | null;
  bufferConfig: BufferConfig;
  smartClips: SmartClip[];
  storageUsage: StorageUsage | null;
  sessionId: string | null;
  captureProgress: any;
}

export function App() {
  const [state, setState] = useState<AppState>({
    activeTab: 'dashboard',
    videoInfo: null,
    clips: [],
    highlights: [],
    settings: {} as UserSettings,
    isLoading: true,
    error: null,
    selectedClip: null,
    bufferConfig: {} as BufferConfig,
    smartClips: [],
    storageUsage: null,
    sessionId: null,
    captureProgress: null,
  });

  const { toasts, removeToast } = useToast();

  // Load initial data
  useEffect(() => {
    loadInitialData();
  }, []);

  // Listen for capture progress
  useEffect(() => {
    const handleMessage = (message: any) => {
      if (message.type === 'CAPTURE_PROGRESS') {
        setState(prev => ({
          ...prev,
          captureProgress: message.payload,
        }));
      }
    };

    chrome.runtime.onMessage.addListener(handleMessage);
    return () => chrome.runtime.onMessage.removeListener(handleMessage);
  }, []);

  // Load buffer status
  const loadBufferStatus = useCallback(async () => {
    try {
      const response = await chrome.runtime.sendMessage({
        type: 'GET_BUFFER_STATUS',
        payload: {},
        timestamp: Date.now(),
      });
      if (response?.session) {
        setState(prev => ({ ...prev, sessionId: response.session.id }));
      }
    } catch (error) {
      console.error('Failed to load buffer status:', error);
    }
  }, []);

  const loadBufferConfig = useCallback(async () => {
    try {
      const response = await chrome.runtime.sendMessage({
        type: 'GET_BUFFER_CONFIG',
        payload: {},
        timestamp: Date.now(),
      });
      if (response?.config) {
        setState(prev => ({ ...prev, bufferConfig: response.config }));
      }
    } catch (error) {
      console.error('Failed to load buffer config:', error);
    }
  }, []);

  const loadStorageUsage = useCallback(async () => {
    try {
      const response = await chrome.runtime.sendMessage({
        type: 'GET_STORAGE_USAGE',
        payload: {},
        timestamp: Date.now(),
      });
      if (response?.usage) {
        setState(prev => ({ ...prev, storageUsage: response.usage }));
      }
    } catch (error) {
      console.error('Failed to load storage usage:', error);
    }
  }, []);

  const loadInitialData = useCallback(async () => {
    try {
      setState(prev => ({ ...prev, isLoading: true }));

      // Load settings
      const settingsResult = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
      const loadedSettings = settingsResult[STORAGE_KEYS.SETTINGS] || {};
      const settings: UserSettings = {
        ...DEFAULT_SETTINGS,
        ...loadedSettings,
        aiProvider: {
          ...DEFAULT_SETTINGS.aiProvider,
          ...(loadedSettings.aiProvider || {}),
        },
        uploadTags: loadedSettings.uploadTags || DEFAULT_SETTINGS.uploadTags || [],
      };

      // Load clips
      const clipsResult = await chrome.storage.local.get(STORAGE_KEYS.CLIPS);
      const clips = clipsResult[STORAGE_KEYS.CLIPS] ?? [];

      // Load buffer config
      await loadBufferConfig();
      await loadBufferStatus();
      await loadStorageUsage();

      // Get current video info from content script
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      let videoInfo: YouTubeVideoInfo | null = null;

      if (tab?.id && tab.url?.includes('youtube.com')) {
        try {
          const response = await chrome.tabs.sendMessage(tab.id, {
            type: 'GET_VIDEO_INFO',
            payload: {},
            timestamp: Date.now(),
          });
          if (response?.videoInfo) {
            videoInfo = response.videoInfo;
          }
        } catch {
          // Content script not ready
        }

        // Fallback: extract video ID from URL directly if content script did not respond
        if (!videoInfo && tab.url) {
          try {
            const urlObj = new URL(tab.url);
            const videoId = urlObj.searchParams.get('v') || (tab.url.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/) || [])[1];
            if (videoId) {
              videoInfo = {
                videoId,
                title: (tab.title || 'YouTube Video').replace(/ - YouTube$/, ''),
                channelName: 'YouTube Channel',
                channelId: '',
                isLive: tab.url.includes('/live/'),
                isUpcoming: false,
                durationSeconds: 0,
                thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
              };
            }
          } catch {
            // Ignore parsing errors
          }
        }
      }

      setState(prev => ({
        ...prev,
        activeTab: 'dashboard',
        videoInfo,
        clips,
        highlights: [],
        settings,
        isLoading: false,
        error: null,
        selectedClip: null,
      }));
    } catch (error) {
      setState(prev => ({
        ...prev,
        isLoading: false,
        error: error instanceof Error ? error.message : 'Failed to load data',
      }));
    }
  }, [loadBufferConfig, loadBufferStatus, loadStorageUsage]);

  const setActiveTab = useCallback((tab: Tab) => {
    setState(prev => ({ ...prev, activeTab: tab }));
  }, []);

  const addClips = useCallback((newClips: CapturedClip[]) => {
    setState(prev => {
      const updated = [...newClips, ...prev.clips];
      const sanitized = updated.map(({ videoBlob, ...rest }) => rest);
      chrome.storage.local.set({ [STORAGE_KEYS.CLIPS]: sanitized }).catch(() => {});
      return {
        ...prev,
        clips: updated,
      };
    });
  }, []);

  const updateClip = useCallback((clipId: string, updates: Partial<CapturedClip>) => {
    setState(prev => {
      const updated = prev.clips.map(c => c.id === clipId ? { ...c, ...updates } : c);
      const sanitized = updated.map(({ videoBlob, ...rest }) => rest);
      chrome.storage.local.set({ [STORAGE_KEYS.CLIPS]: sanitized }).catch(() => {});
      return {
        ...prev,
        clips: updated,
        selectedClip: prev.selectedClip?.id === clipId ? { ...prev.selectedClip, ...updates } : prev.selectedClip,
      };
    });
  }, []);

  const deleteClip = useCallback((clipId: string) => {
    setState(prev => {
      const updated = prev.clips.filter(c => c.id !== clipId);
      const sanitized = updated.map(({ videoBlob, ...rest }) => rest);
      chrome.storage.local.set({ [STORAGE_KEYS.CLIPS]: sanitized }).catch(() => {});
      return {
        ...prev,
        clips: updated,
        selectedClip: prev.selectedClip?.id === clipId ? null : prev.selectedClip,
      };
    });
  }, []);

  const setHighlights = useCallback((highlights: AIHighlight[]) => {
    setState(prev => ({ ...prev, highlights, activeTab: 'ai' }));
  }, []);

  const setSelectedClip = useCallback((clip: CapturedClip | null) => {
    setState(prev => ({ ...prev, selectedClip: clip }));
  }, []);

  const setSettings = useCallback((settings: UserSettings) => {
    setState(prev => ({ ...prev, settings }));
    chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: settings }).catch(() => {});
    chrome.runtime.sendMessage({
      type: 'UPDATE_SETTINGS',
      payload: settings,
      timestamp: Date.now(),
    }).catch(() => {});
  }, []);

  const setError = useCallback((error: string | null) => {
    setState(prev => ({ ...prev, error }));
  }, []);

  if (state.isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-spin rounded-full h-8 w-8 border-2 border-primary-500 border-t-transparent"></div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <header className="flex items-center justify-between px-4 py-3 border-b border-dark-700 bg-dark-900/50 backdrop-blur-sm">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-primary-500 to-primary-700 flex items-center justify-center">
            <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
          </div>
          <span className="font-semibold text-dark-100">AI Clip Maker</span>
        </div>
        {state.videoInfo && (
          <div className="flex items-center gap-2">
            <span className={`badge ${state.videoInfo.isLive ? 'badge-warning' : 'badge-primary'}`}>
              {state.videoInfo.isLive ? 'LIVE' : 'VOD'}
            </span>
          </div>
        )}
      </header>

      {/* Error Banner */}
      {state.error && (
        <div className="px-4 py-2 bg-red-900/30 border-b border-red-800 text-red-200 text-sm flex items-center justify-between">
          <span>{state.error}</span>
          <button onClick={() => setError(null)} className="text-red-400 hover:text-red-200">✕</button>
        </div>
      )}

      {/* Tab Navigation */}
      <nav className="flex border-b border-dark-700 bg-dark-900/30 px-1 py-1 overflow-x-auto" role="tablist">
        <button
          role="tab"
          aria-selected={state.activeTab === 'dashboard'}
          onClick={() => setActiveTab('dashboard')}
          className={`tab ${state.activeTab === 'dashboard' ? 'tab-active' : 'tab-inactive'} whitespace-nowrap`}
        >
          Dashboard
        </button>
        <button
          role="tab"
          aria-selected={state.activeTab === 'capture'}
          onClick={() => setActiveTab('capture')}
          className={`tab ${state.activeTab === 'capture' ? 'tab-active' : 'tab-inactive'} whitespace-nowrap`}
        >
          Capture
        </button>
        <button
          role="tab"
          aria-selected={state.activeTab === 'clips'}
          onClick={() => setActiveTab('clips')}
          className={`tab ${state.activeTab === 'clips' ? 'tab-active' : 'tab-inactive'} whitespace-nowrap`}
        >
          Clips ({state.clips.length})
        </button>
        <button
          role="tab"
          aria-selected={state.activeTab === 'ai'}
          onClick={() => setActiveTab('ai')}
          className={`tab ${state.activeTab === 'ai' ? 'tab-active' : 'tab-inactive'} whitespace-nowrap`}
        >
          AI Highlights
        </button>
        <button
          role="tab"
          aria-selected={state.activeTab === 'editor'}
          onClick={() => {
            if (!state.selectedClip && state.clips.length > 0) {
              setSelectedClip(state.clips[0]);
            }
            setActiveTab('editor');
          }}
          className={`tab ${state.activeTab === 'editor' ? 'tab-active' : 'tab-inactive'} whitespace-nowrap`}
        >
          Editor
        </button>
        <button
          role="tab"
          aria-selected={state.activeTab === 'upload'}
          onClick={() => setActiveTab('upload')}
          className={`tab ${state.activeTab === 'upload' ? 'tab-active' : 'tab-inactive'} whitespace-nowrap`}
        >
          Upload
        </button>
        <button
          role="tab"
          aria-selected={state.activeTab === 'buffer'}
          onClick={() => setActiveTab('buffer')}
          className={`tab ${state.activeTab === 'buffer' ? 'tab-active' : 'tab-inactive'} whitespace-nowrap`}
        >
          Buffer
        </button>
        <button
          role="tab"
          aria-selected={state.activeTab === 'manager'}
          onClick={() => setActiveTab('manager')}
          className={`tab ${state.activeTab === 'manager' ? 'tab-active' : 'tab-inactive'} whitespace-nowrap`}
        >
          Manager
        </button>
        <button
          role="tab"
          aria-selected={state.activeTab === 'storage'}
          onClick={() => setActiveTab('storage')}
          className={`tab ${state.activeTab === 'storage' ? 'tab-active' : 'tab-inactive'} whitespace-nowrap`}
        >
          Storage
        </button>
        <button
          role="tab"
          aria-selected={state.activeTab === 'queue'}
          onClick={() => setActiveTab('queue')}
          className={`tab ${state.activeTab === 'queue' ? 'tab-active' : 'tab-inactive'} whitespace-nowrap`}
        >
          Queue
        </button>
        <button
          role="tab"
          aria-selected={state.activeTab === 'highlights'}
          onClick={() => setActiveTab('highlights')}
          className={`tab ${state.activeTab === 'highlights' ? 'tab-active' : 'tab-inactive'} whitespace-nowrap`}
        >
          Highlights
        </button>
        <button
          role="tab"
          aria-selected={state.activeTab === 'advanced'}
          onClick={() => setActiveTab('advanced')}
          className={`tab ${state.activeTab === 'advanced' ? 'tab-active' : 'tab-inactive'} whitespace-nowrap`}
        >
          Advanced
        </button>
        <button
          role="tab"
          aria-selected={state.activeTab === 'settings'}
          onClick={() => setActiveTab('settings')}
          className={`tab ${state.activeTab === 'settings' ? 'tab-active' : 'tab-inactive'} whitespace-nowrap`}
        >
          Settings
        </button>
      </nav>

      {/* Tab Content */}
      <main className="flex-1 overflow-y-auto p-4 space-y-4">
        <div role="tabpanel" className="w-full">
        {state.activeTab === 'dashboard' && (
          <Dashboard
            videoInfo={state.videoInfo}
            clips={state.clips}
            highlights={state.highlights}
            onRefresh={loadInitialData}
          />
        )}

        {state.activeTab === 'capture' && (
          <CaptureControls
            videoInfo={state.videoInfo}
            clips={state.clips}
            onClipsChange={addClips}
            onError={setError}
          />
        )}

        {state.activeTab === 'clips' && (
          <ClipList
            clips={state.clips}
            onUpdate={updateClip}
            onDelete={deleteClip}
            onSelect={setSelectedClip}
            onEdit={clip => { setSelectedClip(clip); setActiveTab('editor'); }}
            onDownload={async (clip: CapturedClip) => {
              try {
                if (clip.videoBlob) {
                  const url = URL.createObjectURL(clip.videoBlob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `${clip.title || clip.videoTitle || 'youtube-clip'}-${clip.id}.webm`;
                  document.body.appendChild(a);
                  a.click();
                  document.body.removeChild(a);
                  setTimeout(() => URL.revokeObjectURL(url), 10000);
                  return;
                }
                const response = await chrome.runtime.sendMessage({
                  type: 'DOWNLOAD_CLIP',
                  payload: { clipId: clip.id },
                  timestamp: Date.now(),
                });
                if (response?.error) {
                  throw new Error(response.error);
                }
              } catch (error) {
                setError('Download failed: ' + (error as Error).message);
              }
            }}
          />
        )}

        {state.activeTab === 'ai' && (
          <AIHighlights
            videoInfo={state.videoInfo}
            highlights={state.highlights}
            onHighlightsChange={setHighlights}
            onError={setError}
            sessionId={state.sessionId}
            onCreateClips={async (highlights) => {
              try {
                setState(prev => ({ ...prev, captureProgress: { status: 'creating_clips' } }));
                await chrome.runtime.sendMessage({
                  type: 'CREATE_CLIPS_FROM_HIGHLIGHTS',
                  payload: { highlights, sessionId: state.sessionId },
                  timestamp: Date.now(),
                });
                // Refresh to get new smart clips
              } catch (error) {
                setError('Failed to create clips: ' + (error as Error).message);
              }
            }}
          />
        )}

        {state.activeTab === 'editor' && (
          (state.selectedClip || state.clips[0]) ? (
            <TrimEditor
              clip={state.selectedClip || state.clips[0]}
              onUpdate={updateClip}
              onClose={() => setSelectedClip(null)}
            />
          ) : (
            <div className="card text-center py-8">
              <span className="text-3xl mb-2 block">✂️</span>
              <h3 className="font-medium text-dark-200 mb-1">No Clip Selected</h3>
              <p className="text-sm text-dark-400 mb-4">
                Record a video or create clips from AI highlights first to edit.
              </p>
              <button
                onClick={() => setActiveTab('capture')}
                className="btn btn-primary text-sm"
              >
                Go to Capture
              </button>
            </div>
          )
        )}

        {state.activeTab === 'upload' && (
          <YouTubeUpload
            clips={state.clips}
            onUpdateClip={updateClip}
            settings={state.settings}
          />
        )}

        {state.activeTab === 'settings' && (
          <Settings
            settings={state.settings}
            onChange={setSettings}
          />
        )}

        {state.activeTab === 'buffer' && (
          <BufferSettings
            config={state.bufferConfig}
            onChange={config => setState(prev => ({ ...prev, bufferConfig: config }))}
            isActive={!!state.sessionId}
          />
        )}

        {state.activeTab === 'manager' && (
          <ClipManager
            clips={state.smartClips}
            sessionId={state.sessionId}
            onRefresh={loadInitialData}
            onDelete={async (clipId: string) => {
              try {
                await chrome.runtime.sendMessage({
                  type: 'DELETE_SMART_CLIP',
                  payload: { clipId },
                  timestamp: Date.now(),
                });
              } catch (error) {
                setError('Failed to delete: ' + (error as Error).message);
              }
            }}
            onDownload={async (clipId: string) => {
              // Handled by ClipManager with DOWNLOAD_SMART_CLIP
            }}
            onEdit={clip => {
              setState(prev => ({ ...prev, selectedClip: clip as any, activeTab: 'editor' }));
            }}
            onNotesChange={async (clipId, notes) => {
              // Would need to implement
              console.log('Notes change:', clipId, notes);
            }}
            onProcess={(clip: any) => {
              setState(prev => ({ ...prev, selectedClip: clip, activeTab: 'editor' }));
            }}
            onCreateJobs={async (clips: any[]) => {
              // Create processing jobs for selected clips
              for (const clip of clips) {
                try {
                  await chrome.runtime.sendMessage({
                    type: 'CREATE_JOB',
                    payload: {
                      type: 'trim',
                      inputPath: '',
                      outputPath: '',
                      params: { clipId: clip.id, aspectRatio: '9:16', quality: '720p' },
                    },
                    timestamp: Date.now(),
                  });
                } catch (error) {
                  console.error('Failed to create job for clip:', clip.id, error);
                }
              }
            }}
          />
        )}

        {state.activeTab === 'storage' && (
          <StorageDashboard
            usage={state.storageUsage}
            onRefresh={loadStorageUsage}
            onClearExpired={() => {
              // Would need to implement
              console.log('Clear expired');
            }}
            onRequestPersistent={() => {
              // Would need to implement
              console.log('Request persistent');
            }}
            isActive={!!state.sessionId}
          />
        )}

        {state.activeTab === 'highlights' && (
          <AIHighlights
            videoInfo={state.videoInfo}
            highlights={state.highlights}
            onHighlightsChange={setHighlights}
            onError={setError}
            sessionId={state.sessionId}
          />
        )}

        {state.activeTab === 'advanced' && (
          <AdvancedEditor
            clip={(state.selectedClip || state.clips[0]) as any}
            onUpdate={updateClip}
            onClose={() => { setSelectedClip(null); setActiveTab('clips'); }}
            isSmartClip={!!state.sessionId}
            sessionId={state.sessionId ?? undefined}
          />
        )}

        {state.activeTab === 'queue' && (
          <ProcessingQueue
            onRefresh={loadInitialData}
            onCancel={async (jobId: string) => {
              try {
                await chrome.runtime.sendMessage({
                  type: 'CANCEL_JOB',
                  payload: { jobId },
                  timestamp: Date.now(),
                });
              } catch (error) {
                setError('Failed to cancel: ' + (error as Error).message);
              }
            }}
            onRetry={async (jobId: string) => {
              console.log('Retry job:', jobId);
            }}
            onOpenOutput={async (jobId: string) => {
              console.log('Open output:', jobId);
            }}
          />
        )}
              </div>
      </main>

      {/* Toast Container */}
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}