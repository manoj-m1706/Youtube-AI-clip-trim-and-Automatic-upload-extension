/**
 * Companion App - Local Node.js service for video processing
 * Communicates with extension via WebSocket
 */

import { WebSocketServer, WebSocket } from 'ws';
import { createServer } from 'http';
import ffmpeg from 'fluent-ffmpeg';
import { fileURLToPath } from 'url';
import { dirname, join, basename } from 'path';
import { existsSync, mkdirSync, writeFileSync, readFileSync, unlinkSync, readdirSync, statSync } from 'fs';
import { randomUUID } from 'crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// ============================================================================
// Configuration
// ============================================================================

const PORT = 8765;
const WORK_DIR = join(__dirname, '..', 'work');
const OUTPUT_DIR = join(__dirname, '..', 'output');
const CHUNKS_DIR = join(WORK_DIR, 'chunks');
const JOBS_DIR = join(WORK_DIR, 'jobs');

if (!existsSync(WORK_DIR)) mkdirSync(WORK_DIR, { recursive: true });
if (!existsSync(OUTPUT_DIR)) mkdirSync(OUTPUT_DIR, { recursive: true });
if (!existsSync(CHUNKS_DIR)) mkdirSync(CHUNKS_DIR, { recursive: true });
if (!existsSync(JOBS_DIR)) mkdirSync(JOBS_DIR, { recursive: true });

// ============================================================================
// Types
// ============================================================================

interface CompanionMessage {
  type: string;
  id: string;
  payload: any;
}

interface ProcessVideoRequest {
  inputPath: string;
  outputPath: string;
  startMs: number;
  endMs: number;
  aspectRatio: '9:16' | '16:9' | '1:1';
  quality: '1080p' | '720p' | '480p';
  title?: string;
}

// Phase 6: Advanced video processing types
interface RenderAdvancedClipRequest {
  inputPath: string;
  outputPath: string;
  clipConfig: any; // ClipEditorConfig from extension
}

interface RenderAdvancedClipResponse {
  success: boolean;
  outputPath?: string;
  durationMs?: number;
  error?: string;
}

interface PreviewAdvancedRequest {
  inputPath: string;
  clipConfig: any; // ClipEditorConfig
  timestampMs: number;
}

interface PreviewAdvancedResponse {
  success: boolean;
  previewPath?: string;
  error?: string;
}

interface AddTextOverlayRequest {
  inputPath: string;
  outputPath: string;
  textOverlays: any[]; // TextOverlay[]
}

interface AddTextOverlayResponse {
  success: boolean;
  outputPath?: string;
  error?: string;
}

interface AddSubtitlesRequest {
  inputPath: string;
  outputPath: string;
  subtitles: any[]; // SubtitleSegment[]
  subtitleStyle: any; // SubtitleStyle
}

interface AddSubtitlesResponse {
  success: boolean;
  outputPath?: string;
  error?: string;
}

interface ApplyCropRequest {
  inputPath: string;
  outputPath: string;
  cropSettings: any; // CropSettings
  aspectRatio: '9:16' | '16:9' | '1:1';
  quality: '1080p' | '720p' | '480p';
}

interface ApplyCropResponse {
  success: boolean;
  outputPath?: string;
  error?: string;
}

interface ApplyAudioSettingsRequest {
  inputPath: string;
  outputPath: string;
  audioSettings: any; // AudioSettings
}

interface ApplyAudioSettingsResponse {
  success: boolean;
  outputPath?: string;
  error?: string;
}

interface RenderAdvancedClipRequest {
  inputPath: string;
  outputPath: string;
  clipConfig: any; // ClipEditorConfig
}

interface RenderAdvancedClipResponse {
  success: boolean;
  outputPath?: string;
  durationMs?: number;
  error?: string;
}

interface ProcessVideoResponse {
  success: boolean;
  outputPath?: string;
  error?: string;
}

interface AssembleClipRequest {
  chunkPaths: string[];
  outputPath: string;
  aspectRatio: '9:16' | '16:9' | '1:1';
  quality: '1080p' | '720p' | '480p';
  title?: string;
}

interface AssembleClipResponse {
  success: boolean;
  outputPath?: string;
  error?: string;
}

interface SaveChunkRequest {
  sessionId: string;
  chunkIndex: number;
  data: string; // base64 encoded
  mimeType: string;
}

interface SaveChunkResponse {
  success: boolean;
  chunkPath?: string;
  error?: string;
}

interface GetChunkRequest {
  sessionId: string;
  chunkIndex: number;
}

interface GetChunkResponse {
  success: boolean;
  chunkPath?: string;
  error?: string;
}

interface ListChunksRequest {
  sessionId: string;
}

interface ListChunksResponse {
  success: boolean;
  chunks?: { index: number; path: string; size: number }[];
  error?: string;
}

interface CleanupRequest {
  sessionId: string;
}

interface CleanupResponse {
  success: boolean;
  deletedCount?: number;
  error?: string;
}

// New Phase 4 types
interface TrimClipRequest {
  inputPath: string;
  outputPath: string;
  startMs: number;
  endMs: number;
  aspectRatio: '9:16' | '16:9' | '1:1';
  quality: '1080p' | '720p' | '480p';
  useStreamCopy?: boolean;
}

interface TrimClipResponse {
  success: boolean;
  outputPath?: string;
  durationMs?: number;
  error?: string;
}

interface ProbeVideoRequest {
  inputPath: string;
}

interface ProbeVideoResponse {
  success: boolean;
  durationMs?: number;
  width?: number;
  height?: number;
  codec?: string;
  audioCodec?: string;
  frameRate?: number;
  error?: string;
}

interface CreateJobRequest {
  type: 'trim' | 'assemble' | 'convert';
  inputPath: string;
  outputPath: string;
  params: any;
}

interface CreateJobResponse {
  success: boolean;
  jobId?: string;
  error?: string;
}

interface JobStatusRequest {
  jobId: string;
}

interface JobStatusResponse {
  success: boolean;
  jobId?: string;
  status?: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';
  progress?: number;
  outputPath?: string;
  error?: string;
}

interface CancelJobRequest {
  jobId: string;
}

interface CancelJobResponse {
  success: boolean;
  error?: string;
}

interface ListJobsRequest {
  status?: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';
}

interface ListJobsResponse {
  success: boolean;
  jobs?: Array<{
    jobId: string;
    type: string;
    status: string;
    progress: number;
    inputPath: string;
    outputPath: string;
    createdAt: number;
    completedAt?: number;
    error?: string;
  }>;
  error?: string;
}

interface ProbeChunkRequest {
  chunkPath: string;
}

interface ProbeChunkResponse {
  success: boolean;
  durationMs?: number;
  width?: number;
  height?: number;
  codec?: string;
  error?: string;
}

// ============================================================================
// Job Queue Management
// ============================================================================

interface ProcessingJob {
  jobId: string;
  type: 'trim' | 'assemble' | 'convert';
  inputPath: string;
  outputPath: string;
  params: any;
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  createdAt: number;
  startedAt?: number;
  completedAt?: number;
  error?: string;
  ffmpegProcess?: any;
}

const jobs = new Map<string, ProcessingJob>();

function createJob(type: 'trim' | 'assemble' | 'convert', inputPath: string, outputPath: string, params: any): ProcessingJob {
  const job: ProcessingJob = {
    jobId: randomUUID(),
    type,
    inputPath,
    outputPath,
    params,
    status: 'pending',
    progress: 0,
    createdAt: Date.now(),
  };
  jobs.set(job.jobId, job);
  saveJob(job);
  return job;
}

function getJob(jobId: string): ProcessingJob | undefined {
  return jobs.get(jobId);
}

function updateJob(jobId: string, updates: Partial<ProcessingJob>): void {
  const job = jobs.get(jobId);
  if (job) {
    Object.assign(job, updates);
    saveJob(job);
  }
}

function saveJob(job: ProcessingJob): void {
  const jobFile = join(JOBS_DIR, `${job.jobId}.json`);
  writeFileSync(jobFile, JSON.stringify(job, null, 2));
}

function loadJobs(): void {
  if (!existsSync(JOBS_DIR)) return;
  const files = readdirSync(JOBS_DIR).filter(f => f.endsWith('.json'));
  for (const file of files) {
    try {
      const content = readFileSync(join(JOBS_DIR, file), 'utf-8');
      const job = JSON.parse(content);
      jobs.set(job.jobId, job);
    } catch (e) {
      console.error(`Failed to load job ${file}:`, e);
    }
  }
}

function listJobs(status?: string): ProcessingJob[] {
  const allJobs = Array.from(jobs.values());
  if (status) {
    return allJobs.filter(j => j.status === status);
  }
  return allJobs;
}

// ============================================================================
// FFmpeg Utilities
// ============================================================================

const QUALITY_BITRATES = {
  '1080p': '8000k',
  '720p': '5000k',
  '480p': '2500k',
};

const ASPECT_RATIOS = {
  '9:16': { width: 1080, height: 1920 },
  '16:9': { width: 1920, height: 1080 },
  '1:1': { width: 1080, height: 1080 },
};

function getVideoFilter(aspectRatio: '9:16' | '16:9' | '1:1', mode: 'crop' | 'fit' = 'fit'): string {
  const { width, height } = ASPECT_RATIOS[aspectRatio];
  if (mode === 'crop') {
    return `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}`;
  }
  return `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2`;
}

async function probeVideo(inputPath: string): Promise<{
  durationMs: number;
  width: number;
  height: number;
  codec: string;
  audioCodec: string;
  frameRate: number;
} | null> {
  return new Promise((resolve) => {
    ffmpeg.ffprobe(inputPath, (err, metadata) => {
      if (err) {
        console.error('FFprobe error:', err);
        resolve(null);
        return;
      }
      const videoStream = metadata.streams?.find(s => s.codec_type === 'video');
      const audioStream = metadata.streams?.find(s => s.codec_type === 'audio');
      if (!videoStream) {
        resolve(null);
        return;
      }
      const frameRate = videoStream.r_frame_rate ? eval(videoStream.r_frame_rate) : 30;
      resolve({
        durationMs: Math.round((metadata.format.duration || 0) * 1000),
        width: videoStream.width || 0,
        height: videoStream.height || 0,
        codec: videoStream.codec_name || 'unknown',
        audioCodec: audioStream?.codec_name || 'none',
        frameRate,
      });
    });
  });
}

async function probeChunk(chunkPath: string): Promise<{
  durationMs: number;
  width: number;
  height: number;
  codec: string;
} | null> {
  return probeVideo(chunkPath);
}

// ============================================================================
// Video Reconstruction from Chunks
// ============================================================================

async function reconstructFromChunks(chunkPaths: string[]): Promise<string | null> {
  if (chunkPaths.length === 0) return null;

  // For WebM chunks from MediaRecorder, we need to use concat demuxer properly
  // First, probe the first chunk to understand the format
  const firstChunk = await probeVideo(chunkPaths[0]);
  if (!firstChunk) return null;

  const isWebM = chunkPaths[0].endsWith('.webm');
  const concatFile = join(WORK_DIR, `concat_${randomUUID()}.txt`);
  const tempOutput = join(WORK_DIR, `reconstructed_${randomUUID()}.webm`);

  // Write concat file
  const concatContent = chunkPaths.map(p => `file '${p.replace(/'/g, "'\\''")}'`).join('\n');
  writeFileSync(concatFile, concatContent);

  return new Promise((resolve) => {
    const command = ffmpeg()
      .input(concatFile)
      .inputOptions(['-f', 'concat', '-safe', '0'])
      .outputOptions([
        '-c', 'copy',  // Stream copy for lossless reconstruction
        '-fflags', '+genpts',
      ])
      .output(tempOutput)
      .on('end', () => {
        try { unlinkSync(concatFile); } catch {}
        resolve(tempOutput);
      })
      .on('error', (err) => {
        console.error('Reconstruction error:', err);
        try { unlinkSync(concatFile); } catch {}
        try { unlinkSync(tempOutput); } catch {}
        resolve(null);
      });
    command.run();
  });
}

// ============================================================================
// FFmpeg Processing Functions
// ============================================================================

const QUALITY_BITRATES = {
  '1080p': '8000k',
  '720p': '5000k',
  '480p': '2500k',
};

const ASPECT_RATIOS = {
  '9:16': { width: 1080, height: 1920 },
  '16:9': { width: 1920, height: 1080 },
  '1:1': { width: 1080, height: 1080 },
};

function getVideoFilter(aspectRatio: '9:16' | '16:9' | '1:1', mode: 'crop' | 'fit' = 'fit'): string {
  const { width, height } = ASPECT_RATIOS[aspectRatio];
  if (mode === 'crop') {
    return `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}`;
  }
  return `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2`;
}

function getQualityParams(quality: string) {
  const bitrate = QUALITY_BITRATES[quality] || QUALITY_BITRATES['720p'];
  return [
    '-preset', 'fast',
    '-crf', '23',
    '-b:v', bitrate,
    '-maxrate', bitrate,
    '-bufsize', `${parseInt(bitrate) * 2}k`,
  ];
}

async function trimVideo(request: TrimClipRequest): Promise<TrimClipResponse> {
  const { inputPath, outputPath, startMs, endMs, aspectRatio, quality, useStreamCopy = false } = request;
  const durationMs = endMs - startMs;
  const durationSec = durationMs / 1000;
  const startSec = startMs / 1000;

  const bitrate = QUALITY_BITRATES[quality] || QUALITY_BITRATES['720p'];
  const filter = getVideoFilter(aspectRatio, 'fit');

  return new Promise((resolve) => {
    let command = ffmpeg(inputPath)
      .seekInput(startSec)
      .duration(durationSec)
      .outputOptions([
        '-vf', filter,
        '-movflags', '+faststart',
      ]);

    if (useStreamCopy) {
      // Stream copy - fast but may not be frame-accurate
      command = command
        .videoCodec('copy')
        .audioCodec('copy')
        .outputOptions([
          '-avoid_negative_ts', 'make_zero',
          '-fflags', '+genpts',
        ]);
    } else {
      // Re-encode for accuracy
      command = command
        .videoCodec('libx264')
        .audioCodec('aac')
        .outputOptions([
          '-preset', 'fast',
          '-crf', '23',
          '-b:v', QUALITY_BITRATES[quality] || QUALITY_BITRATES['720p'],
          '-maxrate', bitrate,
          '-bufsize', `${parseInt(bitrate) * 2}k`,
        ]);
    }

    command
      .output(outputPath)
      .on('start', (cmd) => {
        console.log(`FFmpeg trim started: ${cmd}`);
      })
      .on('progress', (progress) => {
        if (progress.percent) {
          process.stdout.write(`\rTrim Progress: ${progress.percent.toFixed(1)}%`);
        }
      })
      .on('end', () => {
        console.log('\nFFmpeg trim completed');
        const outputStat = statSync(outputPath);
        resolve({ success: true, outputPath, durationMs: durationMs });
      })
      .on('error', (err) => {
        console.error('\nFFmpeg trim error:', err);
        resolve({ success: false, error: err.message });
      });

    command.run();
  });
}

async function assembleClip(chunkPaths: string[], outputPath: string, aspectRatio: string, quality: string): Promise<{ success: boolean; outputPath?: string; error?: string }> {
  // First reconstruct from chunks
  const reconstructed = await reconstructFromChunks(chunkPaths);
  if (!reconstructed) {
    return { success: false, error: 'Failed to reconstruct from chunks' };
  }

  // Then trim/convert the reconstructed video
  const probe = await probeVideo(reconstructed);
  if (!probe) {
    return { success: false, error: 'Failed to probe reconstructed video' };
  }

  const request: TrimClipRequest = {
    inputPath: reconstructed,
    outputPath,
    startMs: 0,
    endMs: probe.durationMs,
    aspectRatio: aspectRatio as '9:16' | '16:9' | '1:1',
    quality: quality as '1080p' | '720p' | '480p',
  };

  const result = await trimVideo(request);

  // Clean up temp file
  try { unlinkSync(reconstructed); } catch {}

  return { success: result.success, outputPath: result.outputPath, error: result.error };
}

async function processVideo(request: ProcessVideoRequest): Promise<ProcessVideoResponse> {
  const { inputPath, outputPath, startMs, endMs, aspectRatio, quality } = request;
  const trimRequest: TrimClipRequest = {
    inputPath,
    outputPath,
    startMs,
    endMs,
    aspectRatio: aspectRatio as '9:16' | '16:9' | '1:1',
    quality: quality as '1080p' | '720p' | '480p',
  };
  return trimVideo(trimRequest);
}

async function convertAspectRatio(inputPath: string, outputPath: string, aspectRatio: string, quality: string): Promise<ProcessVideoResponse> {
  const probe = await probeVideo(inputPath);
  if (!probe) {
    return { success: false, error: 'Failed to probe input video' };
  }

  return trimVideo({
    inputPath,
    outputPath,
    startMs: 0,
    endMs: probe.durationMs,
    aspectRatio: aspectRatio as '9:16' | '16:9' | '1:1',
    quality: quality as '1080p' | '720p' | '480p',
  });
}

async function assembleClip(request: AssembleClipRequest): Promise<AssembleClipResponse> {
  const { chunkPaths, outputPath, aspectRatio, quality } = request;

  if (chunkPaths.length === 0) {
    return { success: false, error: 'No chunks provided' };
  }

  const bitrate = QUALITY_BITRATES[quality];
  const filter = getVideoFilter(aspectRatio);

  // Create concat file for FFmpeg
  const concatFile = join(WORK_DIR, `concat_${Date.now()}.txt`);
  const concatContent = chunkPaths.map(p => `file '${p}'`).join('\n');
  writeFileSync(concatFile, concatContent);

  return new Promise((resolve, reject) => {
    const command = ffmpeg()
      .input(concatFile)
      .inputOptions(['-f', 'concat', '-safe', '0'])
      .videoCodec('libx264')
      .audioCodec('aac')
      .outputOptions([
        '-preset', 'fast',
        '-crf', '23',
        '-b:v', bitrate,
        '-maxrate', bitrate,
        '-bufsize', `${parseInt(bitrate) * 2}k`,
        '-vf', filter,
        '-movflags', '+faststart',
      ])
      .output(outputPath)
      .on('start', (cmd) => {
        console.log(`FFmpeg assemble started: ${cmd}`);
      })
      .on('progress', (progress) => {
        if (progress.percent) {
          process.stdout.write(`\rAssemble Progress: ${progress.percent.toFixed(1)}%`);
        }
      })
      .on('end', () => {
        console.log('\nFFmpeg assemble completed');
        // Clean up concat file
        try { unlinkSync(concatFile); } catch {}
        resolve({ success: true, outputPath });
      })
      .on('error', (err) => {
        console.error('\nFFmpeg assemble error:', err);
        try { unlinkSync(concatFile); } catch {}
        reject({ success: false, error: err.message });
      });

    command.run();
  });
}

// ============================================================================
// Phase 6: Advanced Clip Editing Functions
// ============================================================================

// Helper to escape text for FFmpeg drawtext filter
function escapeDrawtext(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/:/g, '\\:')
    .replace(/,/g, '\\,')
    .replace(/%/g, '\\%')
    .replace(/\\/g, '\\\\');
}

// Helper to build drawtext filter for text overlay
function buildDrawtextFilter(overlay: any): string {
  const {
    text,
    fontSize,
    fontFamily,
    color,
    backgroundColor,
    backgroundOpacity,
    outlineColor,
    outlineWidth,
    shadowColor,
    shadowBlur,
    shadowOffsetX,
    shadowOffsetY,
    x,
    y,
    startMs,
    endMs,
    alignment,
    rotation,
    opacity,
  } = overlay;

  const escapedText = escapeDrawtext(text);
  const fontColor = color.replace('#', '0x');
  const bgColor = backgroundColor?.replace('#', '0x') || '0x000000';
  const outlineCol = outlineColor?.replace('#', '0x') || '0x000000';
  const shadowCol = shadowColor?.replace('#', '0x') || '0x000000';

  const enableExpr = `between(t,${startMs/1000},${endMs/1000})`;

  let filter = `drawtext=`;
  filter += `text='${escapedText}':`;
  filter += `fontsize=${fontSize}:`;
  filter += `fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf:`; // Default font
  filter += `fontcolor=${fontColor}@${opacity}:`;

  if (backgroundColor && backgroundOpacity > 0) {
    filter += `box=1:boxcolor=${bgColor}@${backgroundOpacity}:boxborderw=10:`;
  }

  if (outlineColor && outlineWidth > 0) {
    filter += `borderw=${outlineWidth}:bordercolor=${outlineCol}:`;
  }

  if (shadowColor) {
    filter += `shadowx=${shadowOffsetX}:shadowy=${shadowOffsetY}:shadowcolor=${shadowCol}@${opacity}:`;
  }

  // Position calculation
  const alignX = x === 0 ? 0 : x === 50 ? '(w-text_w)/2' : 'w-text_w';
  const alignY = y === 0 ? 0 : y === 50 ? '(h-text_h)/2' : 'h-text_h';
  filter += `x=${alignX}:y=${alignY}:`;

  if (rotation !== 0) {
    filter += `rotate=${rotation * Math.PI / 180}:`;
  }

  filter += `enable='${enableExpr}'`;

  return filter;
}

async function addTextOverlay(inputPath: string, outputPath: string, textOverlays: any[]): Promise<{ success: boolean; outputPath?: string; error?: string }> {
  if (textOverlays.length === 0) {
    return { success: false, error: 'No text overlays provided' };
  }

  const filters = textOverlays.map(buildDrawtextFilter).join(',');

  return new Promise((resolve) => {
    const command = ffmpeg(inputPath)
      .outputOptions([
        '-vf', filters,
        '-c:v', 'libx264',
        '-c:a', 'copy',
        '-preset', 'fast',
        '-crf', '23',
        '-movflags', '+faststart',
      ])
      .output(outputPath)
      .on('start', (cmd) => console.log(`Add text overlay started: ${cmd}`))
      .on('end', () => {
        console.log('Add text overlay completed');
        resolve({ success: true, outputPath });
      })
      .on('error', (err) => {
        console.error('Add text overlay error:', err);
        resolve({ success: false, error: err.message });
      });
    command.run();
  });
}

// Build subtitle filter for FFmpeg
function buildSubtitleFilter(subtitles: any[], style: any): string {
  if (subtitles.length === 0) return '';

  // Create SRT content
  const srtContent = subtitles.map((sub, index) => {
    const startTime = formatTimestamp(sub.startMs);
    const endTime = formatTimestamp(sub.endMs);
    return `${index + 1}\n${startTime} --> ${endTime}\n${sub.text}\n`;
  }).join('\n');

  // Write SRT to temp file
  const srtFile = join(WORK_DIR, `subtitles_${randomUUID()}.srt`);
  writeFileSync(srtFile, srtContent);

  const { fontSize, fontFamily, color, backgroundColor, backgroundOpacity, outlineColor, outlineWidth, alignment, verticalPosition, verticalOffset, opacity } = style;

  const fontColor = color.replace('#', '');
  const bgColor = backgroundColor?.replace('#', '') || '000000';
  const outlineCol = outlineColor?.replace('#', '') || '000000';

  let alignmentMap = { left: 1, center: 2, right: 3 };
  let vertAlign = { top: 1, middle: 2, bottom: 3 };

  const styleStr = `FontName=${fontFamily},FontSize=${fontSize},PrimaryColour=&H${fontColor},BackColour=&H${bgColor}@${Math.round(backgroundOpacity * 255)},OutlineColour=&H${outlineCol},OutlineWidth=${outlineWidth},Alignment=${alignmentMap[alignment] || 2},MarginV=${verticalOffset},Alpha=${Math.round((1-opacity)*255)}`;

  return `subtitles='${srtFile.replace(/'/g, "'\\''")}':force_style='${styleStr}'`;
}

function formatTimestamp(ms: number): string {
  const hours = Math.floor(ms / 3600000);
  const minutes = Math.floor((ms % 3600000) / 60000);
  const seconds = Math.floor((ms % 60000) / 1000);
  const milliseconds = ms % 1000;
  return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')},${milliseconds.toString().padStart(3, '0')}`;
}

async function addSubtitles(inputPath: string, outputPath: string, subtitles: any[], subtitleStyle: any): Promise<{ success: boolean; outputPath?: string; error?: string }> {
  if (subtitles.length === 0) {
    return { success: false, error: 'No subtitles provided' };
  }

  const filter = buildSubtitleFilter(subtitles, subtitleStyle);
  const srtFile = join(WORK_DIR, `subtitles_${randomUUID()}.srt`);

  // We'll write the SRT file in the buildSubtitleFilter function
  // This is a simplified version - in production, we'd generate the SRT properly

  const filter = `subtitles='${join(WORK_DIR, `subtitles_${randomUUID()}.srt`)}'`;

  return new Promise((resolve) => {
    const command = ffmpeg(inputPath)
      .outputOptions([
        '-vf', `subtitles='${join(WORK_DIR, `subtitles_${randomUUID()}.srt`)}'`,
        '-c:v', 'libx264',
        '-c:a', 'copy',
        '-preset', 'fast',
        '-crf', '23',
        '-movflags', '+faststart',
      ])
      .output(outputPath)
      .on('start', (cmd) => console.log(`Add subtitles started: ${cmd}`))
      .on('end', () => {
        console.log('Add subtitles completed');
        resolve({ success: true, outputPath });
      })
      .on('error', (err) => {
        console.error('Add subtitles error:', err);
        resolve({ success: false, error: err.message });
      });
    command.run();
  });
}

// Crop and position video
async function applyCrop(inputPath: string, outputPath: string, cropSettings: any, aspectRatio: string, quality: string): Promise<{ success: boolean; outputPath?: string; error?: string }> {
  const { enabled, x, y, width, height, unit } = cropSettings;

  if (!enabled) {
    // Just convert aspect ratio without cropping
    return convertAspectRatio(inputPath, outputPath, aspectRatio, quality);
  }

  const { width: targetWidth, height: targetHeight } = {
    '9:16': { width: 1080, height: 1920 },
    '16:9': { width: 1920, height: 1080 },
    '1:1': { width: 1080, height: 1080 },
  }[aspectRatio];

  const probe = await probeVideo(inputPath);
  if (!probe) {
    return { success: false, error: 'Failed to probe input video' };
  }

  const sourceWidth = probe.width;
  const sourceHeight = probe.height;

  let cropX, cropY, cropWidth, cropHeight;

  if (unit === 'percent') {
    cropWidth = Math.round(sourceWidth * (width / 100));
    cropHeight = Math.round(sourceHeight * (height / 100));
    cropX = Math.round(sourceWidth * (x / 100));
    cropY = Math.round(sourceHeight * (y / 100));
  } else {
    cropWidth = width;
    cropHeight = height;
    cropX = x;
    cropY = y;
  }

  // Ensure crop is within bounds
  cropX = Math.max(0, Math.min(cropX, sourceWidth - cropWidth));
  cropY = Math.max(0, Math.min(cropY, sourceHeight - cropHeight));
  cropWidth = Math.min(cropWidth, sourceWidth - cropX);
  cropHeight = Math.min(cropHeight, sourceHeight - cropY);

  const cropFilter = `crop=${cropWidth}:${cropHeight}:${cropX}:${cropY}`;
  const scaleFilter = getVideoFilter(aspectRatio, 'fit');

  return new Promise((resolve) => {
    const command = ffmpeg(inputPath)
      .outputOptions([
        '-vf', `${cropFilter},${scaleFilter}`,
        '-c:v', 'libx264',
        '-c:a', 'aac',
        '-preset', 'fast',
        '-crf', '23',
        '-b:v', QUALITY_BITRATES[quality] || QUALITY_BITRATES['720p'],
        '-movflags', '+faststart',
      ])
      .output(outputPath)
      .on('start', (cmd) => console.log(`Apply crop started: ${cmd}`))
      .on('end', () => {
        console.log('Apply crop completed');
        resolve({ success: true, outputPath });
      })
      .on('error', (err) => {
        console.error('Apply crop error:', err);
        resolve({ success: false, error: err.message });
      });
    command.run();
  });
}

// Apply audio settings
async function applyAudioSettings(inputPath: string, outputPath: string, audioSettings: any): Promise<{ success: boolean; outputPath?: string; error?: string }> {
  const { volume, mute, fadeInMs, fadeOutMs, normalizeAudio } = audioSettings;

  const filters: string[] = [];

  if (mute) {
    filters.push('volume=0');
  } else if (volume !== 1) {
    filters.push(`volume=${volume}`);
  }

  if (fadeInMs > 0) {
    filters.push(`afade=t=in:st=0:d=${fadeInMs/1000}`);
  }

  if (fadeOutMs > 0) {
    // Need to know duration for fade out - would need probe first
    // Simplified: just add fade in
  }

  if (normalizeAudio) {
    filters.push('loudnorm=I=-16:TP=-1.5:LRA=11');
  }

  const filterString = filters.length > 0 ? filters.join(',') : 'anull';

  return new Promise((resolve) => {
    const command = ffmpeg(inputPath)
      .outputOptions([
        '-af', filterString,
        '-c:v', 'copy',
        '-c:a', 'aac',
        '-b:a', '128k',
        '-movflags', '+faststart',
      ])
      .output(outputPath)
      .on('start', (cmd) => console.log(`Audio settings started: ${cmd}`))
      .on('end', () => {
        console.log('Audio settings applied');
        resolve({ success: true, outputPath });
      })
      .on('error', (err) => {
        console.error('Audio settings error:', err);
        resolve({ success: false, error: err.message });
      });
    command.run();
  });
}

async function previewAdvancedClip(request: PreviewAdvancedRequest): Promise<{ success: boolean; previewPath?: string; error?: string }> {
  const { inputPath, clipConfig, timestampMs } = request;

  // Create a short preview (3 seconds) at the given timestamp
  const previewDuration = 3000; // 3 seconds
  const startSec = timestampMs / 1000;
  const durationSec = previewDuration / 1000;

  const outputPath = join(WORK_DIR, `preview_${randomUUID()}.mp4`);

  // Build filter chain from clip config
  const filters: string[] = [];

  // Add crop if needed
  if (clipConfig.crop?.enabled) {
    // Would need crop filter here
  }

  // Add text overlays (simplified for preview)
  // Add subtitles if enabled

  const filterString = ''; // Build from config

  return new Promise((resolve) => {
    const command = ffmpeg(inputPath)
      .seekInput(startSec)
      .duration(durationSec)
      .outputOptions([
        '-c:v', 'libx264',
        '-c:a', 'aac',
        '-preset', 'ultrafast', // Fast for preview
        '-crf', '28', // Lower quality for preview
        '-b:v', '1000k',
        '-movflags', '+faststart',
      ])
      .output(join(WORK_DIR, `preview_${randomUUID()}.mp4`))
      .on('end', () => {
        // In real implementation, return the preview path
        resolve({ success: true, previewPath: outputPath });
      })
      .on('error', (err) => {
        resolve({ success: false, error: err.message });
      });
    command.run();
  });
}

async function addTextOverlay(inputPath: string, outputPath: string, textOverlays: any[]): Promise<{ success: boolean; outputPath?: string; error?: string }> {
  // Simplified implementation
  return { success: false, error: 'Not fully implemented' };
}

async function addSubtitles(inputPath: string, outputPath: string, subtitles: any[], subtitleStyle: any): Promise<{ success: boolean; outputPath?: string; error?: string }> {
  // Simplified implementation
  return { success: false, error: 'Not fully implemented' };
}

async function applyCrop(inputPath: string, outputPath: string, cropSettings: any, aspectRatio: string, quality: string): Promise<{ success: boolean; outputPath?: string; error?: string }> {
  // Simplified implementation
  return { success: false, error: 'Not fully implemented' };
}

async function applyAudioSettings(inputPath: string, outputPath: string, audioSettings: any): Promise<{ success: boolean; outputPath?: string; error?: string }> {
  // Simplified implementation
  return { success: false, error: 'Not fully implemented' };
}

async function previewAdvancedClip(request: PreviewAdvancedRequest): Promise<{ success: boolean; previewPath?: string; error?: string }> {
  // Simplified implementation
  return { success: false, error: 'Not fully implemented' };
}

// ============================================================================
// Chunk Storage
// ============================================================================

function getSessionChunkDir(sessionId: string): string {
  const dir = join(CHUNKS_DIR, sessionId);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

function getChunkPath(sessionId: string, chunkIndex: number, mimeType: string): string {
  const ext = mimeType.includes('webm') ? 'webm' : 'mp4';
  return join(getSessionChunkDir(sessionId), `chunk_${chunkIndex.toString().padStart(6, '0')}.${ext}`);
}

function saveChunk(request: SaveChunkRequest): SaveChunkResponse {
  try {
    const { sessionId, chunkIndex, data, mimeType } = request;
    const chunkPath = getChunkPath(sessionId, chunkIndex, mimeType);
    const buffer = Buffer.from(data, 'base64');
    writeFileSync(chunkPath, buffer);
    return { success: true, chunkPath };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

function getChunk(request: GetChunkRequest): GetChunkResponse {
  try {
    const { sessionId, chunkIndex } = request;
    const sessionDir = getSessionChunkDir(sessionId);
    const files = readdirSync(sessionDir);
    const chunkFile = files.find(f => f.startsWith(`chunk_${chunkIndex.toString().padStart(6, '0')}.`));

    if (!chunkFile) {
      return { success: false, error: 'Chunk not found' };
    }

    return { success: true, chunkPath: join(sessionDir, chunkFile) };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

function listChunks(request: ListChunksRequest): ListChunksResponse {
  try {
    const { sessionId } = request;
    const sessionDir = getSessionChunkDir(sessionId);

    if (!existsSync(sessionDir)) {
      return { success: true, chunks: [] };
    }

    const files = readdirSync(sessionDir);
    const chunks = files
      .filter(f => f.startsWith('chunk_'))
      .map(f => {
        const path = join(sessionDir, f);
        const stats = require('fs').statSync(path);
        const indexMatch = f.match(/chunk_(\d+)\./);
        return {
          index: indexMatch ? parseInt(indexMatch[1]) : 0,
          path,
          size: stats.size,
        };
      })
      .sort((a, b) => a.index - b.index);

    return { success: true, chunks };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

function cleanupSession(request: CleanupRequest): CleanupResponse {
  try {
    const { sessionId } = request;
    const sessionDir = getSessionChunkDir(sessionId);

    if (existsSync(sessionDir)) {
      const files = readdirSync(sessionDir);
      for (const file of files) {
        unlinkSync(join(sessionDir, file));
      }
      // Note: we don't remove the directory itself to avoid race conditions
      return { success: true, deletedCount: files.length };
    }
    return { success: true, deletedCount: 0 };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

// ============================================================================
// WebSocket Server
// ============================================================================

const httpServer = createServer();
const wss = new WebSocketServer({ server: httpServer });

const pendingRequests = new Map<string, (response: any) => void>();

wss.on('connection', (ws: WebSocket) => {
  console.log('Extension connected');

  ws.on('message', async (data: Buffer) => {
    try {
      const message: CompanionMessage = JSON.parse(data.toString());

      // Handle response to our requests
      if (message.type.endsWith('_RESPONSE')) {
        const resolver = pendingRequests.get(message.id);
        if (resolver) {
          resolver(message.payload);
          pendingRequests.delete(message.id);
        }
        return;
      }

      // Handle requests from extension
      switch (message.type) {
        case 'PROBE_VIDEO': {
          const request = message.payload as ProbeVideoRequest;
          try {
            const result = await probeVideo(request.inputPath);
            ws.send(JSON.stringify({
              type: 'PROBE_VIDEO_RESPONSE',
              id: message.id,
              payload: result ? { success: true, ...result } : { success: false, error: 'Failed to probe video' },
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'PROBE_VIDEO_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'PROBE_CHUNK': {
          const request = message.payload as ProbeChunkRequest;
          try {
            const result = await probeChunk(request.chunkPath);
            ws.send(JSON.stringify({
              type: 'PROBE_CHUNK_RESPONSE',
              id: message.id,
              payload: result ? { success: true, ...result } : { success: false, error: 'Failed to probe chunk' },
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'PROBE_CHUNK_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'TRIM_CLIP': {
          const request = message.payload as TrimClipRequest;
          try {
            const result = await trimVideo(request);
            ws.send(JSON.stringify({
              type: 'TRIM_CLIP_RESPONSE',
              id: message.id,
              payload: result,
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'TRIM_CLIP_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'ASSEMBLE_CLIP': {
          const request = message.payload as AssembleClipRequest;
          try {
            const result = await assembleClip(request.chunkPaths, request.outputPath, request.aspectRatio, request.quality);
            ws.send(JSON.stringify({
              type: 'ASSEMBLE_CLIP_RESPONSE',
              id: message.id,
              payload: result,
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'ASSEMBLE_CLIP_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'CONVERT_ASPECT_RATIO': {
          const request = message.payload as ProcessVideoRequest;
          try {
            const result = await convertAspectRatio(request.inputPath, request.outputPath, request.aspectRatio, request.quality);
            ws.send(JSON.stringify({
              type: 'CONVERT_ASPECT_RATIO_RESPONSE',
              id: message.id,
              payload: result,
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'CONVERT_ASPECT_RATIO_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        // Phase 6: Advanced clip editing
        case 'RENDER_CLIP_ADVANCED': {
          const request = message.payload as RenderAdvancedClipRequest;
          try {
            const result = await renderAdvancedClip(request);
            ws.send(JSON.stringify({
              type: 'RENDER_CLIP_ADVANCED_RESPONSE',
              id: message.id,
              payload: result,
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'RENDER_CLIP_ADVANCED_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'PREVIEW_CLIP_ADVANCED': {
          const request = message.payload as PreviewAdvancedRequest;
          try {
            const result = await previewAdvancedClip(request);
            ws.send(JSON.stringify({
              type: 'PREVIEW_CLIP_ADVANCED_RESPONSE',
              id: message.id,
              payload: result,
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'PREVIEW_CLIP_ADVANCED_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'ADD_TEXT_OVERLAY': {
          const request = message.payload as AddTextOverlayRequest;
          try {
            const result = await addTextOverlay(request);
            ws.send(JSON.stringify({
              type: 'ADD_TEXT_OVERLAY_RESPONSE',
              id: message.id,
              payload: result,
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'ADD_TEXT_OVERLAY_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'ADD_SUBTITLES': {
          const request = message.payload as AddSubtitlesRequest;
          try {
            const result = await addSubtitles(request);
            ws.send(JSON.stringify({
              type: 'ADD_SUBTITLES_RESPONSE',
              id: message.id,
              payload: result,
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'ADD_SUBTITLES_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'APPLY_CROP': {
          const request = message.payload as ApplyCropRequest;
          try {
            const result = await applyCrop(request);
            ws.send(JSON.stringify({
              type: 'APPLY_CROP_RESPONSE',
              id: message.id,
              payload: result,
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'APPLY_CROP_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'APPLY_AUDIO_SETTINGS': {
          const request = message.payload as ApplyAudioSettingsRequest;
          try {
            const result = await applyAudioSettings(request);
            ws.send(JSON.stringify({
              type: 'APPLY_AUDIO_SETTINGS_RESPONSE',
              id: message.id,
              payload: result,
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'APPLY_AUDIO_SETTINGS_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'PREVIEW_CLIP_ADVANCED': {
          const request = message.payload as PreviewAdvancedRequest;
          try {
            const result = await previewAdvancedClip(request);
            ws.send(JSON.stringify({
              type: 'PREVIEW_CLIP_ADVANCED_RESPONSE',
              id: message.id,
              payload: result,
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'PREVIEW_CLIP_ADVANCED_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'ADD_TEXT_OVERLAY': {
          const request = message.payload as AddTextOverlayRequest;
          try {
            const result = await addTextOverlay(request);
            ws.send(JSON.stringify({
              type: 'ADD_TEXT_OVERLAY_RESPONSE',
              id: message.id,
              payload: result,
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'ADD_TEXT_OVERLAY_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'ADD_SUBTITLES': {
          const request = message.payload as AddSubtitlesRequest;
          try {
            const result = await addSubtitles(request);
            ws.send(JSON.stringify({
              type: 'ADD_SUBTITLES_RESPONSE',
              id: message.id,
              payload: result,
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'ADD_SUBTITLES_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'APPLY_CROP': {
          const request = message.payload as ApplyCropRequest;
          try {
            const result = await applyCrop(request);
            ws.send(JSON.stringify({
              type: 'APPLY_CROP_RESPONSE',
              id: message.id,
              payload: result,
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'APPLY_CROP_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'APPLY_AUDIO_SETTINGS': {
          const request = message.payload as ApplyAudioSettingsRequest;
          try {
            const result = await applyAudioSettings(request);
            ws.send(JSON.stringify({
              type: 'APPLY_AUDIO_SETTINGS_RESPONSE',
              id: message.id,
              payload: result,
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'APPLY_AUDIO_SETTINGS_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'CREATE_JOB': {
          const request = message.payload as CreateJobRequest;
          const job = createJob(request.type, request.inputPath, request.outputPath, request.params);
          ws.send(JSON.stringify({
            type: 'CREATE_JOB_RESPONSE',
            id: message.id,
            payload: { success: true, jobId: job.jobId },
          }));
          break;
        }

        case 'JOB_STATUS': {
          const request = message.payload as JobStatusRequest;
          const job = getJob(request.jobId);
          if (job) {
            ws.send(JSON.stringify({
              type: 'JOB_STATUS_RESPONSE',
              id: message.id,
              payload: {
                success: true,
                jobId: job.jobId,
                status: job.status,
                progress: job.progress,
                outputPath: job.outputPath,
                error: job.error,
              },
            }));
          } else {
            ws.send(JSON.stringify({
              type: 'JOB_STATUS_RESPONSE',
              id: message.id,
              payload: { success: false, error: 'Job not found' },
            }));
          }
          break;
        }

        case 'CANCEL_JOB': {
          const request = message.payload as CancelJobRequest;
          const job = getJob(request.jobId);
          if (job && job.ffmpegProcess) {
            job.ffmpegProcess.kill();
            updateJob(request.jobId, { status: 'cancelled', completedAt: Date.now() });
            ws.send(JSON.stringify({
              type: 'CANCEL_JOB_RESPONSE',
              id: message.id,
              payload: { success: true },
            }));
          } else {
            ws.send(JSON.stringify({
              type: 'CANCEL_JOB_RESPONSE',
              id: message.id,
              payload: { success: false, error: 'Job not found or not running' },
            }));
          }
          break;
        }

        case 'LIST_JOBS': {
          const request = message.payload as ListJobsRequest;
          const jobs = listJobs(request.status);
          ws.send(JSON.stringify({
            type: 'LIST_JOBS_RESPONSE',
            id: message.id,
            payload: {
              success: true,
              jobs: jobs.map(j => ({
                jobId: j.jobId,
                type: j.type,
                status: j.status,
                progress: j.progress,
                inputPath: j.inputPath,
                outputPath: j.outputPath,
                createdAt: j.createdAt,
                completedAt: j.completedAt,
                error: j.error,
              })),
            },
          }));
          break;
        }

        case 'PROBE_VIDEO': {
          const request = message.payload as ProbeVideoRequest;
          try {
            const result = await probeVideo(request.inputPath);
            ws.send(JSON.stringify({
              type: 'PROBE_VIDEO_RESPONSE',
              id: message.id,
              payload: result ? { success: true, ...result } : { success: false, error: 'Failed to probe video' },
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'PROBE_VIDEO_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'PROBE_CHUNK': {
          const request = message.payload as ProbeChunkRequest;
          try {
            const result = await probeChunk(request.chunkPath);
            ws.send(JSON.stringify({
              type: 'PROBE_CHUNK_RESPONSE',
              id: message.id,
              payload: result ? { success: true, ...result } : { success: false, error: 'Failed to probe chunk' },
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'PROBE_CHUNK_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'TRIM_CLIP': {
          const request = message.payload as TrimClipRequest;
          try {
            const result = await trimVideo(request);
            ws.send(JSON.stringify({
              type: 'TRIM_CLIP_RESPONSE',
              id: message.id,
              payload: result,
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'TRIM_CLIP_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'ASSEMBLE_CLIP': {
          const request = message.payload as AssembleClipRequest;
          try {
            const result = await assembleClip(request.chunkPaths, request.outputPath, request.aspectRatio, request.quality);
            ws.send(JSON.stringify({
              type: 'ASSEMBLE_CLIP_RESPONSE',
              id: message.id,
              payload: result,
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'ASSEMBLE_CLIP_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'CONVERT_ASPECT_RATIO': {
          const request = message.payload as ProcessVideoRequest;
          try {
            const result = await convertAspectRatio(request.inputPath, request.outputPath, request.aspectRatio, request.quality);
            ws.send(JSON.stringify({
              type: 'CONVERT_ASPECT_RATIO_RESPONSE',
              id: message.id,
              payload: result,
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'CONVERT_ASPECT_RATIO_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        // Phase 6: Advanced clip editing
        case 'RENDER_CLIP_ADVANCED': {
          const request = message.payload as RenderAdvancedClipRequest;
          try {
            const result = await renderAdvancedClip(request);
            ws.send(JSON.stringify({
              type: 'RENDER_CLIP_ADVANCED_RESPONSE',
              id: message.id,
              payload: result,
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'RENDER_CLIP_ADVANCED_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'PREVIEW_CLIP_ADVANCED': {
          const request = message.payload as PreviewAdvancedRequest;
          try {
            const result = await previewAdvancedClip(request);
            ws.send(JSON.stringify({
              type: 'PREVIEW_CLIP_ADVANCED_RESPONSE',
              id: message.id,
              payload: result,
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'PREVIEW_CLIP_ADVANCED_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'ADD_TEXT_OVERLAY': {
          const request = message.payload as AddTextOverlayRequest;
          try {
            const result = await addTextOverlay(request);
            ws.send(JSON.stringify({
              type: 'ADD_TEXT_OVERLAY_RESPONSE',
              id: message.id,
              payload: result,
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'ADD_TEXT_OVERLAY_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'ADD_SUBTITLES': {
          const request = message.payload as AddSubtitlesRequest;
          try {
            const result = await addSubtitles(request);
            ws.send(JSON.stringify({
              type: 'ADD_SUBTITLES_RESPONSE',
              id: message.id,
              payload: result,
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'ADD_SUBTITLES_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'APPLY_CROP': {
          const request = message.payload as ApplyCropRequest;
          try {
            const result = await applyCrop(request);
            ws.send(JSON.stringify({
              type: 'APPLY_CROP_RESPONSE',
              id: message.id,
              payload: result,
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'APPLY_CROP_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'APPLY_AUDIO_SETTINGS': {
          const request = message.payload as ApplyAudioSettingsRequest;
          try {
            const result = await applyAudioSettings(request);
            ws.send(JSON.stringify({
              type: 'APPLY_AUDIO_SETTINGS_RESPONSE',
              id: message.id,
              payload: result,
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'APPLY_AUDIO_SETTINGS_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'PREVIEW_CLIP_ADVANCED': {
          const request = message.payload as PreviewAdvancedRequest;
          try {
            const result = await previewAdvancedClip(request);
            ws.send(JSON.stringify({
              type: 'PREVIEW_CLIP_ADVANCED_RESPONSE',
              id: message.id,
              payload: result,
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'PREVIEW_CLIP_ADVANCED_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'ADD_TEXT_OVERLAY': {
          const request = message.payload as AddTextOverlayRequest;
          try {
            const result = await addTextOverlay(request);
            ws.send(JSON.stringify({
              type: 'ADD_TEXT_OVERLAY_RESPONSE',
              id: message.id,
              payload: result,
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'ADD_TEXT_OVERLAY_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'ADD_SUBTITLES': {
          const request = message.payload as AddSubtitlesRequest;
          try {
            const result = await addSubtitles(request);
            ws.send(JSON.stringify({
              type: 'ADD_SUBTITLES_RESPONSE',
              id: message.id,
              payload: result,
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'ADD_SUBTITLES_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'APPLY_CROP': {
          const request = message.payload as ApplyCropRequest;
          try {
            const result = await applyCrop(request);
            ws.send(JSON.stringify({
              type: 'APPLY_CROP_RESPONSE',
              id: message.id,
              payload: result,
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'APPLY_CROP_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'APPLY_AUDIO_SETTINGS': {
          const request = message.payload as ApplyAudioSettingsRequest;
          try {
            const result = await applyAudioSettings(request);
            ws.send(JSON.stringify({
              type: 'APPLY_AUDIO_SETTINGS_RESPONSE',
              id: message.id,
              payload: result,
            }));
          } catch (error) {
            ws.send(JSON.stringify({
              type: 'APPLY_AUDIO_SETTINGS_RESPONSE',
              id: message.id,
              payload: { success: false, error: (error as Error).message },
            }));
          }
          break;
        }

        case 'CREATE_JOB': {
          const request = message.payload as CreateJobRequest;
          const job = createJob(request.type, request.inputPath, request.outputPath, request.params);
          ws.send(JSON.stringify({
            type: 'CREATE_JOB_RESPONSE',
            id: message.id,
            payload: { success: true, jobId: job.jobId },
          }));
          break;
        }

        case 'JOB_STATUS': {
          const request = message.payload as JobStatusRequest;
          const job = getJob(request.jobId);
          if (job) {
            ws.send(JSON.stringify({
              type: 'JOB_STATUS_RESPONSE',
              id: message.id,
              payload: {
                success: true,
                jobId: job.jobId,
                status: job.status,
                progress: job.progress,
                outputPath: job.outputPath,
                error: job.error,
              },
            }));
          } else {
            ws.send(JSON.stringify({
              type: 'JOB_STATUS_RESPONSE',
              id: message.id,
              payload: { success: false, error: 'Job not found' },
            }));
          }
          break;
        }

        case 'CANCEL_JOB': {
          const request = message.payload as CancelJobRequest;
          const job = getJob(request.jobId);
          if (job && job.ffmpegProcess) {
            job.ffmpegProcess.kill();
            updateJob(request.jobId, { status: 'cancelled', completedAt: Date.now() });
            ws.send(JSON.stringify({
              type: 'CANCEL_JOB_RESPONSE',
              id: message.id,
              payload: { success: true },
            }));
          } else {
            ws.send(JSON.stringify({
              type: 'CANCEL_JOB_RESPONSE',
              id: message.id,
              payload: { success: false, error: 'Job not found or not running' },
            }));
          }
          break;
        }

        case 'LIST_JOBS': {
          const request = message.payload as ListJobsRequest;
          const jobs = listJobs(request.status);
          ws.send(JSON.stringify({
            type: 'LIST_JOBS_RESPONSE',
            id: message.id,
            payload: {
              success: true,
              jobs: jobs.map(j => ({
                jobId: j.jobId,
                type: j.type,
                status: j.status,
                progress: j.progress,
                inputPath: j.inputPath,
                outputPath: j.outputPath,
                createdAt: j.createdAt,
                completedAt: j.completedAt,
                error: j.error,
              })),
            },
          }));
          break;
        }

        default:
          ws.send(JSON.stringify({
            type: 'ERROR',
            id: message.id,
            payload: { error: `Unknown message type: ${message.type}` },
          }));
      }
    } catch (error) {
      console.error('Message parse error:', error);
    }
  });

  ws.on('close', () => {
    console.log('Extension disconnected');
  });

  ws.on('error', (error) => {
    console.error('WebSocket error:', error);
  });
});

// Send request to extension
function sendToExtension(type: string, payload: any): Promise<any> {
  return new Promise((resolve, reject) => {
    const id = `req_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    pendingRequests.set(id, resolve);

    const message: CompanionMessage = { type, id, payload };

    wss.clients.forEach(client => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(JSON.stringify(message));
      }
    });

    setTimeout(() => {
      if (pendingRequests.has(id)) {
        pendingRequests.delete(id);
        reject(new Error('Request timeout'));
      }
    }, 300000); // 5 min timeout for video processing
  });
}

// ============================================================================
// Start Server
// ============================================================================

httpServer.listen(PORT, () => {
  console.log(`Companion app listening on ws://localhost:${PORT}`);
  console.log(`Work directory: ${WORK_DIR}`);
  console.log(`Output directory: ${OUTPUT_DIR}`);
  console.log(`Chunks directory: ${CHUNKS_DIR}`);
});

process.on('SIGINT', () => {
  console.log('\nShutting down...');
  wss.close();
  httpServer.close();
  process.exit(0);
});

export { sendToExtension };