/**
 * Rolling Buffer Manager
 * Handles chunk-based rolling buffer with pre/post-event highlight creation
 */

import type {
  RecordingChunk,
  RecordingSession,
  SmartClip,
  ClipChunkRef,
  HighlightMarkRequest,
  HighlightMarkResponse,
  BufferConfig,
  StorageUsage,
} from '@shared/types.js';
import {
  BUFFER_CONFIG,
  IDB_CONFIG,
  STORAGE_QUOTA,
} from '@shared/constants.js';
import {
  addChunk,
  addChunks,
  createSession,
  getSession,
  updateSession,
  getChunksBySession,
  getChunkBySequence,
  getChunksInRange,
  createSmartClip,
  updateSmartClip,
  getSmartClip,
  addClipChunkRef,
  addClipChunkRefs,
  getSmartClipsBySession,
  getAllSmartClips,
  cleanupExpiredChunks,
  getStorageUsage,
  countInStore,
  deleteChunksBySession,
  deleteClipChunkRefs,
  deleteSmartClip,
} from '@shared/db.js';
import { generateId, formatDuration } from '@shared/utils.js';

// ============================================================================
// Types
// ============================================================================

interface RollingBufferState {
  session: RecordingSession | null;
  mediaRecorder: MediaRecorder | null;
  stream: MediaStream | null;
  currentChunks: RecordingChunk[];
  lastChunkTime: number;
  isPaused: boolean;
  config: BufferConfig;
}

type ChunkCallback = (chunk: RecordingChunk) => void;

// ============================================================================
// Rolling Buffer Manager Class
// ============================================================================

export class RollingBufferManager {
  private state: RollingBufferState;
  private chunkCallback?: ChunkCallback;
  private cleanupInterval?: number;
  private pendingHighlight?: HighlightMarkRequest;

  constructor(config: Partial<BufferConfig> = {}) {
    this.state = {
      session: null,
      mediaRecorder: null,
      stream: null,
      currentChunks: [],
      lastChunkTime: 0,
      isPaused: false,
      config: {
        enabled: true,
        chunkIntervalMs: config.chunkIntervalMs ?? BUFFER_CONFIG.DEFAULT_CHUNK_INTERVAL_MS,
        preEventDurationMs: config.preEventDurationMs ?? BUFFER_CONFIG.DEFAULT_PRE_EVENT_MS,
        postEventDurationMs: config.postEventDurationMs ?? BUFFER_CONFIG.DEFAULT_POST_EVENT_MS,
        maxBufferDurationMs: config.maxBufferDurationMs ?? BUFFER_CONFIG.DEFAULT_MAX_BUFFER_MS,
        maxStorageBytes: config.maxStorageBytes ?? STORAGE_QUOTA.DEFAULT_MAX_MB * 1024 * 1024,
      },
    };
  }

  // ============================================================================
  // Configuration
  // ============================================================================

  setConfig(config: Partial<BufferConfig>): void {
    this.state.config = { ...this.state.config, ...config };
  }

  getConfig(): BufferConfig {
    return { ...this.state.config };
  }

  onChunk(callback: ChunkCallback): void {
    this.chunkCallback = callback;
  }

  // ============================================================================
  // Session Management
  // ============================================================================

  async startSession(
    videoId: string,
    videoTitle: string,
    channelName: string,
    mimeType: string,
    tabId: number,
    tabCaptureStream: MediaStream
  ): Promise<RecordingSession> {
    // Stop any existing session
    await this.stopSession();

    const config = this.state.config;
    const session = await createSession({
      videoId,
      videoTitle,
      channelName,
      startTime: Date.now(),
      mimeType,
      chunkIntervalMs: config.chunkIntervalMs,
      preEventDurationMs: config.preEventDurationMs,
      postEventDurationMs: config.postEventDurationMs,
      status: 'active',
      totalChunks: 0,
      lastChunkSequence: -1,
    });

    // Create MediaRecorder with the tab capture stream
    const mediaRecorder = new MediaRecorder(tabCaptureStream, { mimeType });
    const chunks: RecordingChunk[] = [];
    let sequenceNumber = 0;
    let startTime = Date.now();

    mediaRecorder.ondataavailable = async (event) => {
      if (event.data.size === 0 || this.state.isPaused) return;

      const chunkEndTime = Date.now();
      const chunkStartTime = chunkEndTime - config.chunkIntervalMs;

      const chunk: RecordingChunk = {
        id: generateId('chunk_'),
        sessionId: session.id,
        sequenceNumber,
        startMs: chunkStartTime - session.startTime,
        endMs: chunkEndTime - session.startTime,
        durationMs: config.chunkIntervalMs,
        mimeType: mediaRecorder.mimeType,
        size: event.data.size,
        storedAt: Date.now(),
      };

      // Store chunk in IndexedDB
      await addChunk(chunk);
      chunks.push(chunk);

      // Update session
      session.totalChunks = chunks.length;
      session.lastChunkSequence = sequenceNumber;
      await updateSession(session);

      this.state.lastChunkTime = chunkEndTime;
      sequenceNumber++;

      // Notify callback
      if (this.chunkCallback) {
        this.chunkCallback(chunk);
      }

      // Check for pending highlight collection
      await this.checkPendingHighlight(chunkEndTime - session.startTime);

      // Cleanup old chunks
      await this.cleanupOldChunks(session.id, chunks);
    };

    mediaRecorder.onerror = (event) => {
      console.error('MediaRecorder error:', event);
    };

    mediaRecorder.start(config.chunkIntervalMs);

    this.state = {
      ...this.state,
      session,
      mediaRecorder,
      stream: tabCaptureStream,
      currentChunks: chunks,
      lastChunkTime: Date.now(),
      isPaused: false,
    };

    return session;
  }

  async stopSession(): Promise<void> {
    if (!this.state.mediaRecorder) return;

    return new Promise<void>((resolve) => {
      const mr = this.state.mediaRecorder!;

      mr.onstop = async () => {
        if (this.state.session) {
          this.state.session.status = 'completed';
          this.state.session.endTime = Date.now();
          await updateSession(this.state.session);
        }

        // Cleanup
        this.state.stream?.getTracks().forEach(t => t.stop());
        this.state = {
          ...this.state,
          session: null,
          mediaRecorder: null,
          stream: null,
          currentChunks: [],
          lastChunkTime: 0,
          isPaused: false,
        };

        if (this.cleanupInterval) {
          clearInterval(this.cleanupInterval);
          this.cleanupInterval = undefined;
        }

        resolve();
      };

      mr.stop();
    });
  }

  pause(): void {
    if (this.state.mediaRecorder && this.state.mediaRecorder.state === 'recording') {
      this.state.mediaRecorder.pause();
      this.state.isPaused = true;
    }
  }

  resume(): void {
    if (this.state.mediaRecorder && this.state.mediaRecorder.state === 'paused') {
      this.state.mediaRecorder.resume();
      this.state.isPaused = false;
    }
  }

  getSession(): RecordingSession | null {
    return this.state.session;
  }

  isActive(): boolean {
    return this.state.session !== null && this.state.mediaRecorder?.state === 'recording';
  }

  isPaused(): boolean {
    return this.state.isPaused;
  }

  getBufferDuration(): number {
    if (!this.state.session) return 0;
    return Date.now() - this.state.session.startTime;
  }

  getBufferChunkCount(): number {
    return this.state.currentChunks.length;
  }

  // ============================================================================
  // Highlight Marking (Smart Clips)
  // ============================================================================

  async markHighlight(request: HighlightMarkRequest): Promise<HighlightMarkResponse> {
    const session = this.state.session;
    if (!session) {
      throw new Error('No active recording session');
    }

    const config = this.state.config;
    const preEventMs = request.preEventDurationMs ?? config.preEventDurationMs;
    const postEventMs = request.postEventDurationMs ?? config.postEventDurationMs;

    // Calculate target timestamps relative to session start
    const markTimeMs = request.timestampMs;
    const preEventStartMs = Math.max(0, markTimeMs - preEventMs);
    const postEventEndMs = markTimeMs + postEventMs;

    // Find chunk indices
    const startChunkIndex = Math.floor(preEventStartMs / config.chunkIntervalMs);
    const markChunkIndex = Math.floor(markTimeMs / config.chunkIntervalMs);
    const endChunkIndex = Math.ceil(postEventEndMs / config.chunkIntervalMs);

    // Ensure indices are valid
    const actualStartIndex = Math.max(0, startChunkIndex);
    const actualEndIndex = Math.min(session.lastChunkSequence + 1, endChunkIndex);
    const actualPreEventMs = markTimeMs - (actualStartIndex * config.chunkIntervalMs);

    // Create smart clip
    const clip = await createSmartClip({
      sessionId: session.id,
      videoId: session.videoId,
      videoTitle: session.videoTitle,
      channelName: session.channelName,
      markTimestampMs: markTimeMs,
      requestedPreEventMs: preEventMs,
      actualPreEventMs: Math.max(0, actualPreEventMs),
      postEventDurationMs: postEventMs,
      startChunkIndex: actualStartIndex,
      endChunkIndex: actualEndIndex,
      status: 'collecting',
      userNotes: request.label,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    // Create clip-chunk references for pre-event chunks (already recorded)
    const preEventRefs: ClipChunkRef[] = [];
    for (let i = actualStartIndex; i <= Math.min(markChunkIndex, session.lastChunkSequence); i++) {
      const chunk = await getChunkBySequence(session.id, i);
      if (chunk) {
        preEventRefs.push({
          id: generateId('ref_'),
          clipId: clip.id,
          chunkId: chunk.id,
          sessionId: session.id,
          sequenceNumber: i,
        });
      }
    }

    if (preEventRefs.length > 0) {
      await addClipChunkRefs(preEventRefs);
    }

    // Store pending highlight for post-event collection
    this.pendingHighlight = {
      sessionId: session.id,
      timestampMs: markTimeMs,
      label: request.label,
      preEventDurationMs: preEventMs,
      postEventDurationMs: postEventMs,
    };

    // Update clip status
    clip.status = 'collecting';
    clip.endChunkIndex = actualEndIndex;
    await updateSmartClip(clip);

    return {
      clipId: clip.id,
      actualPreEventMs: Math.max(0, actualPreEventMs),
      postEventDurationMs: postEventMs,
      startChunkIndex: actualStartIndex,
      endChunkIndex: actualEndIndex,
      estimatedSizeBytes: this.estimateClipSize(clip),
      status: 'collecting',
    };
  }

  private async checkPendingHighlight(currentTimeMs: number): Promise<void> {
    if (!this.pendingHighlight) return;

    const { timestampMs, postEventDurationMs } = this.pendingHighlight;
    const postEventEndMs = timestampMs + (postEventDurationMs ?? this.state.config.postEventDurationMs);

    if (currentTimeMs >= postEventEndMs) {
      // Post-event collection complete
      const clip = await this.findClipByTimestamp(this.pendingHighlight.timestampMs);
      if (clip) {
        // Add references for post-event chunks
        const session = this.state.session!;
        const endChunkIndex = Math.min(
          session.lastChunkSequence + 1,
          Math.ceil(postEventEndMs / this.state.config.chunkIntervalMs)
        );

        const postRefs: ClipChunkRef[] = [];
        for (let i = clip.endChunkIndex + 1; i <= endChunkIndex; i++) {
          const chunk = await getChunkBySequence(session.id, i);
          if (chunk) {
            postRefs.push({
              id: generateId('ref_'),
              clipId: clip.id,
              chunkId: chunk.id,
              sessionId: session.id,
              sequenceNumber: i,
            });
          }
        }

        if (postRefs.length > 0) {
          await addClipChunkRefs(postRefs);
        }

        // Update clip
        clip.endChunkIndex = endChunkIndex;
        clip.status = 'saved';
        await updateSmartClip(clip);
      }

      this.pendingHighlight = undefined;
    }
  }

  private async findClipByTimestamp(timestampMs: number): Promise<SmartClip | undefined> {
    if (!this.state.session) return undefined;
    const clips = await getSmartClipsBySession(this.state.session.id);
    return clips.find(c => c.markTimestampMs === timestampMs && c.status === 'collecting');
  }

  private estimateClipSize(clip: SmartClip): number {
    const chunkCount = clip.endChunkIndex - clip.startChunkIndex + 1;
    const avgChunkSize = 500 * 1024; // 500KB average
    return chunkCount * avgChunkSize;
  }

  // ============================================================================
  // Cleanup
  // ============================================================================

  private async cleanupOldChunks(sessionId: string, currentChunks: RecordingChunk[]): Promise<void> {
    const config = this.state.config;
    if (!config.enabled || !config.maxBufferDurationMs) return;

    // Get all saved clips for this session to protect their chunks
    const clips = await getSmartClipsBySession(sessionId);
    const savedClipIds = clips.filter(c => c.status === 'saved' || c.status === 'ready').map(c => c.id);

    await cleanupExpiredChunks(sessionId, config.maxBufferDurationMs, savedClipIds);
  }

  async cleanupAll(): Promise<void> {
    if (!this.state.session) return;
    await this.cleanupOldChunks(this.state.session.id, this.state.currentChunks);
  }

  // ============================================================================
  // Clip Assembly
  // ============================================================================

  async getClipChunks(clipId: string): Promise<RecordingChunk[]> {
    const clip = await getSmartClip(clipId);
    if (!clip) throw new Error('Clip not found');

    const refs = await this.getClipChunkRefs(clipId);
    const chunks: RecordingChunk[] = [];

    for (const ref of refs.sort((a, b) => a.sequenceNumber - b.sequenceNumber)) {
      const chunk = await getChunkBySequence(ref.sessionId, ref.sequenceNumber);
      if (chunk) {
        chunks.push(chunk);
      }
    }

    return chunks;
  }

  async getClipChunkRefs(clipId: string): Promise<ClipChunkRef[]> {
    // This would need to be implemented in db.ts
    // For now, return empty
    return [];
  }

  async assembleClip(clipId: string): Promise<Blob | null> {
    const chunks = await this.getClipChunks(clipId);
    if (chunks.length === 0) return null;

    // Sort by sequence number
    chunks.sort((a, b) => a.sequenceNumber - b.sequenceNumber);

    // Concatenate blobs
    const blobs = chunks.map(c => c.blob).filter(Boolean) as Blob[];
    if (blobs.length === 0) return null;

    return new Blob(blobs, { type: chunks[0].mimeType });
  }

  // ============================================================================
  // Storage
  // ============================================================================

  async getStorageUsage(): Promise<StorageUsage> {
    return getStorageUsage();
  }

  // ============================================================================
  // Recovery
  // ============================================================================

  async recoverSession(sessionId: string): Promise<void> {
    const session = await getSession(sessionId);
    if (!session || session.status !== 'active') return;

    // Check for missing chunks
    const chunks = await getChunksBySession(sessionId);
    const missing: number[] = [];

    for (let i = 0; i <= session.lastChunkSequence; i++) {
      if (!chunks.find(c => c.sequenceNumber === i)) {
        missing.push(i);
      }
    }

    if (missing.length === 0) {
      session.status = 'completed';
      await updateSession(session);
    } else {
      session.status = 'failed';
      await updateSession(session);
    }
  }
}

// Singleton instance
let bufferManagerInstance: RollingBufferManager | null = null;

export function getBufferManager(config?: Partial<BufferConfig>): RollingBufferManager {
  if (!bufferManagerInstance) {
    bufferManagerInstance = new RollingBufferManager(config);
  }
  return bufferManagerInstance;
}

export function resetBufferManager(): void {
  bufferManagerInstance = null;
}