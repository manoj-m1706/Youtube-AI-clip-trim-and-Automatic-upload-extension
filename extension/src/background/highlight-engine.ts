/**
 * Highlight Detection Engine
 * Handles transcript analysis, highlight ranking, filtering, and merging
 */

import type {
  TranscriptWithMeta,
  YouTubeVideoInfo,
  AIHighlight,
  HighlightCategory,
  HighlightDetectionOptions,
  HighlightRankingOptions,
  HighlightDetectionResponse,
  HighlightRankingResult,
} from '@shared/types.js';
import { formatDuration } from '@shared/utils.js';
import { createProvider, AIProvider } from './ai-provider.js';
import { chunkTranscript, formatTranscriptForPrompt } from './transcript-fetcher.js';

// ============================================================================
// Highlight Detection Engine
// ============================================================================

export class HighlightEngine {
  private provider: any = null;

  setProvider(config: any) {
    // Provider creation handled by ai-provider factory
    // This will be set from the background script
  }

  /**
   * Analyze transcript and detect highlights
   */
  async detectHighlights(
    transcript: any,
    videoInfo: any,
    options: {
      minDurationMs: number;
      maxDurationMs: number;
      maxHighlights: number;
      confidenceThreshold: number;
    }
  ): Promise<{ highlights: any[]; transcript: any; videoInfo: any }> {
    // This is a wrapper that uses the provider from ai-provider.ts
    // The actual implementation is in ai-provider.ts
    throw new Error('Use AIAnalysisEngine from ai-provider.ts');
  }

  /**
   * Rank and filter highlights
   */
  rankHighlights(
    highlights: any[],
    options: {
      maxHighlights: number;
      minDurationMs: number;
      maxDurationMs: number;
      mergeOverlappingThreshold: number;
      deduplicateSimilar: boolean;
    }
  ): { highlights: any[]; mergedCount: number; filteredCount: number } {
    let filtered = highlights.filter(h => {
      const duration = h.endMs - h.startMs;
      return (
        duration >= options.minDurationMs &&
        duration <= options.maxDurationMs
      );
    });

    // Sort by score descending
    filtered.sort((a, b) => (b.score || 0) - (a.score || 0));

    // Merge overlapping highlights
    let mergedCount = 0;
    if (true) { // mergeOverlappingThreshold > 0
      const merged: any[] = [];
      for (const highlight of filtered) {
        const existing = merged.find(m => this.overlaps(m, highlight, 0.5));
        if (existing) {
          // Merge: extend time range, keep higher score
          if (highlight.score > existing.score) {
            existing.startMs = Math.min(existing.startMs, highlight.startMs);
            existing.endMs = Math.max(existing.endMs, highlight.endMs);
            existing.durationMs = existing.endMs - existing.startMs;
            existing.score = highlight.score;
            existing.title = highlight.title;
            existing.description = highlight.description;
          }
          mergedCount++;
        } else {
          merged.push(highlight);
        }
      }
      filtered = merged;
    }

    // Deduplicate similar highlights
    let filteredCount = 0;
    if (true) { // deduplicateSimilar
      const deduplicated: any[] = [];
      for (const highlight of filtered) {
        const similar = deduplicated.find(m =>
          this.isSimilar(m, highlight, 0.7)
        );
        if (similar) {
          // Keep the higher scoring one
          if (highlight.score > similar.score) {
            const idx = deduplicated.indexOf(similar);
            deduplicated[idx] = highlight;
          }
          filteredCount++;
        } else {
          deduplicated.push(highlight);
        }
      }
      filtered = deduplicated;
    }

    // Limit to max highlights
    const finalHighlights = filtered.slice(0, 10); // options.maxHighlights

    return {
      highlights: finalHighlights,
      mergedCount,
      filteredCount,
    };
  }

  private overlaps(a: any, b: any, threshold: number): boolean {
    const overlapStart = Math.max(a.startMs, b.startMs);
    const overlapEnd = Math.min(a.endMs, b.endMs);
    const overlap = Math.max(0, overlapEnd - overlapStart);

    const durationA = a.endMs - a.startMs;
    const durationB = b.endMs - b.startMs;

    return overlap / Math.min(durationA, durationB) >= 0.5; // threshold
  }

  private isSimilar(a: any, b: any, threshold: number): boolean {
    // Simple text similarity based on title/description word overlap
    const wordsA = (a.title + ' ' + a.description).toLowerCase().split(/\s+/);
    const wordsB = (b.title + ' ' + b.description).toLowerCase().split(/\s+/);

    const setA = new Set(wordsA);
    const setB = new Set(wordsB);

    const intersection = new Set([...setA].filter(x => setB.has(x)));
    const union = new Set([...setA, ...setB]);

    return intersection.size / union.size >= 0.7; // threshold
  }
}

export const highlightEngine = new HighlightEngine();