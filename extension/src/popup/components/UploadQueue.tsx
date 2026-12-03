/**
 * Upload Queue Component - YouTube upload management
 */

import { useState, useCallback } from 'react';
import type { CapturedClip, UserSettings } from '@shared/types.js';
import { formatDuration, formatBytes } from '@shared/utils.js';

interface UploadQueueProps {
  clips: CapturedClip[];
  onUpdate: (clipId: string, updates: Partial<CapturedClip>) => void;
  settings: UserSettings;
}

export function UploadQueue({ clips, onUpdate, settings }: UploadQueueProps) {
  const [uploadingClipId, setUploadingClipId] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<Record<string, number>>({});

  const readyClips = clips.filter(c => c.status === 'ready');
  const uploadingClips = clips.filter(c => c.status === 'uploading');
  const uploadedClips = clips.filter(c => c.status === 'uploaded');

  const handleUpload = useCallback(async (clip: CapturedClip) => {
    if (!clip.videoBlob) {
      alert('No video data to upload');
      return;
    }

    try {
      setUploadingClipId(clip.id);
      setUploadProgress(prev => ({ ...prev, [clip.id]: 0 }));
      onUpdate(clip.id, { status: 'uploading' });

      // Simulate progress updates (real implementation uses resumable upload)
      const progressInterval = setInterval(() => {
        setUploadProgress(prev => ({
          ...prev,
          [clip.id]: Math.min(99, (prev[clip.id] ?? 0) + Math.random() * 10),
        }));
      }, 500);

      const response = await chrome.runtime.sendMessage({
        type: 'UPLOAD_CLIP',
        payload: {
          clipId: clip.id,
          title: clip.title ?? 'Untitled Clip',
          description: clip.description ?? '',
          tags: settings.uploadTags ?? [],
          privacyStatus: settings.youtubeUploadPrivacy ?? 'unlisted',
          isShort: clip.durationMs <= 60000, // Under 60s = Short
        },
        timestamp: Date.now(),
      });

      clearInterval(progressInterval);

      if (response?.success) {
        setUploadProgress(prev => ({ ...prev, [clip.id]: 100 }));
        onUpdate(clip.id, {
          status: 'uploaded',
          videoUrl: response.videoUrl,
        });
      } else {
        throw new Error(response?.error?.message ?? 'Upload failed');
      }
    } catch (error) {
      onUpdate(clip.id, { status: 'failed' });
      alert(`Upload failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    } finally {
      setUploadingClipId(null);
      setTimeout(() => setUploadProgress(prev => {
        const next = { ...prev };
        delete next[clip.id];
        return next;
      }), 2000);
    }
  }, [onUpdate, settings]);

  if (clips.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-state-icon">📤</div>
        <h3 className="empty-state-title">No Clips to Upload</h3>
        <p className="empty-state-text">Create and process clips first, then upload them to YouTube</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Upload Status Summary */}
      <div className="grid grid-cols-3 gap-2">
        <StatCard title="Ready" value={readyClips.length} color="green" />
        <StatCard title="Uploading" value={uploadingClips.length} color="yellow" />
        <StatCard title="Uploaded" value={uploadedClips.length} color="blue" />
      </div>

      {/* Upload Settings */}
      <div className="card">
        <h4 className="font-medium text-dark-100 mb-3">Upload Settings</h4>
        <div className="space-y-3 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-dark-400">Privacy</span>
            <span className="badge badge-primary">{settings.youtubeUploadPrivacy ?? 'unlisted'}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-dark-400">Tags</span>
            <span className="badge badge-neutral">{settings.uploadTags?.length ?? 0} tags</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-dark-400">Auto-detect Shorts</span>
            <span className="badge badge-neutral">≤ 60s</span>
          </div>
        </div>
        <p className="text-xs text-dark-500 mt-2">Change in Settings tab</p>
      </div>

      {/* Ready to Upload */}
      {readyClips.length > 0 && (
        <div className="space-y-3">
          <h4 className="font-medium text-dark-100">Ready to Upload ({readyClips.length})</h4>
          <div className="space-y-2 max-h-[300px] overflow-y-auto">
            {readyClips.map(clip => (
              <UploadClipCard
                key={clip.id}
                clip={clip}
                isUploading={uploadingClipId === clip.id}
                progress={uploadProgress[clip.id] ?? 0}
                onUpload={() => handleUpload(clip)}
              />
            ))}
          </div>
        </div>
      )}

      {/* Uploading */}
      {uploadingClips.length > 0 && (
        <div className="space-y-3">
          <h4 className="font-medium text-dark-100">Uploading ({uploadingClips.length})</h4>
          <div className="space-y-2 max-h-[200px] overflow-y-auto">
            {uploadingClips.map(clip => (
              <UploadClipCard
                key={clip.id}
                clip={clip}
                isUploading={true}
                progress={uploadProgress[clip.id] ?? 0}
                onUpload={() => {}}
              />
            ))}
          </div>
        </div>
      )}

      {/* Uploaded */}
      {uploadedClips.length > 0 && (
        <div className="space-y-3">
          <h4 className="font-medium text-dark-100">Uploaded ({uploadedClips.length})</h4>
          <div className="space-y-2 max-h-[200px] overflow-y-auto">
            {uploadedClips.map(clip => (
              <UploadedClipCard key={clip.id} clip={clip} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function UploadClipCard({ clip, isUploading, progress, onUpload }: {
  clip: CapturedClip;
  isUploading: boolean;
  progress: number;
  onUpload: () => void;
}) {
  return (
    <div className="card relative">
      <div className="flex items-start gap-3">
        {clip.thumbnailBlob && (
          <img
            src={URL.createObjectURL(clip.thumbnailBlob)}
            alt=""
            className="w-16 h-9 object-cover rounded flex-shrink-0"
          />
        )}
        <div className="flex-1 min-w-0">
          <p className="font-medium text-dark-100 truncate">{clip.title}</p>
          <p className="text-xs text-dark-400">
            {formatDuration(clip.durationMs)} • {formatBytes(clip.videoBlob?.size ?? 0)}
          </p>
          {isUploading && (
            <div className="mt-2">
              <div className="progress-bar">
                <div
                  className="progress-fill"
                  style={{ width: `${progress}%` }}
                ></div>
              </div>
              <p className="text-xs text-dark-400 mt-1">{Math.round(progress)}%</p>
            </div>
          )}
        </div>
        {!isUploading && (
          <button
            onClick={onUpload}
            className="btn btn-primary whitespace-nowrap"
            disabled={isUploading}
          >
            {isUploading ? '⏳' : '📤 Upload'}
          </button>
        )}
      </div>
    </div>
  );
}

function UploadedClipCard({ clip }: { clip: CapturedClip }) {
  return (
    <div className="card">
      <div className="flex items-center gap-3">
        {clip.thumbnailBlob && (
          <img
            src={URL.createObjectURL(clip.thumbnailBlob)}
            alt=""
            className="w-16 h-9 object-cover rounded flex-shrink-0"
          />
        )}
        <div className="flex-1 min-w-0">
          <p className="font-medium text-dark-100 truncate">{clip.title}</p>
          <p className="text-xs text-dark-400">
            {formatDuration(clip.durationMs)} • Uploaded
          </p>
        </div>
        {clip.videoUrl && (
          <a
            href={clip.videoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-secondary text-xs"
          >
            View
          </a>
        )}
      </div>
    </div>
  );
}

function StatCard({ title, value, color }: { title: string; value: number; color: string }) {
  const colors: Record<string, string> = {
    green: 'text-green-400 bg-green-900/30',
    yellow: 'text-yellow-400 bg-yellow-900/30',
    blue: 'text-blue-400 bg-blue-900/30',
    primary: 'text-primary-400 bg-primary-900/30',
  };

  return (
    <div className={`card p-3 text-center ${colors[color] ?? ''}`}>
      <div className="text-2xl font-bold text-dark-100">{value}</div>
      <div className="text-xs text-dark-400">{title}</div>
    </div>
  );
}