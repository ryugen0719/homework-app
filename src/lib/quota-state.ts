'use client';

import { useSyncExternalStore } from 'react';

export interface QuotaState {
  quotaExceeded: boolean;
  detectedAt: number | null;
  message: string;
}

const STORAGE_KEY = 'homework_quota_state_v1';
const SESSION_TTL_MS = 15 * 60 * 1000;

const DEFAULT_MESSAGE =
  '本日のデータベース利用上限に達したため、クラウドへの同期を一時停止しています。';

const SERVER_SNAPSHOT: QuotaState = Object.freeze({
  quotaExceeded: false,
  detectedAt: null,
  message: '',
});

let initialized = false;
let currentState: QuotaState = SERVER_SNAPSHOT;
const listeners = new Set<() => void>();

function loadInitialClientState(): QuotaState {
  if (typeof window === 'undefined') return SERVER_SNAPSHOT;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return SERVER_SNAPSHOT;
    const parsed = JSON.parse(raw) as Partial<QuotaState>;
    if (!parsed.quotaExceeded || typeof parsed.detectedAt !== 'number') {
      return SERVER_SNAPSHOT;
    }
    if (Date.now() - parsed.detectedAt > SESSION_TTL_MS) {
      window.sessionStorage.removeItem(STORAGE_KEY);
      return SERVER_SNAPSHOT;
    }
    return {
      quotaExceeded: true,
      detectedAt: parsed.detectedAt,
      message: typeof parsed.message === 'string' && parsed.message ? parsed.message : DEFAULT_MESSAGE,
    };
  } catch {
    return SERVER_SNAPSHOT;
  }
}

function ensureInitialized() {
  if (!initialized && typeof window !== 'undefined') {
    initialized = true;
    currentState = loadInitialClientState();
  }
}

function persistState(state: QuotaState) {
  if (typeof window === 'undefined') return;
  try {
    if (state.quotaExceeded) {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } else {
      window.sessionStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // ignore storage quota errors
  }
}

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

export function getQuotaSnapshot(): QuotaState {
  ensureInitialized();
  return currentState;
}

export function getQuotaServerSnapshot(): QuotaState {
  return SERVER_SNAPSHOT;
}

export function subscribeQuota(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useQuotaState(): QuotaState {
  return useSyncExternalStore(subscribeQuota, getQuotaSnapshot, getQuotaServerSnapshot);
}

export function isQuotaExceededNow(): boolean {
  return getQuotaSnapshot().quotaExceeded;
}

export function markQuotaExceeded(message?: string): void {
  ensureInitialized();
  const nextMessage = message && message.trim() ? message.trim() : DEFAULT_MESSAGE;
  if (currentState.quotaExceeded && currentState.message === nextMessage) {
    return;
  }
  currentState = {
    quotaExceeded: true,
    detectedAt: Date.now(),
    message: nextMessage,
  };
  persistState(currentState);
  emitChange();
}

export function clearQuotaExceeded(): void {
  ensureInitialized();
  if (!currentState.quotaExceeded) return;
  currentState = SERVER_SNAPSHOT;
  persistState(currentState);
  emitChange();
}

export function isQuotaPayload(data: unknown): data is { error?: string; code?: string; quotaExceeded?: boolean } {
  if (!data || typeof data !== 'object') return false;
  const record = data as { code?: unknown; quotaExceeded?: unknown };
  return record.quotaExceeded === true || record.code === 'FIRESTORE_QUOTA_EXCEEDED';
}

export function inspectQuotaResponse(response: Response | null, data?: unknown): boolean {
  if (!response) return false;
  if (isQuotaPayload(data)) {
    const errMsg = typeof data.error === 'string' && data.error ? data.error : undefined;
    markQuotaExceeded(errMsg);
    return true;
  }
  return false;
}
