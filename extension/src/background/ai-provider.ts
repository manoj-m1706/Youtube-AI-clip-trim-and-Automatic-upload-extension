/**
 * AI Provider Abstraction for Highlight Detection
 * Supports Gemini, OpenAI, and custom providers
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
  AIProviderType,
  HighlightAIProviderConfig,
} from '@shared/types.js';
import { GEMINI_API, OPENAI_API, CLAUDE_API, ERROR_CODES } from '@shared/constants.js';
import { generateId, formatDuration } from '@shared/utils.js';

// ============================================================================
// AI Provider Interface
// ============================================================================

export interface AIProvider {
  analyzeTranscript(
    transcript: TranscriptWithMeta,
    videoInfo: YouTubeVideoInfo,
    options: {
      minDurationMs: number;
      maxDurationMs: number;
      maxHighlights: number;
      confidenceThreshold: number;
    }
  ): Promise<AIHighlight[]>;
  generateTitle(transcript: string, context: string): Promise<string>;
  generateDescription(transcript: string, highlights: AIHighlight[]): Promise<string>;
  healthCheck(): Promise<{ healthy: boolean; error?: string }>;
}

// ============================================================================
// Gemini Provider
// ============================================================================

interface GeminiConfig {
  apiKey: string;
  model: string;
  baseUrl?: string;
}

class GeminiProvider {
  private config: GeminiConfig;

  constructor(config: HighlightAIProviderConfig) {
    this.config = {
      apiKey: config.apiKey,
      model: config.model,
      baseUrl: config.baseUrl || 'https://generativelanguage.googleapis.com/v1beta',
    };
  }

  private async callGemini(prompt: string, systemPrompt?: string): Promise<string> {
    const url = `${this.config.baseUrl}/models/${this.config.model}:generateContent?key=${this.config.apiKey}`;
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
          temperature: 0.3,
          maxOutputTokens: 8192,
          responseMimeType: 'application/json',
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

  async analyzeTranscript(
    transcript: TranscriptWithMeta,
    videoInfo: { title: string; channelName: string; isLive: boolean },
    options: {
      minDurationMs: number;
      maxDurationMs: number;
      maxHighlights: number;
      confidenceThreshold: number;
    }
  ): Promise<any[]> {
    const transcriptText = transcript.segments
      .map(s => `[${formatDuration(s.startMs)}] ${s.text}`)
      .join('\n');

    const systemPrompt = `You are an expert video highlight detector. Analyze the transcript and identify the most engaging moments for short-form clips (15-180 seconds).
Return a JSON array of highlights with: id, startMs, endMs, title, description, reason, category, score (0-100), confidence (high/medium/low), evidence (array of strings), suggestedPreContextMs, suggestedPostContextMs.
Categories: announcement, exciting_moment, funny_moment, interesting_explanation, key_educational_info, strong_opinion, important_qa, dramatic_change, memorable_statement, audience_reaction, useful_summary, other.
Confidence: high, medium, low.`;

    const prompt = `Video: "${videoInfo.title}" by ${videoInfo.channelName} (${videoInfo.isLive ? 'LIVE' : 'VOD'})
Duration: ${transcript.durationMs ? formatDuration(transcript.durationMs) : 'Unknown'}
Transcript:
${transcriptText}

Find ${options.maxHighlights} highlight moments. Each clip should be ${options.minDurationMs/1000}-${options.maxDurationMs/1000} seconds. Return ONLY valid JSON array.`;

    const response = await this.callGemini(prompt, systemPrompt);
    try {
      const highlights = JSON.parse(response);
      return highlights.map((h: any, i: number) => ({
        id: h.id ?? `hl_${Date.now()}_${i}`,
        startMs: h.startMs,
        endMs: h.endMs,
        durationMs: h.endMs - h.startMs,
        title: h.title,
        description: h.description,
        reason: h.reason,
        category: h.category || 'other',
        score: Math.max(0, Math.min(100, h.score ?? 50)),
        confidence: h.confidence || 'medium',
        evidence: Array.isArray(h.evidence) ? h.evidence : [],
        suggestedPreContextMs: h.suggestedPreContextMs ?? 5000,
        suggestedPostContextMs: h.suggestedPostContextMs ?? 5000,
        createdAt: Date.now(),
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

  async healthCheck(): Promise<{ healthy: boolean; error?: string }> {
    try {
      const response = await this.callGemini('Hello', 'Respond with "OK"');
      return { healthy: response.toLowerCase().includes('ok') };
    } catch (error) {
      return { healthy: false, error: (error as Error).message };
    }
  }
}

// ============================================================================
// OpenAI Provider
// ============================================================================

interface OpenAIConfig {
  apiKey: string;
  model: string;
  baseUrl: string;
}

class OpenAIProvider {
  private config: OpenAIConfig;

  constructor(config: any) {
    this.config = {
      apiKey: config.apiKey,
      model: config.model,
      baseUrl: config.baseUrl || 'https://api.openai.com/v1',
    };
  }

  private async callOpenAI(prompt: string, systemPrompt?: string): Promise<string> {
    const response = await fetch(`${this.config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.config.apiKey}`,
      },
      body: JSON.stringify({
        model: this.config.model,
        messages: [
          ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
          { role: 'user', content: prompt },
        ],
        temperature: 0.3,
        max_tokens: 4096,
        response_format: { type: 'json_object' },
      }),
    });

    if (!response.ok) {
      if (response.status === 429) throw new Error('RATE_LIMITED');
      throw new Error(`OpenAI API error: ${response.status}`);
    }

    const data = await response.json();
    return data.choices?.[0]?.message?.content ?? '';
  }

  async analyzeTranscript(
    transcript: any,
    videoInfo: any,
    options?: any
  ): Promise<any[]> {
    const transcriptText = transcript.segments
      .map((s: any) => `[${s.startMs}] ${s.text}`)
      .join('\n');

    const systemPrompt = `You are an expert video highlight detector. Return JSON array of highlights with: id, startMs, endMs, title, description, reason, category, score (0-100), confidence (high/medium/low), evidence, suggestedPreContextMs, suggestedPostContextMs.`;

    const prompt = `Video: "${videoInfo.title}" by ${videoInfo.channelName}\nTranscript:\n${transcriptText}\n\nFind highlights. Return ONLY JSON array.`;

    const response = await this.callOpenAI(prompt, systemPrompt);
    try {
      const highlights = JSON.parse(response);
      return highlights.map((h: any, i: number) => ({
        id: h.id ?? `hl_${Date.now()}_${i}`,
        startMs: h.startMs,
        endMs: h.endMs,
        durationMs: h.endMs - h.startMs,
        title: h.title,
        description: h.description,
        reason: h.reason,
        category: h.category || 'other',
        score: Math.max(0, Math.min(100, h.score ?? 50)),
        confidence: h.confidence || 'medium',
        evidence: Array.isArray(h.evidence) ? h.evidence : [],
        suggestedPreContextMs: h.suggestedPreContextMs ?? 5000,
        suggestedPostContextMs: h.suggestedPostContextMs ?? 5000,
        createdAt: Date.now(),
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

  async healthCheck(): Promise<{ healthy: boolean; error?: string }> {
    try {
      const response = await this.callOpenAI('Hello', 'Respond with "OK"');
      return { healthy: response.toLowerCase().includes('ok') };
    } catch (error) {
      return { healthy: false, error: (error as Error).message };
    }
  }
}

// ============================================================================
// Claude / Anthropic & Free LLM API Provider
// ============================================================================

interface ClaudeConfig {
  apiKey: string;
  model: string;
  baseUrl: string;
}

function cleanJsonResponse(raw: string): string {
  let cleaned = raw.trim();
  if (cleaned.startsWith('```json')) {
    cleaned = cleaned.replace(/^```json\s*/i, '').replace(/\s*```$/, '');
  } else if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```\w*\s*/i, '').replace(/\s*```$/, '');
  }
  const jsonMatch = cleaned.match(/(\[[\s\S]*\]|\{[\s\S]*\})/);
  return jsonMatch ? jsonMatch[1] : cleaned;
}

export class ClaudeProvider {
  private config: ClaudeConfig;

  constructor(config: any) {
    this.config = {
      apiKey: config.apiKey,
      model: config.model || CLAUDE_API.DEFAULT_MODEL,
      baseUrl: (config.baseUrl || CLAUDE_API.BASE_URL).replace(/\/+$/, ''),
    };
  }

  private async callClaude(prompt: string, systemPrompt?: string): Promise<string> {
    const isExplicitOpenAI =
      this.config.baseUrl.includes('chat/completions') ||
      this.config.baseUrl.includes('openrouter.ai') ||
      this.config.baseUrl.includes('openai');
    const isExplicitAnthropic = this.config.baseUrl.includes('anthropic.com');

    if (isExplicitOpenAI) {
      return this.callOpenAICompatible(prompt, systemPrompt);
    }
    if (isExplicitAnthropic) {
      return this.callAnthropicNative(prompt, systemPrompt);
    }

    // For generic / free LLM API routes: try Anthropic native first; fallback to OpenAI-compatible
    try {
      return await this.callAnthropicNative(prompt, systemPrompt);
    } catch (err: any) {
      if (err?.message?.includes('404') || err?.message?.includes('405') || err?.message?.includes('not found')) {
        return this.callOpenAICompatible(prompt, systemPrompt);
      }
      throw err;
    }
  }

  private async callAnthropicNative(prompt: string, systemPrompt?: string): Promise<string> {
    let url = this.config.baseUrl;
    if (!url.endsWith('/messages')) {
      url = url.endsWith('/v1') ? `${url}/messages` : `${url}/v1/messages`;
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-api-key': this.config.apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    };

    const body: Record<string, any> = {
      model: this.config.model,
      max_tokens: CLAUDE_API.MAX_TOKENS,
      temperature: CLAUDE_API.TEMPERATURE,
      messages: [{ role: 'user', content: prompt }],
    };
    if (systemPrompt) {
      body.system = systemPrompt;
    }

    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      if (response.status === 429) throw new Error('RATE_LIMITED');
      const errorText = await response.text().catch(() => '');
      throw new Error(`Claude API error (${response.status}): ${errorText}`);
    }

    const data = await response.json();
    return data.content?.[0]?.text ?? '';
  }

  private async callOpenAICompatible(prompt: string, systemPrompt?: string): Promise<string> {
    let url = this.config.baseUrl;
    if (!url.endsWith('/chat/completions')) {
      url = `${url}/chat/completions`;
    }

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.config.apiKey}`,
      },
      body: JSON.stringify({
        model: this.config.model,
        messages: [
          ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
          { role: 'user', content: prompt },
        ],
        temperature: CLAUDE_API.TEMPERATURE,
        max_tokens: CLAUDE_API.MAX_TOKENS,
      }),
    });

    if (!response.ok) {
      if (response.status === 429) throw new Error('RATE_LIMITED');
      const errorText = await response.text().catch(() => '');
      throw new Error(`Free LLM API error (${response.status}): ${errorText}`);
    }

    const data = await response.json();
    return data.choices?.[0]?.message?.content ?? '';
  }

  async analyzeTranscript(
    transcript: any,
    videoInfo: any,
    options?: any
  ): Promise<any[]> {
    const transcriptText = transcript.segments
      .map((s: any) => `[${formatDuration(s.startMs)}] ${s.text}`)
      .join('\n');

    const systemPrompt = `You are an expert video highlight detector. Analyze the transcript and identify the most engaging moments for short-form clips (15-180 seconds).
Return ONLY a valid JSON array of objects with the following keys:
id, startMs, endMs, title, description, reason, category, score (0-100), confidence (high/medium/low), evidence (array of strings), suggestedPreContextMs, suggestedPostContextMs.
Categories: announcement, exciting_moment, funny_moment, interesting_explanation, key_educational_info, strong_opinion, important_qa, dramatic_change, memorable_statement, audience_reaction, useful_summary, other.
Do not output markdown code blocks or any explanation text, just the raw JSON array.`;

    const prompt = `Video: "${videoInfo.title}" by ${videoInfo.channelName} (${videoInfo.isLive ? 'LIVE' : 'VOD'})
Duration: ${transcript.durationMs ? formatDuration(transcript.durationMs) : 'Unknown'}
Transcript:
${transcriptText}

Find up to ${options?.maxHighlights || 8} highlight moments. Each clip should be ${((options?.minDurationMs || 15000) / 1000).toFixed(0)}-${((options?.maxDurationMs || 180000) / 1000).toFixed(0)} seconds long. Return ONLY the JSON array.`;

    const rawResponse = await this.callClaude(prompt, systemPrompt);
    const cleaned = cleanJsonResponse(rawResponse);
    try {
      const highlights = JSON.parse(cleaned);
      if (!Array.isArray(highlights)) throw new Error('Response is not an array');
      return highlights.map((h: any, i: number) => ({
        id: h.id ?? `hl_${Date.now()}_${i}`,
        startMs: Number(h.startMs) || 0,
        endMs: Number(h.endMs) || ((Number(h.startMs) || 0) + 30000),
        durationMs: (Number(h.endMs) || 0) - (Number(h.startMs) || 0),
        title: h.title || `Highlight ${i + 1}`,
        description: h.description || '',
        reason: h.reason || '',
        category: h.category || 'other',
        score: Math.max(0, Math.min(100, Number(h.score) || 75)),
        confidence: h.confidence || 'medium',
        evidence: Array.isArray(h.evidence) ? h.evidence : [],
        suggestedPreContextMs: h.suggestedPreContextMs ?? 5000,
        suggestedPostContextMs: h.suggestedPostContextMs ?? 5000,
        createdAt: Date.now(),
      }));
    } catch {
      throw new Error('Invalid AI response format');
    }
  }

  async generateTitle(transcript: string, context: string): Promise<string> {
    const prompt = `Generate a catchy, engaging YouTube Shorts title (max 100 chars) for this clip:\nContext: ${context}\nTranscript: ${transcript.slice(0, 2000)}\n\nTitle only, no quotes, no extra text.`;
    const res = await this.callClaude(prompt);
    return res.replace(/^["']|["']$/g, '').trim();
  }

  async generateDescription(transcript: string, highlights: any[]): Promise<string> {
    const prompt = `Write a YouTube description (max 500 chars) with 3-5 relevant hashtags for clips from this content:\n${highlights.map((h: any) => `- ${h.title}: ${h.description}`).join('\n')}\n\nDescription text and hashtags only.`;
    return this.callClaude(prompt);
  }

  async healthCheck(): Promise<{ healthy: boolean; error?: string }> {
    try {
      const response = await this.callClaude('Hello', 'Respond with "OK"');
      return { healthy: response.toLowerCase().includes('ok') };
    } catch (error) {
      return { healthy: false, error: (error as Error).message };
    }
  }
}

// ============================================================================
// Provider Factory
// ============================================================================

export function createProvider(config: any) {
  if (!config.enabled || !config.apiKey) return null;

  switch (config.provider) {
    case 'claude':
      return new ClaudeProvider(config);
    case 'gemini':
      return new GeminiProvider(config);
    case 'openai':
      return new OpenAIProvider(config);
    default:
      return null;
  }
}