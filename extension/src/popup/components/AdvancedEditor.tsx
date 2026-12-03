/**
 * Advanced Clip Editor Component - Full-featured video editor
 * Supports trimming, cropping, text overlays, subtitles, audio controls, and aspect ratio conversion
 */

import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import type { CapturedClip, SmartClip, AspectRatio, VideoQuality, AspectRatioMode, TextOverlay, SubtitleSegment, SubtitleStyle, CropSettings, AudioSettings, ClipEditorConfig } from '@shared/types.js';
import { formatDuration } from '@shared/utils.js';
import { ASPECT_RATIOS, VIDEO_QUALITY_BITRATES, EDITOR_DEFAULTS, ASPECT_MODES_LABELS, FONT_FAMILIES } from '@shared/constants.js';

interface AdvancedEditorProps {
  clip: CapturedClip | SmartClip;
  onUpdate: (clipId: string, updates: Partial<any>) => void;
  onClose: () => void;
  isSmartClip?: boolean;
  sessionId?: string;
}

export function AdvancedEditor({ clip, onUpdate, onClose, isSmartClip = false, sessionId }: AdvancedEditorProps) {
  if (!clip) {
    return (
      <div className="card text-center p-8 space-y-4">
        <div className="text-4xl">🎬</div>
        <h3 className="text-lg font-semibold text-dark-100">No Clip Selected</h3>
        <p className="text-sm text-dark-400">
          Capture or select a clip from the Clips tab first, then open it in the Advanced Editor to crop, overlay text, or customize subtitles.
        </p>
        <button onClick={onClose} className="btn btn-primary text-sm px-4 py-2">
          View Clips
        </button>
      </div>
    );
  }

  const initialStartMs = 'startMs' in clip ? clip.startMs : 0;
  const initialEndMs = 'endMs' in clip ? clip.endMs : ((clip as any).requestedPreEventMs + (clip as any).postEventDurationMs);
  const durationMs = 'durationMs' in clip ? clip.durationMs : ((clip as any).requestedPreEventMs + (clip as any).postEventDurationMs);
  const clipTitle = 'title' in clip ? (clip.title || clip.videoTitle) : ((clip as any).customTitle || clip.videoTitle);
  const clipVideoBlob = 'videoBlob' in clip ? clip.videoBlob : undefined;

  // Core trim state
  const [startMs, setStartMs] = useState(initialStartMs);
  const [endMs, setEndMs] = useState(initialEndMs);

  // Output settings
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(clipTitle?.includes('Short') ? '9:16' : '16:9');
  const [aspectMode, setAspectMode] = useState<AspectRatioMode>('fit');
  const [quality, setQuality] = useState<VideoQuality>('720p');
  const [useStreamCopy, setUseStreamCopy] = useState(false);

  // Crop settings
  const [crop, setCrop] = useState<{ enabled: boolean; x: number; y: number; width: number; height: number; unit: 'percent' | 'pixels' }>({
    enabled: false,
    x: 0,
    y: 0,
    width: 100,
    height: 100,
    unit: 'percent',
  });

  // Text overlays
  const [textOverlays, setTextOverlays] = useState<{
    id: string;
    text: string;
    fontSize: number;
    fontFamily: string;
    color: string;
    backgroundColor?: string;
    backgroundOpacity: number;
    outlineColor?: string;
    outlineWidth: number;
    shadowColor?: string;
    shadowBlur: number;
    shadowOffsetX: number;
    shadowOffsetY: number;
    x: number;
    y: number;
    startMs: number;
    endMs: number;
    alignment: 'left' | 'center' | 'right';
    rotation: number;
    opacity: number;
  }[]>([]);

  const [editingTextOverlayId, setEditingTextOverlayId] = useState<string | null>(null);

  // Subtitles
  const [subtitles, setSubtitles] = useState<{
    id: string;
    text: string;
    startMs: number;
    endMs: number;
  }[]>([]);

  const [subtitleStyle, setSubtitleStyle] = useState({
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
  });

  const [subtitlesEnabled, setSubtitlesEnabled] = useState(false);
  const [editingSubtitleId, setEditingSubtitleId] = useState<string | null>(null);

  // Audio settings
  const [audio, setAudio] = useState({
    volume: 1,
    mute: false,
    fadeInMs: 0,
    fadeOutMs: 0,
    normalizeAudio: false,
  });

  // Processing state
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingProgress, setProcessingProgress] = useState(0);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [showPreview, setShowPreview] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<string | null>(null);

  // Preview state
  const [previewTimestampMs, setPreviewTimestampMs] = useState(0);

  // Refs
  const videoRef = useRef<HTMLVideoElement>(null);
  const startMarkerRef = useRef<HTMLButtonElement>(null);
  const endMarkerRef = useRef<HTMLButtonElement>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const isDraggingStart = useRef(false);
  const isDraggingEnd = useRef(false);
  const isDraggingCrop = useRef(false);
  const cropDragStart = useRef({ x: 0, y: 0 });

  const clipDurationMs = endMs - startMs;

  // Derived values
  const startPercent = (startMs / durationMs) * 100;
  const endPercent = (endMs / durationMs) * 100;
  const selectionWidth = endPercent - startPercent;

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

  // Text overlay handlers
  const addTextOverlay = useCallback(() => {
    const newOverlay = {
      id: `text_${Date.now()}`,
      text: 'New Text',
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
      startMs: startMs,
      endMs: endMs,
      alignment: 'center' as const,
      rotation: 0,
      opacity: 1,
    };
    setTextOverlays(prev => [...prev, newOverlay]);
    setEditingTextOverlayId(newOverlay.id);
  }, [startMs, endMs]);

  const removeTextOverlay = useCallback((id: string) => {
    setTextOverlays(prev => prev.filter(o => o.id !== id));
  }, []);

  const updateTextOverlay = useCallback((id: string, updates: Partial<any>) => {
    setTextOverlays(prev => prev.map(o => o.id === id ? { ...o, ...updates } : o));
  }, []);

  const handleTextOverlayChange = (id: string, field: string, value: any) => {
    updateTextOverlay(id, { [field]: value });
  };

  // Subtitle handlers
  const addSubtitle = useCallback(() => {
    const newSubtitle = {
      id: `sub_${Date.now()}`,
      text: 'New subtitle',
      startMs: startMs,
      endMs: startMs + 3000,
    };
    setSubtitles(prev => [...prev, newSubtitle]);
    setEditingSubtitleId(newSubtitle.id);
  }, [startMs]);

  const removeSubtitle = useCallback((id: string) => {
    setSubtitles(prev => prev.filter(s => s.id !== id));
  }, []);

  const updateSubtitle = useCallback((id: string, updates: Partial<any>) => {
    setSubtitles(prev => prev.map(s => s.id === id ? { ...s, ...updates } : s));
  }, []);

  // Subtitle style handlers
  const handleSubtitleStyleChange = (field: string, value: any) => {
    setSubtitleStyle(prev => ({ ...prev, [field]: value }));
  };

  // Audio handlers
  const handleAudioChange = (field: string, value: any) => {
    setAudio(prev => ({ ...prev, [field]: value }));
  };

  // Crop handlers
  const handleCropChange = (field: string, value: any) => {
    setCrop(prev => ({ ...prev, [field]: value }));
  };

  // Process clip
  const handleProcess = async () => {
    if (isSmartClip && sessionId) {
      try {
        setIsProcessing(true);
        setProcessingProgress(0);
        setJobStatus('Creating job...');

        const response = await chrome.runtime.sendMessage({
          type: 'CREATE_JOB',
          payload: {
            type: 'trim',
            inputPath: '',
            outputPath: '',
            params: {
              clipId: clip.id,
              startMs,
              endMs,
              crop: crop.enabled ? crop : undefined,
              textOverlays: textOverlays,
              subtitles: subtitlesEnabled ? subtitles : [],
              subtitleStyle,
              audio,
              aspectRatio,
              aspectMode,
              quality,
              useStreamCopy,
            },
          },
          timestamp: Date.now(),
        });

        if (response?.success && response.jobId) {
          setJobId(response.jobId);
          setJobStatus('Job created, waiting...');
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

  if (!isSmartClip && !clipVideoBlob) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-medium text-dark-100">Advanced Editor</h3>
          <button onClick={onClose} className="btn btn-ghost">Close</button>
        </div>
        <div className="empty-state">
          <div className="empty-state-icon">📹</div>
          <h3 className="empty-state-title">No Video Data</h3>
          <p className="empty-state-text">This clip doesn't have video data to edit</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h3 className="font-medium text-dark-100">Advanced Editor</h3>
        <button onClick={onClose} className="btn btn-ghost">Close</button>
      </div>

      {/* Video Preview */}
      <div className="video-preview relative">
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
            <div className="grid grid-cols-4 gap-2">
              {(['9:16', '16:9', '1:1', '4:5'] as const).map(ratio => (
                <button
                  key={ratio}
                  onClick={() => setAspectRatio(ratio as AspectRatio)}
                  className={`p-3 rounded-lg border-2 transition-colors ${
                    aspectRatio === ratio
                      ? 'border-primary-500 bg-primary-900/30'
                      : 'border-dark-600 hover:border-dark-500'
                  }`}
                >
                  <div className="font-medium text-dark-100">{ratio}</div>
                  <div className="text-xs text-dark-400">
                    {ASPECT_RATIOS[ratio as AspectRatio]?.label || ratio}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Aspect Mode (for 9:16) */}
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

          {/* Crop Settings */}
          <div>
            <label className="flex items-center gap-2 cursor-pointer mb-2">
              <input
                type="checkbox"
                checked={crop.enabled}
                onChange={e => handleCropChange('enabled', e.target.checked)}
                className="w-4 h-4 rounded border-dark-600 text-primary-600 focus:ring-primary-500"
              />
              <span className="font-medium text-dark-100">Enable Crop</span>
            </label>
            {crop.enabled && (
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="settings-label">X Position (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={crop.x}
                    onChange={e => handleCropChange('x', parseFloat(e.target.value))}
                    className="input"
                  />
                </div>
                <div>
                  <label className="settings-label">Y Position (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={crop.y}
                    onChange={e => handleCropChange('y', parseFloat(e.target.value))}
                    className="input"
                  />
                </div>
                <div>
                  <label className="settings-label">Width (%)</label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={crop.width}
                    onChange={e => handleCropChange('width', parseFloat(e.target.value))}
                    className="input"
                  />
                </div>
                <div>
                  <label className="settings-label">Height (%)</label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={crop.height}
                    onChange={e => handleCropChange('height', parseFloat(e.target.value))}
                    className="input"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Text Overlays */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <label className="settings-label">Text Overlays</label>
              <button onClick={addTextOverlay} className="btn btn-primary text-sm">+ Add Text</button>
            </div>
            {textOverlays.length === 0 && (
              <p className="text-sm text-dark-400 text-center py-4">No text overlays. Click "Add Text" to create one.</p>
            )}
            <div className="space-y-2">
              {textOverlays.map(overlay => (
                <div key={overlay.id} className="card p-3 border-l-4 border-primary-500">
                  <div className="flex items-center justify-between mb-2">
                    <input
                      type="text"
                      value={overlay.text}
                      onChange={e => updateTextOverlay(overlay.id, { text: e.target.value })}
                      className="input flex-1"
                    />
                    <button
                      onClick={() => setEditingTextOverlayId(overlay.id)}
                      className="btn btn-secondary text-xs"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => removeTextOverlay(overlay.id)}
                      className="btn btn-danger text-xs"
                    >
                      Remove
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <label className="block text-dark-400 mb-1">Font Size</label>
                      <input
                        type="number"
                        value={overlay.fontSize}
                        onChange={e => handleTextOverlayChange(overlay.id, 'fontSize', parseInt(e.target.value))}
                        className="input"
                        min="8"
                        max="200"
                      />
                    </div>
                    <div>
                      <label className="block text-dark-400 mb-1">X (%)</label>
                      <input
                        type="number"
                        value={overlay.x}
                        onChange={e => handleTextOverlayChange(overlay.id, 'x', parseFloat(e.target.value))}
                        className="input"
                        min="0"
                        max="100"
                      />
                    </div>
                    <div>
                      <label className="block text-dark-400 mb-1">Y (%)</label>
                      <input
                        type="number"
                        value={overlay.y}
                        onChange={e => handleTextOverlayChange(overlay.id, 'y', parseFloat(e.target.value))}
                        className="input"
                        min="0"
                        max="100"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Subtitles */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <label className="settings-label">Subtitles</label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={subtitlesEnabled}
                  onChange={e => setSubtitlesEnabled(e.target.checked)}
                  className="w-4 h-4 rounded border-dark-600 text-primary-600 focus:ring-primary-500"
                />
                <span className="text-sm text-dark-300">Enable Subtitles</span>
              </label>
            </div>

            {subtitlesEnabled && (
              <div className="space-y-2">
                <div className="flex gap-2 mb-3">
                  <button onClick={addSubtitle} className="btn btn-primary text-sm">+ Add Subtitle</button>
                </div>
                {subtitles.length === 0 && (
                  <p className="text-sm text-dark-400 text-center py-4">No subtitles. Click "Add Subtitle" to create one.</p>
                )}
                <div className="space-y-2">
                  {subtitles.map(subtitle => (
                    <div key={subtitle.id} className="card p-3 border-l-4 border-primary-500">
                      <div className="flex items-center justify-between mb-2">
                        <input
                          type="text"
                          value={subtitle.text}
                          onChange={e => updateSubtitle(subtitle.id, { text: e.target.value })}
                          className="input flex-1"
                          placeholder="Subtitle text"
                        />
                        <button
                          onClick={() => setEditingSubtitleId(subtitle.id)}
                          className="btn btn-secondary text-xs mr-1"
                        >
                          Edit Timing
                        </button>
                        <button
                          onClick={() => removeSubtitle(subtitle.id)}
                          className="btn btn-danger text-xs"
                        >
                          Remove
                        </button>
                      </div>
                      {editingSubtitleId === subtitle.id && (
                        <div className="grid grid-cols-2 gap-2 mt-2">
                          <div>
                            <label className="settings-label">Start Time</label>
                            <input
                              type="text"
                              value={formatDuration(subtitle.startMs)}
                              onChange={e => updateSubtitle(subtitle.id, { startMs: parseTimestamp(e.target.value) })}
                              className="input font-mono text-center"
                            />
                          </div>
                          <div>
                            <label className="settings-label">End Time</label>
                            <input
                              type="text"
                              value={formatDuration(subtitle.endMs)}
                              onChange={e => updateSubtitle(subtitle.id, { endMs: parseTimestamp(e.target.value) })}
                              className="input font-mono text-center"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                  <div className="mt-3">
                    <label className="settings-label">Subtitle Style</label>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="settings-label">Font Size</label>
                        <input
                          type="number"
                          value={subtitleStyle.fontSize}
                          onChange={e => handleSubtitleStyleChange('fontSize', parseInt(e.target.value))}
                          className="input"
                          min="12"
                          max="72"
                        />
                      </div>
                      <div>
                        <label className="settings-label">Font Color</label>
                        <input
                          type="color"
                          value={subtitleStyle.color}
                          onChange={e => handleSubtitleStyleChange('color', e.target.value)}
                          className="input h-10"
                        />
                      </div>
                      <div>
                        <label className="settings-label">Background</label>
                        <input
                          type="color"
                          value={subtitleStyle.backgroundColor}
                          onChange={e => handleSubtitleStyleChange('backgroundColor', e.target.value)}
                          className="input h-10"
                        />
                      </div>
                      <div>
                        <label className="settings-label">BG Opacity</label>
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step="0.1"
                          value={subtitleStyle.backgroundOpacity}
                          onChange={e => handleSubtitleStyleChange('backgroundOpacity', parseFloat(e.target.value))}
                          className="w-full"
                        />
                      </div>
                      <div>
                        <label className="settings-label">Alignment</label>
                        <select
                          value={subtitleStyle.alignment}
                          onChange={e => handleSubtitleStyleChange('alignment', e.target.value as any)}
                          className="input"
                        >
                          <option value="left">Left</option>
                          <option value="center">Center</option>
                          <option value="right">Right</option>
                        </select>
                      </div>
                      <div>
                        <label className="settings-label">Position</label>
                        <select
                          value={subtitleStyle.verticalPosition}
                          onChange={e => handleSubtitleStyleChange('verticalPosition', e.target.value as any)}
                          className="input"
                        >
                          <option value="top">Top</option>
                          <option value="middle">Middle</option>
                          <option value="bottom">Bottom</option>
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Audio Settings */}
          <div>
            <label className="settings-label">Audio Settings</label>
            <div className="space-y-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={audio.mute}
                  onChange={e => handleAudioChange('mute', e.target.checked)}
                  className="w-4 h-4 rounded border-dark-600 text-primary-600 focus:ring-primary-500"
                />
                <span className="text-dark-300">Mute Audio</span>
              </label>
              {!audio.mute && (
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="settings-label">Volume</label>
                    <input
                      type="range"
                      min="0"
                      max="2"
                      step="0.1"
                      value={audio.volume}
                      onChange={e => handleAudioChange('volume', parseFloat(e.target.value))}
                      className="w-full"
                    />
                    <p className="text-xs text-dark-400 mt-1">{Math.round(audio.volume * 100)}%</p>
                  </div>
                  <div>
                    <label className="settings-label">Fade In (ms)</label>
                    <input
                      type="number"
                      min="0"
                      max="10000"
                      value={audio.fadeInMs}
                      onChange={e => handleAudioChange('fadeInMs', parseInt(e.target.value))}
                      className="input"
                    />
                  </div>
                  <div>
                    <label className="settings-label">Fade Out (ms)</label>
                    <input
                      type="number"
                      min="0"
                      max="10000"
                      value={audio.fadeOutMs}
                      onChange={e => handleAudioChange('fadeOutMs', parseInt(e.target.value))}
                      className="input"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={audio.normalizeAudio}
                      onChange={e => handleAudioChange('normalizeAudio', e.target.checked)}
                      className="w-4 h-4 rounded border-dark-600 text-primary-600 focus:ring-primary-500"
                    />
                    <span className="text-dark-300">Normalize Audio</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Quality & Encoding */}
          <div>
            <label className="settings-label">Video Quality</label>
            <div className="flex gap-2">
              {(['1080p', '720p', '480p'] as const).map(q => (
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
                  <div className="text-xs text-dark-400">~{Math.round(VIDEO_QUALITY_BITRATES[q] / 1000)} Mbps</div>
                </button>
              ))}
            </div>
          </div>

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
          <li>• For smart clips, processing uses FFmpeg via companion app</li>
          <li>• Text overlays and subtitles are rendered during export</li>
        </ul>
      </div>
    </div>
  );
}

function parseTimestamp(timestamp: string): number {
  const parts = timestamp.split(':').map(Number);
  if (parts.length === 3) return (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000;
  if (parts.length === 2) return (parts[0] * 60 + parts[1]) * 1000;
  return 0;
}