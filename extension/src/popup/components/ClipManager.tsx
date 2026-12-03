/**
 * Clip Manager Component - Smart clip management
 */

import React, { useState, useEffect, useCallback } from 'react';
import type { SmartClip } from '@shared/types.js';
import { formatDuration, formatBytes } from '@shared/utils.js';

interface ClipManagerProps {
  clips: SmartClip[];
  sessionId: string | null;
  onRefresh: () => void;
  onDelete: (clipId: string) => void;
  onDownload: (clipId: string) => void;
  onEdit: (clip: SmartClip) => void;
  onNotesChange: (clipId: string, notes: string) => void;
  onProcess: (clip: SmartClip) => void;
  onCreateJobs: (clips: SmartClip[]) => void;
}

const STATUS_LABELS: Record<string, string> = {
  collecting: 'Collecting',
  saved: 'Saved',
  processing: 'Processing',
  ready: 'Ready',
  failed: 'Failed',
};

const STATUS_BADGES: Record<string, string> = {
  collecting: 'badge-warning',
  saved: 'badge-success',
  processing: 'badge-primary',
  ready: 'badge-primary',
  failed: 'badge-danger',
};

export function ClipManager({
  clips,
  sessionId,
  onRefresh,
  onDelete,
  onDownload,
  onEdit,
  onNotesChange,
  onProcess,
  onCreateJobs,
}: ClipManagerProps) {
  const [filter, setFilter] = useState<'all' | 'collecting' | 'saved' | 'ready'>('all');
  const [expandedClip, setExpandedClip] = useState<string | null>(null);
  const [editingNotes, setEditingNotes] = useState<Record<string, string>>({});
  const [selectedClips, setSelectedClips] = useState<Set<string>>(new Set());

  const filteredClips = clips
    .filter(clip => filter === 'all' || clip.status === filter)
    .sort((a, b) => b.createdAt - a.createdAt);

  const handleDownload = useCallback(async (clip: SmartClip) => {
    if (clip.status !== 'ready') {
      alert('Clip must be processed before downloading. Click "Process" first.');
      return;
    }
    try {
      await chrome.runtime.sendMessage({
        type: 'DOWNLOAD_SMART_CLIP',
        payload: { clipId: clip.id, sessionId },
        timestamp: Date.now(),
      });
    } catch (error) {
      console.error('Download failed:', error);
      alert('Download failed: ' + (error as Error).message);
    }
  }, [sessionId]);

  const handleDelete = useCallback(async (clipId: string) => {
    if (confirm('Delete this clip?')) {
      onDelete(clipId);
    }
  }, [onDelete]);

  const handleNotesChange = useCallback((clipId: string, notes: string) => {
    setEditingNotes(prev => ({ ...prev, [clipId]: notes }));
    onNotesChange(clipId, notes);
  }, [onNotesChange]);

  const handleProcess = useCallback((clip: SmartClip) => {
    onProcess(clip);
  }, [onProcess]);

  const handleToggleSelect = useCallback((clipId: string) => {
    setSelectedClips(prev => {
      const next = new Set(prev);
      if (next.has(clipId)) next.delete(clipId);
      else next.add(clipId);
      return next;
    });
  }, []);

  const handleSelectAll = useCallback(() => {
    if (selectedClips.size === filteredClips.length) {
      setSelectedClips(new Set());
    } else {
      setSelectedClips(new Set(filteredClips.map(c => c.id)));
    }
  }, [filteredClips, selectedClips]);

  const handleBatchProcess = useCallback(() => {
    const clipsToProcess = filteredClips.filter(c => selectedClips.has(c.id) && (c.status === 'saved' || c.status === 'collecting'));
    if (clipsToProcess.length > 0) {
      onCreateJobs(clipsToProcess);
    }
  }, [filteredClips, selectedClips, onCreateJobs]);

  const handleBatchDelete = useCallback(() => {
    if (confirm(`Delete ${selectedClips.size} clips?`)) {
      selectedClips.forEach(id => onDelete(id));
      setSelectedClips(new Set());
    }
  }, [selectedClips, onDelete]);

  if (!sessionId) {
    return (
      <div className="empty-state">
        <div className="empty-state-icon">📋</div>
        <h3 className="empty-state-title">No Recording Session</h3>
        <p className="empty-state-text">Start a recording to create highlights</p>
      </div>
    );
  }

  // Batch actions bar
  const showBatchActions = selectedClips.size > 0;

  return (
    <div className="space-y-4">
      {/* Batch Actions Bar */}
      {selectedClips.size > 0 && (
        <div className="card bg-primary-900/20 border-primary-500/30">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <span className="text-sm text-primary-300">
              {selectedClips.size} clip{selectedClips.size > 1 ? 's' : ''} selected
            </span>
            <div className="flex gap-2">
              <button
                onClick={handleBatchProcess}
                disabled={filteredClips.filter(c => selectedClips.has(c.id) && (c.status === 'saved' || c.status === 'collecting')).length === 0}
                className="btn btn-primary text-sm"
              >
                ⚙️ Process Selected
              </button>
              <button
                onClick={handleBatchDelete}
                className="btn btn-danger text-sm"
              >
                🗑️ Delete Selected
              </button>
              <button
                onClick={() => setSelectedClips(new Set())}
                className="btn btn-ghost text-sm"
              >
                ✕ Clear
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Filters & Batch Select */}
      <div className="flex items-center justify-between">
        <h4 className="font-medium text-dark-100">Smart Clips ({clips.length})</h4>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1 text-sm text-dark-400">
            <input
              type="checkbox"
              checked={selectedClips.size === filteredClips.length && filteredClips.length > 0}
              onChange={() => {
                if (selectedClips.size === filteredClips.length) {
                  setSelectedClips(new Set());
                } else {
                  setSelectedClips(new Set(filteredClips.map(c => c.id)));
                }
              }}
              className="rounded border-dark-600"
            />
            Select All
          </label>
          <div className="flex gap-1 bg-dark-800 rounded-lg p-1">
            {(['all', 'collecting', 'saved', 'ready'] as const).map(f => (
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
        </div>
      </div>

      {filteredClips.length === 0 && clips.length > 0 && (
        <div className="text-center py-8 text-dark-400">
          No clips match the current filter
        </div>
      )}

      {/* Clips */}
      <div className="space-y-2 max-h-[400px] overflow-y-auto">
        {filteredClips.map(clip => (
          <ClipCard
            key={clip.id}
            clip={clip}
            isExpanded={expandedClip === clip.id}
            isSelected={selectedClips.has(clip.id)}
            onToggleExpand={() => setExpandedClip(expandedClip === clip.id ? null : clip.id)}
            onToggleSelect={(id: string) => {
              setSelectedClips(prev => {
                const next = new Set(prev);
                if (next.has(id)) next.delete(id);
                else next.add(id);
                return next;
              });
            }}
            onEdit={() => onEdit(clip)}
            onDelete={() => {
              if (confirm('Delete this clip?')) onDelete(clip.id);
            }}
            onDownload={() => {
              if (clip.status !== 'ready') {
                alert('Clip must be processed before downloading. Click "Process" first.');
                return;
              }
              chrome.runtime.sendMessage({
                type: 'DOWNLOAD_SMART_CLIP',
                payload: { clipId: clip.id, sessionId },
                timestamp: Date.now(),
              }).catch(error => {
                console.error('Download failed:', error);
                alert('Download failed: ' + (error as Error).message);
              });
            }}
            onNotesChange={notes => {
              setEditingNotes(prev => ({ ...prev, [clip.id]: notes }));
              onNotesChange(clip.id, notes);
            }}
            onProcess={() => onProcess(clip)}
            notes={editingNotes[clip.id] ?? clip.userNotes ?? ''}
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
  isSelected,
  onToggleExpand,
  onToggleSelect,
  onEdit,
  onDelete,
  onDownload,
  onNotesChange,
  onProcess,
  notes,
}: {
  clip: SmartClip;
  isExpanded: boolean;
  isSelected: boolean;
  onToggleExpand: () => void;
  onToggleSelect: (id: string) => void;
  onEdit: () => void;
  onDelete: () => void;
  onDownload: () => void;
  onNotesChange: (notes: string) => void;
  onProcess: () => void;
  notes: string;
}) {
  const [localNotes, setLocalNotes] = useState(notes);
  const statusBadgeClass = STATUS_BADGES[clip.status] ?? 'badge-neutral';
  const statusLabel = STATUS_LABELS[clip.status] ?? clip.status;

  const handleNotesChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    setLocalNotes(value);
    onNotesChange(value);
  };

  return (
    <div className={`clip-card ${isSelected ? 'ring-2 ring-primary-500' : ''}`}>
      {/* Main Info */}
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={isSelected}
          onChange={() => onToggleSelect(clip.id)}
          className="mt-1 rounded border-dark-600 text-primary-600 focus:ring-primary-500"
        />
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-medium text-dark-100 truncate">
              {clip.customTitle ?? clip.videoTitle}
            </h4>
            <span className={`badge ${statusBadgeClass}`}>{STATUS_LABELS[clip.status] ?? clip.status}</span>
          </div>
          <p className="text-xs text-dark-400 truncate">{clip.channelName}</p>
          <p className="text-xs text-dark-500 mt-1">
            Marked at {formatDuration(clip.markTimestampMs)} •
            {formatDuration(clip.actualPreEventMs)} pre • {formatDuration(clip.postEventDurationMs)} post •
            {formatDuration(clip.actualPreEventMs + clip.postEventDurationMs)} total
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
          {/* Title & Notes */}
          <div className="space-y-2">
            <input
              type="text"
              value={clip.customTitle ?? ''}
              onChange={e => {
                // Would need onTitleChange prop
              }}
              placeholder="Custom title (optional)"
              className="input"
            />
            <textarea
              value={localNotes}
              onChange={handleNotesChange}
              placeholder="Add notes..."
              className="input min-h-[60px] resize-y"
              rows={2}
            />
          </div>

          {/* Clip Details */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="bg-dark-700/50 p-2 rounded">
              <p className="text-dark-400">Pre-Event</p>
              <p className="text-dark-100 font-mono">{formatDuration(clip.actualPreEventMs)}</p>
            </div>
            <div className="bg-dark-700/50 p-2 rounded">
              <p className="text-dark-400">Post-Event</p>
              <p className="text-dark-100 font-mono">{formatDuration(clip.postEventDurationMs)}</p>
            </div>
            <div className="bg-dark-700/50 p-2 rounded">
              <p className="text-dark-400">Chunks</p>
              <p className="text-dark-100 font-mono">{clip.endChunkIndex - clip.startChunkIndex + 1}</p>
            </div>
            <div className="bg-dark-700/50 p-2 rounded">
              <p className="text-dark-400">Created</p>
              <p className="text-dark-100 font-mono">{new Date(clip.createdAt).toLocaleTimeString()}</p>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap gap-2">
            <button
              onClick={onDownload}
              disabled={clip.status !== 'ready'}
              className={`btn btn-secondary flex-1 sm:flex-none ${clip.status !== 'ready' ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              {clip.status === 'ready' ? '⬇️ Download' : '⬇️ Download (Process First)'}
            </button>
            <button
              onClick={onProcess}
              disabled={clip.status !== 'saved' && clip.status !== 'collecting'}
              className={`btn btn-primary flex-1 sm:flex-none ${clip.status !== 'saved' && clip.status !== 'collecting' ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              {clip.status === 'saved' || clip.status === 'collecting' ? '⚙️ Process' : '✅ Ready'}
            </button>
            <button
              onClick={onEdit}
              className="btn btn-secondary flex-1 sm:flex-none"
            >
              ✂️ Edit
            </button>
            <button
              onClick={onDelete}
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