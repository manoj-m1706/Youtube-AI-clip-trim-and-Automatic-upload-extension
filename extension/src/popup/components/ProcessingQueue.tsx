/**
 * Processing Queue Component - Manage video processing jobs
 */

import React, { useState, useEffect, useCallback } from 'react';
import type { JobStatus } from '@shared/types.js';
import { formatDuration, formatBytes } from '@shared/utils.js';

interface Job {
  jobId: string;
  type: string;
  status: JobStatus;
  progress: number;
  inputPath: string;
  outputPath: string;
  createdAt: number;
  completedAt?: number;
  error?: string;
}

interface ProcessingQueueProps {
  onRefresh: () => void;
  onCancel: (jobId: string) => void;
  onRetry: (jobId: string) => void;
  onOpenOutput: (jobId: string) => void;
}

const STATUS_LABELS: Record<string, string> = {
  pending: 'Pending',
  processing: 'Processing',
  completed: 'Completed',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

const STATUS_BADGES: Record<string, string> = {
  pending: 'badge-neutral',
  processing: 'badge-warning',
  completed: 'badge-success',
  failed: 'badge-danger',
  cancelled: 'badge-neutral',
};

const TYPE_ICONS: Record<string, string> = {
  trim: '✂️',
  assemble: '🧩',
  convert: '🔄',
};

export function ProcessingQueue({ onRefresh, onCancel, onRetry, onOpenOutput }: ProcessingQueueProps) {
  const [jobs, setJobs] = useState<Array<{
    jobId: string;
    type: string;
    status: string;
    progress: number;
    inputPath: string;
    outputPath: string;
    createdAt: number;
    completedAt?: number;
    error?: string;
  }>>([]);
  const [filter, setFilter] = useState<'all' | JobStatus>('all');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [refreshInterval, setRefreshInterval] = useState<NodeJS.Timeout | null>(null);

  useEffect(() => {
    loadJobs();
    if (autoRefresh) {
      const interval = setInterval(loadJobs, 3000);
      setRefreshInterval(interval);
    }
    return () => {
      if (refreshInterval) clearInterval(refreshInterval);
    };
  }, [autoRefresh]);

  const loadJobs = useCallback(async () => {
    try {
      const response = await chrome.runtime.sendMessage({
        type: 'LIST_JOBS',
        payload: { status: filter === 'all' ? undefined : filter },
        timestamp: Date.now(),
      });
      if (response?.success && response.jobs) {
        setJobs(response.jobs);
      }
    } catch (error) {
      console.error('Failed to load jobs:', error);
    }
  }, [filter]);

  const handleCancel = useCallback(async (jobId: string) => {
    try {
      await chrome.runtime.sendMessage({
        type: 'CANCEL_JOB',
        payload: { jobId },
        timestamp: Date.now(),
      });
      loadJobs();
    } catch (error) {
      console.error('Failed to cancel job:', error);
    }
  }, [loadJobs]);

  const handleRetry = useCallback(async (jobId: string) => {
    // Would need to get job details first
    console.log('Retry job:', jobId);
  }, []);

  const handleOpenOutput = useCallback(async (jobId: string) => {
    // Would open the output file
    console.log('Open output:', jobId);
  }, []);

  const filteredJobs = jobs.filter(job => filter === 'all' || job.status === filter);

  const getTypeIcon = (type: string) => TYPE_ICONS[type] || '⚙️';

  if (jobs.length === 0 && !autoRefresh) {
    return (
      <div className="empty-state">
        <div className="empty-state-icon">⚙️</div>
        <h3 className="empty-state-title">No Processing Jobs</h3>
        <p className="empty-state-text">Create clips from the Manager tab to add jobs to the queue</p>
        <button onClick={() => setAutoRefresh(true)} className="btn btn-primary mt-4">Enable Auto-Refresh</button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h3 className="font-medium text-dark-100 flex items-center gap-2">
          <span className="text-xl">⚙️</span>
          Processing Queue
        </h3>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1 text-sm text-dark-400">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={e => setAutoRefresh(e.target.checked)}
              className="rounded border-dark-600"
            />
            Auto-refresh
          </label>
          <button onClick={loadJobs} className="btn btn-secondary text-sm" disabled={autoRefresh}>
            🔄 Refresh
          </button>
        </div>
      </div>

      {/* Filter */}
      <div className="flex gap-1 bg-dark-800 rounded-lg p-1">
        {(['all', 'pending', 'processing', 'completed', 'failed', 'cancelled'] as const).map(f => (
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

      {/* Stats */}
      <div className="grid grid-cols-4 gap-2">
        <StatCard
          label="Total"
          value={jobs.length}
          icon="📋"
        />
        <StatCard
          label="Processing"
          value={jobs.filter(j => j.status === 'processing').length}
          icon="⚙️"
          color="yellow"
        />
        <StatCard
          label="Completed"
          value={jobs.filter(j => j.status === 'completed').length}
          icon="✅"
          color="green"
        />
        <StatCard
          label="Failed"
          value={jobs.filter(j => j.status === 'failed').length}
          icon="❌"
          color="red"
        />
      </div>

      {/* Jobs List */}
      <div className="space-y-2 max-h-[400px] overflow-y-auto">
        {filteredJobs.length === 0 ? (
          <div className="text-center py-8 text-dark-400">
            {jobs.length === 0 ? 'No jobs yet' : 'No jobs match the current filter'}
          </div>
        ) : (
          filteredJobs.map(job => (
            <JobCard
              key={job.jobId}
              job={job}
              onCancel={onCancel}
              onRetry={onRetry}
              onOpenOutput={onOpenOutput}
            />
          ))
        )}
      </div>
    </div>
  );
}

function StatCard({ label, value, icon, color = 'primary' }: { label: string; value: number; icon: string; color?: string }) {
  const colors = {
    primary: 'text-primary-400 bg-primary-900/30',
    green: 'text-green-400 bg-green-900/30',
    yellow: 'text-yellow-400 bg-yellow-900/30',
    red: 'text-red-400 bg-red-900/30',
    blue: 'text-blue-400 bg-blue-900/30',
  };

  return (
    <div className="card p-3 text-center">
      <div className={`text-2xl mb-1 ${colors[color as keyof typeof colors]}`}>{icon}</div>
      <div className="text-2xl font-bold text-dark-100">{value}</div>
      <div className="text-xs text-dark-400">{label}</div>
    </div>
  );
}

function JobCard({ job, onCancel, onRetry, onOpenOutput }: { job: any; onCancel: (id: string) => void; onRetry: (id: string) => void; onOpenOutput: (id: string) => void }) {
  const typeIcon = TYPE_ICONS[job.type] || '⚙️';
  const statusClass = STATUS_BADGES[job.status] || 'badge-neutral';
  const statusLabel = STATUS_LABELS[job.status] || job.status;

  return (
    <div className="card">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-2xl">{typeIcon}</span>
          <div>
            <p className="font-medium text-dark-100 truncate max-w-[200px]">{job.outputPath || job.inputPath}</p>
            <p className="text-xs text-dark-400">{job.type} • Created {new Date(job.createdAt).toLocaleTimeString()}</p>
          </div>
        </div>
        <span className={`badge ${statusClass}`}>{STATUS_LABELS[job.status] || job.status}</span>
      </div>

      {job.status === 'processing' && (
        <div className="mt-2">
          <div className="progress-bar">
            <div
              className="progress-fill"
              style={{ width: `${job.progress}%` }}
            ></div>
          </div>
          <p className="text-xs text-dark-400 mt-1">{Math.round(job.progress)}%</p>
        </div>
      )}

      {job.error && (
        <div className="mt-2 p-2 bg-red-900/30 border border-red-800 rounded text-xs text-red-300">
          {job.error}
        </div>
      )}

      <div className="flex flex-wrap gap-2 mt-3 pt-2 border-t border-dark-700">
        {job.status === 'processing' && (
          <button
            onClick={() => onCancel(job.jobId)}
            className="btn btn-danger text-xs flex-1"
          >
            Cancel
          </button>
        )}
        {job.status === 'failed' && (
          <button
            onClick={() => onRetry(job.jobId)}
            className="btn btn-primary flex-1"
          >
            Retry
          </button>
        )}
        {job.status === 'completed' && (
          <>
            <button
              onClick={() => onOpenOutput(job.jobId)}
              className="btn btn-primary flex-1"
            >
              📂 Open
            </button>
            <button
              onClick={() => {
                // Download would be handled by the extension
              }}
              className="btn btn-secondary flex-1"
            >
              ⬇️ Download
            </button>
          </>
        )}
        {(job.status === 'pending' || job.status === 'cancelled') && (
          <button
            onClick={() => onCancel(job.jobId)}
            className="btn btn-danger flex-1"
          >
            {job.status === 'cancelled' ? 'Remove' : 'Cancel'}
          </button>
        )}
      </div>
    </div>
  );
}