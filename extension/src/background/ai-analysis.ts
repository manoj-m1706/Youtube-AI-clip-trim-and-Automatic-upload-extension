/**
 * AI Transcript Analysis for Automatic Highlight Detection
 * Integrates with Rolling Buffer to create Smart Clips from transcript analysis
 */

import type {
  Transcript,
  YouTubeVideoInfo,
  AIHighlight,
  SmartClip,
  RecordingSession,
  HighlightMarkRequest,
  HighlightMarkResponse,
  AIProviderConfig,
} from '@shared/types.js';
import {
  GEMINI_API,
  OPENAI_API,
  ERROR_CODES,
  BUFFER_CONFIG,
} from '@shared/constants.js';
import { generateId, formatDuration } from '@shared/utils.js';
import { RollingBufferManager, getBufferManager } from './rolling-buffer.js';
import { ClaudeProvider } from './ai-provider.js';

// ============================================================================
// AI Provider Interface
// ============================================================================

interface AIProvider {
  analyzeTranscript(transcript: Transcript, videoInfo: YouTubeVideoInfo): Promise<AIHighlight[]>;
  generateTitle(transcript: string, context: string): Promise<string>;
  generateDescription(transcript: string, highlights: AIHighlight[]): Promise<string>;
}

class GeminiProvider implements AIProvider {
  private apiKey: string;
  private model: string;

  constructor(config: AIProviderConfig) {
    this.apiKey = config.apiKey;
    this.model = config.model;
  }

  private async callGemini(prompt: string, systemPrompt?: string): Promise<string> {
    const url = `${GEMINI_API.BASE_URL}/models/${this.model}:generateContent?key=${this.apiKey}`;
    const contents = [
      ...(systemPrompt ? [{ role: 'user', parts: [{ text: systemPrompt }] }] : []),
      { role: 'user', parts: [{ text: prompt }] },
    ];

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents,
        generationConfig: {
          temperature: GEMINI_API.TEMPERATURE,
          maxOutputTokens: GEMINI_API.MAX_TOKENS,
        },
      }),
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      if (response.status === 429) throw new Error('RATE_LIMITED');
      throw new Error(`Gemini API error: ${response.status} ${JSON.stringify(error)}`);
    }

    const data = await response.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  }

  async analyzeTranscript(transcript: Transcript, videoInfo: YouTubeVideoInfo): Promise<AIHighlight[]> {
    const transcriptText = transcript.segments
      .map(s => `[${formatDuration(s.startMs)}] ${s.text}`)
      .join('\n');

    const systemPrompt = `You are an expert video highlight detector. Analyze the transcript and identify the most engaging moments for short-form clips (15-180 seconds).
Return a JSON array of highlights with: id, startMs, endMs, title, description, reason, confidence (0-1), keywords[], highlightType.
Types: excitement, important_discussion, funny, interesting_statement, emotional_reaction, announcement, high_energy, unexpected_event, educational, other.`;

    const prompt = `Video: "${videoInfo.title}" by ${videoInfo.channelName} (${videoInfo.isLive ? 'LIVE' : 'VOD'})
Duration: ${videoInfo.durationSeconds ? formatDuration(videoInfo.durationSeconds * 1000, true) : 'Live'}
Transcript:
${transcriptText}

Find 3-8 highlight moments. Each clip should be 15-180 seconds. Return ONLY valid JSON array.`;

    const response = await this.callGemini(prompt, systemPrompt);
    try {
      const highlights = JSON.parse(response);
      return highlights.map((h: any) => ({
        id: h.id ?? generateId('hl_'),
        startMs: h.startMs,
        endMs: h.endMs,
        durationMs: h.endMs - h.startMs,
        title: h.title,
        description: h.description,
        reason: h.reason,
        confidence: Math.max(0, Math.min(1, h.confidence ?? 0.7)),
        keywords: Array.isArray(h.keywords) ? h.keywords : [],
        highlightType: h.highlightType ?? 'other',
      }));
    } catch {
      throw new Error('Invalid AI response format');
    }
  }

  async generateTitle(transcript: string, context: string): Promise<string> {
    const prompt = `Generate a catchy, engaging YouTube Shorts title (max 100 chars) for this clip:\nContext: ${context}\nTranscript: ${transcript.slice(0, 2000)}\n\nTitle only, no quotes.`;
    return this.callGemini(prompt);
  }

  async generateDescription(transcript: string, highlights: any[]): Promise<string> {
    const prompt = `Write a YouTube description (max 500 chars) with relevant hashtags for clips from this content:\n${highlights.map((h: any) => `- ${h.title}: ${h.description}`).join('\n')}\n\nInclude 3-5 relevant hashtags.`;
    return this.callGemini(prompt);
  }
}

class OpenAIProvider implements AIProvider {
  private apiKey: string;
  private model: string;
  private baseUrl: string;

  constructor(config: AIProviderConfig) {
    this.apiKey = config.apiKey;
    this.model = config.model;
    this.baseUrl = config.baseUrl ?? OPENAI_API.BASE_URL;
  }

  private async callOpenAI(prompt: string, systemPrompt?: string): Promise<string> {
    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages: [
          ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
          { role: 'user', content: prompt },
        ],
        temperature: OPENAI_API.TEMPERATURE,
        max_tokens: OPENAI_API.MAX_TOKENS,
      }),
    });

    if (!response.ok) {
      if (response.status === 429) throw new Error('RATE_LIMITED');
      throw new Error(`OpenAI API error: ${response.status}`);
    }

    const data = await response.json();
    return data.choices?.[0]?.message?.content ?? '';
  }

  async analyzeTranscript(transcript: Transcript, videoInfo: YouTubeVideoInfo): Promise<any[]> {
    const transcriptText = transcript.segments
      .map(s => `[${formatDuration(s.startMs)}] ${s.text}`)
      .join('\n');

    const systemPrompt = `You are an expert video highlight detector. Return JSON array of highlights with: id, startMs, endMs, title, description, reason, confidence (0-1), keywords[], highlightType.`;

    const prompt = `Video: "${videoInfo.title}" by ${videoInfo.channelName}
Transcript:\n${transcriptText}\n\nFind 3-8 highlights (15-180s each). Return ONLY JSON array.`;

    const response = await this.callOpenAI(prompt, systemPrompt);
    try {
      const highlights = JSON.parse(response);
      return highlights.map((h: any) => ({
        id: h.id ?? generateId('hl_'),
        startMs: h.startMs,
        endMs: h.endMs,
        durationMs: h.endMs - h.startMs,
        title: h.title,
        description: h.description,
        reason: h.reason,
        confidence: Math.max(0, Math.min(1, h.confidence ?? 0.7)),
        keywords: Array.isArray(h.keywords) ? h.keywords : [],
        highlightType: h.highlightType ?? 'other',
      }));
    } catch {
      throw new Error('Invalid AI response format');
    }
  }

  async generateTitle(transcript: string, context: string): Promise<string> {
    return this.callOpenAI(`Generate catchy YouTube Shorts title (max 100 chars): ${context}\n${transcript.slice(0, 2000)}`);
  }

  async generateDescription(transcript: string, highlights: any[]): Promise<string> {
    return this.callOpenAI(`Write YouTube description with hashtags for:\n${highlights.map((h: any) => `- ${h.title}: ${h.description}`).join('\n')}`);
  }
}

function createAIProvider(config: AIProviderConfig): AIProvider | null {
  if (!config.enabled || !config.apiKey) return null;
  switch (config.provider) {
    case 'claude':
      return new ClaudeProvider(config) as unknown as AIProvider;
    case 'gemini':
      return new GeminiProvider(config);
    case 'openai':
      return new OpenAIProvider(config);
    default:
      return null;
  }
}

// ============================================================================
// Transcript Fetching (re-export from background)
// ============================================================================

async function fetchTranscript(videoId: string): Promise<any> {
  // This will be implemented in background
  throw new Error('Not implemented - use background transcript fetching');
}

// ============================================================================
// AI Analysis Engine
// ============================================================================

interface AnalysisOptions {
  minHighlightDurationMs?: number;
  maxHighlightDurationMs?: number;
  maxHighlights?: number;
  confidenceThreshold?: number;
}

interface AnalysisResult {
  highlights: any[];
  transcript: any;
  videoInfo: any;
}

export class AIAnalysisEngine {
  private provider: AIProvider | null = null;
  private bufferManager: RollingBufferManager;

  constructor() {
    this.bufferManager = getBufferManager();
  }

  setProvider(config: AIProviderConfig): void {
    this.provider = createAIProvider(config);
  }

  async analyzeVideo(
    videoId: string,
    videoInfo: any,
    options: AnalysisOptions = {}
  ): Promise<AnalysisResult> {
    if (!this.provider) {
      throw new Error('AI_API_KEY_MISSING');
    }

    // Fetch transcript (will be done in background)
    const transcript = await this.fetchTranscriptForAnalysis(videoId);

    // Analyze with AI
    const highlights = await this.provider.analyzeTranscript(transcript, videoInfo);

    // Filter highlights
    const filtered = this.filterHighlights(highlights, options);

    return {
      highlights: filtered,
      transcript,
      videoInfo,
    };
  }

  private async fetchTranscriptForAnalysis(videoId: string): Promise<any> {
    // This would call the background transcript fetching
    // For now, return mock - actual implementation in background
    throw new Error('Transcript fetching should be done in background');
  }

  private filterHighlights(highlights: any[], options: AnalysisOptions): any[] {
    return highlights
      .filter(h => {
        const duration = h.endMs - h.startMs;
        return (
          duration >= (options.minHighlightDurationMs ?? 15000) &&
          duration <= (options.maxHighlightDurationMs ?? 180000) &&
          (h.confidence ?? 0) >= (options.confidenceThreshold ?? 0.5)
        );
      })
      .sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0))
      .slice(0, options.maxHighlights ?? 8);
  }

  async createSmartClipsFromHighlights(
    highlights: any[],
    sessionId: string
  ): Promise<{ clipId: string; highlight: any }[]> {
    const bufferManager = getBufferManager();
    const session = bufferManager.getSession();

    if (!session || session.id !== sessionId) {
      throw new Error('No active recording session');
    }

    const results: { clipId: string; highlight: any }[] = [];

    for (const highlight of highlights) {
      try {
        const response = await bufferManager.markHighlight({
          sessionId,
          timestampMs: highlight.startMs,
          label: highlight.title,
          preEventDurationMs: highlight.startMs, // Pre-event = time from start to highlight
          postEventDurationMs: highlight.endMs - highlight.startMs,
        });
        results.push({ clipId: response.clipId, highlight });
      } catch (error) {
        console.error('Failed to create clip from highlight:', error);
      }
    }

    return results;
  }

  async generateClipMetadata(highlight: any, transcript: string): Promise<{
    title: string;
    description: string;
  }> {
    if (!this.provider) throw new Error('No AI provider');

    const title = await this.provider.generateTitle(
      transcript.slice(highlight.startMs, highlight.endMs),
      `Video highlight: ${highlight.title}`
    );

    const description = await this.provider.generateDescription(transcript, [highlight]);

    return { title, description };
  }
}

// Singleton instance
let aiAnalysisInstance: AIAnalysisEngine | null = null;

export function getAIAnalysisEngine(): AIAnalysisEngine {
  if (!aiAnalysisInstance) {
    aiAnalysisInstance = new AIAnalysisEngine();
  }
  return aiAnalysisInstance;
}

export function resetAIAnalysisEngine(): void {
  aiAnalysisInstance = null;
}