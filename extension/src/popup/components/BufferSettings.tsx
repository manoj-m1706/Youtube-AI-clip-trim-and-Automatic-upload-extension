/**
 * Buffer Settings Component - Rolling buffer configuration
 */

import React, { useState, useEffect, useCallback } from 'react';
import type { BufferConfig } from '@shared/types.js';
import { BUFFER_CONFIG } from '@shared/constants.js';
import { formatDuration } from '@shared/utils.js';

interface BufferSettingsProps {
  config: BufferConfig;
  onChange: (config: BufferConfig) => void;
  isActive: boolean;
}

export function BufferSettings({ config, onChange, isActive }: BufferSettingsProps) {
  const [localConfig, setLocalConfig] = useState<BufferConfig>(config);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setLocalConfig(config);
  }, [config]);

  const handleChange = useCallback(<K extends keyof BufferConfig>(key: K, value: BufferConfig[K]) => {
    const newConfig = { ...localConfig, [key]: value };
    setLocalConfig(newConfig);
    onChange(newConfig);
    setSaved(false);
  }, [localConfig, onChange]);

  const handleSave = useCallback(async () => {
    await chrome.runtime.sendMessage({
      type: 'UPDATE_BUFFER_CONFIG',
      payload: localConfig,
      timestamp: Date.now(),
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }, [localConfig]);

  return (
    <div className="space-y-6">
      {/* Enable/Disable */}
      <div className="card">
        <h4 className="font-medium text-dark-100 mb-4 flex items-center gap-2">
          <span className="text-xl">🔄</span>
          Rolling Buffer
        </h4>

        <label className="flex items-center gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={localConfig.enabled}
            onChange={e => handleChange('enabled', e.target.checked)}
            disabled={isActive}
            className="w-5 h-5 rounded border-dark-600 text-primary-600 focus:ring-primary-500"
          />
          <div>
            <p className="font-medium text-dark-100">Enable Rolling Buffer</p>
            <p className="text-xs text-dark-400">
              Continuously retain recent footage for instant highlight creation
            </p>
          </div>
        </label>

        {isActive && (
          <p className="text-xs text-yellow-400 mt-2">⚠️ Changes take effect on next recording</p>
        )}
      </div>

      {/* Chunk Interval */}
      <div className="card">
        <h4 className="font-medium text-dark-100 mb-4 flex items-center gap-2">
          <span className="text-xl">⏱️</span>
          Chunk Interval
        </h4>

        <div className="space-y-4">
          <div>
            <label className="settings-label">
              Interval: {formatDuration(localConfig.chunkIntervalMs)}
            </label>
            <input
              type="range"
              min={BUFFER_CONFIG.MIN_CHUNK_INTERVAL_MS}
              max={BUFFER_CONFIG.MAX_CHUNK_INTERVAL_MS}
              step={500}
              value={localConfig.chunkIntervalMs}
              onChange={e => handleChange('chunkIntervalMs', parseInt(e.target.value))}
              className="w-full"
              disabled={isActive}
            />
            <p className="text-xs text-dark-500 mt-1">
              Smaller intervals = more granular highlights, larger storage
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {BUFFER_CONFIG.PRESET_DURATIONS_MS.filter(d => d <= BUFFER_CONFIG.MAX_CHUNK_INTERVAL_MS).slice(0, 5).map(d => (
              <button
                key={d}
                onClick={() => handleChange('chunkIntervalMs', d)}
                disabled={isActive}
                className={`px-3 py-2 rounded-lg text-sm transition-colors ${
                  localConfig.chunkIntervalMs === d
                    ? 'bg-primary-600 text-white'
                    : 'bg-dark-700 text-dark-300 hover:bg-dark-600'
                }`}
              >
                {formatDuration(d)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Pre-Event Duration */}
      <div className="card">
        <h4 className="font-medium text-dark-100 mb-4 flex items-center gap-2">
          <span className="text-xl">⏪</span>
          Pre-Event Duration
        </h4>

        <div className="space-y-4">
          <div>
            <label className="settings-label">
              Duration: {formatDuration(localConfig.preEventDurationMs)}
            </label>
            <input
              type="range"
              min={BUFFER_CONFIG.MIN_PRE_EVENT_MS}
              max={BUFFER_CONFIG.MAX_PRE_EVENT_MS}
              step={5000}
              value={localConfig.preEventDurationMs}
              onChange={e => handleChange('preEventDurationMs', parseInt(e.target.value))}
              className="w-full"
            />
            <p className="text-xs text-dark-500 mt-1">
              How much footage before the highlight mark to preserve
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {BUFFER_CONFIG.PRESET_DURATIONS_MS.slice(0, 5).map(d => (
              <button
                key={`pre-${d}`}
                onClick={() => handleChange('preEventDurationMs', d)}
                className={`px-3 py-2 rounded-lg text-sm transition-colors ${
                  localConfig.preEventDurationMs === d
                    ? 'bg-primary-600 text-white'
                    : 'bg-dark-700 text-dark-300 hover:bg-dark-600'
                }`}
              >
                {formatDuration(d)}
              </button>
            ))}
            <button
              onClick={() => handleChange('preEventDurationMs', 180000)}
              className="px-3 py-2 rounded-lg text-sm transition-colors bg-dark-700 text-dark-300 hover:bg-dark-600"
            >
              3 min
            </button>
          </div>
        </div>
      </div>

      {/* Post-Event Duration */}
      <div className="card">
        <h4 className="font-medium text-dark-100 mb-4 flex items-center gap-2">
          <span className="text-xl">⏩</span>
          Post-Event Duration
        </h4>

        <div className="space-y-4">
          <div>
            <label className="settings-label">
              Duration: {formatDuration(localConfig.postEventDurationMs)}
            </label>
            <input
              type="range"
              min={BUFFER_CONFIG.MIN_POST_EVENT_MS}
              max={BUFFER_CONFIG.MAX_POST_EVENT_MS}
              step={5000}
              value={localConfig.postEventDurationMs}
              onChange={e => handleChange('postEventDurationMs', parseInt(e.target.value))}
              className="w-full"
            />
            <p className="text-xs text-dark-500 mt-1">
              How much footage after the highlight mark to collect
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {BUFFER_CONFIG.PRESET_DURATIONS_MS.slice(0, 5).map(d => (
              <button
                key={`post-${d}`}
                onClick={() => handleChange('postEventDurationMs', d)}
                className={`px-3 py-2 rounded-lg text-sm transition-colors ${
                  localConfig.postEventDurationMs === d
                    ? 'bg-primary-600 text-white'
                    : 'bg-dark-700 text-dark-300 hover:bg-dark-600'
                }`}
              >
                {formatDuration(d)}
              </button>
            ))}
            <button
              onClick={() => handleChange('postEventDurationMs', 180000)}
              className="px-3 py-2 rounded-lg text-sm transition-colors bg-dark-700 text-dark-300 hover:bg-dark-600"
            >
              3 min
            </button>
          </div>
        </div>
      </div>

      {/* Max Buffer Duration */}
      <div className="card">
        <h4 className="font-medium text-dark-100 mb-4 flex items-center gap-2">
          <span className="text-xl">📦</span>
          Max Buffer Duration
        </h4>

        <div className="space-y-4">
          <div>
            <label className="settings-label">
              Max Duration: {formatDuration(localConfig.maxBufferDurationMs)}
            </label>
            <input
              type="range"
              min={60000}
              max={600000}
              step={30000}
              value={localConfig.maxBufferDurationMs}
              onChange={e => handleChange('maxBufferDurationMs', parseInt(e.target.value))}
              className="w-full"
            />
            <p className="text-xs text-dark-500 mt-1">
              Maximum time the rolling buffer retains unreferenced chunks
            </p>
          </div>
        </div>
      </div>

      {/* Storage Limit */}
      <div className="card">
        <h4 className="font-medium text-dark-100 mb-4 flex items-center gap-2">
          <span className="text-xl">💾</span>
          Storage Limit
        </h4>

        <div className="space-y-4">
          <div>
            <label className="settings-label">
              Max Storage: {localConfig.maxStorageBytes ? `${Math.round(localConfig.maxStorageBytes / 1024 / 1024)} MB` : 'Unlimited'}
            </label>
            <input
              type="range"
              min={50}
              max={5000}
              step={50}
              value={localConfig.maxStorageBytes ? Math.round(localConfig.maxStorageBytes / 1024 / 1024) : 500}
              onChange={e => handleChange('maxStorageBytes', parseInt(e.target.value) * 1024 * 1024)}
              className="w-full"
            />
            <p className="text-xs text-dark-500 mt-1">
              Maximum storage for buffer chunks. Older chunks auto-deleted.
            </p>
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="flex gap-2">
        <button
          onClick={handleSave}
          disabled={saved}
          className="btn btn-primary flex-1"
        >
          {saved ? '✅ Saved' : '💾 Save Settings'}
        </button>
        <button
          onClick={() => {
            handleChange('enabled', true);
            handleChange('chunkIntervalMs', BUFFER_CONFIG.DEFAULT_CHUNK_INTERVAL_MS);
            handleChange('preEventDurationMs', BUFFER_CONFIG.DEFAULT_PRE_EVENT_MS);
            handleChange('postEventDurationMs', BUFFER_CONFIG.DEFAULT_POST_EVENT_MS);
            handleChange('maxBufferDurationMs', BUFFER_CONFIG.DEFAULT_MAX_BUFFER_MS);
            handleChange('maxStorageBytes', 500 * 1024 * 1024);
          }}
          className="btn btn-secondary"
        >
          ↩️ Reset
        </button>
      </div>
    </div>
  );
}