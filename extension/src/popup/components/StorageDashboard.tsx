/**
 * Storage Dashboard Component - Storage usage visualization
 */

import React, { useState, useEffect, useCallback } from 'react';
import type { StorageUsage } from '@shared/types.js';
import { formatBytes, formatDuration } from '@shared/utils.js';

interface StorageDashboardProps {
  usage: StorageUsage | null;
  onRefresh: () => void;
  onClearExpired: () => void;
  onRequestPersistent: () => void;
  isActive: boolean;
}

export function StorageDashboard({
  usage,
  onRefresh,
  onClearExpired,
  onRequestPersistent,
  isActive,
}: StorageDashboardProps) {
  const [isPersistent, setIsPersistent] = useState(false);
  const [checkingPersistent, setCheckingPersistent] = useState(false);

  useEffect(() => {
    checkPersistentStorage();
  }, []);

  const checkPersistentStorage = useCallback(async () => {
    if ('storage' in navigator && 'persisted' in navigator.storage) {
      try {
        const persisted = await navigator.storage.persisted();
        setIsPersistent(persisted);
      } catch {
        setIsPersistent(false);
      }
    }
  }, []);

  const handleRequestPersistent = useCallback(async () => {
    setCheckingPersistent(true);
    try {
      if ('storage' in navigator && 'persist' in navigator.storage) {
        const granted = await navigator.storage.persist();
        setIsPersistent(granted);
        if (granted) {
          alert('Persistent storage granted! Data will not be evicted.');
        } else {
          alert('Persistent storage request denied.');
        }
      }
    } catch (error) {
      console.error('Persistent storage error:', error);
      alert('Failed to request persistent storage.');
    } finally {
      setCheckingPersistent(false);
    }
  }, []);

  if (!usage) {
    return (
      <div className="empty-state">
        <div className="empty-state-icon">💾</div>
        <h3 className="empty-state-title">Storage Data Unavailable</h3>
        <p className="empty-state-text">Click refresh to load storage information</p>
        <button onClick={onRefresh} className="btn btn-primary mt-4">Refresh</button>
      </div>
    );
  }

  const totalMB = usage.totalBytes / (1024 * 1024);
  const availableMB = usage.availableBytes ? usage.availableBytes / (1024 * 1024) : 0;
  const usagePercent = availableMB > 0 ? (totalMB / (totalMB + availableMB)) * 100 : 0;

  const getProgressColor = (percent: number) => {
    if (percent >= 95) return 'bg-red-500';
    if (percent >= 80) return 'bg-yellow-500';
    return 'bg-primary-500';
  };

  return (
    <div className="space-y-6">
      {/* Storage Overview */}
      <div className="card">
        <h4 className="font-medium text-dark-100 mb-4 flex items-center gap-2">
          <span className="text-xl">💾</span>
          Storage Overview
        </h4>

        <div className="grid grid-cols-2 gap-4">
          <StatCard
            label="Total Used"
            value={formatBytes(usage.totalBytes)}
            icon="📦"
            color="primary"
          />
          <StatCard
            label="Available"
            value={availableMB > 0 ? formatBytes(usage.availableBytes!) : 'Unknown'}
            icon="💾"
            color="green"
          />
          <StatCard
            label="Chunks"
            value={usage.chunkCount.toLocaleString()}
            icon="🧩"
            color="yellow"
          />
          <StatCard
            label="Clips"
            value={usage.clipCount.toLocaleString()}
            icon="🏷️"
            color="blue"
          />
        </div>

        {/* Progress Bar */}
        {availableMB > 0 && (
          <div className="mt-4">
            <div className="flex items-center justify-between text-sm mb-2">
              <span className="text-dark-300">Storage Usage</span>
              <span className="text-dark-100">{usagePercent.toFixed(1)}%</span>
            </div>
            <div className="progress-bar">
              <div
                className={`progress-fill ${getProgressColor(usagePercent)}`}
                style={{ width: `${Math.min(usagePercent, 100)}%` }}
              ></div>
            </div>
            <div className="flex justify-between text-xs text-dark-500 mt-1">
              <span>0%</span>
              <span>{usagePercent.toFixed(0)}%</span>
              <span>100%</span>
            </div>
          </div>
        )}
      </div>

      {/* Breakdown */}
      <div className="card">
        <h4 className="font-medium text-dark-100 mb-4 flex items-center gap-2">
          <span className="text-xl">📊</span>
          Storage Breakdown
        </h4>

        <div className="space-y-3">
          <StorageBar
            label="Recording Chunks"
            value={usage.chunkBytes}
            total={usage.totalBytes}
            color="primary"
            percentage={usage.totalBytes > 0 ? (usage.chunkBytes / usage.totalBytes) * 100 : 0}
          />
          <StorageBar
            label="Clip Metadata"
            value={usage.clipBytes}
            total={usage.totalBytes}
            color="green"
            percentage={usage.totalBytes > 0 ? (usage.clipBytes / usage.totalBytes) * 100 : 0}
          />
        </div>
      </div>

      {/* Session Info */}
      <div className="card">
        <h4 className="font-medium text-dark-100 mb-4 flex items-center gap-2">
          <span className="text-xl">📝</span>
          Sessions
        </h4>

        <div className="grid grid-cols-2 gap-4">
          <StatCard
            label="Total Sessions"
            value={usage.sessionCount.toLocaleString()}
            icon="📹"
            color="purple"
          />
          <StatCard
            label="Active Recording"
            value={isActive ? 'Yes' : 'No'}
            icon={isActive ? '🔴' : '⚪'}
            color={isActive ? 'red' : 'gray'}
          />
        </div>
      </div>

      {/* Persistent Storage */}
      <div className="card">
        <h4 className="font-medium text-dark-100 mb-4 flex items-center gap-2">
          <span className="text-xl">🔒</span>
          Persistent Storage
        </h4>

        <div className="flex items-center justify-between">
          <div>
            <p className="font-medium text-dark-100">
              {isPersistent ? 'Enabled' : 'Disabled'}
            </p>
            <p className="text-xs text-dark-400">
              {isPersistent
                ? 'Data protected from browser eviction'
                : 'Data may be cleared under storage pressure'}
            </p>
          </div>
          <button
            onClick={handleRequestPersistent}
            disabled={isPersistent || checkingPersistent}
            className={`btn ${isPersistent ? 'btn-secondary' : 'btn-primary'}`}
          >
            {checkingPersistent ? '⏳ Checking...' : isPersistent ? '✅ Protected' : '🔒 Enable Protection'}
          </button>
        </div>
      </div>

      {/* Actions */}
      <div className="card border-dark-600/50">
        <h4 className="font-medium text-dark-100 mb-4 flex items-center gap-2">
          <span className="text-xl">🧹</span>
          Cleanup
        </h4>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={onClearExpired}
            disabled={isActive}
            className="btn btn-secondary"
          >
            🗑️ Clear Expired Buffer Data
          </button>
          <button
            onClick={onRefresh}
            className="btn btn-primary"
          >
            🔄 Refresh
          </button>
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value, icon, color }: {
  label: string;
  value: string | number;
  icon: string;
  color: string;
}) {
  const colors = {
    primary: 'text-primary-400 bg-primary-900/30',
    green: 'text-green-400 bg-green-900/30',
    yellow: 'text-yellow-400 bg-yellow-900/30',
    blue: 'text-blue-400 bg-blue-900/30',
    purple: 'text-purple-400 bg-purple-900/30',
    red: 'text-red-400 bg-red-900/30',
    gray: 'text-dark-400 bg-dark-700',
  };

  return (
    <div className="card p-4 text-center">
      <div className={`text-3xl mb-1 ${colors[color as keyof typeof colors] || colors.primary}`}>{icon}</div>
      <div className="text-xl font-bold text-dark-100">{value}</div>
      <div className="text-xs text-dark-400">{label}</div>
    </div>
  );
}

function StorageBar({
  label,
  value,
  total,
  color,
  percentage,
}: {
  label: string;
  value: number;
  total: number;
  color: string;
  percentage: number;
}) {
  const colors = {
    primary: 'bg-primary-500',
    green: 'bg-green-500',
    yellow: 'bg-yellow-500',
  };

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-sm">
        <span className="text-dark-300">{label}</span>
        <span className="text-dark-100 font-mono">{formatBytes(value)}</span>
      </div>
      <div className="progress-bar">
        <div
          className={`progress-fill ${colors[color as keyof typeof colors] || colors.primary}`}
          style={{ width: `${Math.min(percentage, 100)}%` }}
        ></div>
      </div>
    </div>
  );
}