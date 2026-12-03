/**
 * Capture Controls Component - Live stream recording
 */

import { useState, useEffect, useRef } from 'react';
import type { YouTubeVideoInfo, CapturedClip } from '@shared/types.js';
import { formatDuration, formatBytes } from '@shared/utils.js';

interface CaptureControlsProps {
  videoInfo: YouTubeVideoInfo | null;
  clips: CapturedClip[];
  onClipsChange: (clips: CapturedClip[]) => void;
  onError: (error: string | null) => void;
}

export function CaptureControls({ videoInfo, clips, onClipsChange, onError }: CaptureControlsProps) {
  const [isCapturing, setIsCapturing] = useState(false);
  const [captureProgress, setCaptureProgress] = useState({
    isCapturing: false,
    durationMs: 0,
    chunksCaptured: 0,
    estimatedSizeBytes: 0,
  });
  const [userMarks, setUserMarks] = useState<Array<{ id: string; timestampMs: number; label?: string }>>([]);
  const [showMarkInput, setShowMarkInput] = useState(false);
  const [markLabel, setMarkLabel] = useState('');
  const progressIntervalRef = useRef<ReturnType<typeof setInterval>>();

  // Listen for capture progress from background
  useEffect(() => {
    const handleMessage = (message: any) => {
      if (message.type === 'CAPTURE_PROGRESS') {
        setCaptureProgress(message.payload);
        setIsCapturing(message.payload.isCapturing);
      }
    };

    chrome.runtime.onMessage.addListener(handleMessage);
    return () => chrome.runtime.onMessage.removeListener(handleMessage);
  }, []);

  // Update progress display while capturing
  useEffect(() => {
    if (isCapturing) {
      progressIntervalRef.current = setInterval(() => {
        setCaptureProgress(prev => ({
          ...prev,
          durationMs: Date.now() - (captureProgress.durationMs - prev.durationMs), // Approximate
        }));
      }, 1000);
    }
    return () => clearInterval(progressIntervalRef.current);
  }, [isCapturing, captureProgress.durationMs]);

  const handleStartCapture = async () => {
    if (!videoInfo) return;

    try {
      onError(null);
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) throw new Error('No active tab');

      let streamId: string | undefined;
      try {
        if (chrome.tabCapture?.getMediaStreamId) {
          streamId = await new Promise<string>((resolve) => {
            chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id }, (id) => {
              if (!chrome.runtime.lastError && id) resolve(id);
              else resolve('');
            });
          });
        }
      } catch {}

      const response = await chrome.runtime.sendMessage({
        type: 'START_CAPTURE',
        payload: { tabId: tab.id, videoId: videoInfo.videoId, streamId: streamId || undefined },
        timestamp: Date.now(),
      });

      if (response?.error) throw new Error(response.error.message || response.error);
      setIsCapturing(true);
      setUserMarks([]);
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Failed to start capture');
    }
  };

  const handleStopCapture = async () => {
    try {
      const response = await chrome.runtime.sendMessage({
        type: 'STOP_CAPTURE',
        payload: {},
        timestamp: Date.now(),
      });

      if (response?.error) throw new Error(response.error.message || response.error);
      if (response?.clip) {
        onClipsChange([response.clip, ...clips]);
      }
      setIsCapturing(false);
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Failed to stop capture');
    }
  };

  const handleMarkHighlight = async () => {
    if (!videoInfo) return;

    try {
      // Get current video time from content script
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const response = await chrome.tabs.sendMessage(tab.id!, {
        type: 'GET_CURRENT_TIME',
        payload: {},
        timestamp: Date.now(),
      });

      const timestampMs = response?.currentTimeMs ?? 0;
      const mark = {
        id: `mark_${Date.now()}`,
        timestampMs,
        label: markLabel || `Mark at ${formatDuration(timestampMs)}`,
      };

      setUserMarks(prev => [...prev, mark]);
      setMarkLabel('');
      setShowMarkInput(false);

      // Also send to background for persistent storage
      await chrome.runtime.sendMessage({
        type: 'MARK_HIGHLIGHT',
        payload: { timestampMs, label: mark.label },
        timestamp: Date.now(),
      });
    } catch {
      // Fallback: use capture progress time
      const timestampMs = captureProgress.durationMs;
      const mark = {
        id: `mark_${Date.now()}`,
        timestampMs,
        label: markLabel || `Mark at ${formatDuration(timestampMs)}`,
      };
      setUserMarks(prev => [...prev, mark]);
      setMarkLabel('');
      setShowMarkInput(false);
    }
  };

  const handleDeleteMark = (markId: string) => {
    setUserMarks(prev => prev.filter(m => m.id !== markId));
  };

  if (!videoInfo) {
    return (
      <div className="empty-state">
        <div className="empty-state-icon">🎥</div>
        <h3 className="empty-state-title">No YouTube Video Detected</h3>
        <p className="empty-state-text">Navigate to any YouTube video or live stream to start recording</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Capture Status */}
      <div className={`card ${isCapturing ? 'ring-2 ring-red-500/50' : ''}`}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-medium text-dark-100 flex items-center gap-2">
            {isCapturing && <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse"></span>}
            {isCapturing ? 'Recording Tab' : (videoInfo.isLive ? 'Ready to Record Live Stream' : 'Ready to Record Video')}
          </h3>
          <div className="flex items-center gap-2">
            <span className={`badge ${videoInfo.isLive ? 'badge-warning' : 'badge-primary'}`}>
              {videoInfo.isLive ? 'LIVE' : 'VOD'}
            </span>
            {isCapturing && (
              <span className="badge badge-danger">REC</span>
            )}
          </div>
        </div>

        {/* Progress Bar */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="text-dark-300">Duration</span>
            <span className="font-mono text-dark-100">{formatDuration(captureProgress.durationMs)}</span>
          </div>
          <div className="progress-bar">
            <div
              className="progress-fill"
              style={{ width: isCapturing ? '100%' : '0%' }}
            ></div>
          </div>
          <div className="flex items-center justify-between text-xs text-dark-400">
            <span>Chunks: {captureProgress.chunksCaptured}</span>
            <span>Size: {formatBytes(captureProgress.estimatedSizeBytes)}</span>
          </div>
        </div>

        {/* Main Controls */}
        <div className="flex gap-2 mt-4">
          {!isCapturing ? (
            <button
              onClick={handleStartCapture}
              className="btn btn-danger flex-1 flex items-center justify-center gap-2"
            >
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm-1-13h2v6h-2zm0 8h2v2h-2z"/></svg>
              Start Capture
            </button>
          ) : (
            <>
              <button
                onClick={handleMarkHighlight}
                className="btn btn-primary flex-1 flex items-center justify-center gap-2"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
                </svg>
                Mark Highlight
              </button>
              <button
                onClick={handleStopCapture}
                className="btn btn-danger flex-1 flex items-center justify-center gap-2"
              >
                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M6 6h12v12H6z"/></svg>
                Stop
              </button>
            </>
          )}
        </div>
      </div>

      {/* Mark Input */}
      {showMarkInput && (
        <div className="card animate-fade-in">
          <div className="flex gap-2">
            <input
              type="text"
              value={markLabel}
              onChange={e => setMarkLabel(e.target.value)}
              placeholder="Label (optional)"
              className="input flex-1"
              onKeyDown={e => e.key === 'Enter' && handleMarkHighlight()}
              autoFocus
            />
            <button onClick={handleMarkHighlight} className="btn btn-primary">Save</button>
            <button onClick={() => { setShowMarkInput(false); setMarkLabel(''); }} className="btn btn-ghost">✕</button>
          </div>
        </div>
      )}

      {/* User Marks */}
      {userMarks.length > 0 && (
        <div className="card">
          <h4 className="font-medium text-dark-100 mb-3 flex items-center justify-between">
            Marked Moments ({userMarks.length})
            <button
              onClick={() => setShowMarkInput(true)}
              className="btn btn-ghost text-xs"
            >
              + Add Mark
            </button>
          </h4>
          <div className="space-y-1 max-h-40 overflow-y-auto">
            {userMarks.map(mark => (
              <div key={mark.id} className="flex items-center gap-2 p-2 bg-dark-700/50 rounded-lg">
                <span className="badge badge-primary">{formatDuration(mark.timestampMs)}</span>
                <span className="flex-1 text-sm text-dark-300 truncate">{mark.label}</span>
                <button
                  onClick={() => handleDeleteMark(mark.id)}
                  className="btn btn-ghost text-xs text-red-400 hover:text-red-300 p-1"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Rolling Buffer Info */}
      <div className="card border-dark-600/50">
        <h4 className="font-medium text-dark-100 mb-2">Rolling Buffer</h4>
        <p className="text-sm text-dark-400">
          The last 5 minutes of the stream are continuously buffered. When you stop capture,
          the full buffered segment is saved. Mark highlights to quickly find key moments.
        </p>
      </div>
    </div>
  );
}