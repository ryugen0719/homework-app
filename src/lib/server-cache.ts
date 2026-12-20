import type { AuthIdentity } from './homework-server';

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

interface HomeworkServerCacheStore {
  authCache: Map<string, CacheEntry<AuthIdentity>>;
  teacherGroupCache: Map<string, CacheEntry<string>>;
  rankingSnapshotCache: Map<string, CacheEntry<unknown>>;
  chatRoomsCache: Map<string, CacheEntry<unknown>>;
  boardCache: Map<string, CacheEntry<unknown>>;
}

const AUTH_CACHE_TTL_MS = 60_000;
const AUTH_CACHE_MAX_SIZE = 200;
const TEACHER_GROUP_CACHE_TTL_MS = 300_000;
const RANKING_CACHE_TTL_MS = 30_000;
const RANKING_CACHE_MAX_SIZE = 50;
const CHAT_ROOMS_CACHE_TTL_MS = 15_000;
const CHAT_ROOMS_CACHE_MAX_SIZE = 100;
const BOARD_CACHE_TTL_MS = 15_000;
const BOARD_CACHE_MAX_SIZE = 50;

const globalStore = globalThis as typeof globalThis & {
  __homeworkServerCache?: HomeworkServerCacheStore;
};

function getStore(): HomeworkServerCacheStore {
  if (!globalStore.__homeworkServerCache) {
    globalStore.__homeworkServerCache = {
      authCache: new Map(),
      teacherGroupCache: new Map(),
      rankingSnapshotCache: new Map(),
      chatRoomsCache: new Map(),
      boardCache: new Map(),
    };
  } else {
    if (!globalStore.__homeworkServerCache.chatRoomsCache) {
      globalStore.__homeworkServerCache.chatRoomsCache = new Map();
    }
    if (!globalStore.__homeworkServerCache.boardCache) {
      globalStore.__homeworkServerCache.boardCache = new Map();
    }
  }
  return globalStore.__homeworkServerCache;
}

function getFresh<T>(map: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = map.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    map.delete(key);
    return null;
  }
  return entry.value;
}

function setBounded<T>(
  map: Map<string, CacheEntry<T>>,
  key: string,
  value: T,
  ttlMs: number,
  maxSize: number
) {
  if (map.size >= maxSize && !map.has(key)) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      map.delete(oldestKey);
    }
  }
  map.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export function getCachedAuth(token: string): AuthIdentity | null {
  return getFresh(getStore().authCache, token);
}

export function setCachedAuth(token: string, identity: AuthIdentity): void {
  setBounded(getStore().authCache, token, identity, AUTH_CACHE_TTL_MS, AUTH_CACHE_MAX_SIZE);
}

export function invalidateAuthCache(studentId?: string): void {
  const { authCache } = getStore();
  if (!studentId) {
    authCache.clear();
    return;
  }
  for (const [token, entry] of authCache.entries()) {
    if (entry.value.role === 'student' && entry.value.studentId === studentId) {
      authCache.delete(token);
    }
  }
}

export function getCachedTeacherGroupId(teacherId: string): string | null {
  return getFresh(getStore().teacherGroupCache, teacherId);
}

export function setCachedTeacherGroupId(teacherId: string, groupId: string): void {
  setBounded(getStore().teacherGroupCache, teacherId, groupId, TEACHER_GROUP_CACHE_TTL_MS, 100);
}

export function invalidateTeacherGroupCache(teacherId?: string): void {
  const { teacherGroupCache } = getStore();
  if (!teacherId) {
    teacherGroupCache.clear();
    return;
  }
  teacherGroupCache.delete(teacherId);
}

export function getCachedRankingSnapshot<T>(key: string): T | null {
  return getFresh(getStore().rankingSnapshotCache as Map<string, CacheEntry<T>>, key);
}

export function setCachedRankingSnapshot(key: string, value: unknown): void {
  setBounded(
    getStore().rankingSnapshotCache,
    key,
    value,
    RANKING_CACHE_TTL_MS,
    RANKING_CACHE_MAX_SIZE
  );
}

export function invalidateRankingCache(groupId?: string): void {
  const { rankingSnapshotCache } = getStore();
  if (!groupId) {
    rankingSnapshotCache.clear();
    return;
  }
  const prefix = `${groupId}:`;
  for (const key of rankingSnapshotCache.keys()) {
    if (key.startsWith(prefix)) {
      rankingSnapshotCache.delete(key);
    }
  }
}

export function getCachedChatRooms<T>(key: string): T | null {
  return getFresh(getStore().chatRoomsCache as Map<string, CacheEntry<T>>, key);
}

export function setCachedChatRooms(key: string, value: unknown): void {
  setBounded(
    getStore().chatRoomsCache,
    key,
    value,
    CHAT_ROOMS_CACHE_TTL_MS,
    CHAT_ROOMS_CACHE_MAX_SIZE
  );
}

export function invalidateChatCache(): void {
  getStore().chatRoomsCache.clear();
}

export function getCachedBoard<T>(key: string): T | null {
  return getFresh(getStore().boardCache as Map<string, CacheEntry<T>>, key);
}

export function setCachedBoard(key: string, value: unknown): void {
  setBounded(
    getStore().boardCache,
    key,
    value,
    BOARD_CACHE_TTL_MS,
    BOARD_CACHE_MAX_SIZE
  );
}

export function invalidateBoardCache(): void {
  getStore().boardCache.clear();
}
