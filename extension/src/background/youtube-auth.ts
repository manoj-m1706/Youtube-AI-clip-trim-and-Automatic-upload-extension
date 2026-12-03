/**
 * YouTube Authentication Module
 * Handles OAuth 2.0 via Chrome Identity API, channel info retrieval, and auth state management
 */

import type { YouTubeVideoInfo, ExtensionError } from '@shared/types.js';
import { YOUTUBE_API, ERROR_CODES } from '@shared/constants.js';

export interface YouTubeChannelInfo {
  channelId: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  subscriberCount?: string;
  videoCount?: string;
  viewCount?: string;
}

export interface AuthState {
  isConnected: boolean;
  channelInfo: YouTubeChannelInfo | null;
  error: ExtensionError | null;
  lastChecked: number;
}

class YouTubeAuth {
  private static instance: YouTubeAuth;
  private authState: AuthState = {
    isConnected: false,
    channelInfo: null,
    error: null,
    lastChecked: 0,
  };
  private listeners: Set<(state: AuthState) => void> = new Set();
  private channelInfoCache: YouTubeChannelInfo | null = null;
  private cacheExpiry = 0;
  private readonly CACHE_DURATION_MS = 5 * 60 * 1000; // 5 minutes

  private constructor() {}

  static getInstance(): YouTubeAuth {
    if (!YouTubeAuth.instance) {
      YouTubeAuth.instance = new YouTubeAuth();
    }
    return YouTubeAuth.instance;
  }

  // Subscribe to auth state changes
  subscribe(listener: (state: AuthState) => void): () => void {
    this.listeners.add(listener);
    // Immediately notify with current state
    listener(this.getState());
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener(this.authState);
    }
  }

  getState(): AuthState {
    return { ...this.authState };
  }

  // Get access token using Chrome Identity API
  async getAccessToken(interactive = true): Promise<string> {
    return new Promise((resolve, reject) => {
      chrome.identity.getAuthToken({ interactive }, (token) => {
        if (chrome.runtime.lastError) {
          const error = new Error(chrome.runtime.lastError.message);
          this.setError({
            code: ERROR_CODES.UPLOAD_AUTH_FAILED,
            message: error.message,
          });
          reject(error);
        } else if (!token) {
          const error = new Error('No token received from Chrome Identity API');
          this.setError({
            code: ERROR_CODES.UPLOAD_AUTH_FAILED,
            message: error.message,
          });
          reject(error);
        } else {
          this.clearError();
          resolve(token);
        }
      });
    });
  }

  // Force token refresh by removing cached token
  async refreshAccessToken(): Promise<string> {
    const token = await this.getAccessToken(true);
    return token;
  }

  // Remove cached token (used on disconnect or auth error)
  async removeCachedToken(): Promise<void> {
    const token = await this.getAccessToken(false).catch(() => null);
    if (token) {
      await new Promise<void>((resolve) => {
        chrome.identity.removeCachedAuthToken({ token }, () => resolve());
      });
    }
  }

  // Check if user is authenticated
  async checkAuthStatus(): Promise<boolean> {
    try {
      const token = await this.getAccessToken(false);
      if (token) {
        // Verify token works by fetching channel info
        await this.getChannelInfo();
        this.authState.isConnected = true;
        this.notify();
        return true;
      }
    } catch {
      // Not authenticated
    }
    this.authState.isConnected = false;
    this.authState.channelInfo = null;
    this.notify();
    return false;
  }

  // Connect: initiate OAuth flow
  async connect(): Promise<YouTubeChannelInfo> {
    try {
      // This will trigger the OAuth dialog if not already authorized
      const token = await this.getAccessToken(true);
      if (!token) {
        throw new Error('Failed to obtain access token');
      }

      const channelInfo = await this.getChannelInfo();
      this.authState.isConnected = true;
      this.authState.channelInfo = channelInfo;
      this.clearError();
      this.notify();
      return channelInfo;
    } catch (error) {
      const err = error as Error;
      this.setError({
        code: ERROR_CODES.UPLOAD_AUTH_FAILED,
        message: err.message,
      });
      this.authState.isConnected = false;
      this.notify();
      throw error;
    }
  }

  // Disconnect: revoke token and clear state
  async disconnect(): Promise<void> {
    try {
      await this.removeCachedToken();
    } catch {
      // Ignore errors during disconnect
    }
    this.authState.isConnected = false;
    this.authState.channelInfo = null;
    this.channelInfoCache = null;
    this.cacheExpiry = 0;
    this.clearError();
    this.notify();
  }

  // Get authenticated user's channel info
  async getChannelInfo(forceRefresh = false): Promise<YouTubeChannelInfo> {
    const now = Date.now();
    if (!forceRefresh && this.channelInfoCache && now < this.cacheExpiry) {
      return this.channelInfoCache;
    }

    const token = await this.getAccessToken(false);
    const response = await fetch(
      `${YOUTUBE_API.BASE_URL}/channels?part=snippet,statistics&mine=true`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      }
    );

    if (!response.ok) {
      if (response.status === 401) {
        // Token expired, try refresh once
        const newToken = await this.refreshAccessToken();
        const retryResponse = await fetch(
          `${YOUTUBE_API.BASE_URL}/channels?part=snippet,statistics&mine=true`,
          {
            headers: {
              Authorization: `Bearer ${newToken}`,
              'Content-Type': 'application/json',
            },
          }
        );
        if (!retryResponse.ok) {
          throw new Error(`Failed to fetch channel info: ${retryResponse.status}`);
        }
        return this.parseChannelResponse(await retryResponse.json());
      }
      throw new Error(`Failed to fetch channel info: ${response.status}`);
    }

    return this.parseChannelResponse(await response.json());
  }

  private parseChannelResponse(data: any): YouTubeChannelInfo {
    const channel = data.items?.[0];
    if (!channel) {
      throw new Error('No channel found for this account');
    }

    const channelInfo: YouTubeChannelInfo = {
      channelId: channel.id,
      title: channel.snippet.title,
      description: channel.snippet.description || '',
      thumbnailUrl:
        channel.snippet.thumbnails?.high?.url ??
        channel.snippet.thumbnails?.medium?.url ??
        channel.snippet.thumbnails?.default?.url ??
        '',
      subscriberCount: channel.statistics?.subscriberCount,
      videoCount: channel.statistics?.videoCount,
      viewCount: channel.statistics?.viewCount,
    };

    this.channelInfoCache = channelInfo;
    this.cacheExpiry = Date.now() + this.CACHE_DURATION_MS;
    return channelInfo;
  }

  // Get user profile info (name, email, picture)
  async getUserProfile(): Promise<{ name: string; email: string; picture: string } | null> {
    try {
      const token = await this.getAccessToken(false);
      const response = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) return null;
      return response.json();
    } catch {
      return null;
    }
  }

  // Check if token is valid (without UI prompt)
  async validateToken(): Promise<boolean> {
    try {
      const token = await this.getAccessToken(false);
      if (!token) return false;
      const response = await fetch(
        `${YOUTUBE_API.BASE_URL}/channels?part=id&mine=true`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      return response.ok;
    } catch {
      return false;
    }
  }

  private setError(error: ExtensionError): void {
    this.authState.error = error;
  }

  private clearError(): void {
    this.authState.error = null;
  }

  // Get auth header for API requests
  async getAuthHeader(): Promise<{ Authorization: string }> {
    const token = await this.getAccessToken(false);
    return { Authorization: `Bearer ${token}` };
  }
}

export const youtubeAuth = YouTubeAuth.getInstance();