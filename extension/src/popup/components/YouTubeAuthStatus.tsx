/**
 * YouTube Authentication Status Component
 * Displays connection status, channel info, and connect/disconnect actions
 */

import { useState, useEffect, useCallback } from 'react';
import type { YouTubeChannelInfo, ExtensionError } from '@shared/types.js';

interface YouTubeAuthStatusProps {
  onConnect?: () => void;
  onDisconnect?: () => void;
}

export function YouTubeAuthStatus({ onConnect, onDisconnect }: YouTubeAuthStatusProps) {
  const [isConnected, setIsConnected] = useState(false);
  const [channelInfo, setChannelInfo] = useState<YouTubeChannelInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<ExtensionError | null>(null);
  const [isActionPending, setIsActionPending] = useState(false);

  const loadAuthStatus = useCallback(async () => {
    try {
      setIsLoading(true);
      const response = await chrome.runtime.sendMessage({
        type: 'YOUTUBE_AUTH_STATUS',
        payload: {},
        timestamp: Date.now(),
      });

      if (response?.success) {
        setIsConnected(response.isConnected);
        setChannelInfo(response.channelInfo);
        setError(response.error ?? null);
      } else {
        setError(response?.error ?? { code: 'UNKNOWN', message: 'Failed to load auth status' });
      }
    } catch (err) {
      setError({ code: 'ERROR', message: (err as Error).message });
    } finally {
      setIsLoading(false);
    }
  }, []);

  const handleConnect = useCallback(async () => {
    if (isActionPending) return;
    setIsActionPending(true);
    setError(null);

    try {
      const response = await chrome.runtime.sendMessage({
        type: 'YOUTUBE_AUTH_CONNECT',
        payload: {},
        timestamp: Date.now(),
      });

      if (response?.success) {
        setIsConnected(true);
        setChannelInfo(response.channelInfo);
        onConnect?.();
      } else {
        setError({ code: 'AUTH_FAILED', message: response?.error?.message ?? 'Failed to connect' });
      }
    } catch (err) {
      setError({ code: 'ERROR', message: (err as Error).message });
    } finally {
      setIsActionPending(false);
    }
  }, [isActionPending, onConnect]);

  const handleDisconnect = useCallback(async () => {
    if (isActionPending) return;
    setIsActionPending(true);
    setError(null);

    try {
      const response = await chrome.runtime.sendMessage({
        type: 'YOUTUBE_AUTH_DISCONNECT',
        payload: {},
        timestamp: Date.now(),
      });

      if (response?.success) {
        setIsConnected(false);
        setChannelInfo(null);
        onDisconnect?.();
      } else {
        setError({ code: 'DISCONNECT_FAILED', message: response?.error?.message ?? 'Failed to disconnect' });
      }
    } catch (err) {
      setError({ code: 'ERROR', message: (err as Error).message });
    } finally {
      setIsActionPending(false);
    }
  }, [isActionPending, onDisconnect]);

  useEffect(() => {
    loadAuthStatus();
  }, [loadAuthStatus]);

  if (isLoading) {
    return (
      <div className="card">
        <div className="flex items-center justify-center py-4">
          <div className="animate-spin rounded-full h-6 w-6 border-2 border-primary-500 border-t-transparent"></div>
          <span className="ml-2 text-dark-400 text-sm">Checking connection...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <h4 className="font-medium text-dark-100 mb-3">YouTube Account</h4>

      {error && (
        <div className="mb-3 p-3 bg-red-900/30 border border-red-800 rounded text-red-200 text-sm">
          {error.message}
        </div>
      )}

      {isConnected && channelInfo ? (
        <div className="space-y-3">
          {/* Channel Info */}
          <div className="flex items-center gap-3">
            {channelInfo.thumbnailUrl && (
              <img
                src={channelInfo.thumbnailUrl}
                alt=""
                className="w-12 h-12 rounded-full object-cover"
              />
            )}
            <div className="flex-1 min-w-0">
              <p className="font-medium text-dark-100 truncate">{channelInfo.title}</p>
              <p className="text-xs text-dark-400">{channelInfo.channelId}</p>
              {(channelInfo.subscriberCount || channelInfo.videoCount) && (
                <p className="text-xs text-dark-500 mt-1">
                  {channelInfo.subscriberCount && `${parseInt(channelInfo.subscriberCount).toLocaleString()} subscribers`}
                  {channelInfo.subscriberCount && channelInfo.videoCount && ' • '}
                  {channelInfo.videoCount && `${parseInt(channelInfo.videoCount).toLocaleString()} videos`}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 pt-2 border-t border-dark-700">
            <span className="badge badge-success text-xs">Connected</span>
            <button
              onClick={handleDisconnect}
              disabled={isActionPending}
              className="btn btn-secondary text-xs ml-auto"
            >
              {isActionPending ? 'Disconnecting...' : 'Disconnect'}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-full bg-dark-700 flex items-center justify-center">
              <svg className="w-6 h-6 text-dark-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />
              </svg>
            </div>
            <div>
              <p className="font-medium text-dark-100">Not Connected</p>
              <p className="text-xs text-dark-400">Connect your YouTube account to upload clips</p>
            </div>
          </div>

          <button
            onClick={handleConnect}
            disabled={isActionPending}
            className="btn btn-primary w-full"
          >
            {isActionPending ? 'Connecting...' : 'Connect YouTube Account'}
          </button>

          <p className="text-xs text-dark-500 text-center">
            Required permissions: Upload videos, View channel info, View profile
          </p>
        </div>
      )}
    </div>
  );
}