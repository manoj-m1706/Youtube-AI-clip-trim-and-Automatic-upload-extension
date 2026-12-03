/**
 * Dashboard Component - Main overview
 */

import type { YouTubeVideoInfo, CapturedClip, AIHighlight } from '@shared/types.js';
import { formatDuration } from '@shared/utils.js';

interface DashboardProps {
  videoInfo: YouTubeVideoInfo | null;
  clips: CapturedClip[];
  highlights: AIHighlight[];
  onRefresh: () => void;
}

export function Dashboard({ videoInfo, clips, highlights, onRefresh }: DashboardProps) {
  if (!videoInfo) {
    return (
      <div className="empty-state">
        <div className="empty-state-icon">
          <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 15l-2 5L9 9l11 4-5 2zm0 0l5 5M7.188 2.239l.777 2.897M5.136 7.965l-2.898-.777M13.95 4.05l-2.122 2.122m-5.657 5.656l-2.12 2.122" />
          </svg>
        </div>
        <h3 className="empty-state-title">Open a YouTube Video</h3>
        <p className="empty-state-text">Navigate to a YouTube video or live stream to get started</p>
        <button onClick={onRefresh} className="btn btn-primary mt-4">Refresh</button>
      </div>
    );
  }

  const recentClips = clips.slice(0, 3);
  const readyClips = clips.filter(c => c.status === 'ready').length;
  const uploadingClips = clips.filter(c => c.status === 'uploading').length;
  const uploadedClips = clips.filter(c => c.status === 'uploaded').length;

  return (
    <div className="space-y-4">
      {/* Video Info Card */}
      <div className="card">
        <div className="flex items-start gap-3">
          {videoInfo.thumbnailUrl && (
            <img
              src={videoInfo.thumbnailUrl}
              alt={videoInfo.title}
              className="w-24 h-24 object-cover rounded-lg flex-shrink-0"
              loading="lazy"
            />
          )}
          <div className="flex-1 min-w-0">
            <h3 className="font-medium text-dark-100 truncate">{videoInfo.title}</h3>
            <p className="text-sm text-dark-400 truncate">{videoInfo.channelName}</p>
            <div className="flex items-center gap-2 mt-2">
              <span className={`badge ${videoInfo.isLive ? 'badge-warning' : 'badge-primary'}`}>
                {videoInfo.isLive ? 'LIVE' : 'VOD'}
              </span>
              {videoInfo.durationSeconds && (
                <span className="badge badge-neutral">{formatDuration(videoInfo.durationSeconds * 1000, true)}</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Quick Stats */}
      <div className="grid grid-cols-4 gap-2">
        <StatCard title="Total Clips" value={clips.length} icon="🎬" />
        <StatCard title="Ready" value={readyClips} icon="✅" color="green" />
        <StatCard title="Uploading" value={uploadingClips} icon="⬆️" color="yellow" />
        <StatCard title="Uploaded" value={uploadedClips} icon="📤" color="blue" />
      </div>

      {/* AI Highlights Summary */}
      {highlights.length > 0 && (
        <div className="card">
          <h4 className="font-medium text-dark-100 mb-3">AI Suggested Highlights</h4>
          <div className="space-y-2 max-h-40 overflow-y-auto">
            {highlights.slice(0, 3).map(highlight => (
              <div key={highlight.id} className="flex items-center gap-3 p-2 bg-dark-700/50 rounded-lg">
                <div className="w-2 h-2 rounded-full bg-primary-500"></div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-dark-100 truncate">{highlight.title}</p>
                  <p className="text-xs text-dark-400">
                    {formatDuration(highlight.startMs)} - {formatDuration(highlight.endMs)} • {
                      typeof highlight.confidence === 'number'
                        ? Math.round(highlight.confidence * 100)
                        : (highlight.score ?? (highlight.confidence === 'high' ? 90 : highlight.confidence === 'medium' ? 70 : 50))
                    }%
                  </p>
                </div>
                <span className="badge badge-primary">{highlight.highlightType}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent Clips */}
      {recentClips.length > 0 && (
        <div className="card">
          <div className="flex items-center justify-between mb-3">
            <h4 className="font-medium text-dark-100">Recent Clips</h4>
          </div>
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {recentClips.map(clip => (
              <div key={clip.id} className="flex items-center gap-3 p-2 bg-dark-700/50 rounded-lg">
                {clip.thumbnailBlob && (
                  <img
                    src={URL.createObjectURL(clip.thumbnailBlob)}
                    alt=""
                    className="w-16 h-9 object-cover rounded flex-shrink-0"
                  />
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-dark-100 truncate">{clip.title ?? 'Untitled Clip'}</p>
                  <p className="text-xs text-dark-400">
                    {formatDuration(clip.startMs)} - {formatDuration(clip.endMs)} • {formatDuration(clip.durationMs)}
                  </p>
                </div>
                <span className={`badge ${
                  clip.status === 'ready' ? 'badge-success' :
                  clip.status === 'uploading' ? 'badge-warning' :
                  clip.status === 'uploaded' ? 'badge-primary' :
                  clip.status === 'failed' ? 'badge-danger' : 'badge-neutral'
                }`}>
                  {clip.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Quick Actions */}
      <div className="grid grid-cols-2 gap-2">
        <QuickAction
          title="Start Capture"
          description="Record live stream"
          icon="🔴"
          disabled={!videoInfo.isLive}
          onClick={() => {}}
        />
        <QuickAction
          title="Get AI Highlights"
          description="Analyze transcript"
          icon="🤖"
          disabled={highlights.length > 0}
          onClick={() => {}}
        />
        <QuickAction
          title="Manual Trim"
          description="Create custom clip"
          icon="✂️"
          onClick={() => {}}
        />
        <QuickAction
          title="Upload Clips"
          description="Send to YouTube"
          icon="📤"
          disabled={readyClips === 0}
          onClick={() => {}}
        />
      </div>
    </div>
  );
}

function StatCard({ title, value, icon, color = 'primary' }: { title: string; value: number; icon: string; color?: string }) {
  const colors = {
    primary: 'text-primary-400 bg-primary-900/30',
    green: 'text-green-400 bg-green-900/30',
    yellow: 'text-yellow-400 bg-yellow-900/30',
    blue: 'text-blue-400 bg-blue-900/30',
  };

  return (
    <div className="card p-3 text-center">
      <div className={`text-2xl mb-1 ${colors[color as keyof typeof colors]}`}>{icon}</div>
      <div className="text-2xl font-bold text-dark-100">{value}</div>
      <div className="text-xs text-dark-400">{title}</div>
    </div>
  );
}

function QuickAction({ title, description, icon, disabled, onClick }: {
  title: string;
  description: string;
  icon: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`card p-3 text-left transition-colors ${disabled ? 'opacity-50 cursor-not-allowed' : 'card-hover'}`}
    >
      <div className="text-2xl mb-1">{icon}</div>
      <div className="font-medium text-dark-100">{title}</div>
      <div className="text-xs text-dark-400">{description}</div>
    </button>
  );
}