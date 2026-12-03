# Testing Guide

Comprehensive testing strategy for YouTube AI Clip Maker.

## Test Categories

### A. Unit Tests

Located in `extension/src/__tests__/`

| Test File | Coverage |
|-----------|----------|
| `youtube-auth.test.ts` | OAuth flow, token management, channel info |
| `youtube-upload.test.ts` | Resumable upload, progress, validation |
| `integration.test.ts` | Cross-phase data structure compatibility |
| `error-recovery.test.ts` | Error handling, recovery scenarios |
| `security.test.ts` | Security best practices |

#### Running Unit Tests

```bash
cd extension
npm test  # or npx vitest run
```

#### Test Structure

```typescript
// Example: youtube-auth.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock Chrome API globally
const mockChrome = {
  identity: { getAuthToken: vi.fn(), ... },
  runtime: { lastError: null, ... },
  storage: { session: { clear: vi.fn() } },
};
global.chrome = mockChrome;

describe('YouTubeAuth', () => {
  beforeEach(() => vi.clearAllMocks());
  
  it('should resolve with token on success', async () => {
    mockChrome.identity.getAuthToken.mockImplementation((opts, cb) => cb('token'));
    const { YouTubeAuth } = await import('../background/youtube-auth.js');
    const token = await YouTubeAuth.getInstance().getAccessToken(true);
    expect(token).toBe('token');
  });
});
```

---

### B. Integration Tests

#### Test Scenarios

1. **Extension ↔ Background Communication**
   - Message passing with all 70+ message types
   - Async request/response pattern
   - Error propagation

2. **Background ↔ Content Script**
   - Video info retrieval
   - Transcript fetching
   - Player event hooks

3. **Background ↔ Companion App**
   - WebSocket connection lifecycle
   - Job submission and progress
   - Cancellation and retry

4. **IndexedDB Operations**
   - Session/chunk/clip CRUD
   - Migration between DB versions
   - Cleanup and quota handling

#### Running Integration Tests

```bash
cd extension
npx vitest run --reporter=verbose src/__tests__/integration.test.ts
```

---

### C. End-to-End Tests (Manual)

These require real credentials and accounts.

#### Test Environment Setup

```bash
# 1. Valid Google Cloud project with YouTube Data API v3
# 2. OAuth Client ID configured in manifest.json
# 3. Test YouTube account (added as test user)
# 3. Valid AI provider API key (Gemini/OpenAI)
# 4. FFmpeg installed and in PATH
# 5. Chrome 119+ with extension loaded
# 6. Companion app running on ws://localhost:8765
```

#### E2E Test Checklist

| # | Test | Status |
|---|------|--------|
| 1 | Extension loads without errors | ☐ |
| 2 | YouTube video detection works | ☐ |
| 3 | Live stream capture starts/stops | ☐ |
| 4 | Rolling buffer maintains chunks | ☐ |
| 5 | Manual highlight marking works | ☐ |
| 6 | Transcript fetches from YouTube | ☐ |
| 7 | AI highlights generated | ☐ |
| 8 | Highlight selection creates clips | ☐ |
| 9 | Clip editing (trim, aspect, text) | ☐ |
| 10 | FFmpeg export produces valid MP4 | ☐ |
| 11 | YouTube OAuth connects | ☐ |
| 12 | Channel info retrieved | ☐ |
| 13 | Video upload completes | ☐ |
| 14 | Upload progress accurate | ☐ |
| 15 | Video ID and URL returned | ☐ |
| 16 | Video playable on YouTube | ☐ |

#### Test Videos

Use these legally obtained test videos:
- **Short (< 60s)**: Test Shorts eligibility
- **Long (> 10min)**: Test transcript processing
- **Live stream**: Test capture workflow
- **Vertical (9:16)**: Test Shorts detection
- **Multiple resolutions**: Test aspect conversion

---

### D. Regression Tests

Run after any changes to verify existing functionality.

#### Automated Regression Suite

```bash
# Run all unit tests
cd extension && npx vitest run

# Run specific test files
npx vitest run src/__tests__/youtube-auth.test.ts
npx vitest run src/__tests__/youtube-upload.test.ts
```

#### Critical Regression Points

1. **Message Type Compatibility**: All message types in `types.ts` must have handlers
2. **Database Schema**: DB version migrations must preserve data
3. **API Contracts**: YouTube/AI API request/response formats
4. **Settings Migration**: Old settings must load with defaults

---

## Test Data

### Mock Objects

```typescript
// Mock CapturedClip
const mockClip: CapturedClip = {
  id: 'test-clip-1',
  videoId: 'dQw4w9WgXcQ',
  videoTitle: 'Test Video',
  channelName: 'Test Channel',
  startMs: 0,
  endMs: 60000,
  durationMs: 60000,
  source: 'vod_capture',
  status: 'ready',
  createdAt: Date.now(),
  updatedAt: Date.now(),
  videoBlob: new Blob(['test'], { type: 'video/webm' }),
};

// Mock YouTubeVideoInfo
const mockVideoInfo: YouTubeVideoInfo = {
  videoId: 'dQw4w9WgXcQ',
  title: 'Test Video',
  channelName: 'Test Channel',
  channelId: 'UC123',
  isLive: false,
  isUpcoming: false,
  durationSeconds: 212,
  thumbnailUrl: 'https://example.com/thumb.jpg',
};

// Mock Transcript
const mockTranscript: Transcript = {
  videoId: 'dQw4w9WgXcQ',
  language: 'en',
  segments: [
    { text: 'Never gonna give you up', startMs: 0, endMs: 3000, durationMs: 3000 },
    { text: 'Never gonna let you down', startMs: 3000, endMs: 6000, durationMs: 3000 },
  ],
  isAutoGenerated: true,
  fetchedAt: Date.now(),
};
```

---

## Testing Utilities

### Chrome API Mocking

```typescript
// setup.ts - global test setup
import { vi } from 'vitest';

const mockChrome = {
  identity: {
    getAuthToken: vi.fn(),
    removeCachedAuthToken: vi.fn(),
    onSignInChanged: { addListener: vi.fn(), removeListener: vi.fn() },
  },
  runtime: {
    sendMessage: vi.fn(),
    onMessage: { addListener: vi.fn(), removeListener: vi.fn() },
    lastError: null,
  },
  storage: {
    local: { get: vi.fn(), set: vi.fn(), clear: vi.fn() },
    session: { clear: vi.fn() },
  },
  tabs: { query: vi.fn() },
  tabCapture: { capture: vi.fn() },
};

global.chrome = mockChrome;

// Mock fetch for external APIs
global.fetch = vi.fn();
```

### Test Helpers

```typescript
// Create mock responses
function createAuthResponse(token: string) {
  return { success: true, token };
}

function createUploadResponse(videoId: string) {
  return { success: true, videoId, videoUrl: `https://youtube.com/watch?v=${videoId}` };
}

function createErrorResponse(code: string, message: string) {
  return { success: false, error: { code, message } };
}
```

---

## CI/CD Integration

### GitHub Actions Example

```yaml
# .github/workflows/test.yml
name: Tests

on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'
      
      - name: Install dependencies
        run: npm ci
      
      - name: Run typecheck
        run: cd extension && npm run typecheck
      
      - name: Run lint
        run: cd extension && npm run lint
      
      - name: Run unit tests
        run: cd extension && npx vitest run
      
      - name: Build extension
        run: npm run build:extension
      
      - name: Build companion
        run: npm run build:companion
```

---

## Test Coverage Goals

| Category | Target |
|----------|--------|
| Unit tests | >80% line coverage |
| Critical paths | 100% (auth, upload, DB) |
| Integration | Key workflows covered |
| E2E | Manual verification |

### Coverage Report

```bash
cd extension
npx vitest run --coverage
```

---

## Debugging Tests

### Verbose Output

```bash
npx vitest run --reporter=verbose
```

### Single Test

```bash
npx vitest run -t "should resolve with token on success"
```

### Watch Mode (Development)

```bash
npx vitest watch
```

---

## Known Test Limitations

1. **Chrome APIs**: Require manual mocking (no real Chrome in CI)
2. **IndexedDB**: Uses fake-indexeddb in Node, not real browser
3. **WebSocket**: Companion connection mocked
4. **File System**: Companion file ops use temp dirs
5. **E2E**: Require real credentials, not automated

---

## Adding New Tests

### For New Features

1. Create test file in `extension/src/__tests__/`
2. Follow existing patterns
3. Mock external dependencies
5. Test both success and error paths
6. Add to CI pipeline

### Test Naming Convention

```typescript
describe('FeatureName', () => {
  describe('methodName', () => {
    it('should do X when Y', () => { ... });
    it('should handle error Z', () => { ... });
  });
});
```

---

## Test Maintenance

- Update mocks when Chrome APIs change
- Refresh test data when APIs evolve
- Remove tests for deleted features
- Keep test runtime < 30 seconds