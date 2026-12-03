/**
 * AI Highlights Component - Display and manage AI-detected highlights
 */

import React, { useState, useEffect, useCallback } from 'react';
import type { AIHighlight, YouTubeVideoInfo } from '@shared/types.js';
import { formatDuration } from '@shared/utils.js';
import {
  HIGHLIGHT_CATEGORY_LABELS,
  CONFIDENCE_LEVEL_LABELS,
} from '@shared/constants.js';

interface AIHighlightsProps {
  videoInfo: YouTubeVideoInfo | null;
  highlights: AIHighlight[];
  onHighlightsChange: (highlights: AIHighlight[]) => void;
  onError: (error: string | null) => void;
  sessionId: string | null;
  onCreateClips?: (highlights: AIHighlight[]) => Promise<void>;
}

const CATEGORY_ICONS: Record<string, string> = {
  announcement: '📢',
  exciting_moment: '⚡',
  funny_moment: '😂',
  interesting_explanation: '💡',
  key_educational_info: '📚',
  strong_opinion: '💬',
  important_qa: '❓',
  dramatic_change: '🌊',
  memorable_statement: '✨',
  audience_reaction: '👏',
  useful_summary: '📋',
  other: '🔍',
};

const CONFIDENCE_COLORS: Record<string, string> = {
  high: 'text-green-400 bg-green-900/30',
  medium: 'text-yellow-400 bg-yellow-900/30',
  low: 'text-red-400 bg-red-900/30',
};

const categories = [
  'all', 'announcement', 'exciting_moment', 'funny_moment', 'interesting_explanation',
  'key_educational_info', 'strong_opinion', 'important_qa', 'dramatic_change',
  'memorable_statement', 'audience_reaction', 'useful_summary', 'other'
];

export function AIHighlights({
  videoInfo,
  highlights,
  onHighlightsChange,
  onError,
  sessionId,
}: AIHighlightsProps) {
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState<string>('');
  const [selectedHighlights, setSelectedHighlights] = useState<Set<string>>(new Set());
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'score' | 'time' | 'confidence'>('score');

  const filteredHighlights = highlights
    .filter(h => filterCategory === 'all' || h.category === filterCategory)
    .sort((a, b) => {
      if (sortBy === 'score') return (b.score ?? 0) - (a.score ?? 0);
      if (sortBy === 'time') return a.startMs - b.startMs;
      const confidenceOrder: Record<string, number> = { high: 3, medium: 2, low: 1 };
      const bConf = typeof b.confidence === 'string' ? (confidenceOrder[b.confidence] ?? 0) : (b.confidence ?? 0);
      const aConf = typeof a.confidence === 'string' ? (confidenceOrder[a.confidence] ?? 0) : (a.confidence ?? 0);
      return bConf - aConf;
    });

  const handleAnalyze = useCallback(async () => {
    if (!videoInfo) return;

    try {
      setIsAnalyzing(true);
      setAnalysisProgress('Fetching transcript...');
      onError(null);

      const response = await chrome.runtime.sendMessage({
        type: 'ANALYZE_TRANSCRIPT',
        payload: {
          videoId: videoInfo.videoId,
          videoInfo,
          options: {
            maxHighlights: 8,
          },
        },
        timestamp: Date.now(),
      });

      if (response?.error) throw new Error(response.error);
      if (response?.highlights) {
        onHighlightsChange(response.highlights);
        setSelectedHighlights(new Set(response.highlights.map((h: any) => h.id)));
      }
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Failed to analyze transcript');
    } finally {
      setIsAnalyzing(false);
      setAnalysisProgress('');
    }
  }, [videoInfo, onHighlightsChange, onError]);

  const handleCreateClips = useCallback(async () => {
    if (selectedHighlights.size === 0 || !sessionId) return;

    try {
      const selected = highlights.filter(h => selectedHighlights.has(h.id));
      const response = await chrome.runtime.sendMessage({
        type: 'CREATE_CLIPS_FROM_HIGHLIGHTS',
        payload: { highlights: selected, sessionId },
        timestamp: Date.now(),
      });

      if (response?.error) throw new Error(response.error);
      if (response?.success) {
        setSelectedHighlights(new Set());
        alert(`Created ${response.results?.length || 0} clips from highlights`);
      }
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Failed to create clips');
    }
  }, [highlights, selectedHighlights, sessionId]);

  const handleToggleHighlight = (highlightId: string) => {
    setSelectedHighlights(prev => {
      const next = new Set(prev);
      if (next.has(highlightId)) next.delete(highlightId);
      else next.add(highlightId);
      return next;
    });
  };

  const handleSelectAll = () => {
    if (selectedHighlights.size === filteredHighlights.length) {
      setSelectedHighlights(new Set());
    } else {
      setSelectedHighlights(new Set(filteredHighlights.map(h => h.id)));
    }
  };

  const categories = ['all', 'announcement', 'exciting_moment', 'funny_moment', 'interesting_explanation', 'key_educational_info', 'strong_opinion', 'important_qa', 'dramatic_change', 'memorable_statement', 'audience_reaction', 'useful_summary', 'other'];

  if (!videoInfo) {
    return (
      <div className="empty-state">
        <div className="empty-state-icon">🤖</div>
        <h3 className="empty-state-title">No Video Detected</h3>
        <p className="empty-state-text">Open a YouTube video to analyze</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-medium text-dark-100 flex items-center gap-2">
            <span className="text-xl">🤖</span>
            AI Highlight Detection
          </h3>
          <span className={`badge ${highlights.length > 0 ? 'badge-success' : 'badge-neutral'}`}>
            {highlights.length} highlights
          </span>
        </div>

        <p className="text-sm text-dark-400 mb-4">
          AI analyzes the video transcript to find engaging moments. Review suggestions below and create clips.
        </p>

        <button
          onClick={handleAnalyze}
          disabled={isAnalyzing || !videoInfo}
          className="btn btn-primary w-full flex items-center justify-center gap-2"
        >
          {isAnalyzing ? (
            <>
              <span className="animate-spin">⏳</span>
              {analysisProgress || 'Analyzing...'}
            </>
          ) : highlights.length > 0 ? (
            'Re-analyze Transcript'
          ) : (
            'Generate AI Highlights'
          )}
        </button>

        {isAnalyzing && analysisProgress && (
          <p className="text-xs text-dark-500 mt-2 text-center">{analysisProgress}</p>
        )}
      </div>

      {/* Highlights List */}
      {highlights.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="font-medium text-dark-100">Detected Highlights</h4>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1 text-sm text-dark-400">
                <input
                  type="checkbox"
                  checked={selectedHighlights.size === filteredHighlights.length && filteredHighlights.length > 0}
                  onChange={handleSelectAll}
                  className="rounded border-dark-600"
                />
                Select All
              </label>
              {selectedHighlights.size > 0 && (
                <button
                  onClick={handleCreateClips}
                  className="btn btn-primary text-sm"
                >
                  Create {selectedHighlights.size} Clip(s)
                </button>
              )}
            </div>
          </div>

          {/* Filters */}
          <div className="flex flex-wrap gap-1 mb-3">
            <div className="flex gap-1 bg-dark-800 rounded-lg p-1">
              {categories.map(cat => (
                <button
                  key={cat}
                  onClick={() => setFilterCategory(cat)}
                  className={`px-3 py-1 rounded text-sm transition-colors ${
                    filterCategory === cat
                      ? 'bg-primary-600 text-white'
                      : 'text-dark-300 hover:bg-dark-700'
                  }`}
                >
                  {cat === 'all' ? 'All' : cat.replace('_', ' ')}
                </button>
              ))}
            </div>
            <select
              value={sortBy}
              onChange={e => setSortBy(e.target.value as any)}
              className="input text-sm py-1.5 max-w-[140px]"
            >
              <option value="score">Sort: Score</option>
              <option value="time">Sort: Time</option>
              <option value="confidence">Sort: Confidence</option>
            </select>
          </div>

          <div className="space-y-2 max-h-[350px] overflow-y-auto">
            {filteredHighlights.map(highlight => (
              <HighlightCard
                key={highlight.id}
                highlight={highlight}
                isSelected={selectedHighlights.has(highlight.id)}
                onToggle={handleToggleHighlight}
              />
            ))}
          </div>

          {filteredHighlights.length === 0 && highlights.length > 0 && (
            <div className="text-center py-8 text-dark-400">
              No highlights match the current filter
            </div>
          )}
        </div>
      )}

      {/* Info Card */}
      <div className="card border-dark-600/50">
        <h4 className="font-medium text-dark-100 mb-2">How it works</h4>
        <ul className="text-sm text-dark-400 space-y-1">
          <li>• Fetches video transcript (captions)</li>
          <li>• AI analyzes for engaging moments</li>
          <li>• Suggests clips with timestamps & reasons</li>
          <li>• You review and create clips for export</li>
        </ul>
        <p className="text-xs text-dark-500 mt-2">
          Requires AI provider configured in Settings (Gemini recommended)
        </p>
      </div>
    </div>
  );
}

function HighlightCard({ highlight, isSelected, onToggle }: {
  highlight: any;
  isSelected: boolean;
  onToggle: (id: string) => void;
}) {
  const icon = CATEGORY_ICONS[highlight.category] || '🔍';
  const label = HIGHLIGHT_CATEGORY_LABELS[highlight.category] || highlight.category;
  const confidenceClass = CONFIDENCE_COLORS[highlight.confidence] || 'badge-neutral';

  return (
    <label className={`card card-hover cursor-pointer relative ${isSelected ? 'ring-2 ring-primary-500' : ''}`}>
      <input
        type="checkbox"
        checked={isSelected}
        onChange={() => onToggle(highlight.id)}
        className="absolute top-2 left-2"
      />
      <div className="flex items-start gap-3 pl-6">
        <span className="text-2xl mt-0.5">{icon}</span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h5 className="font-medium text-dark-100 truncate">{highlight.title}</h5>
            <span className="badge badge-primary text-xs">{label}</span>
            <span className={`badge ${confidenceClass} text-xs`}>{highlight.confidence}</span>
            <span className="badge badge-neutral text-xs">{highlight.score}%</span>
          </div>
          <p className="text-sm text-dark-300 mt-1 line-clamp-2">{highlight.description}</p>
          <p className="text-xs text-dark-500 mt-1">
            {formatDuration(highlight.startMs)} – {formatDuration(highlight.endMs)} • {formatDuration(highlight.durationMs)}
          </p>
          <p className="text-xs text-dark-500 mt-1 italic">"{highlight.reason}"</p>
          {highlight.evidence.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-2">
              {highlight.evidence.slice(0, 3).map((ev: string, i: number) => (
                <span key={i} className="badge badge-neutral text-xs">{ev}</span>
              ))}
            </div>
          )}
        </div>
      </div>
    </label>
  );
}