/**
 * Unit tests for YouTube Authentication module
 * Tests OAuth flow, token management, and channel info retrieval
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock Chrome API
const mockChrome = {
  identity: {
    getAuthToken: vi.fn(),
    removeCachedAuthToken: vi.fn(),
    onSignInChanged: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
    },
  },
  runtime: {
    lastError: null,
    sendMessage: vi.fn(),
  },
  storage: {
    session: {
      clear: vi.fn(),
    },
  },
};

// Inject mock before importing the module
(global as any).chrome = mockChrome;

describe('YouTubeAuth', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockChrome.runtime.lastError = null;
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('getAccessToken', () => {
    it('should resolve with token on success', async () => {
      const mockToken = 'test_token_123';
      mockChrome.identity.getAuthToken.mockImplementation((options: any, callback: any) => {
        callback(mockToken);
      });

      // Import and test
      const { YouTubeAuth } = await import('../background/youtube-auth.js');
      const auth = YouTubeAuth.getInstance();

      const token = await auth.getAccessToken(true);
      expect(token).toBe(mockToken);
      expect(mockChrome.identity.getAuthToken).toHaveBeenCalledWith({ interactive: true });
    });

    it('should reject with error when Chrome returns error', async () => {
      mockChrome.identity.getAuthToken.mockImplementation((options: any, callback: any) => {
        mockChrome.runtime.lastError = { message: 'Authentication failed' };
        callback(null);
      });

      const { YouTubeAuth } = await import('../background/youtube-auth.js');
      const auth = YouTubeAuth.getInstance();

      await expect(auth.getAccessToken(true)).rejects.toThrow('Authentication failed');
    });

    it('should reject with error when no token received', async () => {
      mockChrome.identity.getAuthToken.mockImplementation((options: any, callback: any) => {
        mockChrome.runtime.lastError = null;
        callback(null);
      });

      const { YouTubeAuth } = await import('../background/youtube-auth.js');
      const auth = YouTubeAuth.getInstance();

      await expect(auth.getAccessToken(true)).rejects.toThrow('No token received');
    });
  });

  describe('removeCachedToken', () => {
    it('should clear cached token', async () => {
      const mockToken = 'test_token_123';
      mockChrome.identity.getAuthToken.mockImplementation((options: any, callback: any) => {
        callback(mockToken);
      });
      mockChrome.identity.removeCachedAuthToken.mockImplementation((options: any, callback: any) => {
        callback();
      });

      const { YouTubeAuth } = await import('../background/youtube-auth.js');
      const auth = YouTubeAuth.getInstance();

      await auth.removeCachedToken();
      expect(mockChrome.identity.removeCachedAuthToken).toHaveBeenCalledWith({ token: mockToken }, expect.any(Function));
    });
  });

  describe('getChannelInfo', () => {
    it('should return channel info on success', async () => {
      const mockToken = 'test_token';
      const mockChannelInfo = {
        id: 'UC123',
        title: 'Test Channel',
        description: 'Test Description',
        thumbnailUrl: 'https://example.com/thumb.jpg',
        subscriberCount: '1000',
        videoCount: '50',
      };

      mockChrome.identity.getAuthToken.mockImplementation((options: any, callback: any) => {
        callback(mockToken);
      });

      // Mock fetch for YouTube API
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          items: [{
            id: mockChannelInfo.id,
            snippet: {
              title: mockChannelInfo.title,
              description: mockChannelInfo.description,
              thumbnails: {
                default: { url: mockChannelInfo.thumbnailUrl },
              },
            },
            statistics: {
              subscriberCount: mockChannelInfo.subscriberCount,
              videoCount: mockChannelInfo.videoCount,
            },
          }],
        }),
      });

      const { YouTubeAuth } = await import('../background/youtube-auth.js');
      const auth = YouTubeAuth.getInstance();

      const result = await auth.getChannelInfo();
      expect(result.title).toBe(mockChannelInfo.title);
      expect(result.channelId).toBe(mockChannelInfo.id);
    });

    it('should throw error when no channel found', async () => {
      const mockToken = 'test_token';

      mockChrome.identity.getAuthToken.mockImplementation((options: any, callback: any) => {
        callback(mockToken);
      });

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ items: [] }),
      });

      const { YouTubeAuth } = await import('../background/youtube-auth.js');
      const auth = YouTubeAuth.getInstance();

      await expect(auth.getChannelInfo()).rejects.toThrow('No channel found');
    });
  });

  describe('getState', () => {
    it('should return current auth state', async () => {
      const { YouTubeAuth } = await import('../background/youtube-auth.js');
      const auth = YouTubeAuth.getInstance();

      const state = auth.getState();
      expect(state).toHaveProperty('isConnected');
      expect(state).toHaveProperty('channelInfo');
      expect(state).toHaveProperty('error');
      expect(state).toHaveProperty('lastChecked');
    });
  });
});