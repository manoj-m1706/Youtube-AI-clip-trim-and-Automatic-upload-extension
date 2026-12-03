/**
 * Test setup for vitest
 */

import { vi } from 'vitest';

// Mock Chrome API globally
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
    onMessage: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
    },
  },
  storage: {
    local: {
      get: vi.fn(),
      set: vi.fn(),
    },
    session: {
      clear: vi.fn(),
    },
  },
};

// @ts-ignore - Setting up global chrome mock
global.chrome = mockChrome;