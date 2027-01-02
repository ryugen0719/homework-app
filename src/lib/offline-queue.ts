import type { StudySpot } from './study-desk';

export type PendingSessionSavePayload = {
  action: 'session-save';
  date: string;
  id: string;
  content: string;
  subject?: string;
  minutes?: number;
  shareToBoard?: boolean;
  source?: 'manual' | 'live';
  startedAt?: string;
  endedAt?: string;
  clearLiveTimer?: boolean;
  studentId?: string;
};

export type PendingSessionDeletePayload = {
  action: 'session-delete';
  date: string;
  sessionId: string;
  studentId?: string;
};

export type PendingReviewPayload = {
  action: 'review';
  date: string;
  comment: string;
  studentId?: string;
};

export type PendingOpPayload =
  | PendingSessionSavePayload
  | PendingSessionDeletePayload
  | PendingReviewPayload;

export interface PendingOp {
  opId: string;
  createdAt: string;
  createdOffline?: boolean;
  payload: PendingOpPayload;
}

export interface OfflineSessionLike {
  id: string;
  content: string;
  subject?: string;
  minutes?: number;
  shareToBoard?: boolean;
  evidencePath?: string;
  source?: 'manual' | 'live';
  createdAt?: string;
  updatedAt?: string;
}

export interface OfflineDayEntryLike {
  date: string;
  sessions: OfflineSessionLike[];
  review?: { comment?: string; reviewedAt?: string };
}

export interface OfflineLiveTimerSnapshot {
  status: 'running' | 'paused';
  elapsedSec: number;
  accumulatedSec: number;
  startedAt: string;
  resumedAt: string | null;
  lastHeartbeatAt: string;
  isStale: boolean;
  isCapped: boolean;
  autoPausedReason?: 'stale' | 'capped' | null;
  offlineSince?: string | null;
  studyNote?: string;
  studySpot?: StudySpot;
  sourceApp?: 'homework' | 'studyquest';
  phase?: 'work' | 'overtime' | 'rest';
  preset?: string;
  targetEndAt?: string | null;
}

export function hashTokenForStorage(token: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < token.length; i++) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function makeStorageScope(token: string, role: string, studentId: string): string {
  const tokenHash = hashTokenForStorage(token);
  const roleKey = role === '先生' || role === 'teacher' ? 'teacher' : 'student';
  const studentKey = roleKey === 'teacher' ? studentId || 'default-student' : 'self';
  return `${tokenHash}_${roleKey}_${studentKey}`;
}

function generateOpId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `op_${Date.now()}_${Math.random().toString(16).slice(2, 10)}`;
}

export function compactEnqueueOp(
  existing: PendingOp[],
  nextPayload: PendingOpPayload,
  options?: { createdOffline?: boolean; opId?: string; nowIso?: string }
): PendingOp[] {
  const nowIso = options?.nowIso || new Date().toISOString();
  const opId = options?.opId || generateOpId();

  if (nextPayload.action === 'session-save') {
    let matchedExisting: PendingOp | undefined;
    const filtered = existing.filter((op) => {
      if (op.payload.action === 'session-save' && op.payload.id === nextPayload.id) {
        matchedExisting = op;
        return true;
      }
      if (op.payload.action === 'session-delete' && op.payload.sessionId === nextPayload.id) {
        return false;
      }
      return true;
    });

    if (matchedExisting) {
      return filtered.map((op) =>
        op === matchedExisting
          ? {
              opId: op.opId,
              createdAt: op.createdAt,
              createdOffline: Boolean(op.createdOffline || options?.createdOffline),
              payload: nextPayload,
            }
          : op
      );
    }

    return [
      ...filtered,
      {
        opId,
        createdAt: nowIso,
        createdOffline: Boolean(options?.createdOffline),
        payload: nextPayload,
      },
    ];
  }

  if (nextPayload.action === 'session-delete') {
    let foundSave: PendingOp | undefined;
    const withoutSave = existing.filter((op) => {
      if (op.payload.action === 'session-save' && op.payload.id === nextPayload.sessionId) {
        foundSave = op;
        return false;
      }
      return true;
    });

    if (foundSave?.createdOffline) {
      return withoutSave;
    }

    const alreadyQueued = withoutSave.some(
      (op) => op.payload.action === 'session-delete' && op.payload.sessionId === nextPayload.sessionId
    );
    if (alreadyQueued) return withoutSave;

    return [
      ...withoutSave,
      {
        opId,
        createdAt: nowIso,
        payload: nextPayload,
      },
    ];
  }

  // review
  const filtered = existing.filter(
    (op) => !(op.payload.action === 'review' && op.payload.date === nextPayload.date)
  );
  return [
    ...filtered,
    {
      opId,
      createdAt: nowIso,
      payload: nextPayload,
    },
  ];
}

export function applyPendingOpsToEntries<T extends OfflineDayEntryLike>(
  baseEntries: Record<string, T>,
  ops: PendingOp[]
): {
  entries: Record<string, T>;
  pendingSessionIds: Set<string>;
  pendingReviewDates: Set<string>;
} {
  const result: Record<string, T> = {};
  for (const [date, entry] of Object.entries(baseEntries)) {
    result[date] = {
      ...entry,
      sessions: [...(entry.sessions || [])],
      ...(entry.review ? { review: { ...entry.review } } : {}),
    };
  }

  const pendingSessionIds = new Set<string>();
  const pendingReviewDates = new Set<string>();

  const ensureDay = (date: string): T => {
    if (!result[date]) {
      result[date] = { date, sessions: [] } as OfflineDayEntryLike as T;
    }
    return result[date];
  };

  for (const op of ops) {
    const p = op.payload;
    if (p.action === 'session-save') {
      const day = ensureDay(p.date);
      const existing = day.sessions.find((s) => s.id === p.id);
      const resolvedSubject =
        p.subject !== undefined
          ? p.subject.trim()
            ? { subject: p.subject.trim().slice(0, 24) }
            : {}
          : existing?.subject
            ? { subject: existing.subject }
            : {};
      const nextSession: OfflineSessionLike = {
        id: p.id,
        content: p.content,
        ...resolvedSubject,
        ...(p.minutes !== undefined ? { minutes: p.minutes } : {}),
        ...(existing?.evidencePath ? { evidencePath: existing.evidencePath } : {}),
        ...(p.source ? { source: p.source } : existing?.source ? { source: existing.source } : {}),
        createdAt: existing?.createdAt || op.createdAt,
        updatedAt: op.createdAt,
      };
      day.sessions = existing
        ? day.sessions.map((s) => (s.id === p.id ? nextSession : s))
        : [...day.sessions, nextSession];
      pendingSessionIds.add(p.id);
    } else if (p.action === 'session-delete') {
      const day = ensureDay(p.date);
      day.sessions = day.sessions.filter((s) => s.id !== p.sessionId);
      pendingSessionIds.delete(p.sessionId);
    } else if (p.action === 'review') {
      const day = ensureDay(p.date);
      day.review = {
        comment: p.comment,
        reviewedAt: op.createdAt,
      };
      pendingReviewDates.add(p.date);
    }
  }

  return { entries: result, pendingSessionIds, pendingReviewDates };
}

const ENTRIES_CACHE_PREFIX = 'homework_entries_cache_v1:';
const PENDING_OPS_PREFIX = 'homework_pending_ops_v1:';
const STUDENTS_CACHE_PREFIX = 'homework_students_cache_v1:';
const LOCAL_TIMER_PREFIX = 'homework_local_timer_v1:';
const LOCAL_TIMER_PENDING_PREFIX = 'homework_local_timer_pending_v1:';

export function loadEntriesCache<T extends OfflineDayEntryLike>(scope: string): Record<string, T> {
  if (typeof window === 'undefined' || !scope) return {};
  try {
    const raw = window.localStorage.getItem(`${ENTRIES_CACHE_PREFIX}${scope}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, T>;
  } catch {
    return {};
  }
}

export function saveEntriesCache<T extends OfflineDayEntryLike>(
  scope: string,
  entries: Record<string, T>
): void {
  if (typeof window === 'undefined' || !scope) return;
  try {
    window.localStorage.setItem(`${ENTRIES_CACHE_PREFIX}${scope}`, JSON.stringify(entries));
  } catch {
    // ignore storage quota errors
  }
}

export function loadPendingOps(scope: string): PendingOp[] {
  if (typeof window === 'undefined' || !scope) return [];
  try {
    const raw = window.localStorage.getItem(`${PENDING_OPS_PREFIX}${scope}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as PendingOp[]) : [];
  } catch {
    return [];
  }
}

export function savePendingOps(scope: string, ops: PendingOp[]): void {
  if (typeof window === 'undefined' || !scope) return;
  try {
    if (ops.length === 0) {
      window.localStorage.removeItem(`${PENDING_OPS_PREFIX}${scope}`);
    } else {
      window.localStorage.setItem(`${PENDING_OPS_PREFIX}${scope}`, JSON.stringify(ops));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function loadStudentsCache<T>(token: string): T[] {
  if (typeof window === 'undefined' || !token) return [];
  try {
    const raw = window.localStorage.getItem(`${STUDENTS_CACHE_PREFIX}${hashTokenForStorage(token)}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export function saveStudentsCache<T>(token: string, students: T[]): void {
  if (typeof window === 'undefined' || !token) return;
  try {
    window.localStorage.setItem(
      `${STUDENTS_CACHE_PREFIX}${hashTokenForStorage(token)}`,
      JSON.stringify(students)
    );
  } catch {
    // ignore storage quota errors
  }
}

export function loadLocalTimer(token: string): OfflineLiveTimerSnapshot | null {
  if (typeof window === 'undefined' || !token) return null;
  try {
    const raw = window.localStorage.getItem(`${LOCAL_TIMER_PREFIX}${hashTokenForStorage(token)}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OfflineLiveTimerSnapshot | null;
    if (!parsed || typeof parsed !== 'object' || !parsed.startedAt) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveLocalTimer(token: string, timer: OfflineLiveTimerSnapshot | null): void {
  if (typeof window === 'undefined' || !token) return;
  try {
    const key = `${LOCAL_TIMER_PREFIX}${hashTokenForStorage(token)}`;
    if (!timer) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(timer));
    }
  } catch {
    // ignore storage quota errors
  }
}

export type LocalTimerPendingAction = 'sync' | 'cancel';

export function getLocalTimerStorageKeys(token: string): {
  timerKey: string;
  pendingKey: string;
} {
  const hash = hashTokenForStorage(token);
  return {
    timerKey: `${LOCAL_TIMER_PREFIX}${hash}`,
    pendingKey: `${LOCAL_TIMER_PENDING_PREFIX}${hash}`,
  };
}

export function loadLocalTimerPending(token: string): LocalTimerPendingAction | null {
  if (typeof window === 'undefined' || !token) return null;
  try {
    const raw = window.localStorage.getItem(
      `${LOCAL_TIMER_PENDING_PREFIX}${hashTokenForStorage(token)}`
    );
    return raw === 'sync' || raw === 'cancel' ? raw : null;
  } catch {
    return null;
  }
}

export function saveLocalTimerPending(
  token: string,
  action: LocalTimerPendingAction | null
): void {
  if (typeof window === 'undefined' || !token) return;
  try {
    const key = `${LOCAL_TIMER_PENDING_PREFIX}${hashTokenForStorage(token)}`;
    if (action) {
      window.localStorage.setItem(key, action);
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // ignore storage quota errors
  }
}
