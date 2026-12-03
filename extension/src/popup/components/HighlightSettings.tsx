/**
 * Highlight Settings Component - AI highlight detection configuration
 */

import React, { useState, useEffect, useCallback } from 'react';
import type { HighlightDetectionConfig, HighlightAIProviderConfig, HighlightDetectionOptions, HighlightRankingOptions } from '@shared/types.js';
import {
  AI_PROVIDER_LABELS,
  HIGHLIGHT_CATEGORY_LABELS,
  CONFIDENCE_LEVEL_LABELS,
  TRANSCRIPT_SOURCE_LABELS,
} from '@shared/constants.js';

interface HighlightSettingsProps {
  config: any; // HighlightDetectionConfig
  onChange: (config: any) => void;
  isActive: boolean;
}

export function HighlightSettings({ config, onChange, isActive }: HighlightSettingsProps) {
  const [localConfig, setLocalConfig] = useState<any>(config);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setLocalConfig(config);
  }, [config]);

  const handleChange = useCallback(<K extends keyof any>(key: K, value: any) => {
    setLocalConfig((prev: any) => ({ ...prev, [key]: value }));
  }, []);

  const handleProviderChange = useCallback((provider: any) => {
    setLocalConfig((prev: any) => ({
      ...prev,
      aiProvider: { ...prev.aiProvider, ...provider },
    }));
  }, []);

  const handleTestConnection = useCallback(async () => {
    if (!localConfig.aiProvider.apiKey) {
      setTestResult({ success: false, message: 'Please enter an API key first' });
      return;
    }

    setIsTesting(true);
    setTestResult(null);

    try {
      const response = await chrome.runtime.sendMessage({
        type: 'HEALTH_CHECK_AI_PROVIDER',
        payload: { provider: localConfig.aiProvider },
        timestamp: Date.now(),
      });

      if (response?.success) {
        setTestResult({ success: true, message: 'Connection successful!' });
      } else {
        setTestResult({ success: false, message: response.error?.message || 'Connection failed' });
      }
    } catch (error) {
      setTestResult({ success: false, message: error instanceof Error ? error.message : 'Connection failed' });
    } finally {
      setIsTesting(false);
    }
  }, [localConfig.aiProvider]);

  const handleSave = async () => {
    await chrome.runtime.sendMessage({
      type: 'UPDATE_HIGHLIGHT_CONFIG',
      payload: localConfig,
      timestamp: Date.now(),
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="space-y-6">
      {/* AI Provider Settings */}
      <section className="settings-section">
        <h4 className="font-medium text-dark-100 mb-3 flex items-center gap-2">
          <span className="text-xl">🤖</span>
          AI Provider
        </h4>

        <div className="card space-y-4">
          <div>
            <label className="settings-label">Provider</label>
            <div className="dropdown">
              <select
                value={localConfig.aiProvider.provider}
                onChange={e => handleProviderChange({ provider: e.target.value as any })}
                className="dropdown-trigger appearance-none pr-8"
                disabled={isActive}
              >
                <option value="gemini">Google Gemini</option>
                <option value="openai">OpenAI</option>
                <option value="custom">Custom (OpenAI-compatible)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="settings-label">Model</label>
            <input
              type="text"
              value={localConfig.aiProvider.model}
              onChange={e => handleProviderChange({ model: e.target.value })}
              className="input"
              placeholder={localConfig.aiProvider.provider === 'gemini' ? 'gemini-1.5-flash' : 'gpt-4o-mini'}
              disabled={isActive}
            />
          </div>

          <div>
            <label className="settings-label">API Key</label>
            <div className="relative">
              <input
                type="password"
                value={localConfig.aiProvider.apiKey}
                onChange={e => handleProviderChange({ apiKey: e.target.value })}
                className="input pr-24"
                placeholder="Enter your API key"
                disabled={isActive}
              />
              <button
                onClick={handleTestConnection}
                disabled={isTesting || !localConfig.aiProvider.apiKey || isActive}
                className="absolute right-2 top-1/2 -translate-y-1/2 btn btn-secondary text-xs px-2 py-1"
              >
                {isTesting ? '⏳' : 'Test'}
              </button>
            </div>
            {testResult && (
              <p className={`text-xs mt-1 ${testResult.success ? 'text-green-400' : 'text-red-400'}`}>
                {testResult.message}
              </p>
            )}
          </div>

          {localConfig.aiProvider.provider === 'custom' && (
            <div>
              <label className="settings-label">Base URL (Optional)</label>
              <input
                type="text"
                value={localConfig.aiProvider.baseUrl ?? ''}
                onChange={e => handleProviderChange({ baseUrl: e.target.value })}
                className="input"
                placeholder="https://api.example.com/v1"
                disabled={isActive}
              />
            </div>
          )}

          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={localConfig.aiProvider.enabled}
              onChange={e => handleProviderChange({ enabled: e.target.checked })}
              className="rounded border-dark-600"
              disabled={isActive}
            />
            <span className="text-dark-300">Enable AI features</span>
          </label>
        </div>
      </section>

      {/* Detection Options */}
      <section className="settings-section">
        <h4 className="font-medium text-dark-100 mb-3 flex items-center gap-2">
          <span className="text-xl">🎯</span>
          Detection Options
        </h4>

        <div className="card space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="settings-label">Min Duration (seconds)</label>
              <input
                type="number"
                value={localConfig.defaultOptions.minDurationMs / 1000}
                onChange={e => handleChange('defaultOptions', { ...localConfig.defaultOptions, minDurationMs: parseInt(e.target.value) * 1000 })}
                className="input"
                min="1"
                max={localConfig.defaultOptions.maxDurationMs / 1000 - 1}
              />
            </div>
            <div>
              <label className="settings-label">Max Duration (seconds)</label>
              <input
                type="number"
                value={localConfig.defaultOptions.maxDurationMs / 1000}
                onChange={e => handleChange('defaultOptions', { ...localConfig.defaultOptions, maxDurationMs: parseInt(e.target.value) * 1000 })}
                className="input"
                min={localConfig.defaultOptions.minDurationMs / 1000 + 1}
                max="600"
              />
            </div>
          </div>

          <div>
            <label className="settings-label">Preferred Duration (seconds)</label>
            <input
              type="number"
              value={localConfig.defaultOptions.preferredDurationMs / 1000}
              onChange={e => handleChange('defaultOptions', { ...localConfig.defaultOptions, preferredDurationMs: parseInt(e.target.value) * 1000 })}
              className="input"
              min={localConfig.defaultOptions.minDurationMs / 1000}
              max={localConfig.defaultOptions.maxDurationMs / 1000}
            />
          </div>

          <div>
            <label className="settings-label">Pre-Event Context (seconds)</label>
            <input
              type="number"
              value={localConfig.defaultOptions.preContextMs / 1000}
              onChange={e => handleChange('defaultOptions', { ...localConfig.defaultOptions, preContextMs: parseInt(e.target.value) * 1000 })}
              className="input"
              min="0"
              max="120"
            />
          </div>

          <div>
            <label className="settings-label">Post-Event Context (seconds)</label>
            <input
              type="number"
              value={localConfig.defaultOptions.postContextMs / 1000}
              onChange={e => handleChange('defaultOptions', { ...localConfig.defaultOptions, postContextMs: parseInt(e.target.value) * 1000 })}
              className="input"
              min="0"
              max="120"
            />
          </div>

          <div>
            <label className="settings-label">Max Highlights per Analysis</label>
            <input
              type="number"
              value={localConfig.defaultOptions.maxHighlights}
              onChange={e => handleChange('defaultOptions', { ...localConfig.defaultOptions, maxHighlights: parseInt(e.target.value) })}
              className="input"
              min="1"
              max="20"
            />
          </div>

          <div>
            <label className="settings-label">Minimum Score (0-100)</label>
            <input
              type="number"
              value={localConfig.defaultOptions.minScore}
              onChange={e => handleChange('defaultOptions', { ...localConfig.defaultOptions, minScore: parseInt(e.target.value) })}
              className="input"
              min="0"
              max="100"
            />
          </div>

          <div>
            <label className="settings-label">Categories</label>
            <div className="flex flex-wrap gap-2">
              {([
                'announcement', 'exciting_moment', 'funny_moment', 'interesting_explanation',
                'key_educational_info', 'strong_opinion', 'important_qa', 'dramatic_change',
                'memorable_statement', 'audience_reaction', 'useful_summary', 'other'
              ] as const).map(cat => (
                <label key={cat} className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={localConfig.defaultOptions.categories.includes(cat)}
                    onChange={e => {
                      const cats = [...localConfig.defaultOptions.categories];
                      if (e.target.checked) cats.push(cat);
                      else cats.splice(cats.indexOf(cat), 1);
                      handleChange('defaultOptions', { ...localConfig.defaultOptions, categories: cats });
                    }}
                    className="rounded border-dark-600"
                  />
                  <span className="text-sm text-dark-300">{cat.replace('_', ' ')}</span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className="settings-label">Minimum Confidence</label>
            <div className="dropdown">
              <select
                value={localConfig.defaultOptions.minConfidence}
                onChange={e => handleChange('defaultOptions', { ...localConfig.defaultOptions, minConfidence: e.target.value as any })}
                className="dropdown-trigger appearance-none pr-8"
              >
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
          </div>
        </div>
      </section>

      {/* Ranking Options */}
      <section className="settings-section">
        <h4 className="font-medium text-dark-100 mb-3 flex items-center gap-2">
          <span className="text-xl">📊</span>
          Ranking & Filtering
        </h4>

        <div className="card space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="settings-label">Max Highlights</label>
              <input
                type="number"
                value={localConfig.rankingOptions.maxHighlights}
                onChange={e => handleChange('rankingOptions', { ...localConfig.rankingOptions, maxHighlights: parseInt(e.target.value) })}
                className="input"
                min="1"
                max="20"
              />
            </div>
            <div>
              <label className="settings-label">Min Duration (seconds)</label>
              <input
                type="number"
                value={localConfig.rankingOptions.minDurationMs / 1000}
                onChange={e => handleChange('rankingOptions', { ...localConfig.rankingOptions, minDurationMs: parseInt(e.target.value) * 1000 })}
                className="input"
                min="1"
                max={localConfig.rankingOptions.maxDurationMs / 1000 - 1}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="settings-label">Max Duration (seconds)</label>
              <input
                type="number"
                value={localConfig.rankingOptions.maxDurationMs / 1000}
                onChange={e => handleChange('rankingOptions', { ...localConfig.rankingOptions, maxDurationMs: parseInt(e.target.value) * 1000 })}
                className="input"
                min={localConfig.rankingOptions.minDurationMs / 1000 + 1}
                max="600"
              />
            </div>
            <div>
              <label className="settings-label">Merge Overlap Threshold</label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="1"
                value={localConfig.rankingOptions.mergeOverlappingThreshold}
                onChange={e => handleChange('rankingOptions', { ...localConfig.rankingOptions, mergeOverlappingThreshold: parseFloat(e.target.value) })}
                className="input"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={localConfig.rankingOptions.deduplicateSimilar}
              onChange={e => handleChange('rankingOptions', { ...localConfig.rankingOptions, deduplicateSimilar: e.target.checked })}
              className="rounded border-dark-600"
            />
            <span className="text-dark-300">Deduplicate similar highlights</span>
          </label>
        </div>
      </section>

      {/* Transcript Source */}
      <section className="settings-section">
        <h4 className="font-medium text-dark-100 mb-3 flex items-center gap-2">
          <span className="text-xl">📝</span>
          Transcript Source
        </h4>

        <div className="card space-y-4">
          <div>
            <label className="settings-label">Preferred Source</label>
            <div className="dropdown">
              <select
                value={localConfig.defaultOptions.transcriptSource || 'youtube_captions'}
                onChange={e => handleChange('defaultOptions', { ...localConfig.defaultOptions, transcriptSource: e.target.value as any })}
                className="dropdown-trigger appearance-none pr-8"
              >
                <option value="youtube_captions">YouTube Captions</option>
                <option value="local_whisper">Local Whisper (via Companion)</option>
                <option value="manual_input">Manual Input</option>
              </select>
            </div>
          </div>

          <div>
            <label className="settings-label">Language</label>
            <input
              type="text"
              value={localConfig.defaultOptions.language || 'en'}
              onChange={e => handleChange('defaultOptions', { ...localConfig.defaultOptions, language: e.target.value })}
              className="input"
              placeholder="en"
            />
          </div>
        </div>
      </section>

      {/* Actions */}
      <div className="flex gap-2">
        <button
          onClick={handleSave}
          disabled={saved || isActive}
          className="btn btn-primary flex-1"
        >
          {saved ? '✅ Saved' : isActive ? '⏸️ Cannot save while recording' : '💾 Save Settings'}
        </button>
        <button
          onClick={() => {
            handleChange('aiProvider', { ...localConfig.aiProvider, enabled: false });
            handleChange('enabled', false);
          }}
          className="btn btn-secondary"
          disabled={isActive}
        >
          Disable AI
        </button>
      </div>
    </div>
  );
}