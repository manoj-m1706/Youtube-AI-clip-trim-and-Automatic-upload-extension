/**
 * IndexedDB Wrapper for YouTube AI Clip Maker
 * Handles all database operations for recording sessions, chunks, and clips
 */

import type {
  RecordingChunk,
  RecordingSession,
  SmartClip,
  ClipChunkRef,
  StorageUsage,
  RecoveryInfo,
  UploadJob,
  UploadJobStatus,
} from './types.js';
import { IDB_CONFIG, STORAGE_QUOTA } from './constants.js';

// ============================================================================
// Database Initialization
// ============================================================================

let dbInstance: IDBDatabase | null = null;
let initPromise: Promise<IDBDatabase> | null = null;

export async function getDB(): Promise<IDBDatabase> {
  if (dbInstance) return dbInstance;
  if (initPromise) return initPromise;

  initPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(IDB_CONFIG.DB_NAME, IDB_CONFIG.DB_VERSION);

    request.onerror = () => {
      initPromise = null;
      reject(new Error(`IndexedDB error: ${request.error?.message}`));
    };

    request.onsuccess = () => {
      dbInstance = request.result;
      dbInstance.onerror = (event) => {
        console.error('IndexedDB error:', event);
      };
      resolve(dbInstance);
    };

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      createStores(db);
    };
  });

  return initPromise;
}

function createStores(db: IDBDatabase): void {
  // Recording Sessions Store
  if (!db.objectStoreNames.contains(IDB_CONFIG.STORES.SESSIONS)) {
    const sessionStore = db.createObjectStore(IDB_CONFIG.STORES.SESSIONS, { keyPath: 'id' });
    sessionStore.createIndex(IDB_CONFIG.INDEXES.SESSIONS_BY_VIDEO, 'videoId', { unique: false });
    sessionStore.createIndex(IDB_CONFIG.INDEXES.SESSIONS_BY_STATUS, 'status', { unique: false });
    sessionStore.createIndex('by_start_time', 'startTime', { unique: false });
  }

  // Recording Chunks Store
  if (!db.objectStoreNames.contains(IDB_CONFIG.STORES.CHUNKS)) {
    const chunkStore = db.createObjectStore(IDB_CONFIG.STORES.CHUNKS, { keyPath: 'id' });
    chunkStore.createIndex(IDB_CONFIG.INDEXES.CHUNKS_BY_SESSION, 'sessionId', { unique: false });
    chunkStore.createIndex(IDB_CONFIG.INDEXES.CHUNKS_BY_SEQUENCE, 'sequenceNumber', { unique: false });
    chunkStore.createIndex('by_session_sequence', ['sessionId', 'sequenceNumber'], { unique: true });
  }

  // Smart Clips Store
  if (!db.objectStoreNames.contains(IDB_CONFIG.STORES.CLIPS)) {
    const clipStore = db.createObjectStore(IDB_CONFIG.STORES.CLIPS, { keyPath: 'id' });
    clipStore.createIndex(IDB_CONFIG.INDEXES.CLIPS_BY_SESSION, 'sessionId', { unique: false });
    clipStore.createIndex(IDB_CONFIG.INDEXES.CLIPS_BY_STATUS, 'status', { unique: false });
    clipStore.createIndex('by_created_at', 'createdAt', { unique: false });
    clipStore.createIndex('by_video_id', 'videoId', { unique: false });
  }

  // Clip-Chunk References Store
  if (!db.objectStoreNames.contains(IDB_CONFIG.STORES.CLIP_CHUNK_REFS)) {
    const refStore = db.createObjectStore(IDB_CONFIG.STORES.CLIP_CHUNK_REFS, { keyPath: 'id' });
    refStore.createIndex(IDB_CONFIG.INDEXES.REFS_BY_CLIP, 'clipId', { unique: false });
    refStore.createIndex(IDB_CONFIG.INDEXES.REFS_BY_CHUNK, 'chunkId', { unique: false });
    refStore.createIndex('by_session_clip', ['sessionId', 'clipId'], { unique: false });
  }

  // Buffer Settings Store
  if (!db.objectStoreNames.contains(IDB_CONFIG.STORES.SETTINGS)) {
    db.createObjectStore(IDB_CONFIG.STORES.SETTINGS, { keyPath: 'key' });
  }

  // Upload Jobs Store (Phase 7)
  if (!db.objectStoreNames.contains(IDB_CONFIG.STORES.UPLOAD_JOBS)) {
    const jobStore = db.createObjectStore(IDB_CONFIG.STORES.UPLOAD_JOBS, { keyPath: 'id' });
    jobStore.createIndex(IDB_CONFIG.INDEXES.UPLOAD_JOBS_BY_CLIP, 'clipId', { unique: false });
    jobStore.createIndex(IDB_CONFIG.INDEXES.UPLOAD_JOBS_BY_STATUS, 'status', { unique: false });
    jobStore.createIndex(IDB_CONFIG.INDEXES.UPLOAD_JOBS_BY_CREATED, 'createdAt', { unique: false });
    jobStore.createIndex('by_video_id', 'videoId', { unique: false });
  }
}

// ============================================================================
// Generic Transaction Helpers
// ============================================================================

export type TransactionMode = 'readonly' | 'readwrite';

async function withTransaction<T>(
  storeNames: string | string[],
  mode: TransactionMode,
  callback: (transaction: IDBTransaction, stores: Map<string, IDBObjectStore>) => Promise<T>
): Promise<T> {
  const db = await getDB();
  const names = Array.isArray(storeNames) ? storeNames : [storeNames];

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(names, mode);
    const stores = new Map<string, IDBObjectStore>();

    for (const name of names) {
      stores.set(name, transaction.objectStore(name));
    }

    transaction.oncomplete = () => resolve(callback(transaction, stores));
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(new Error('Transaction aborted'));

    // Execute callback
    callback(transaction, stores).then(resolve).catch(reject);
  });
}

async function addToStore<T>(storeName: string, value: T): Promise<void> {
  await withTransaction(storeName, 'readwrite', async (_, stores) => {
    const store = stores.get(storeName)!;
    await new Promise<void>((resolve, reject) => {
      const request = store.add(value);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  });
}

async function putInStore<T>(storeName: string, value: T): Promise<void> {
  await withTransaction(storeName, 'readwrite', async (_, stores) => {
    const store = stores.get(storeName)!;
    await new Promise<void>((resolve, reject) => {
      const request = store.put(value);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  });
}

async function getFromStore<T>(storeName: string, key: IDBValidKey): Promise<T | undefined> {
  return withTransaction(storeName, 'readonly', async (_, stores) => {
    const store = stores.get(storeName)!;
    return new Promise<T | undefined>((resolve, reject) => {
      const request = store.get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  });
}

async function deleteFromStore(storeName: string, key: IDBValidKey): Promise<void> {
  await withTransaction(storeName, 'readwrite', async (_, stores) => {
    const store = stores.get(storeName)!;
    await new Promise<void>((resolve, reject) => {
      const request = store.delete(key);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  });
}

async function getAllFromStore<T>(storeName: string): Promise<T[]> {
  return withTransaction(storeName, 'readonly', async (_, stores) => {
    const store = stores.get(storeName)!;
    return new Promise<T[]>((resolve, reject) => {
      const request = store.getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  });
}

async function getAllFromIndex<T>(
  storeName: string,
  indexName: string,
  key: IDBValidKey | IDBKeyRange
): Promise<T[]> {
  return withTransaction(storeName, 'readonly', async (_, stores) => {
    const store = stores.get(storeName)!;
    const index = store.index(indexName);
    return new Promise<T[]>((resolve, reject) => {
      const request = index.getAll(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  });
}

export async function countInStore(storeName: string): Promise<number> {
  return withTransaction(storeName, 'readonly', async (_, stores) => {
    const store = stores.get(storeName)!;
    return new Promise<number>((resolve, reject) => {
      const request = store.count();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  });
}

// ============================================================================
// Session Operations
// ============================================================================

export async function createSession(session: Omit<RecordingSession, 'id'> & { id?: string }): Promise<RecordingSession> {
  const id = session.id ?? crypto.randomUUID();
  const newSession: RecordingSession = { ...session, id };
  await addToStore(IDB_CONFIG.STORES.SESSIONS, newSession);
  return newSession;
}

export async function getSession(sessionId: string): Promise<RecordingSession | undefined> {
  return getFromStore<RecordingSession>(IDB_CONFIG.STORES.SESSIONS, sessionId);
}

export async function updateSession(session: RecordingSession): Promise<void> {
  await putInStore(IDB_CONFIG.STORES.SESSIONS, session);
}

export async function deleteSession(sessionId: string): Promise<void> {
  await deleteFromStore(IDB_CONFIG.STORES.SESSIONS, sessionId);
}

export async function getSessionsByVideoId(videoId: string): Promise<RecordingSession[]> {
  return getAllFromIndex<RecordingSession>(
    IDB_CONFIG.STORES.SESSIONS,
    IDB_CONFIG.INDEXES.SESSIONS_BY_VIDEO,
    videoId
  );
}

export async function getSessionsByStatus(status: RecordingSession['status']): Promise<RecordingSession[]> {
  return getAllFromIndex<RecordingSession>(
    IDB_CONFIG.STORES.SESSIONS,
    IDB_CONFIG.INDEXES.SESSIONS_BY_STATUS,
    status
  );
}

export async function getAllSessions(): Promise<RecordingSession[]> {
  return getAllFromStore<RecordingSession>(IDB_CONFIG.STORES.SESSIONS);
}

// ============================================================================
// Chunk Operations
// ============================================================================

export async function addChunk(chunk: RecordingChunk): Promise<void> {
  await addToStore(IDB_CONFIG.STORES.CHUNKS, chunk);
}

export async function addChunks(chunks: RecordingChunk[]): Promise<void> {
  await withTransaction(IDB_CONFIG.STORES.CHUNKS, 'readwrite', async (_, stores) => {
    const store = stores.get(IDB_CONFIG.STORES.CHUNKS)!;
    for (const chunk of chunks) {
      await new Promise<void>((resolve, reject) => {
        const request = store.add(chunk);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    }
  });
}

export async function getChunk(chunkId: string): Promise<RecordingChunk | undefined> {
  return getFromStore<RecordingChunk>(IDB_CONFIG.STORES.CHUNKS, chunkId);
}

export async function getChunksBySession(sessionId: string): Promise<RecordingChunk[]> {
  return getAllFromIndex<RecordingChunk>(
    IDB_CONFIG.STORES.CHUNKS,
    IDB_CONFIG.INDEXES.CHUNKS_BY_SESSION,
    sessionId
  );
}

export async function getChunkBySequence(sessionId: string, sequenceNumber: number): Promise<RecordingChunk | undefined> {
  const chunks = await getAllFromIndex<RecordingChunk>(
    IDB_CONFIG.STORES.CHUNKS,
    'by_session_sequence',
    IDBKeyRange.only([sessionId, sequenceNumber])
  );
  return chunks[0];
}

export async function getChunksInRange(sessionId: string, startSeq: number, endSeq: number): Promise<RecordingChunk[]> {
  const chunks = await getAllFromIndex<RecordingChunk>(
    IDB_CONFIG.STORES.CHUNKS,
    'by_session_sequence',
    IDBKeyRange.bound([sessionId, startSeq], [sessionId, endSeq])
  );
  return chunks.sort((a, b) => a.sequenceNumber - b.sequenceNumber);
}

export async function deleteChunk(chunkId: string): Promise<void> {
  await deleteFromStore(IDB_CONFIG.STORES.CHUNKS, chunkId);
}

export async function deleteChunksBySession(sessionId: string): Promise<void> {
  const chunks = await getChunksBySession(sessionId);
  await withTransaction(IDB_CONFIG.STORES.CHUNKS, 'readwrite', async (_, stores) => {
    const store = stores.get(IDB_CONFIG.STORES.CHUNKS)!;
    for (const chunk of chunks) {
      await new Promise<void>((resolve, reject) => {
        const request = store.delete(chunk.id);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    }
  });
}

// ============================================================================
// Smart Clip Operations
// ============================================================================

export async function createSmartClip(clip: Omit<SmartClip, 'id'> & { id?: string }): Promise<SmartClip> {
  const id = clip.id ?? crypto.randomUUID();
  const newClip: SmartClip = { ...clip, id, updatedAt: Date.now() };
  await addToStore(IDB_CONFIG.STORES.CLIPS, newClip);
  return newClip;
}

export async function getSmartClip(clipId: string): Promise<SmartClip | undefined> {
  return getFromStore<SmartClip>(IDB_CONFIG.STORES.CLIPS, clipId);
}

export async function updateSmartClip(clip: SmartClip): Promise<void> {
  await putInStore(IDB_CONFIG.STORES.CLIPS, { ...clip, updatedAt: Date.now() });
}

export async function deleteSmartClip(clipId: string): Promise<void> {
  // Also delete references
  await deleteClipChunkRefs(clipId);
  await deleteFromStore(IDB_CONFIG.STORES.CLIPS, clipId);
}

export async function getSmartClipsBySession(sessionId: string): Promise<SmartClip[]> {
  return getAllFromIndex<SmartClip>(
    IDB_CONFIG.STORES.CLIPS,
    IDB_CONFIG.INDEXES.CLIPS_BY_SESSION,
    sessionId
  );
}

export async function getSmartClipsByStatus(status: SmartClip['status']): Promise<SmartClip[]> {
  return getAllFromIndex<SmartClip>(
    IDB_CONFIG.STORES.CLIPS,
    IDB_CONFIG.INDEXES.CLIPS_BY_STATUS,
    status
  );
}

export async function getAllSmartClips(): Promise<SmartClip[]> {
  return getAllFromStore<SmartClip>(IDB_CONFIG.STORES.CLIPS);
}

// ============================================================================
// Clip-Chunk Reference Operations
// ============================================================================

export async function addClipChunkRef(ref: ClipChunkRef): Promise<void> {
  await addToStore(IDB_CONFIG.STORES.CLIP_CHUNK_REFS, ref);
}

export async function addClipChunkRefs(refs: ClipChunkRef[]): Promise<void> {
  await withTransaction(IDB_CONFIG.STORES.CLIP_CHUNK_REFS, 'readwrite', async (_, stores) => {
    const store = stores.get(IDB_CONFIG.STORES.CLIP_CHUNK_REFS)!;
    for (const ref of refs) {
      await new Promise<void>((resolve, reject) => {
        const request = store.add(ref);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    }
  });
}

export async function getClipChunkRefs(clipId: string): Promise<ClipChunkRef[]> {
  return getAllFromIndex<ClipChunkRef>(
    IDB_CONFIG.STORES.CLIP_CHUNK_REFS,
    IDB_CONFIG.INDEXES.REFS_BY_CLIP,
    clipId
  );
}

export async function deleteClipChunkRefs(clipId: string): Promise<void> {
  const refs = await getClipChunkRefs(clipId);
  await withTransaction(IDB_CONFIG.STORES.CLIP_CHUNK_REFS, 'readwrite', async (_, stores) => {
    const store = stores.get(IDB_CONFIG.STORES.CLIP_CHUNK_REFS)!;
    for (const ref of refs) {
      await new Promise<void>((resolve, reject) => {
        const request = store.delete(ref.id);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    }
  });
}

// ============================================================================
// Settings Operations
// ============================================================================

export async function setBufferSetting(key: string, value: unknown): Promise<void> {
  await putInStore(IDB_CONFIG.STORES.SETTINGS, { key, value, updatedAt: Date.now() });
}

export async function getBufferSetting<T>(key: string): Promise<T | undefined> {
  const result = await getFromStore<{ key: string; value: T }>(IDB_CONFIG.STORES.SETTINGS, key);
  return result?.value;
}

// ============================================================================
// Storage Usage & Cleanup
// ============================================================================

export async function getStorageUsage(): Promise<StorageUsage> {
  const [sessionCount, chunkCount, clipCount] = await Promise.all([
    countInStore(IDB_CONFIG.STORES.SESSIONS),
    countInStore(IDB_CONFIG.STORES.CHUNKS),
    countInStore(IDB_CONFIG.STORES.CLIPS),
  ]);

  // Get approximate sizes from chunks
  const chunks = await getAllFromStore<RecordingChunk>(IDB_CONFIG.STORES.CHUNKS);
  const chunkBytes = chunks.reduce((sum, c) => sum + c.size, 0);
  const clips = await getAllFromStore<SmartClip>(IDB_CONFIG.STORES.CLIPS);
  const clipBytes = clips.reduce((sum, c) => sum + ((c as any).size ?? 0), 0);

  let availableBytes: number | undefined;
  if ('storage' in navigator && 'estimate' in navigator.storage) {
    try {
      const estimate = await navigator.storage.estimate();
      availableBytes = estimate.quota ? estimate.quota - (estimate.usage ?? 0) : undefined;
    } catch {
      // Ignore
    }
  }

  return {
    totalBytes: chunkBytes + clipBytes,
    chunkBytes,
    clipBytes,
    availableBytes,
    chunkCount,
    clipCount,
    sessionCount,
  };
}

export async function cleanupExpiredChunks(
  sessionId: string,
  maxBufferDurationMs: number,
  protectedClipIds: string[] = []
): Promise<number> {
  const session = await getSession(sessionId);
  if (!session) return 0;

  const now = Date.now();
  const cutoffTime = now - maxBufferDurationMs;
  const chunks = await getChunksBySession(sessionId);

  // Get all chunk IDs referenced by protected clips
  const protectedChunkIds = new Set<string>();
  for (const clipId of protectedClipIds) {
    const refs = await getClipChunkRefs(clipId);
    for (const ref of refs) {
      protectedChunkIds.add(ref.chunkId);
    }
  }

  let deletedCount = 0;
  for (const chunk of chunks) {
    // Don't delete chunks newer than cutoff or referenced by clips
    if (chunk.endMs > cutoffTime || protectedChunkIds.has(chunk.id)) {
      continue;
    }

    await deleteChunk(chunk.id);
    deletedCount++;
  }

  return deletedCount;
}

export async function requestPersistentStorage(): Promise<boolean> {
  if ('storage' in navigator && 'persist' in navigator.storage) {
    try {
      return await navigator.storage.persist();
    } catch {
      return false;
    }
  }
  return false;
}

// ============================================================================
// Recovery
// ============================================================================

export async function getRecoveryInfo(): Promise<RecoveryInfo[]> {
  const sessions = await getSessionsByStatus('active');
  const recoveryInfos: RecoveryInfo[] = [];

  for (const session of sessions) {
    const chunks = await getChunksBySession(session.id);
    const expectedChunks = session.lastChunkSequence + 1;
    const missingChunks: number[] = [];

    for (let i = 0; i < expectedChunks; i++) {
      const found = chunks.find(c => c.sequenceNumber === i);
      if (!found) missingChunks.push(i);
    }

    const lastChunk = chunks.sort((a, b) => b.sequenceNumber - a.sequenceNumber)[0];

    recoveryInfos.push({
      sessionId: session.id,
      videoId: session.videoId,
      wasActive: true,
      lastChunkTime: lastChunk?.endMs,
      missingChunks,
      recoverable: missingChunks.length === 0,
    });
  }

  return recoveryInfos;
}

export async function markSessionRecovered(sessionId: string): Promise<void> {
  const session = await getSession(sessionId);
  if (session) {
    session.status = 'completed';
    await updateSession(session);
  }
}

export async function markSessionFailed(sessionId: string): Promise<void> {
  const session = await getSession(sessionId);
  if (session) {
    session.status = 'failed';
    await updateSession(session);
  }
}

// ============================================================================
// Utility
// ============================================================================

// ============================================================================
// Upload Job Operations (Phase 7)
// ============================================================================

export async function createUploadJob(job: Omit<UploadJob, 'id'> & { id?: string }): Promise<UploadJob> {
  const id = job.id ?? crypto.randomUUID();
  const newJob: UploadJob = { ...job, id };
  await addToStore(IDB_CONFIG.STORES.UPLOAD_JOBS, newJob);
  return newJob;
}

export async function getUploadJob(jobId: string): Promise<UploadJob | undefined> {
  return getFromStore<UploadJob>(IDB_CONFIG.STORES.UPLOAD_JOBS, jobId);
}

export async function updateUploadJob(job: UploadJob): Promise<void> {
  await putInStore(IDB_CONFIG.STORES.UPLOAD_JOBS, { ...job, updatedAt: Date.now() });
}

export async function deleteUploadJob(jobId: string): Promise<void> {
  await deleteFromStore(IDB_CONFIG.STORES.UPLOAD_JOBS, jobId);
}

export async function getUploadJobsByClipId(clipId: string): Promise<UploadJob[]> {
  return getAllFromIndex<UploadJob>(
    IDB_CONFIG.STORES.UPLOAD_JOBS,
    IDB_CONFIG.INDEXES.UPLOAD_JOBS_BY_CLIP,
    clipId
  );
}

export async function getUploadJobsByStatus(status: UploadJobStatus): Promise<UploadJob[]> {
  return getAllFromIndex<UploadJob>(
    IDB_CONFIG.STORES.UPLOAD_JOBS,
    IDB_CONFIG.INDEXES.UPLOAD_JOBS_BY_STATUS,
    status
  );
}

export async function getAllUploadJobs(): Promise<UploadJob[]> {
  return getAllFromStore<UploadJob>(IDB_CONFIG.STORES.UPLOAD_JOBS);
}

export async function getUploadJobsByVideoId(videoId: string): Promise<UploadJob[]> {
  return getAllFromIndex<UploadJob>(
    IDB_CONFIG.STORES.UPLOAD_JOBS,
    'by_video_id',
    videoId
  );
}

export async function clearAllData(): Promise<void> {
  const db = await getDB();
  const storeNames = Object.values(IDB_CONFIG.STORES);

  await withTransaction(storeNames, 'readwrite', async (transaction) => {
    for (const name of storeNames) {
      await new Promise<void>((resolve, reject) => {
        const store = transaction.objectStore(name);
        const request = store.clear();
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    }
  });

  dbInstance = null;
  initPromise = null;
}