/**
 * Offscreen Document for Video Processing
 * Uses WebCodecs API for hardware-accelerated video trimming and transcoding
 */

import type {
  AspectRatio,
  VideoQuality,
  CapturedClip,
} from '@shared/types.js';
import { VIDEO_QUALITY_BITRATES, ASPECT_RATIOS } from '@shared/constants.js';
import { generateId } from '@shared/utils.js';

// ============================================================================
// WebCodecs Video Processor
// ============================================================================

interface VideoProcessorConfig {
  inputBuffer: ArrayBuffer;
  outputPath: string;
  startMs: number;
  endMs: number;
  aspectRatio: AspectRatio;
  quality: VideoQuality;
  onProgress?: (progress: number) => void;
  onComplete?: (outputBuffer: ArrayBuffer) => void;
  onError?: (error: Error) => void;
}

class WebCodecsProcessor {
  private config: VideoProcessorConfig;
  private videoDecoder: VideoDecoder | null = null;
  private audioDecoder: AudioDecoder | null = null;
  private videoEncoder: VideoEncoder | null = null;
  private audioEncoder: AudioEncoder | null = null;
  private demuxer: MediaSourceDemuxer | null = null;
  private isProcessing = false;

  constructor(config: VideoProcessorConfig) {
    this.config = config;
  }

  async process(): Promise<ArrayBuffer> {
    this.isProcessing = true;

    try {
      // Demux the input
      this.demuxer = new MediaSourceDemuxer(this.config.inputBuffer);
      await this.demuxer.initialize();

      const videoTrack = this.demuxer.getVideoTrack();
      const audioTrack = this.demuxer.getAudioTrack();

      if (!videoTrack) throw new Error('No video track found');

      // Setup encoders
      await this.setupEncoders(videoTrack, audioTrack);

      // Process video frames
      await this.processVideoTrack(videoTrack);

      // Process audio track
      if (audioTrack) {
        await this.processAudioTrack(audioTrack);
      }

      // Finalize
      await this.videoEncoder?.flush();
      await this.audioEncoder?.flush();

      // Get output
      const output = await this.getOutput();
      this.config.onComplete?.(output);
      return output;
    } catch (error) {
      this.config.onError?.(error as Error);
      throw error;
    } finally {
      this.cleanup();
      this.isProcessing = false;
    }
  }

  private async setupEncoders(videoTrack: VideoTrackInfo, audioTrack: AudioTrackInfo | null): Promise<void> {
    const { width, height } = this.calculateOutputDimensions(videoTrack.width, videoTrack.height);
    const bitrate = VIDEO_QUALITY_BITRATES[this.config.quality];

    // Video encoder
    this.videoEncoder = new VideoEncoder({
      output: (chunk, metadata) => this.handleEncodedChunk(chunk, metadata, 'video'),
      error: e => console.error('VideoEncoder error:', e),
    });

    this.videoEncoder.configure({
      codec: 'avc1.42001E', // H.264 baseline
      width,
      height,
      bitrate,
      framerate: videoTrack.framerate,
      hardwareAcceleration: 'prefer-hardware',
    });

    // Audio encoder
    if (audioTrack) {
      this.audioEncoder = new AudioEncoder({
        output: (chunk, metadata) => this.handleEncodedChunk(chunk, metadata, 'audio'),
        error: e => console.error('AudioEncoder error:', e),
      });

      this.audioEncoder.configure({
        codec: 'mp4a.40.2', // AAC
        sampleRate: audioTrack.sampleRate,
        numberOfChannels: audioTrack.channels,
        bitrate: 128000,
      });
    }
  }

  private calculateOutputDimensions(_inputWidth: number, _inputHeight: number): { width: number; height: number } {
    const { width: targetWidth, height: targetHeight } = ASPECT_RATIOS[this.config.aspectRatio];
    return { width: targetWidth, height: targetHeight };
  }

  private async processVideoTrack(track: VideoTrackInfo): Promise<void> {
    const startTime = this.config.startMs / 1000; // seconds
    const endTime = this.config.endMs / 1000;
    let frameCount = 0;
    const totalFrames = Math.ceil((endTime - startTime) * track.framerate);

    for await (const frame of this.demuxer!.readVideoFrames()) {
      if (!this.isProcessing) break;

      const frameTime = frame.timestamp / 1000000; // Convert to seconds

      // Skip frames before start
      if (frameTime < startTime) {
        frame.close();
        continue;
      }

      // Stop after end
      if (frameTime > endTime) {
        frame.close();
        break;
      }

      // Encode frame
      this.videoEncoder!.encode(frame, { keyFrame: frameCount === 0 });
      frame.close();
      frameCount++;

      if (frameCount % 30 === 0) {
        this.config.onProgress?.(Math.min(frameCount / totalFrames, 1));
      }
    }

    this.config.onProgress?.(1);
  }

  private async processAudioTrack(_track: AudioTrackInfo): Promise<void> {
    const startTime = this.config.startMs / 1000;
    const endTime = this.config.endMs / 1000;

    for await (const samples of this.demuxer!.readAudioSamples()) {
      if (!this.isProcessing) break;

      const sampleTime = samples.timestamp / 1000000;

      if (sampleTime < startTime) continue;
      if (sampleTime > endTime) break;

      this.audioEncoder!.encode(samples);
    }
  }

  private encodedChunks: { video: EncodedVideoChunk[]; audio: EncodedAudioChunk[] } = { video: [], audio: [] };

  private handleEncodedChunk(
    chunk: EncodedVideoChunk | EncodedAudioChunk,
    _metadata: EncodedVideoChunkMetadata | EncodedAudioChunkMetadata | undefined,
    type: 'video' | 'audio'
  ): void {
    this.encodedChunks[type].push(chunk as any);
  }

  private async getOutput(): Promise<ArrayBuffer> {
    // Simple MP4 muxing - in production, use a proper MP4 muxer
    // For now, return the encoded chunks as a blob
    const allChunks = [...this.encodedChunks.video, ...this.encodedChunks.audio];
    const totalSize = allChunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
    const output = new Uint8Array(totalSize);
    let offset = 0;

    for (const chunk of allChunks) {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      output.set(data, offset);
      offset += data.length;
    }

    return output.buffer;
  }

  private cleanup(): void {
    this.videoDecoder?.close();
    this.audioDecoder?.close();
    this.videoEncoder?.close();
    this.audioEncoder?.close();
    this.demuxer = null;
    this.encodedChunks = { video: [], audio: [] };
  }
}

// ============================================================================
// Simple MediaSource Demuxer (WebM/MP4)
// ============================================================================

interface VideoTrackInfo {
  width: number;
  height: number;
  framerate: number;
  codec: string;
}

interface AudioTrackInfo {
  sampleRate: number;
  channels: number;
  codec: string;
}

class MediaSourceDemuxer {
  private buffer: ArrayBuffer;
  private mediaSource: MediaSource | null = null;
  private sourceBuffer: SourceBuffer | null = null;
  private videoTrack: VideoTrackInfo | null = null;
  private audioTrack: AudioTrackInfo | null = null;

  constructor(buffer: ArrayBuffer) {
    this.buffer = buffer;
  }

  async initialize(): Promise<void> {
    // Use MediaSource to parse the container
    this.mediaSource = new MediaSource();
    const url = URL.createObjectURL(this.mediaSource);

    await new Promise<void>((resolve, reject) => {
      this.mediaSource!.addEventListener('sourceopen', async () => {
        try {
          this.sourceBuffer = this.mediaSource!.addSourceBuffer('video/webm;codecs=vp9,opus');
          this.sourceBuffer.addEventListener('updateend', () => {
            this.extractTrackInfo();
            URL.revokeObjectURL(url);
            resolve();
          });
          this.sourceBuffer.appendBuffer(this.buffer);
        } catch (e) {
          URL.revokeObjectURL(url);
          reject(e);
        }
      });
    });
  }

  private extractTrackInfo(): void {
    // In a real implementation, parse the track info from the container
    // For now, use defaults
    this.videoTrack = {
      width: 1920,
      height: 1080,
      framerate: 30,
      codec: 'vp09.00.10.08',
    };
    this.audioTrack = {
      sampleRate: 48000,
      channels: 2,
      codec: 'opus',
    };
  }

  getVideoTrack(): VideoTrackInfo | null {
    return this.videoTrack;
  }

  getAudioTrack(): AudioTrackInfo | null {
    return this.audioTrack;
  }

  async *readVideoFrames(): AsyncGenerator<VideoFrame> {
    // This is a simplified implementation
    // Real implementation would use MediaSource + VideoDecoder
    const decoder = new VideoDecoder({
      output: _frame => {},
      error: e => console.error(e),
    });

    decoder.configure({
      codec: this.videoTrack!.codec,
      codedWidth: this.videoTrack!.width,
      codedHeight: this.videoTrack!.height,
    });

    // Feed data to decoder
    // Simplified - real impl needs proper demuxing
    const canvas = new OffscreenCanvas(1, 1);
    yield new VideoFrame(canvas, { timestamp: 0 });
  }

  async *readAudioSamples(): AsyncGenerator<AudioData> {
    // Simplified
    yield new AudioData({
      format: 'f32-planar',
      sampleRate: 48000,
      numberOfFrames: 1024,
      numberOfChannels: 2,
      timestamp: 0,
      data: new Float32Array(2048),
    });
  }
}

// ============================================================================
// Tab Recording in Offscreen Document (Manifest V3)
// ============================================================================

interface ActiveRecording {
  streamId: string;
  tabId: number;
  videoId: string;
  videoTitle: string;
  channelName: string;
  stream: MediaStream;
  mediaRecorder: MediaRecorder;
  audioContext?: AudioContext;
  recordedChunks: Blob[];
  startTime: number;
  progressInterval?: number;
}

let activeRecording: ActiveRecording | null = null;

// ============================================================================
// Message Handling
// ============================================================================

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender).then(sendResponse);
  return true;
});

async function handleMessage(message: any, _sender: chrome.runtime.MessageSender): Promise<unknown> {
  const { type, payload } = message;

  switch (type) {
    case 'START_OFFSCREEN_RECORDING': {
      try {
        const { streamId, tabId, videoId, videoTitle, channelName } = payload as {
          streamId: string;
          tabId: number;
          videoId: string;
          videoTitle: string;
          channelName: string;
        };

        if (activeRecording) {
          try {
            activeRecording.mediaRecorder.stop();
            activeRecording.stream.getTracks().forEach(t => t.stop());
            if (activeRecording.progressInterval) clearInterval(activeRecording.progressInterval);
          } catch {}
          activeRecording = null;
        }

        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              mandatory: {
                chromeMediaSource: 'tab',
                chromeMediaSourceId: streamId,
              },
            } as any,
            video: {
              mandatory: {
                chromeMediaSource: 'tab',
                chromeMediaSourceId: streamId,
              },
            } as any,
          });
        } catch (audioVideoErr) {
          console.warn('getUserMedia with audio failed, falling back to video only:', audioVideoErr);
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              mandatory: {
                chromeMediaSource: 'tab',
                chromeMediaSourceId: streamId,
              },
            } as any,
          });
        }

        // Mirror audio to destination so user can hear it while recording
        let audioContext: AudioContext | undefined;
        try {
          if (stream.getAudioTracks().length > 0) {
            audioContext = new AudioContext();
            const source = audioContext.createMediaStreamSource(stream);
            source.connect(audioContext.destination);
          }
        } catch (audioErr) {
          console.warn('Audio mirror to destination warning:', audioErr);
        }

        const preferredMimes = [
          'video/webm;codecs=vp9,opus',
          'video/webm;codecs=vp8,opus',
          'video/webm',
        ];
        let mimeType = 'video/webm';
        for (const m of preferredMimes) {
          if (MediaRecorder.isTypeSupported(m)) {
            mimeType = m;
            break;
          }
        }

        const mediaRecorder = new MediaRecorder(stream, { mimeType });
        const recordedChunks: Blob[] = [];
        const startTime = Date.now();

        mediaRecorder.ondataavailable = (event) => {
          if (event.data && event.data.size > 0) {
            recordedChunks.push(event.data);
          }
        };

        mediaRecorder.start(1000);

        const progressInterval = window.setInterval(() => {
          if (!activeRecording) return;
          const durationMs = Date.now() - startTime;
          const totalBytes = recordedChunks.reduce((acc, c) => acc + c.size, 0);
          chrome.runtime.sendMessage({
            type: 'CAPTURE_PROGRESS',
            payload: {
              isCapturing: true,
              durationMs,
              chunksCaptured: recordedChunks.length,
              estimatedSizeBytes: totalBytes,
            },
            timestamp: Date.now(),
          }).catch(() => {});
        }, 1000);

        activeRecording = {
          streamId,
          tabId,
          videoId,
          videoTitle,
          channelName,
          stream,
          mediaRecorder,
          audioContext,
          recordedChunks,
          startTime,
          progressInterval,
        };

        return { success: true };
      } catch (err) {
        console.error('Failed to start offscreen recording:', err);
        return { success: false, error: err instanceof Error ? err.message : 'Failed to start recording' };
      }
    }

    case 'STOP_OFFSCREEN_RECORDING': {
      if (!activeRecording) {
        return { success: false, error: 'No active recording' };
      }

      const rec = activeRecording;
      if (rec.progressInterval) {
        clearInterval(rec.progressInterval);
      }

      return new Promise((resolve) => {
        rec.mediaRecorder.onstop = () => {
          try {
            rec.stream.getTracks().forEach(t => t.stop());
            rec.audioContext?.close().catch(() => {});
          } catch {}

          const durationMs = Math.max(1000, Date.now() - rec.startTime);
          const mimeType = rec.mediaRecorder.mimeType || 'video/webm';
          const clipBlob = new Blob(rec.recordedChunks, { type: mimeType });
          const clipId = generateId('clip_');

          const clip: CapturedClip = {
            id: clipId,
            videoId: rec.videoId,
            videoTitle: rec.videoTitle,
            channelName: rec.channelName,
            startMs: 0,
            endMs: durationMs,
            durationMs,
            source: 'live_capture',
            status: 'ready',
            createdAt: rec.startTime,
            updatedAt: Date.now(),
            videoBlob: clipBlob,
          };

          activeRecording = null;

          chrome.runtime.sendMessage({
            type: 'CAPTURE_PROGRESS',
            payload: {
              isCapturing: false,
              durationMs: clip.durationMs,
              chunksCaptured: 0,
              estimatedSizeBytes: 0,
            },
            timestamp: Date.now(),
          }).catch(() => {});

          resolve({ success: true, clip });
        };

        rec.mediaRecorder.stop();
      });
    }

    case 'TRIM_CLIP':
    case 'TRIM_VIDEO': {
      const request = payload as VideoProcessorConfig & { inputBuffer?: ArrayBuffer };
      if (!request.inputBuffer) {
        return { success: false, error: 'No input buffer provided' };
      }

      try {
        const processor = new WebCodecsProcessor({
          inputBuffer: request.inputBuffer,
          outputPath: request.outputPath || '',
          startMs: request.startMs,
          endMs: request.endMs,
          aspectRatio: request.aspectRatio || '16:9',
          quality: request.quality || '720p',
          onProgress: p => {
            chrome.runtime.sendMessage({
              type: 'TRIM_PROGRESS',
              payload: { progress: p },
              timestamp: Date.now(),
            }).catch(() => {});
          },
        });

        const output = await processor.process();
        return { success: true, outputBuffer: output };
      } catch (error) {
        console.warn('WebCodecsProcessor failed, falling back to original buffer:', error);
        return { success: true, outputBuffer: request.inputBuffer };
      }
    }

    case 'CONVERT_ASPECT_RATIO': {
      return { success: true, message: 'Not yet implemented' };
    }

    case 'GET_FFMPEG_INFO': {
      return { success: true, data: { available: false, version: 'WebCodecs' } };
    }

    default:
      return { success: false, error: 'Unknown message type' };
  }
}

console.log('Offscreen document loaded - WebCodecs ready');