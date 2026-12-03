/**
 * Trim Editor Component - Manual video trimming with timeline
 */

import { useState, useRef, useEffect, useCallback } from 'react';
import type { CapturedClip, SmartClip, AspectRatio, VideoQuality, JobStatus } from '@shared/types.js';
import { formatDuration } from '@shared/utils.js';
import { ASPECT_RATIOS, VIDEO_QUALITY_BITRATES } from '@shared/constants.js';

interface TrimEditorProps {
  clip: CapturedClip | SmartClip;
  onUpdate: (clipId: string, updates: Partial<CapturedClip>) => void;
  onClose: () => void;
  isSmartClip?: boolean;
  sessionId?: string;
}

export function TrimEditor({ clip, onUpdate, onClose, isSmartClip = false, sessionId }: TrimEditorProps) {
  const initialStartMs = 'startMs' in clip ? clip.startMs : 0;
  const initialEndMs = 'endMs' in clip ? clip.endMs : ((clip as any).requestedPreEventMs + (clip as any).postEventDurationMs);
  const durationMs = 'durationMs' in clip ? clip.durationMs : ((clip as any).requestedPreEventMs + (clip as any).postEventDurationMs);
  const clipTitle = 'title' in clip ? (clip.title || clip.videoTitle) : ((clip as any).customTitle || clip.videoTitle);
  const clipVideoBlob = 'videoBlob' in clip ? clip.videoBlob : undefined;

  const [startMs, setStartMs] = useState(initialStartMs);
  const [endMs, setEndMs] = useState(initialEndMs);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(clipTitle?.includes('Short') ? '9:16' : '16:9');
  const [quality, setQuality] = useState<VideoQuality>('720p');
  const [useStreamCopy, setUseStreamCopy] = useState(false);
  const [aspectMode, setAspectMode] = useState<'fit' | 'crop'>('fit');
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingProgress, setProcessingProgress] = useState(0);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [showPreview, setShowPreview] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const startMarkerRef = useRef<HTMLButtonElement>(null);
  const endMarkerRef = useRef<HTMLButtonElement>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const isDraggingStart = useRef(false);
  const isDraggingEnd = useRef(false);

  const clipDurationMs = endMs - startMs;

  // Create preview URL
  useEffect(() => {
    if (clipVideoBlob) {
      const url = URL.createObjectURL(clipVideoBlob);
      setPreviewUrl(url);
      return () => URL.revokeObjectURL(url);
    }
  }, [clipVideoBlob]);

  // Sync video element time
  const seekTo = useCallback((timeMs: number) => {
    if (videoRef.current) {
      videoRef.current.currentTime = timeMs / 1000;
    }
  }, []);

  // Handle timeline click
  const handleTimelineClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!timelineRef.current) return;
    const rect = timelineRef.current.getBoundingClientRect();
    const percent = (e.clientX - rect.left) / rect.width;
    const timeMs = Math.round(percent * durationMs);
    const clamped = Math.max(0, Math.min(durationMs, timeMs));

    if (Math.abs(clamped - startMs) < Math.abs(clamped - endMs)) {
      setStartMs(Math.min(clamped, endMs - 1000));
    } else {
      setEndMs(Math.max(clamped, startMs + 1000));
    }
    seekTo(clamped);
  }, [durationMs, startMs, endMs, seekTo]);

  // Handle marker drag
  const handleMouseDown = useCallback((type: 'start' | 'end', e: React.MouseEvent) => {
    e.preventDefault();
    if (type === 'start') isDraggingStart.current = true;
    else isDraggingEnd.current = true;
  }, []);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!timelineRef.current) return;
      const rect = timelineRef.current.getBoundingClientRect();
      const percent = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const timeMs = Math.round(percent * durationMs);

      if (isDraggingStart.current) {
        setStartMs(Math.min(timeMs, endMs - 1000));
        seekTo(timeMs);
      } else if (isDraggingEnd.current) {
        setEndMs(Math.max(timeMs, startMs + 1000));
        seekTo(timeMs);
      }
    };

    const handleMouseUp = () => {
      isDraggingStart.current = false;
      isDraggingEnd.current = false;
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [durationMs, startMs, endMs, seekTo]);

  // Time input handlers
  const handleTimeInput = (type: 'start' | 'end', value: string) => {
    const ms = parseTimestamp(value);
    if (type === 'start') {
      setStartMs(Math.min(ms, endMs - 1000));
      seekTo(ms);
    } else {
      setEndMs(Math.max(ms, startMs + 1000));
      seekTo(ms);
    }
  };

  const parseTimestamp = (timestamp: string): number => {
    const parts = timestamp.split(':').map(Number);
    if (parts.length === 3) return (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000;
    if (parts.length === 2) return (parts[0] * 60 + parts[1]) * 1000;
    return 0;
  };

  // Process clip (trim + convert)
  const handleProcess = async () => {
    // For smart clips, we need to use the companion app
    if (isSmartClip && sessionId) {
      try {
        setIsProcessing(true);
        setProcessingProgress(0);
        setJobStatus('Creating job...');

        // Create job via background (which calls companion)
        const response = await chrome.runtime.sendMessage({
          type: 'CREATE_JOB',
          payload: {
            type: 'trim',
            inputPath: '', // Will be filled by companion from chunk paths
            outputPath: '',
            params: {
              clipId: clip.id,
              startMs,
              endMs,
              aspectRatio,
              quality,
              useStreamCopy,
            },
          },
          timestamp: Date.now(),
        });

        if (response?.success && response.jobId) {
          setJobId(response.jobId);
          setJobStatus('Job created, waiting...');
          // Poll for job status
          pollJobStatus(response.jobId);
        } else {
          throw new Error(response?.error ?? 'Failed to create job');
        }
      } catch (error) {
        console.error('Assembly failed:', error);
        alert(`Assembly failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
      } finally {
        setIsProcessing(false);
        setProcessingProgress(0);
      }
      return;
    }

    // Regular clip processing (original WebCodecs)
    if (!clipVideoBlob) return;

    try {
      setIsProcessing(true);
      setProcessingProgress(0);

      // Send to offscreen document for WebCodecs processing
      const response = await chrome.runtime.sendMessage({
        type: 'TRIM_CLIP',
        payload: {
          clipId: clip.id,
          inputBuffer: await clipVideoBlob.arrayBuffer(),
          startMs,
          endMs,
          aspectRatio,
          quality,
        },
        timestamp: Date.now(),
      });

      if (response?.success && response.outputBuffer) {
        const outputBlob = new Blob([response.outputBuffer], { type: 'video/mp4' });
        onUpdate(clip.id, {
          videoBlob: outputBlob,
          startMs,
          endMs,
          durationMs: clipDurationMs,
          status: 'ready',
        });
      } else {
        throw new Error(response?.error ?? 'Processing failed');
      }
    } catch (error) {
      console.error('Trim failed:', error);
      alert(`Processing failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    } finally {
      setIsProcessing(false);
      setProcessingProgress(0);
    }
  };

  const pollJobStatus = async (jobId: string) => {
    const checkStatus = async () => {
      try {
        const response = await chrome.runtime.sendMessage({
          type: 'JOB_STATUS',
          payload: { jobId },
          timestamp: Date.now(),
        });

        if (response?.success) {
          setProcessingProgress(response.progress || 0);
          setJobStatus(`${response.status} (${response.progress}%)`);

          if (response.status === 'completed') {
            setJobStatus('Completed!');
            setIsProcessing(false);
            setProcessingProgress(100);
            // Refresh clip status
            // onUpdate would be called here
          } else if (response.status === 'failed') {
            setJobStatus(`Failed: ${response.error}`);
            setIsProcessing(false);
            setProcessingProgress(0);
          } else if (response.status === 'processing') {
            setProcessingProgress(response.progress || 0);
            setTimeout(checkStatus, 2000);
          } else {
            setTimeout(checkStatus, 2000);
          }
        } else {
          setJobStatus(`Error: ${response?.error}`);
          setIsProcessing(false);
        }
      } catch (error) {
        console.error('Poll error:', error);
        setJobStatus('Error polling status');
        setIsProcessing(false);
      }
    };
    checkStatus();
  };

  // Calculate marker positions
  const startPercent = (startMs / durationMs) * 100;
  const endPercent = (endMs / durationMs) * 100;
  const selectionWidth = endPercent - startPercent;

  if (!isSmartClip && !clipVideoBlob) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-medium text-dark-100">Trim Editor</h3>
          <button onClick={onClose} className="btn btn-ghost">Close</button>
        </div>
        <div className="empty-state">
          <div className="empty-state-icon">📹</div>
          <h3 className="empty-state-title">No Video Data</h3>
          <p className="empty-state-text">This clip doesn't have video data to trim</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h3 className="font-medium text-dark-100">Trim Editor</h3>
        <button onClick={onClose} className="btn btn-ghost">Close</button>
      </div>

      {/* Video Preview */}
      <div className="video-preview">
        <video
          ref={videoRef}
          src={previewUrl}
          controls
          className="w-full h-full object-cover"
        />
        {showPreview && (
          <div className="absolute inset-0 bg-black/50 flex items-center justify-center text-white">
            Preview mode - press Escape to exit
          </div>
        )}
      </div>

      {/* Timeline */}
      <div className="card">
        <div className="timeline-container" ref={timelineRef} onClick={handleTimelineClick}>
          {/* Track */}
          <div className="timeline-track"></div>

          {/* Selection highlight */}
          <div
            className="selection-highlight"
            style={{ left: `${startPercent}%`, width: `${selectionWidth}%` }}
          ></div>

          {/* Start Marker */}
          <button
            ref={startMarkerRef}
            className="timeline-marker timeline-marker-start"
            style={{ left: `${startPercent}%` }}
            onMouseDown={e => handleMouseDown('start', e)}
            aria-label={`Start: ${formatDuration(startMs)}`}
          ></button>

          {/* End Marker */}
          <button
            ref={endMarkerRef}
            className="timeline-marker timeline-marker-end"
            style={{ left: `${endPercent}%` }}
            onMouseDown={e => handleMouseDown('end', e)}
            aria-label={`End: ${formatDuration(endMs)}`}
          ></button>
        </div>

        {/* Time Inputs */}
        <div className="grid grid-cols-2 gap-4 mt-4">
          <div>
            <label className="settings-label">Start Time</label>
            <input
              type="text"
              value={formatDuration(startMs)}
              onChange={e => handleTimeInput('start', e.target.value)}
              className="input font-mono text-center"
              placeholder="00:00"
            />
          </div>
          <div>
            <label className="settings-label">End Time</label>
            <input
              type="text"
              value={formatDuration(endMs)}
              onChange={e => handleTimeInput('end', e.target.value)}
              className="input font-mono text-center"
              placeholder="00:00"
            />
          </div>
        </div>

        <div className="flex items-center justify-between mt-2 text-sm text-dark-400">
          <span>Clip Duration: <span className="text-dark-100 font-mono">{formatDuration(clipDurationMs)}</span></span>
          <span>Source: <span className="text-dark-100 font-mono">{formatDuration(durationMs)}</span></span>
        </div>
      </div>

      {/* Output Settings */}
      <div className="card">
        <h4 className="font-medium text-dark-100 mb-3">Output Settings</h4>

        <div className="space-y-4">
          {/* Aspect Ratio */}
          <div>
            <label className="settings-label">Aspect Ratio</label>
            <div className="grid grid-cols-3 gap-2">
              {(Object.entries(ASPECT_RATIOS) as [AspectRatio, typeof ASPECT_RATIOS[keyof typeof ASPECT_RATIOS]][]).map(([ratio, info]) => (
                <button
                  key={ratio}
                  onClick={() => setAspectRatio(ratio)}
                  className={`p-3 rounded-lg border-2 transition-colors ${
                    aspectRatio === ratio
                      ? 'border-primary-500 bg-primary-900/30'
                      : 'border-dark-600 hover:border-dark-500'
                  }`}
                >
                  <div className="font-medium text-dark-100">{info.label}</div>
                  <div className="text-xs text-dark-400">{info.width}×{info.height}</div>
                  {info.isShort && <div className="text-xs text-primary-400">Shorts</div>}
                </button>
              ))}
            </div>
          </div>

          {/* Quality */}
          <div>
            <label className="settings-label">Video Quality</label>
            <div className="flex gap-2">
              {(Object.entries(VIDEO_QUALITY_BITRATES) as [VideoQuality, number][]).map(([q, bitrate]) => (
                <button
                  key={q}
                  onClick={() => setQuality(q)}
                  className={`flex-1 px-3 py-2 rounded-lg border-2 transition-colors ${
                    quality === q
                      ? 'border-primary-500 bg-primary-900/30'
                      : 'border-dark-600 hover:border-dark-500'
                  }`}
                >
                  <div className="font-medium text-dark-100">{q.toUpperCase()}</div>
                  <div className="text-xs text-dark-400">~{Math.round(bitrate / 1000)} Mbps</div>
                </button>
              ))}
            </div>
          </div>

          {/* Aspect Mode (for 9:16 conversion) */}
          {(aspectRatio === '9:16') && (
            <div>
              <label className="settings-label">Vertical Mode</label>
              <div className="flex gap-2">
                <button
                  onClick={() => setAspectMode('fit')}
                  className={`flex-1 px-3 py-2 rounded-lg border-2 transition-colors ${
                    aspectMode === 'fit'
                      ? 'border-primary-500 bg-primary-900/30'
                      : 'border-dark-600 hover:border-dark-500'
                  }`}
                >
                  <div className="font-medium text-dark-100">Fit (Letterbox)</div>
                  <div className="text-xs text-dark-400">Keep full frame</div>
                </button>
                <button
                  onClick={() => setAspectMode('crop')}
                  className={`flex-1 px-3 py-2 rounded-lg border-2 transition-colors ${
                    aspectMode === 'crop'
                      ? 'border-primary-500 bg-primary-900/30'
                      : 'border-dark-600 hover:border-dark-500'
                  }`}
                >
                  <div className="font-medium text-dark-100">Crop (Fill)</div>
                  <div className="text-xs text-dark-400">Fill frame, crop edges</div>
                </button>
              </div>
            </div>
          )}

          {/* Stream Copy Option */}
          <div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={useStreamCopy}
                onChange={e => setUseStreamCopy(e.target.checked)}
                className="w-4 h-4 rounded border-dark-600 text-primary-600 focus:ring-primary-500"
              />
              <div>
                <p className="font-medium text-dark-100">Stream Copy (Fast)</p>
                <p className="text-xs text-dark-400">Copy without re-encoding (may not be frame-accurate)</p>
              </div>
            </label>
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="flex gap-2">
        <button
          onClick={() => {
            setShowPreview(true);
            videoRef.current?.play();
          }}
          className="btn btn-secondary flex-1"
          disabled={isProcessing}
        >
          ▶️ Preview Selection
        </button>
        <button
          onClick={handleProcess}
          disabled={isProcessing || clipDurationMs < 1000}
          className="btn btn-primary flex-1"
        >
          {isProcessing ? (
            <>
              <span className="animate-spin">⏳</span>
              {jobStatus ? `${jobStatus} (${Math.round(processingProgress * 100)}%)` : `Processing... ${Math.round(processingProgress * 100)}%`}
            </>
          ) : (
            '✂️ Process Clip'
          )}
        </button>
      </div>

      {/* Job Status */}
      {isProcessing && jobStatus && (
        <div className="card bg-primary-900/20 border-primary-500/30">
          <div className="flex items-center gap-2">
            <span className="animate-spin">⏳</span>
            <span className="text-primary-300 text-sm">{jobStatus}</span>
            <div className="flex-1"></div>
            <button
              onClick={() => {
                if (jobId) {
                  chrome.runtime.sendMessage({
                    type: 'CANCEL_JOB',
                    payload: { jobId },
                    timestamp: Date.now(),
                  });
                }
              }}
              className="btn btn-ghost text-sm text-red-400 hover:text-red-300"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Info */}
      <div className="card border-dark-600/50">
        <h4 className="font-medium text-dark-100 mb-2">Tips</h4>
        <ul className="text-sm text-dark-400 space-y-1">
          <li>• Drag the green/red markers to set start/end points</li>
          <li>• Click on the timeline to jump to a position</li>
          <li>• Use 9:16 for YouTube Shorts, 16:9 for regular videos</li>
          <li>• Minimum clip duration: 1 second</li>
          <li>• Processing uses WebCodecs (hardware accelerated)</li>
          <li>• For smart clips, processing uses FFmpeg via companion app</li>
        </ul>
      </div>
    </div>
  );
}