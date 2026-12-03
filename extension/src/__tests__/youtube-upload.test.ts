/**
 * Unit tests for YouTube Upload module
 * Tests resumable upload, progress tracking, error handling, and queue management
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock Chrome API
const mockChrome = {
  runtime: {
    sendMessage: vi.fn(),
  },
};

// Inject mock before importing the module
(global as any).chrome = mockChrome;

describe('YouTubeUpload', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('validateMetadata', () => {
    it('should validate valid metadata', () => {
      const { YouTubeUpload } = require('../background/youtube-upload.js');
      const upload = YouTubeUpload.getInstance();

      const metadata = {
        title: 'Test Video',
        description: 'Test Description',
        tags: ['test', 'video'],
        privacyStatus: 'unlisted' as const,
        categoryId: '22',
        language: 'en',
        madeForKids: false,
      };

      const result = upload.constructor.validateMetadata(metadata);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should reject empty title', () => {
      const { YouTubeUpload } = require('../background/youtube-upload.js');
      const upload = YouTubeUpload.getInstance();

      const metadata = {
        title: '',
        description: 'Test Description',
        tags: ['test'],
        privacyStatus: 'unlisted' as const,
        categoryId: '22',
        language: 'en',
        madeForKids: false,
      };

      const result = upload.constructor.validateMetadata(metadata);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Title is required');
    });

    it('should reject title over 100 characters', () => {
      const { YouTubeUpload } = require('../background/youtube-upload.js');
      const upload = YouTubeUpload.getInstance();

      const metadata = {
        title: 'A'.repeat(101),
        description: 'Test Description',
        tags: ['test'],
        privacyStatus: 'unlisted' as const,
        categoryId: '22',
        language: 'en',
        madeForKids: false,
      };

      const result = upload.constructor.validateMetadata(metadata);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Title must be 100 characters or less');
    });

    it('should reject description over 5000 characters', () => {
      const { YouTubeUpload } = require('../background/youtube-upload.js');
      const upload = YouTubeUpload.getInstance();

      const metadata = {
        title: 'Test Video',
        description: 'A'.repeat(5001),
        tags: ['test'],
        privacyStatus: 'unlisted' as const,
        categoryId: '22',
        language: 'en',
        madeForKids: false,
      };

      const result = upload.constructor.validateMetadata(metadata);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Description must be 5000 characters or less');
    });

    it('should accept valid title and description', () => {
      const { YouTubeUpload } = require('../background/youtube-upload.js');
      const upload = YouTubeUpload.getInstance();

      const metadata = {
        title: 'Test Video Title',
        description: 'Test Description',
        tags: ['test', 'video'],
        privacyStatus: 'public' as const,
        categoryId: '22',
        language: 'auto',
        madeForKids: true,
      };

      const result = upload.constructor.validateMetadata(metadata);
      expect(result.valid).toBe(true);
    });
  });

  describe('formatProgress', () => {
    it('should format progress correctly', () => {
      const { YouTubeUpload } = require('../background/youtube-upload.js');

      const progress: any = {
        uploadedBytes: 1024,
        totalBytes: 4096,
        percentage: 25,
        speedBytesPerSec: 5120,
        etaSeconds: 0.6,
        stage: 'uploading',
      };

      const formatted = YouTubeUpload.formatProgress(progress);
      expect(formatted.percentage).toBe('25%');
      expect(formatted.uploaded).toBe('1 KB');
      expect(formatted.total).toBe('4 KB');
      expect(formatted.speed).toBe('5.0 KB/s');
      expect(formatted.eta).toBe('1s');
    });
  });

  describe('formatBytes', () => {
    it('should format bytes correctly', () => {
      const { YouTubeUpload } = require('../background/youtube-upload.js');

      expect(YouTubeUpload.formatBytes(0)).toBe('0 B');
      expect(YouTubeUpload.formatBytes(512)).toBe('512 B');
      expect(YouTubeUpload.formatBytes(1024)).toBe('1 KB');
      expect(YouTubeUpload.formatBytes(1536)).toBe('1.5 KB');
      expect(YouTubeUpload.formatBytes(1024 * 1024)).toBe('1 MB');
      expect(YouTubeUpload.formatBytes(1024 * 1024 * 1024)).toBe('1 GB');
    });
  });

  describe('formatSpeed', () => {
    it('should format speed correctly', () => {
      const { YouTubeUpload } = require('../background/youtube-upload.js');

      expect(YouTubeUpload.formatSpeed(1024)).toBe('1 KB/s');
      expect(YouTubeUpload.formatSpeed(1024 * 1024)).toBe('1 MB/s');
      expect(YouTubeUpload.formatSpeed(1024 * 512)).toBe('512 KB/s');
    });
  });

  describe('formatDuration', () => {
    it('should format duration correctly', () => {
      const { YouTubeUpload } = require('../background/youtube-upload.js');

      expect(YouTubeUpload.formatDuration(30)).toBe('30s');
      expect(YouTubeUpload.formatDuration(90)).toBe('1m');
      expect(YouTubeUpload.formatDuration(3661)).toBe('1h');
      expect(YouTubeUpload.formatDuration(0)).toBe('0s');
      expect(YouTubeUpload.formatDuration(-1)).toBe('∞');
      expect(YouTubeUpload.formatDuration(Infinity)).toBe('∞');
    });
  });

  describe('createJob', () => {
    it('should create a job with auto-generated ID', () => {
      const { YouTubeUpload } = require('../background/youtube-upload.js');
      const upload = YouTubeUpload.getInstance();

      // Create mock clip
      const clip = {
        id: 'clip-test-id',
        videoId: 'video-id',
        videoTitle: 'Test Clip',
        channelName: 'Test Channel',
        startMs: 0,
        endMs: 60000,
        durationMs: 60000,
        source: 'vod_capture' as const,
        status: 'ready' as const,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        videoBlob: new Blob(['test'], { type: 'video/webm' }),
      } as any;

      const metadata = {
        title: 'Test Video',
        description: 'Test Description',
        tags: ['test'],
        privacyStatus: 'unlisted' as const,
        categoryId: '22',
        madeForKids: false,
      };

      const job = upload.createJob(clip, metadata);
      expect(job.id).toBeDefined();
      expect(job.id).toMatch(/^[0-9a-f-]{36}$/); // UUID format
      expect(job.clipId).toBe(clip.id);
      expect(job.metadata.title).toBe('Test Video');
      expect(job.status).toBe('pending');
      expect(job.retryCount).toBe(0);
    });

    it('should throw error when clip has no video data', () => {
      const { YouTubeUpload } = require('../background/youtube-upload.js');
      const upload = YouTubeUpload.getInstance();

      const clip = {
        id: 'clip-test-id',
        videoBlob: undefined,
      } as any;

      const metadata = {
        title: 'Test',
        description: '',
        tags: [],
        privacyStatus: 'unlisted' as const,
        categoryId: '22',
        madeForKids: false,
      };

      expect(() => upload.createJob(clip as any, metadata)).toThrow('Clip has no video data');
    });
  });

  describe('getJobsByStatus', () => {
    it('should return jobs by status', () => {
      const { YouTubeUpload } = require('../background/youtube-upload.js');
      const upload = YouTubeUpload.getInstance();

      // Create mock jobs
      const mockJobs = [
        { id: 'job-1', status: 'pending' as const, clipId: 'clip-1', createdAt: Date.now(), progress: { uploadedBytes: 0, totalBytes: 100, percentage: 0, speedBytesPerSec: 0, etaSeconds: 0, stage: 'pending' as const }, metadata: {}, retryCount: 0 },
        { id: 'job-2', status: 'completed' as const, clipId: 'clip-2', createdAt: Date.now(), progress: { uploadedBytes: 100, totalBytes: 100, percentage: 100, speedBytesPerSec: 100, etaSeconds: 0, stage: 'completed' as const }, metadata: {}, retryCount: 0 },
        { id: 'job-3', status: 'failed' as const, clipId: 'clip-3', createdAt: Date.now(), progress: { uploadedBytes: 0, totalBytes: 100, percentage: 0, speedBytesPerSec: 0, etaSeconds: 0, stage: 'failed' as const }, metadata: {}, retryCount: 0, error: 'Network error' },
      ];

      // Mock getAllJobs
      vi.spyOn(upload, 'getAllJobs').mockReturnValue(mockJobs as any);

      const pendingJobs = upload.getJobsByStatus('pending');
      expect(pendingJobs).toHaveLength(1);
      expect(pendingJobs[0].id).toBe('job-1');

      const completedJobs = upload.getJobsByStatus('completed');
      expect(completedJobs).toHaveLength(1);
      expect(completedJobs[0].id).toBe('job-2');

      const failedJobs = upload.getJobsByStatus('failed');
      expect(failedJobs).toHaveLength(1);
      expect(failedJobs[0].error).toBe('Network error');
    });
  });

  describe('cancelJob', () => {
    it('should cancel a job', () => {
      const { YouTubeUpload } = require('../background/youtube-upload.js');
      const upload = YouTubeUpload.getInstance();

      const mockJob = {
        id: 'job-1',
        status: 'uploading' as const,
        clipId: 'clip-1',
        createdAt: Date.now(),
        progress: { uploadedBytes: 50, totalBytes: 100, percentage: 50, speedBytesPerSec: 100, etaSeconds: 1, stage: 'uploading' as const },
        metadata: {},
        retryCount: 0,
      };

      // Mock getJob
      vi.spyOn(upload, 'getJob').mockReturnValue(mockJob as any);

      const result = upload.cancelJob('job-1');
      expect(result).toBe(true);
    });

    it('should return false for non-existent job', () => {
      const { YouTubeUpload } = require('../background/youtube-upload.js');
      const upload = YouTubeUpload.getInstance();

      vi.spyOn(upload, 'getJob').mockReturnValue(undefined);

      const result = upload.cancelJob('non-existent');
      expect(result).toBe(false);
    });
  });
});