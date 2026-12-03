/**
 * YouTube Upload Module
 * Implements resumable upload via YouTube Data API v3 with progress tracking
 */

import type { CapturedClip, ExtensionError } from '@shared/types.js';
import { YOUTUBE_API, ERROR_CODES } from '@shared/constants.js';
import { youtubeAuth } from './youtube-auth.js';

export interface UploadMetadata {
  title: string;
  description: string;
  tags: string[];
  privacyStatus: 'public' | 'unlisted' | 'private';
  categoryId: string;
  language?: string;
  madeForKids: boolean;
  thumbnailPath?: string;
}

export interface UploadProgress {
  uploadedBytes: number;
  totalBytes: number;
  percentage: number;
  speedBytesPerSec: number;
  etaSeconds: number;
  stage: 'initiating' | 'uploading' | 'finalizing' | 'completed' | 'failed';
}

export interface UploadResult {
  videoId: string;
  videoUrl: string;
  status: 'uploaded' | 'processing' | 'failed';
  privacyStatus: string;
}

export interface UploadJob {
  id: string;
  clipId: string;
  fileBlob: Blob;
  fileName: string;
  metadata: UploadMetadata;
  status: UploadJobStatus;
  progress: UploadProgress;
  uploadUrl?: string; // Resumable session URL
  videoId?: string;
  videoUrl?: string;
  error?: string;
  createdAt: number;
  startedAt?: number;
  completedAt?: number;
  retryCount: number;
}

export type UploadJobStatus =
  | 'pending'
  | 'initiating'
  | 'uploading'
  | 'finalizing'
  | 'processing' // YouTube processing after upload
  | 'completed'
  | 'failed'
  | 'cancelled';

const CHUNK_SIZE = YOUTUBE_API.CHUNK_SIZE; // 16MB
const MAX_RETRIES = YOUTUBE_API.MAX_UPLOAD_RETRIES;
const RETRY_BASE_DELAY_MS = 1000;

export class YouTubeUpload {
  private static instance: YouTubeUpload;
  private jobs: Map<string, UploadJob> = new Map();
  private abortControllers: Map<string, AbortController> = new Map();
  private listeners: Set<(jobs: UploadJob[]) => void> = new Set();
  private processingQueue = false;

  private constructor() {}

  static getInstance(): YouTubeUpload {
    if (!YouTubeUpload.instance) {
      YouTubeUpload.instance = new YouTubeUpload();
    }
    return YouTubeUpload.instance;
  }

  // Subscribe to job updates
  subscribe(listener: (jobs: UploadJob[]) => void): () => void {
    this.listeners.add(listener);
    listener(this.getAllJobs());
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener(this.getAllJobs());
    }
  }

  getAllJobs(): UploadJob[] {
    return Array.from(this.jobs.values()).sort((a, b) => b.createdAt - a.createdAt);
  }

  getJob(jobId: string): UploadJob | undefined {
    return this.jobs.get(jobId);
  }

  getJobsByStatus(status: UploadJobStatus): UploadJob[] {
    return this.getAllJobs().filter(j => j.status === status);
  }

  // Create a new upload job
  createJob(clip: CapturedClip, metadata: UploadMetadata): UploadJob {
    if (!clip.videoBlob) {
      throw new Error('Clip has no video data');
    }

    const job: UploadJob = {
      id: crypto.randomUUID(),
      clipId: clip.id,
      fileBlob: clip.videoBlob,
      fileName: clip.title || `clip_${clip.id}`,
      metadata,
      status: 'pending',
      progress: {
        uploadedBytes: 0,
        totalBytes: clip.videoBlob.size,
        percentage: 0,
        speedBytesPerSec: 0,
        etaSeconds: 0,
        stage: 'initiating',
      },
      createdAt: Date.now(),
      retryCount: 0,
    };

    this.jobs.set(job.id, job);
    this.notify();
    this.processQueue();
    return job;
  }

  // Cancel an upload job
  cancelJob(jobId: string): boolean {
    const job = this.jobs.get(jobId);
    if (!job) return false;

    if (job.status === 'uploading' || job.status === 'initiating') {
      const controller = this.abortControllers.get(jobId);
      if (controller) {
        controller.abort();
      }
    }

    job.status = 'cancelled';
    job.completedAt = Date.now();
    this.notify();
    return true;
  }

  // Retry a failed or cancelled job
  async retryJob(jobId: string): Promise<void> {
    const job = this.jobs.get(jobId);
    if (!job) throw new Error('Job not found');

    if (job.status !== 'failed' && job.status !== 'cancelled') {
      throw new Error('Can only retry failed or cancelled jobs');
    }

    // Reset job state
    job.status = 'pending';
    job.progress = {
      uploadedBytes: 0,
      totalBytes: job.fileBlob.size,
      percentage: 0,
      speedBytesPerSec: 0,
      etaSeconds: 0,
      stage: 'initiating',
    };
    job.error = undefined;
    job.uploadUrl = undefined;
    job.retryCount += 1;
    job.startedAt = undefined;
    job.completedAt = undefined;

    this.notify();
    this.processQueue();
  }

  // Delete a job from history
  deleteJob(jobId: string): boolean {
    const job = this.jobs.get(jobId);
    if (!job) return false;

    if (job.status === 'uploading' || job.status === 'initiating') {
      this.cancelJob(jobId);
    }

    this.jobs.delete(jobId);
    this.notify();
    return true;
  }

  // Process upload queue sequentially
  private async processQueue(): Promise<void> {
    if (this.processingQueue) return;
    this.processingQueue = true;

    while (true) {
      const pendingJobs = this.getJobsByStatus('pending');
      if (pendingJobs.length === 0) break;

      const job = pendingJobs[0];
      await this.executeUpload(job);

      // Check if there are more pending jobs
      const stillPending = this.getJobsByStatus('pending');
      if (stillPending.length === 0) break;
    }

    this.processingQueue = false;
  }

  // Execute the upload for a single job
  private async executeUpload(job: UploadJob): Promise<void> {
    const controller = new AbortController();
    this.abortControllers.set(job.id, controller);

    try {
      job.status = 'initiating';
      job.startedAt = Date.now();
      job.progress.stage = 'initiating';
      this.notify();

      // Get auth header
      const authHeader = await youtubeAuth.getAuthHeader();

      // Step 1: Initiate resumable upload
      const uploadUrl = await this.initiateResumableUpload(job, authHeader, controller.signal);
      job.uploadUrl = uploadUrl;
      job.status = 'uploading';
      job.progress.stage = 'uploading';
      this.notify();

      // Step 2: Upload video data in chunks
      await this.uploadChunks(job, authHeader, controller.signal);

      // Step 3: Finalize and get video ID
      job.status = 'finalizing';
      job.progress.stage = 'finalizing';
      this.notify();

      const result = await this.finalizeUpload(job, authHeader, controller.signal);

      job.videoId = result.videoId;
      job.videoUrl = result.videoUrl;
      job.status = result.status === 'uploaded' ? 'completed' : 'processing';
      job.progress.stage = 'completed';
      job.progress.percentage = 100;
      job.progress.uploadedBytes = job.fileBlob.size;
      job.completedAt = Date.now();
      this.notify();

      // If processing, poll for completion
      if (job.status === 'processing') {
        await this.pollProcessingStatus(job, authHeader);
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        job.status = 'cancelled';
        job.completedAt = Date.now();
      } else {
        const err = error as Error;
        job.error = err.message;
        job.status = 'failed';
        job.completedAt = Date.now();

        // Retry logic for transient errors
        if (job.retryCount < MAX_RETRIES && this.isRetryableError(err)) {
          await this.scheduleRetry(job);
        }
      }
      this.notify();
    } finally {
      this.abortControllers.delete(job.id);
    }
  }

  // Initiate resumable upload session
  private async initiateResumableUpload(
    job: UploadJob,
    authHeader: { Authorization: string },
    signal: AbortSignal
  ): Promise<string> {
    const { metadata } = job;

    const requestBody = {
      snippet: {
        title: metadata.title.slice(0, 100),
        description: metadata.description.slice(0, 5000),
        tags: metadata.tags,
        categoryId: metadata.categoryId,
        defaultLanguage: metadata.language,
      },
      status: {
        privacyStatus: metadata.privacyStatus,
        selfDeclaredMadeForKids: metadata.madeForKids,
      },
    };

    const response = await fetch(
      `${YOUTUBE_API.UPLOAD_URL}?uploadType=resumable&part=snippet,status`,
      {
        method: 'POST',
        headers: {
          ...authHeader,
          'Content-Type': 'application/json',
          'X-Upload-Content-Type': job.fileBlob.type || 'video/mp4',
          'X-Upload-Content-Length': job.fileBlob.size.toString(),
        },
        body: JSON.stringify(requestBody),
        signal,
      }
    );

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(`Failed to initiate upload: ${response.status} ${JSON.stringify(errorData)}`);
    }

    const uploadUrl = response.headers.get('Location');
    if (!uploadUrl) {
      throw new Error('No upload URL returned from YouTube API');
    }

    return uploadUrl;
  }

  // Upload video file in chunks
  private async uploadChunks(
    job: UploadJob,
    authHeader: { Authorization: string },
    signal: AbortSignal
  ): Promise<void> {
    const fileSize = job.fileBlob.size;
    let uploaded = 0;
    const startTime = Date.now();

    // Read file as array buffer for chunking
    const arrayBuffer = await job.fileBlob.arrayBuffer();

    while (uploaded < fileSize) {
      if (signal.aborted) {
        throw new DOMException('Upload cancelled', 'AbortError');
      }

      const chunkEnd = Math.min(uploaded + CHUNK_SIZE, fileSize);
      const chunk = arrayBuffer.slice(uploaded, chunkEnd);
      const chunkSize = chunk.byteLength;

      const response = await fetch(job.uploadUrl!, {
        method: 'PUT',
        headers: {
          ...authHeader,
          'Content-Range': `bytes ${uploaded}-${chunkEnd - 1}/${fileSize}`,
          'Content-Length': chunkSize.toString(),
        },
        body: chunk,
        signal,
      });

      if (response.status === 308) {
        // Resume incomplete - continue from where we left off
        const rangeHeader = response.headers.get('Range');
        if (rangeHeader) {
          const match = rangeHeader.match(/bytes=0-(\d+)/);
          if (match) {
            uploaded = parseInt(match[1], 10) + 1;
          } else {
            uploaded = chunkEnd;
          }
        } else {
          uploaded = chunkEnd;
        }
      } else if (response.status === 200 || response.status === 201) {
        // Upload complete
        const data = await response.json();
        job.videoId = data.id;
        uploaded = fileSize;
        break;
      } else if (response.status === 404 || response.status === 400) {
        // Resumable session expired or invalid
        throw new Error('Upload session expired. Please retry.');
      } else {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(`Upload failed: ${response.status} ${JSON.stringify(errorData)}`);
      }

      // Update progress
      const elapsedSec = (Date.now() - startTime) / 1000;
      const speed = elapsedSec > 0 ? uploaded / elapsedSec : 0;
      const remaining = fileSize - uploaded;
      const eta = speed > 0 ? remaining / speed : 0;

      job.progress.uploadedBytes = uploaded;
      job.progress.totalBytes = fileSize;
      job.progress.percentage = Math.round((uploaded / fileSize) * 100);
      job.progress.speedBytesPerSec = speed;
      job.progress.etaSeconds = Math.round(eta);

      this.notify();
    }
  }

  // Finalize upload and get result
  private async finalizeUpload(
    job: UploadJob,
    authHeader: { Authorization: string },
    signal: AbortSignal
  ): Promise<UploadResult> {
    if (job.videoId) {
      // Already got video ID from final chunk response
      return {
        videoId: job.videoId,
        videoUrl: `https://youtube.com/watch?v=${job.videoId}`,
        status: 'uploaded',
        privacyStatus: job.metadata.privacyStatus,
      };
    }

    // Should not happen with proper resumable upload, but handle anyway
    const response = await fetch(job.uploadUrl!, {
      method: 'PUT',
      headers: {
        ...authHeader,
        'Content-Range': `bytes */${job.fileBlob.size}`,
        'Content-Length': '0',
      },
      body: new ArrayBuffer(0),
      signal,
    });

    if (response.status === 200 || response.status === 201) {
      const data = await response.json();
      return {
        videoId: data.id,
        videoUrl: `https://youtube.com/watch?v=${data.id}`,
        status: 'uploaded',
        privacyStatus: job.metadata.privacyStatus,
      };
    }

    throw new Error(`Failed to finalize upload: ${response.status}`);
  }

  // Poll YouTube for video processing status
  private async pollProcessingStatus(
    job: UploadJob,
    authHeader: { Authorization: string }
  ): Promise<void> {
    const maxPolls = 60; // 5 minutes max (5 sec intervals)
    let polls = 0;

    while (polls < maxPolls) {
      await new Promise(resolve => setTimeout(resolve, 5000));
      polls++;

      try {
        const response = await fetch(
          `${YOUTUBE_API.BASE_URL}/videos?part=status,processingDetails&id=${job.videoId}`,
          { headers: authHeader }
        );

        if (!response.ok) continue;

        const data = await response.json();
        const video = data.items?.[0];
        if (!video) continue;

        const uploadStatus = video.status?.uploadStatus;
        const processingStatus = video.processingDetails?.processingStatus;

        if (uploadStatus === 'processed' && processingStatus === 'succeeded') {
          job.status = 'completed';
          this.notify();
          return;
        }

        if (uploadStatus === 'failed' || processingStatus === 'failed') {
          const error = video.processingDetails?.processingFailureReason || 'Processing failed';
          job.status = 'failed';
          job.error = `YouTube processing failed: ${error}`;
          this.notify();
          return;
        }
      } catch {
        // Ignore polling errors
      }
    }

    // Timeout - assume still processing
    job.status = 'completed'; // Mark as completed from our perspective
    this.notify();
  }

  // Check if error is retryable
  private isRetryableError(error: Error): boolean {
    const message = error.message.toLowerCase();
    const retryablePatterns = [
      'network',
      'timeout',
      'econnreset',
      'etimedout',
      '503',
      '502',
      '504',
      'session expired',
      'connection',
    ];
    return retryablePatterns.some(p => message.includes(p));
  }

  // Schedule retry with exponential backoff
  private async scheduleRetry(job: UploadJob): Promise<void> {
    const delay = RETRY_BASE_DELAY_MS * Math.pow(2, job.retryCount);
    await new Promise(resolve => setTimeout(resolve, delay));

    if (job.status === 'failed') {
      job.status = 'pending';
      job.error = undefined;
      this.notify();
      this.processQueue();
    }
  }

  // Format progress for display
  static formatProgress(progress: UploadProgress): {
    percentage: string;
    speed: string;
    eta: string;
    uploaded: string;
    total: string;
  } {
    return {
      percentage: `${progress.percentage}%`,
      speed: YouTubeUpload.formatSpeed(progress.speedBytesPerSec),
      eta: YouTubeUpload.formatDuration(progress.etaSeconds),
      uploaded: YouTubeUpload.formatBytes(progress.uploadedBytes),
      total: YouTubeUpload.formatBytes(progress.totalBytes),
    };
  }

  static formatBytes(bytes: number): string {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
  }

  static formatSpeed(bytesPerSec: number): string {
    return `${YouTubeUpload.formatBytes(bytesPerSec)}/s`;
  }

  static formatDuration(seconds: number): string {
    if (seconds < 0 || !isFinite(seconds)) return '∞';
    if (seconds < 60) return `${Math.round(seconds)}s`;
    if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
    return `${Math.round(seconds / 3600)}h`;
  }

  // Validate metadata before upload
  static validateMetadata(metadata: UploadMetadata): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    if (!metadata.title || metadata.title.trim().length === 0) {
      errors.push('Title is required');
    } else if (metadata.title.length > 100) {
      errors.push('Title must be 100 characters or less');
    }

    if (metadata.description && metadata.description.length > 5000) {
      errors.push('Description must be 5000 characters or less');
    }

    if (metadata.tags && metadata.tags.join(',').length > 500) {
      errors.push('Tags must be 500 characters or less total');
    }

    if (!['public', 'unlisted', 'private'].includes(metadata.privacyStatus)) {
      errors.push('Invalid privacy status');
    }

    return { valid: errors.length === 0, errors };
  }
}

export const youtubeUpload = YouTubeUpload.getInstance();