/**
 * Clip List Component - Manage captured clips
 */

import { useState } from 'react';
import type { CapturedClip } from '@shared/types.js';
import { formatDuration, formatBytes } from '@shared/utils.js';

function getStatusBadge(status: CapturedClip['status']) {
  switch (status) {
    case 'capturing': return <span className="badge badge-warning">Capturing</span>;
    case 'captured': return <span className="badge badge-neutral">Captured</span>;
    case 'processing': return <span className="badge badge-primary">Processing</span>;
    case 'ready': return <span className="badge badge-success">Ready</span>;
    case 'uploading': return <span className="badge badge-warning">Uploading</span>;
    case 'uploaded': return <span className="badge badge-primary">Uploaded</span>;
    case 'failed': return <span className="badge badge-danger">Failed</span>;
  }
}

interface ClipListProps {
  clips: CapturedClip[];
  onUpdate: (clipId: string, updates: Partial<CapturedClip>) => void;
  onDelete: (clipId: string) => void;
  onSelect: (clip: CapturedClip | null) => void;
  onEdit: (clip: CapturedClip) => void;
  onDownload?: (clip: CapturedClip) => void;
}

export function ClipList({ clips, onUpdate, onDelete, onSelect, onEdit, onDownload }: ClipListProps) {
  const [filter, setFilter] = useState<'all' | 'ready' | 'processing' | 'uploaded'>('all');
  const [sortBy, setSortBy] = useState<'date' | 'duration' | 'status'>('date');
  const [expandedClip, setExpandedClip] = useState<string | null>(null);

  const filteredClips = clips
    .filter(clip => filter === 'all' || clip.status === filter)
    .sort((a, b) => {
      if (sortBy === 'date') return b.createdAt - a.createdAt;
      if (sortBy === 'duration') return b.durationMs - a.durationMs;
      return a.status.localeCompare(b.status);
    });

  if (clips.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-state-icon">🎬</div>
        <h3 className="empty-state-title">No Clips Yet</h3>
        <p className="empty-state-text">Start capturing a live stream or create clips from VODs</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex items-center gap-2 flex-wrap">
        <div className="flex gap-1 bg-dark-800 rounded-lg p-1">
          {(['all', 'ready', 'processing', 'uploaded'] as const).map(f => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-1 rounded text-sm transition-colors ${
                filter === f
                  ? 'bg-primary-600 text-white'
                  : 'text-dark-300 hover:bg-dark-700'
              }`}
            >
              {f.charAt(0).toUpperCase() + f.slice(1)}
            </button>
          ))}
        </div>
        <select
          value={sortBy}
          onChange={e => setSortBy(e.target.value as typeof sortBy)}
          className="input text-sm py-1.5 max-w-[140px]"
        >
          <option value="date">Sort: Date</option>
          <option value="duration">Sort: Duration</option>
          <option value="status">Sort: Status</option>
        </select>
      </div>

      {/* Clip List */}
      <div className="space-y-2 max-h-[400px] overflow-y-auto">
        {filteredClips.map(clip => (
          <ClipCard
            key={clip.id}
            clip={clip}
            isExpanded={expandedClip === clip.id}
            onToggleExpand={() => setExpandedClip(expandedClip === clip.id ? null : clip.id)}
            onEdit={() => onEdit(clip)}
            onDelete={() => onDelete(clip.id)}
            onSelect={() => onSelect(clip)}
            onUpdate={updates => onUpdate(clip.id, updates)}
            onDownload={onDownload ? () => onDownload(clip) : undefined}
          />
        ))}
      </div>

      {filteredClips.length === 0 && clips.length > 0 && (
        <div className="text-center py-8 text-dark-400">
          No clips match the current filter
        </div>
      )}
    </div>
  );
}

function ClipCard({
  clip,
  isExpanded,
  onToggleExpand,
  onEdit,
  onDelete,
  onSelect,
  onUpdate,
  onDownload,
}: {
  clip: CapturedClip;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onSelect: () => void;
  onUpdate: (updates: Partial<CapturedClip>) => void;
  onDownload?: () => void;
}) {
  const [title, setTitle] = useState(clip.title ?? '');
  const [description, setDescription] = useState(clip.description ?? '');

  const handleTitleChange = (value: string) => {
    setTitle(value);
    onUpdate({ title: value });
  };

  const handleDescriptionChange = (value: string) => {
    setDescription(value);
    onUpdate({ description: value });
  };

  return (
    <div className="clip-card" onClick={onSelect}>
      {/* Thumbnail & Preview */}
      <div className="clip-card-thumbnail relative">
        {clip.thumbnailBlob ? (
          <img
            src={URL.createObjectURL(clip.thumbnailBlob)}
            alt={clip.title ?? 'Clip thumbnail'}
            className="w-full h-full object-cover"
          />
        ) : clip.videoBlob ? (
          <video
            className="w-full h-full object-cover"
            muted
            preload="metadata"
          >
            <source src={URL.createObjectURL(clip.videoBlob)} type="video/webm" />
          </video>
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-dark-900">
            <svg className="w-8 h-8 text-dark-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
          </div>
        )}
        <span className="clip-card-duration">{formatDuration(clip.durationMs)}</span>
        {clip.status === 'uploaded' && clip.videoUrl && (
          <a href={clip.videoUrl} target="_blank" rel="noopener noreferrer" className="absolute top-1 left-1 badge badge-primary">
            View on YouTube
          </a>
        )}
      </div>

      {/* Main Info */}
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-medium text-dark-100 truncate">{clip.title ?? 'Untitled Clip'}</h4>
            {getStatusBadge(clip.status)}
          </div>
          <p className="text-xs text-dark-400 truncate">{clip.videoTitle}</p>
          <p className="text-xs text-dark-500 mt-1">
            {formatDuration(clip.startMs)} – {formatDuration(clip.endMs)} • {formatDuration(clip.durationMs)}
            {clip.videoBlob && ` • ${formatBytes(clip.videoBlob.size)}`}
          </p>
        </div>
        <button
          onClick={onToggleExpand}
          className="btn btn-ghost p-1"
          aria-expanded={isExpanded}
        >
          {isExpanded ? '▲' : '▼'}
        </button>
      </div>

      {/* Expanded Details */}
      {isExpanded && (
        <div className="mt-3 pt-3 border-t border-dark-700 animate-fade-in space-y-3">
          {/* Title/Description Edit */}
          <div className="space-y-2">
            <input
              type="text"
              value={title}
              onChange={e => handleTitleChange(e.target.value)}
              placeholder="Clip title"
              className="input"
            />
            <textarea
              value={description}
              onChange={e => handleDescriptionChange(e.target.value)}
              placeholder="Description (optional)"
              className="input min-h-[60px] resize-y"
              rows={2}
            />
          </div>

          {/* Timeline Preview */}
          {clip.videoBlob && (
            <div className="relative">
              <video
                ref={el => { if (el) el.src = URL.createObjectURL(clip.videoBlob!); }}
                className="w-full aspect-video bg-dark-900 rounded-lg"
                controls
                preload="metadata"
              />
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-wrap gap-2">
            {onDownload && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onDownload();
                }}
                className="btn btn-secondary flex-1 sm:flex-none"
                title="Download clip"
              >
                ⬇️ Download
              </button>
            )}
            <button onClick={onEdit} className="btn btn-primary flex-1 sm:flex-none">
              ✂️ Edit in Trimmer
            </button>
            {clip.status === 'ready' && (
              <button className="btn btn-secondary flex-1 sm:flex-none">📤 Upload</button>
            )}
            {clip.status === 'uploaded' && clip.videoUrl && (
              <a href={clip.videoUrl} target="_blank" rel="noopener noreferrer" className="btn btn-secondary flex-1 sm:flex-none">
                🔗 View
              </a>
            )}
            <button
              onClick={(e) => { e.stopPropagation(); onDelete(); }}
              className="btn btn-danger flex-1 sm:flex-none"
            >
              🗑️ Delete
            </button>
          </div>
        </div>
      )}
    </div>
  );
}