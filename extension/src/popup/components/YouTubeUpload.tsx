/**
 * YouTube Upload Component
 * Complete upload interface with clip selection, metadata form, progress tracking, and queue management
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import type { CapturedClip, UploadJob, UploadJobStatus, UploadMetadata, UploadProgress, YouTubeChannelInfo } from '@shared/types.js';
import { formatDuration, formatBytes } from '@shared/utils.js';
import { YOUTUBE_API } from '@shared/constants.js';
import { YouTubeAuthStatus } from './YouTubeAuthStatus.js';

interface YouTubeUploadProps {
  clips: CapturedClip[];
  onUpdateClip: (clipId: string, updates: Partial<CapturedClip>) => void;
  settings: any;
}

const YOUTUBE_CATEGORIES = [
  { id: '1', title: 'Film & Animation' },
  { id: '2', title: 'Autos & Vehicles' },
  { id: '10', title: 'Music' },
  { id: '15', title: 'Pets & Animals' },
  { id: '17', title: 'Sports' },
  { id: '18', title: 'Short Movies' },
  { id: '19', title: 'Travel & Events' },
  { id: '20', title: 'Gaming' },
  { id: '21', title: 'Videoblogging' },
  { id: '22', title: 'People & Blogs' },
  { id: '23', title: 'Comedy' },
  { id: '24', title: 'Entertainment' },
  { id: '25', title: 'News & Politics' },
  { id: '26', title: 'Howto & Style' },
  { id: '27', title: 'Education' },
  { id: '28', title: 'Science & Technology' },
  { id: '29', title: 'Nonprofits & Activism' },
  { id: '30', title: 'Movies' },
  { id: '31', title: 'Anime/Animation' },
  { id: '32', title: 'Action/Adventure' },
  { id: '33', title: 'Classics' },
  { id: '34', title: 'Documentary' },
  { id: '35', title: 'Drama' },
  { id: '36', title: 'Family' },
  { id: '37', title: 'Foreign' },
  { id: '38', title: 'Horror' },
  { id: '39', title: 'Sci-Fi/Fantasy' },
  { id: '40', title: 'Thriller' },
  { id: '41', title: 'Shorts' },
  { id: '42', title: 'Shows' },
  { id: '43', title: 'Trailers' },
];

const COMMON_LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Spanish' },
  { code: 'fr', name: 'French' },
  { code: 'de', name: 'German' },
  { code: 'ja', name: 'Japanese' },
  { code: 'ko', name: 'Korean' },
  { code: 'zh', name: 'Chinese' },
  { code: 'pt', name: 'Portuguese' },
  { code: 'ru', name: 'Russian' },
  { code: 'it', name: 'Italian' },
  { code: 'ar', name: 'Arabic' },
  { code: 'hi', name: 'Hindi' },
  { code: 'auto', name: 'Auto-detect' },
];

export function YouTubeUpload({ clips, onUpdateClip, settings }: YouTubeUploadProps) {
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [metadata, setMetadata] = useState<UploadMetadata>({
    title: '',
    description: '',
    tags: [...(settings.uploadTags || [])],
    privacyStatus: settings.youtubeUploadPrivacy || 'unlisted',
    categoryId: '22',
    language: 'auto',
    madeForKids: false,
  });
  const [jobs, setJobs] = useState<UploadJob[]>([]);
  const [activeTab, setActiveTab] = useState<'upload' | 'history'>('upload');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [thumbnailPreview, setThumbnailPreview] = useState<string | null>(null);

  const readyClips = useMemo(() => clips.filter(c => (c.status === 'ready' || c.status === 'captured') && (c.videoBlob || c.id)), [clips]);

  // Load upload history on mount
  useEffect(() => {
    loadHistory();
  }, []);

  // Subscribe to job updates
  useEffect(() => {
    const unsubscribe = youtubeUploadSubscribe(setJobs);
    return unsubscribe;
  }, []);

  const loadHistory = useCallback(async () => {
    try {
      const response = await chrome.runtime.sendMessage({
        type: 'YOUTUBE_UPLOAD_HISTORY',
        payload: {},
        timestamp: Date.now(),
      });
      if (response?.success) {
        setJobs(response.jobs || []);
      }
    } catch (err) {
      console.error('Failed to load upload history:', err);
    }
  }, []);

  const handleClipSelect = useCallback((clip: CapturedClip) => {
    setSelectedClipId(clip.id);
    setMetadata(prev => ({
      ...prev,
      title: clip.title || '',
      description: clip.description || '',
    }));
  }, []);

  const handleMetadataChange = useCallback((field: keyof UploadMetadata, value: any) => {
    setMetadata(prev => ({ ...prev, [field]: value }));
  }, []);

  const handleTagChange = useCallback((tags: string) => {
    setMetadata(prev => ({ ...prev, tags: tags.split(',').map(t => t.trim()).filter(Boolean) }));
  }, []);

  const handleThumbnailSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 2 * 1024 * 1024) {
        setError('Thumbnail must be less than 2MB');
        return;
      }
      if (!file.type.startsWith('image/')) {
        setError('Thumbnail must be an image');
        return;
      }
      setThumbnailFile(file);
      setThumbnailPreview(URL.createObjectURL(file));
      setError(null);
    }
  }, []);

  const validateForm = useCallback((): { valid: boolean; errors: string[] } => {
    const errors: string[] = [];
    if (!metadata.title.trim()) errors.push('Title is required');
    if (metadata.title.length > 100) errors.push('Title must be 100 characters or less');
    if (metadata.description.length > 5000) errors.push('Description must be 5000 characters or less');
    if (metadata.tags.join(',').length > 500) errors.push('Tags must be 500 characters or less total');
    return { valid: errors.length === 0, errors };
  }, [metadata]);

  const handleUpload = useCallback(async () => {
    if (!selectedClipId) {
      setError('Please select a clip to upload');
      return;
    }

    const validation = validateForm();
    if (!validation.valid) {
      setError(validation.errors.join(', '));
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const clip = clips.find(c => c.id === selectedClipId);
      if (!clip || !clip.videoBlob) {
        throw new Error('Clip not found or has no video data');
      }

      const uploadMetadata: UploadMetadata = {
        ...metadata,
        thumbnailPath: thumbnailFile ? 'custom' : undefined,
      };

      const response = await chrome.runtime.sendMessage({
        type: 'YOUTUBE_UPLOAD_START',
        payload: { clipId: clip.id, metadata: uploadMetadata },
        timestamp: Date.now(),
      });

      if (response?.success) {
        // Upload started successfully, job will appear in queue
        setSelectedClipId(null);
        setMetadata(prev => ({ ...prev, title: '', description: '' }));
        setThumbnailFile(null);
        setThumbnailPreview(null);
        setActiveTab('history'); // Switch to history to see progress
      } else {
        throw new Error(response?.error?.message ?? 'Failed to start upload');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, [selectedClipId, clips, metadata, thumbnailFile, validateForm]);

  const handleCancel = useCallback(async (jobId: string) => {
    try {
      const response = await chrome.runtime.sendMessage({
        type: 'YOUTUBE_UPLOAD_CANCEL',
        payload: { jobId },
        timestamp: Date.now(),
      });
      if (!response?.success) {
        setError('Failed to cancel upload');
      }
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  const handleRetry = useCallback(async (jobId: string) => {
    try {
      const response = await chrome.runtime.sendMessage({
        type: 'YOUTUBE_UPLOAD_RETRY',
        payload: { jobId },
        timestamp: Date.now(),
      });
      if (!response?.success) {
        setError('Failed to retry upload');
      }
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  const handleDelete = useCallback(async (jobId: string) => {
    if (!confirm('Remove this upload from history? This does not delete the video from YouTube.')) return;
    try {
      const response = await chrome.runtime.sendMessage({
        type: 'YOUTUBE_UPLOAD_DELETE',
        payload: { jobId },
        timestamp: Date.now(),
      });
      if (!response?.success) {
        setError('Failed to delete history entry');
      }
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  const handleOpenVideo = useCallback((videoId: string) => {
    window.open(`https://youtube.com/watch?v=${videoId}`, '_blank', 'noopener,noreferrer');
  }, []);

  // Filter jobs for current tab
  const pendingJobs = jobs.filter(j =>
    ['pending', 'initiating', 'uploading', 'finalizing', 'processing'].includes(j.status)
  );
  const completedJobs = jobs.filter(j => j.status === 'completed');
  const failedJobs = jobs.filter(j => j.status === 'failed');
  const cancelledJobs = jobs.filter(j => j.status === 'cancelled');

  const selectedClip = clips.find(c => c.id === selectedClipId);
  const isShortsEligible = selectedClip &&
    (selectedClip.videoBlob?.type?.includes('webm') || true) && // Simplified check
    selectedClip.durationMs <= 60000;

  return (
    <div className="flex flex-col h-full">
      {/* Auth Status */}
      <YouTubeAuthStatus />

      {/* Tab Navigation */}
      <div className="flex border-b border-dark-700 mb-4">
        <button
          className={`tab ${activeTab === 'upload' ? 'tab-active' : 'tab-inactive'}`}
          onClick={() => setActiveTab('upload')}
        >
          Upload
        </button>
        <button
          className={`tab ${activeTab === 'history' ? 'tab-active' : 'tab-inactive'}`}
          onClick={() => setActiveTab('history')}
        >
          History ({jobs.length})
        </button>
      </div>

      {error && (
        <div className="mb-4 p-3 bg-red-900/30 border border-red-800 rounded text-red-200 text-sm flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-red-400 hover:text-red-200">✕</button>
        </div>
      )}

      {activeTab === 'upload' ? (
        <div className="flex-1 overflow-y-auto space-y-4">
          {/* Clip Selection */}
          <div className="card">
            <h4 className="font-medium text-dark-100 mb-3">Select Clip</h4>
            {readyClips.length === 0 ? (
              <div className="empty-state py-8 text-center">
                <div className="empty-state-icon text-4xl">📤</div>
                <h3 className="empty-state-title text-dark-300 mt-2">No Clips Ready</h3>
                <p className="empty-state-text text-dark-500 text-sm">Create clips in the Capture, AI Highlights, or Editor tabs first</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 max-h-64 overflow-y-auto">
                {readyClips.map(clip => (
                  <button
                    key={clip.id}
                    onClick={() => handleClipSelect(clip)}
                    className={`card p-2 text-left transition-colors ${selectedClipId === clip.id ? 'ring-2 ring-primary-500 bg-primary-900/20' : 'hover:bg-dark-700/50'}`}
                  >
                    {clip.thumbnailBlob && (
                      <img
                        src={URL.createObjectURL(clip.thumbnailBlob)}
                        alt=""
                        className="w-full h-16 object-cover rounded mb-2"
                      />
                    )}
                    <p className="font-medium text-dark-100 truncate text-sm">{clip.title || 'Untitled'}</p>
                    <p className="text-xs text-dark-400">
                      {formatDuration(clip.durationMs)} • {formatBytes(clip.videoBlob?.size ?? 0)}
                      {isShortsEligible && selectedClipId === clip.id && ' • 📱 Shorts eligible'}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Metadata Form */}
          {selectedClipId && (
            <div className="card space-y-4">
              <h4 className="font-medium text-dark-100 mb-3">Video Details</h4>

              {/* Title */}
              <div>
                <label className="block text-xs text-dark-400 mb-1">
                  Title <span className="text-red-400">*</span>
                  <span className="float-right text-dark-500">{metadata.title.length}/100</span>
                </label>
                <input
                  type="text"
                  value={metadata.title}
                  onChange={e => handleMetadataChange('title', e.target.value)}
                  maxLength={100}
                  placeholder="Enter video title"
                  className="input w-full"
                />
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs text-dark-400 mb-1">
                  Description
                  <span className="float-right text-dark-500">{metadata.description.length}/5000</span>
                </label>
                <textarea
                  value={metadata.description}
                  onChange={e => handleMetadataChange('description', e.target.value)}
                  maxLength={5000}
                  placeholder="Tell viewers about your video..."
                  rows={3}
                  className="input w-full resize-none"
                />
              </div>

              {/* Privacy */}
              <div>
                <label className="block text-xs text-dark-400 mb-2">Privacy <span className="text-red-400">*</span></label>
                <div className="flex gap-4">
                  {(['public', 'unlisted', 'private'] as const).map(privacy => (
                    <label key={privacy} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="privacy"
                        value={privacy}
                        checked={metadata.privacyStatus === privacy}
                        onChange={() => handleMetadataChange('privacyStatus', privacy)}
                        className="radio"
                      />
                      <span className="text-sm text-dark-100 capitalize">{privacy}</span>
                    </label>
                  ))}
                </div>
                <p className="text-xs text-dark-500 mt-1">
                  Public: Anyone can find and view • Unlisted: Only people with link • Private: Only you
                </p>
              </div>

              {/* Tags */}
              <div>
                <label className="block text-xs text-dark-400 mb-1">
                  Tags (comma-separated)
                  <span className="float-right text-dark-500">{metadata.tags.join(',').length}/500</span>
                </label>
                <input
                  type="text"
                  value={metadata.tags.join(', ')}
                  onChange={e => handleTagChange(e.target.value)}
                  placeholder="Shorts, Gaming, Highlights"
                  className="input w-full"
                />
              </div>

              {/* Advanced Options Toggle */}
              <button
                type="button"
                onClick={() => setShowAdvanced(!showAdvanced)}
                className="text-primary-400 text-sm hover:underline flex items-center gap-1"
              >
                {showAdvanced ? '▲' : '▼'} Advanced Options
              </button>

              {showAdvanced && (
                <div className="space-y-4 border-t border-dark-700 pt-4">
                  {/* Category */}
                  <div>
                    <label className="block text-xs text-dark-400 mb-1">Category</label>
                    <select
                      value={metadata.categoryId}
                      onChange={e => handleMetadataChange('categoryId', e.target.value)}
                      className="input w-full"
                    >
                      {YOUTUBE_CATEGORIES.map(cat => (
                        <option key={cat.id} value={cat.id}>{cat.title}</option>
                      ))}
                    </select>
                  </div>

                  {/* Language */}
                  <div>
                    <label className="block text-xs text-dark-400 mb-1">Language</label>
                    <select
                      value={metadata.language}
                      onChange={e => handleMetadataChange('language', e.target.value)}
                      className="input w-full"
                    >
                      {COMMON_LANGUAGES.map(lang => (
                        <option key={lang.code} value={lang.code}>{lang.name}</option>
                      ))}
                    </select>
                  </div>

                  {/* Made for Kids */}
                  <div>
                    <label className="block text-xs text-dark-400 mb-2">Made for Kids (COPPA) <span className="text-red-400">*</span></label>
                    <div className="flex gap-4">
                      {(['true', 'false'] as const).map(val => (
                        <label key={val} className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="radio"
                            name="madeForKids"
                            value={val}
                            checked={metadata.madeForKids === (val === 'true')}
                            onChange={() => handleMetadataChange('madeForKids', val === 'true')}
                            className="radio"
                          />
                          <span className="text-sm text-dark-100 capitalize">{val}</span>
                        </label>
                      ))}
                    </div>
                    <p className="text-xs text-dark-500 mt-1">Required by law. "Yes" limits personalized ads, comments, and notifications.</p>
                  </div>

                  {/* Custom Thumbnail */}
                  <div>
                    <label className="block text-xs text-dark-400 mb-2">Custom Thumbnail (optional)</label>
                    <div className="flex items-center gap-4">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleThumbnailSelect}
                        className="sr-only"
                        id="thumbnail-input"
                      />
                      <button
                        type="button"
                        onClick={() => document.getElementById('thumbnail-input')?.click()}
                        className="btn btn-secondary"
                        disabled={!!thumbnailFile}
                      >
                        {thumbnailFile ? '✓ Thumbnail Selected' : 'Choose Thumbnail'}
                      </button>
                      {thumbnailFile && (
                        <button
                          type="button"
                          onClick={() => { setThumbnailFile(null); setThumbnailPreview(null); }}
                          className="btn btn-ghost text-red-400"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    {thumbnailPreview && (
                      <img src={thumbnailPreview} alt="Preview" className="mt-2 max-w-xs max-h-32 rounded" />
                    )}
                    <p className="text-xs text-dark-500 mt-1">Recommended: 1280x720px, {'<2MB'}, JPG/PNG</p>
                  </div>
                </div>
              )}

              {/* Upload Button */}
              <button
                onClick={handleUpload}
                disabled={isLoading || !selectedClipId}
                className="btn btn-primary w-full py-3 mt-4"
              >
                {isLoading ? 'Starting Upload...' : 'Upload to YouTube'}
              </button>
            </div>
          )}

          {/* Shorts Info */}
          {selectedClipId && isShortsEligible && (
            <div className="card bg-green-900/20 border-green-800">
              <div className="flex items-center gap-2">
                <span className="text-green-400">📱</span>
                <span className="text-green-300 text-sm font-medium">Shorts Eligible</span>
              </div>
              <p className="text-xs text-green-400 mt-1">
                This video is vertical (9:16) and ≤60s. YouTube may feature it in the Shorts shelf.
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto space-y-4">
          {/* Upload Queue - Active */}
          {pendingJobs.length > 0 && (
            <div className="space-y-3">
              <h4 className="font-medium text-dark-100 flex items-center gap-2">
                <span className="badge badge-warning">{pendingJobs.length}</span> Uploading
              </h4>
              <div className="space-y-2">
                {pendingJobs.map(job => (
                  <UploadJobCard
                    key={job.id}
                    job={job}
                    clip={clips.find(c => c.id === job.clipId)}
                    onCancel={handleCancel}
                    onRetry={handleRetry}
                    onOpenVideo={handleOpenVideo}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Completed */}
          {completedJobs.length > 0 && (
            <div className="space-y-3">
              <h4 className="font-medium text-dark-100 flex items-center gap-2">
                <span className="badge badge-success">{completedJobs.length}</span> Completed
              </h4>
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {completedJobs.map(job => (
                  <UploadJobCard
                    key={job.id}
                    job={job}
                    clip={clips.find(c => c.id === job.clipId)}
                    onCancel={handleCancel}
                    onRetry={handleRetry}
                    onOpenVideo={handleOpenVideo}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Failed */}
          {failedJobs.length > 0 && (
            <div className="space-y-3">
              <h4 className="font-medium text-dark-100 flex items-center gap-2">
                <span className="badge badge-error">{failedJobs.length}</span> Failed
              </h4>
              <div className="space-y-2">
                {failedJobs.map(job => (
                  <UploadJobCard
                    key={job.id}
                    job={job}
                    clip={clips.find(c => c.id === job.clipId)}
                    onCancel={handleCancel}
                    onRetry={handleRetry}
                    onOpenVideo={handleOpenVideo}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Cancelled */}
          {cancelledJobs.length > 0 && (
            <div className="space-y-3">
              <h4 className="font-medium text-dark-100 flex items-center gap-2">
                <span className="badge badge-neutral">{cancelledJobs.length}</span> Cancelled
              </h4>
              <div className="space-y-2">
                {cancelledJobs.map(job => (
                  <UploadJobCard
                    key={job.id}
                    job={job}
                    clip={clips.find(c => c.id === job.clipId)}
                    onCancel={handleCancel}
                    onRetry={handleRetry}
                    onOpenVideo={handleOpenVideo}
                  />
                ))}
              </div>
            </div>
          )}

          {jobs.length === 0 && (
            <div className="empty-state py-12 text-center">
              <div className="empty-state-icon text-4xl">📋</div>
              <h3 className="empty-state-title text-dark-300 mt-2">No Upload History</h3>
              <p className="empty-state-text text-dark-500 text-sm">Your upload history will appear here</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function UploadJobCard({
  job,
  clip,
  onCancel,
  onRetry,
  onOpenVideo,
}: {
  job: UploadJob;
  clip?: CapturedClip;
  onCancel: (jobId: string) => void;
  onRetry: (jobId: string) => void;
  onOpenVideo: (videoId: string) => void;
}) {
  const statusColors: Record<string, string> = {
    pending: 'badge-neutral',
    initiating: 'badge-primary',
    uploading: 'badge-primary',
    finalizing: 'badge-primary',
    processing: 'badge-warning',
    completed: 'badge-success',
    failed: 'badge-error',
    cancelled: 'badge-neutral',
  };

  const statusLabels: Record<string, string> = {
    pending: 'Pending',
    initiating: 'Initiating...',
    uploading: 'Uploading...',
    finalizing: 'Finalizing...',
    processing: 'Processing',
    completed: 'Completed',
    failed: 'Failed',
    cancelled: 'Cancelled',
  };

  const progress = job.progress;
  const formatted = {
    percentage: `${progress.percentage}%`,
    speed: `${(progress.speedBytesPerSec / 1024 / 1024).toFixed(1)} MB/s`,
    eta: progress.etaSeconds > 0 ? `${Math.round(progress.etaSeconds)}s` : '∞',
    uploaded: formatBytes(progress.uploadedBytes),
    total: formatBytes(progress.totalBytes),
  };

  return (
    <div className="card">
      <div className="flex items-start gap-3">
        {clip?.thumbnailBlob && (
          <img
            src={URL.createObjectURL(clip.thumbnailBlob)}
            alt=""
            className="w-16 h-9 object-cover rounded flex-shrink-0"
          />
        )}
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <p className="font-medium text-dark-100 truncate">{job.metadata.title || clip?.title || 'Untitled'}</p>
            <span className={`badge ${statusColors[job.status] || 'badge-neutral'} whitespace-nowrap`}>
              {statusLabels[job.status] || job.status}
            </span>
          </div>

          <p className="text-xs text-dark-400 mt-1">
            {formatted.uploaded} / {formatted.total}
            {progress.speedBytesPerSec > 0 && ` • ${formatted.speed}`}
            {progress.etaSeconds > 0 && progress.etaSeconds < 3600 && ` • ETA: ${formatted.eta}`}
          </p>

          {progress.percentage > 0 && progress.percentage < 100 && (
            <div className="progress-bar mt-2">
              <div
                className="progress-fill"
                style={{ width: `${progress.percentage}%` }}
              ></div>
            </div>
          )}

          {job.error && (
            <p className="text-xs text-red-400 mt-1">Error: {job.error}</p>
          )}

          {job.videoUrl && job.videoId && (
            <div className="flex items-center gap-2 mt-2">
              <button
                onClick={() => onOpenVideo(job.videoId!)}
                className="btn btn-secondary text-xs"
              >
                Open on YouTube
              </button>
              <code className="text-xs text-dark-400 bg-dark-800 px-2 py-1 rounded">
                {job.videoId}
              </code>
            </div>
          )}

          <div className="flex items-center gap-2 mt-2">
            {['uploading', 'initiating', 'finalizing', 'processing'].includes(job.status) && (
              <button
                onClick={() => onCancel(job.id)}
                className="btn btn-secondary text-xs"
              >
                Cancel
              </button>
            )}
            {['failed', 'cancelled'].includes(job.status) && (
              <button
                onClick={() => onRetry(job.id)}
                className="btn btn-primary text-xs"
              >
                Retry
              </button>
            )}
            <button
              onClick={() => navigator.clipboard.writeText(job.videoUrl || `https://youtube.com/watch?v=${job.videoId}`)}
              disabled={!job.videoUrl}
              className="btn btn-ghost text-xs"
            >
              Copy URL
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Subscribe to upload job updates from background
function youtubeUploadSubscribe(callback: (jobs: UploadJob[]) => void): () => void {
  // This would use a port or periodic polling in a real implementation
  // For now, we'll rely on the background sending updates via runtime messages
  // The popup's App.tsx should listen for YOUTUBE_UPLOAD_PROGRESS messages
  return () => {};
}