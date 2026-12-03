/**
 * Shared utility functions
 */

import type { TranscriptSegment, YouTubeVideoInfo } from './types.js';

/** Generate a unique ID */
export function generateId(prefix = ''): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 9);
  return `${prefix}${timestamp}${random}`;
}

/** Format milliseconds to HH:MM:SS or MM:SS */
export function formatDuration(ms: number, showHours = false): string {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (showHours || hours > 0) {
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  }
  return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}

/** Parse timestamp string (HH:MM:SS or MM:SS) to milliseconds */
export function parseTimestamp(timestamp: string): number {
  const parts = timestamp.split(':').map(Number);
  if (parts.length === 3) {
    return (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000;
  }
  if (parts.length === 2) {
    return (parts[0] * 60 + parts[1]) * 1000;
  }
  return 0;
}

/** Extract YouTube video ID from URL */
export function extractVideoId(url: string): string | null {
  const patterns = [
    /(?:youtube\.com\/(?:watch\?v=|embed\/|v\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/,
    /youtube\.com\/live\/([a-zA-Z0-9_-]+)/,
  ];

  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match?.[1]) return match[1];
  }
  return null;
}

/** Extract YouTube channel ID from URL */
export function extractChannelId(url: string): string | null {
  const match = url.match(/(?:youtube\.com\/(?:channel\/|c\/|user\/|@))([a-zA-Z0-9_-]+)/);
  return match?.[1] ?? null;
}

/** Check if URL is a YouTube live stream */
export function isYouTubeLive(url: string): boolean {
  return /youtube\.com\/live\/|youtube\.com\/watch\?v=.*&live=1/.test(url);
}

/** Debounce function */
export function debounce<T extends (...args: unknown[]) => unknown>(
  fn: T,
  ms: number
): (...args: Parameters<T>) => void {
  let timeoutId: ReturnType<typeof setTimeout>;
  return (...args: Parameters<T>) => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => fn(...args), ms);
  };
}

/** Throttle function */
export function throttle<T extends (...args: unknown[]) => unknown>(
  fn: T,
  ms: number
): (...args: Parameters<T>) => void {
  let lastCall = 0;
  return (...args: Parameters<T>) => {
    const now = Date.now();
    if (now - lastCall >= ms) {
      lastCall = now;
      fn(...args);
    }
  };
}

/** Deep clone */
export function deepClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

/** Sleep utility */
export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/** Retry with exponential backoff */
export async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  maxRetries = 3,
  baseDelay = 1000,
  maxDelay = 30000
): Promise<T> {
  let lastError: Error;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error as Error;
      if (attempt === maxRetries) break;
      const delay = Math.min(baseDelay * 2 ** attempt + Math.random() * 1000, maxDelay);
      await sleep(delay);
    }
  }
  throw lastError!;
}

/** Format bytes to human readable */
export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / k ** i).toFixed(1)} ${sizes[i]}`;
}

/** Create object URL and track for cleanup */
const objectUrls = new Set<string>();
export function createObjectUrl(blob: Blob): string {
  const url = URL.createObjectURL(blob);
  objectUrls.add(url);
  return url;
}

export function revokeObjectUrl(url: string): void {
  URL.revokeObjectURL(url);
  objectUrls.delete(url);
}

export function revokeAllObjectUrls(): void {
  for (const url of objectUrls) {
    URL.revokeObjectURL(url);
  }
  objectUrls.clear();
}

/** Parse transcript segments from YouTube timedtext XML */
export function parseTimedTextXml(xml: string): TranscriptSegment[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xml, 'text/xml');
  const segments: TranscriptSegment[] = [];

  const textElements = doc.querySelectorAll('text');
  for (const el of textElements) {
    const start = parseFloat(el.getAttribute('start') ?? '0') * 1000;
    const dur = parseFloat(el.getAttribute('dur') ?? '0') * 1000;
    const text = el.textContent?.replace(/\n/g, ' ').trim() ?? '';

    if (text && dur > 0) {
      segments.push({
        text,
        startMs: start,
        endMs: start + dur,
        durationMs: dur,
      });
    }
  }

  return segments;
}

/** Parse transcript from JSON3 format (youtubei.js) */
export function parseJson3Transcript(json: unknown): TranscriptSegment[] {
  const segments: TranscriptSegment[] = [];

  if (!json || typeof json !== 'object') return segments;

  const data = json as Record<string, unknown>;
  const events = data.events as Array<Record<string, unknown>> | undefined;

  if (!events) return segments;

  for (const event of events) {
    const segs = event.segs as Array<Record<string, unknown>> | undefined;
    if (!segs) continue;

    const startMs = (event.tStartMs as number) ?? 0;
    let text = '';

    for (const seg of segs) {
      text += (seg.utf8 as string) ?? '';
    }

    text = text.replace(/\n/g, ' ').trim();
    if (!text) continue;

    // Estimate duration from next event or default
    const durationMs = 3000; // Default 3s, will be refined
    segments.push({
      text,
      startMs,
      endMs: startMs + durationMs,
      durationMs,
    });
  }

  // Refine durations based on next segment start
  for (let i = 0; i < segments.length - 1; i++) {
    segments[i].durationMs = segments[i + 1].startMs - segments[i].startMs;
    segments[i].endMs = segments[i + 1].startMs;
  }

  return segments;
}

/** Validate YouTube video info */
export function validateVideoInfo(info: Partial<YouTubeVideoInfo>): info is YouTubeVideoInfo {
  return !!(
    info.videoId &&
    info.title &&
    info.channelName &&
    info.channelId &&
    typeof info.isLive === 'boolean' &&
    info.thumbnailUrl
  );
}

/** Clamp value between min and max */
export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Get random item from array */
export function randomItem<T>(array: T[]): T | undefined {
  return array[Math.floor(Math.random() * array.length)];
}

/** Group array by key */
export function groupBy<T>(array: T[], keyFn: (item: T) => string): Record<string, T[]> {
  return array.reduce((groups, item) => {
    const key = keyFn(item);
    groups[key] = groups[key] ?? [];
    groups[key].push(item);
    return groups;
  }, {} as Record<string, T[]>);
}

/** Unique array by key */
export function uniqueBy<T>(array: T[], keyFn: (item: T) => string): T[] {
  const seen = new Set<string>();
  return array.filter(item => {
    const key = keyFn(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}