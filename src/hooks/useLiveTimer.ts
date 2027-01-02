'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  clearQuotaExceeded,
  inspectQuotaResponse,
  isQuotaExceededNow,
  useQuotaState,
} from '../lib/quota-state';
import {
  getLocalTimerStorageKeys,
  loadLocalTimer,
  loadLocalTimerPending,
  saveLocalTimer,
  saveLocalTimerPending,
  type LocalTimerPendingAction,
} from '../lib/offline-queue';
import { isRestSpot, type StudySpot } from '../lib/study-desk';

export const LIVE_LAP_SECONDS = 30 * 60; // 30分 = 1周
export const LIVE_MAX_SESSION_SEC = 4 * 60 * 60; // 4時間上限
export const LIVE_HEARTBEAT_TIMEOUT_SEC = 2 * 60 * 60; // 2時間ハートビート途絶で自動一時停止
export const LIVE_HEARTBEAT_GRACE_SEC = 60; // 自動一時停止時の猶予（サーバーと一致）

export interface LiveTimerState {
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

export interface LiveMember {
  studentId: string;
  displayName: string;
  color: string;
  icon: string;
  avatarUrl: string;
  isMe: boolean;
  status: 'running' | 'paused';
  elapsedSec: number;
  accumulatedSec: number;
  startedAt: string;
  resumedAt: string | null;
  isStale: boolean;
  isCapped: boolean;
  studyNote?: string;
  studySpot?: StudySpot;
  sourceApp?: 'homework' | 'studyquest';
  phase?: 'work' | 'overtime' | 'rest';
  preset?: string;
  targetEndAt?: string | null;
}

export interface LiveMemberComputed extends LiveMember {
  liveElapsedSec: number;
  liveFlooredMinutes: number;
}

export interface PrepareFinishResult {
  totalSec: number;
  flooredMinutes: number;
  startedAt: string;
  endedAt: string;
  studyNote?: string;
  alreadyCleared?: boolean;
}

const JST_DAY_FMT = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' });
const JST_HM_FMT = new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'Asia/Tokyo',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export function formatJstClockTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const todayStr = JST_DAY_FMT.format(new Date());
  const targetStr = JST_DAY_FMT.format(d);
  const hm = JST_HM_FMT.format(d);
  if (targetStr !== todayStr) {
    const md = `${Number(targetStr.slice(5, 7))}/${Number(targetStr.slice(8, 10))}`;
    return `${md} ${hm}`;
  }
  return hm;
}

export function formatTimerClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function getLapProgress(totalSec: number) {
  const safe = Math.max(0, Math.floor(totalSec));
  const completedLaps = Math.floor(safe / LIVE_LAP_SECONDS);
  const lapNumber = completedLaps + 1;
  const lapElapsedSec = safe % LIVE_LAP_SECONDS;
  const lapProgressPct = Math.min(100, (lapElapsedSec / LIVE_LAP_SECONDS) * 100);
  const remainingSecInLap = LIVE_LAP_SECONDS - lapElapsedSec;
  const secInMinute = safe % 60;
  const minuteProgressPct = (secInMinute / 60) * 100;
  return {
    completedLaps,
    lapNumber,
    lapElapsedSec,
    lapProgressPct,
    remainingSecInLap,
    secInMinute,
    minuteProgressPct,
  };
}

export function computeInterpolatedSec(
  item: {
    status: 'running' | 'paused';
    elapsedSec: number;
    accumulatedSec: number;
    resumedAt: string | null;
    lastHeartbeatAt?: string;
  },
  serverNowMs: number
): number {
  if (item.status !== 'running' || !item.resumedAt || serverNowMs <= 0) {
    return Math.min(LIVE_MAX_SESSION_SEC, Math.max(0, Math.floor(item.elapsedSec)));
  }
  const resumedMs = Date.parse(item.resumedAt);
  if (Number.isNaN(resumedMs)) {
    return Math.min(LIVE_MAX_SESSION_SEC, Math.max(0, Math.floor(item.elapsedSec)));
  }
  let effectiveEndMs = serverNowMs;
  if (item.lastHeartbeatAt) {
    const hbMs = Date.parse(item.lastHeartbeatAt);
    if (!Number.isNaN(hbMs) && serverNowMs - hbMs > LIVE_HEARTBEAT_TIMEOUT_SEC * 1000) {
      effectiveEndMs = Math.min(serverNowMs, hbMs + LIVE_HEARTBEAT_GRACE_SEC * 1000);
    }
  }
  const deltaSec = Math.max(0, Math.floor((effectiveEndMs - resumedMs) / 1000));
  return Math.min(LIVE_MAX_SESSION_SEC, Math.max(0, Math.floor(item.accumulatedSec) + deltaSec));
}

function applyClientStaleIfNeeded(
  timer: LiveTimerState | null,
  nowServerMs: number
): { timer: LiveTimerState | null; changed: boolean } {
  if (!timer || timer.status !== 'running' || nowServerMs <= 0) {
    return { timer, changed: false };
  }
  const offlineSinceIso = timer.lastHeartbeatAt || timer.resumedAt || timer.startedAt;
  const hbMs = Date.parse(offlineSinceIso);
  if (Number.isNaN(hbMs) || nowServerMs - hbMs <= LIVE_HEARTBEAT_TIMEOUT_SEC * 1000) {
    return { timer, changed: false };
  }
  const frozenSec = computeInterpolatedSec(timer, nowServerMs);
  return {
    timer: {
      ...timer,
      status: 'paused',
      elapsedSec: frozenSec,
      accumulatedSec: frozenSec,
      resumedAt: null,
      isStale: true,
      isCapped: frozenSec >= LIVE_MAX_SESSION_SEC,
      autoPausedReason: 'stale',
      offlineSince: offlineSinceIso,
    },
    changed: true,
  };
}

function buildSyncStateBody(
  local: LiveTimerState,
  nowServerMs: number,
  overrideStatus?: 'running' | 'paused'
): Record<string, unknown> {
  const totalSec = computeInterpolatedSec(local, nowServerMs);
  const rest = isRestSpot(local.studySpot);
  const status: 'running' | 'paused' =
    overrideStatus ??
    (local.status === 'running' && totalSec < LIVE_MAX_SESSION_SEC && !rest ? 'running' : 'paused');
  return {
    action: 'sync-state',
    status,
    accumulatedSec: totalSec,
    startedAt: local.startedAt,
    studyNote: local.studyNote || '',
    ...(local.studySpot ? { studySpot: local.studySpot } : {}),
    ...(local.sourceApp ? { sourceApp: local.sourceApp } : {}),
    ...(local.phase ? { phase: local.phase } : {}),
    ...(local.preset ? { preset: local.preset } : {}),
    ...(local.targetEndAt !== undefined ? { targetEndAt: local.targetEndAt } : {}),
  };
}

const ACTIVE_POLL_INTERVAL_MS = 30_000;
const IDLE_POLL_INTERVAL_MS = 90_000;
const HEARTBEAT_INTERVAL_MS = 180_000;
const VISIBILITY_HEARTBEAT_MIN_GAP_MS = 60_000;
const VISIBILITY_REFRESH_COOLDOWN_MS = 15_000;

export function useLiveTimer(
  token: string,
  enabled: boolean,
  options?: { tickIntervalMs?: number }
) {
  const tickIntervalMs = options?.tickIntervalMs ?? 15_000;
  const { quotaExceeded } = useQuotaState();
  const [stateOwnerToken, setStateOwnerToken] = useState<string>(token);
  const [myTimerState, setMyTimer] = useState<LiveTimerState | null>(null);
  const [rawMembersState, setRawMembers] = useState<LiveMember[]>([]);
  const [loadedState, setLoadedState] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tickNow, setTickNow] = useState<number>(0);
  const [serverOffsetMs, setServerOffsetMs] = useState<number>(0);
  // 古いレスポンスが新しい操作結果を上書きしないための単調増加シーケンス
  const seqRef = useRef<number>(0);
  const inFlightMutationsRef = useRef<number>(0);
  const busyCountRef = useRef<number>(0);
  const mutationQueueRef = useRef<Promise<void>>(Promise.resolve());
  const syncingPendingRef = useRef<boolean>(false);
  const activeTokenRef = useRef<string>(token);
  const lastRefreshAtRef = useRef<number>(0);
  const lastHeartbeatSentAtRef = useRef<number>(0);
  const lastVisibleTickMsRef = useRef<number>(0);
  const myTimerRef = useRef<LiveTimerState | null>(null);
  const rawMembersRef = useRef<LiveMember[]>([]);
  const pendingSyncRef = useRef<LocalTimerPendingAction | null>(null);
  const serverOffsetMsRef = useRef<number>(0);

  const isActive = enabled && Boolean(token);
  const tokenMatched = isActive && stateOwnerToken === token;
  const myTimer = tokenMatched ? myTimerState : null;
  const loaded = tokenMatched && loadedState;
  const rawMembers = useMemo(
    () => (tokenMatched ? rawMembersState : []),
    [tokenMatched, rawMembersState]
  );

  const commitMyTimer = useCallback(
    (next: LiveTimerState | null, ownerToken: string = token) => {
      if (activeTokenRef.current !== ownerToken) return;
      myTimerRef.current = next;
      setStateOwnerToken(ownerToken);
      setMyTimer(next);
    },
    [token]
  );

  const commitRawMembers = useCallback(
    (
      updater: LiveMember[] | ((prev: LiveMember[]) => LiveMember[]),
      ownerToken: string = token
    ) => {
      if (activeTokenRef.current !== ownerToken) return;
      const next =
        typeof updater === 'function' ? updater(rawMembersRef.current) : updater;
      rawMembersRef.current = next;
      setStateOwnerToken(ownerToken);
      setRawMembers(next);
    },
    [token]
  );

  const patchMeInMembers = useCallback(
    (nextTimer: LiveTimerState | null, ownerToken: string = token) => {
      commitRawMembers((prev) => {
        if (!nextTimer) return prev.filter((m) => !m.isMe);
        const idx = prev.findIndex((m) => m.isMe);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = {
            ...updated[idx],
            status: nextTimer.status,
            elapsedSec: nextTimer.elapsedSec,
            accumulatedSec: nextTimer.accumulatedSec,
            startedAt: nextTimer.startedAt,
            resumedAt: nextTimer.resumedAt,
            isStale: nextTimer.isStale,
            isCapped: nextTimer.isCapped,
            studyNote: nextTimer.studyNote || '',
            studySpot: nextTimer.studySpot,
          };
          return updated;
        }
        return prev;
      }, ownerToken);
    },
    [commitRawMembers, token]
  );

  const syncServerTime = useCallback((serverNow?: string) => {
    if (!serverNow) return;
    const parsed = Date.parse(serverNow);
    if (!Number.isNaN(parsed)) {
      const offset = parsed - Date.now();
      serverOffsetMsRef.current = offset;
      setServerOffsetMs(offset);
    }
  }, []);

  const updatePendingSync = useCallback(
    (next: LocalTimerPendingAction | null, ownerToken: string = token) => {
      if (activeTokenRef.current !== ownerToken) return;
      pendingSyncRef.current = next;
      if (ownerToken) saveLocalTimerPending(ownerToken, next);
    },
    [token]
  );

  // アカウント切替時は全 ref を即座にリセットし、旧アカウントのタイマー混入を防ぐ
  useEffect(() => {
    const changed = activeTokenRef.current !== token;
    activeTokenRef.current = token;
    if (changed) {
      seqRef.current += 1;
      inFlightMutationsRef.current = 0;
      busyCountRef.current = 0;
      mutationQueueRef.current = Promise.resolve();
      syncingPendingRef.current = false;
      myTimerRef.current = null;
      rawMembersRef.current = [];
      lastRefreshAtRef.current = 0;
      lastHeartbeatSentAtRef.current = 0;
      lastVisibleTickMsRef.current = 0;
      serverOffsetMsRef.current = 0;
    }
    pendingSyncRef.current = token ? loadLocalTimerPending(token) : null;
  }, [token]);

  const sendHeartbeat = useCallback(async () => {
    if (!enabled || !token) return;
    if (isQuotaExceededNow() || inFlightMutationsRef.current > 0 || pendingSyncRef.current) return;
    if (myTimerRef.current?.status !== 'running') return;
    const reqToken = token;
    const reqSeq = seqRef.current;
    lastHeartbeatSentAtRef.current = Date.now();
    try {
      const res = await fetch('/api/live', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'heartbeat' }),
        keepalive: true,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        inspectQuotaResponse(res, data);
        return;
      }
      if (
        activeTokenRef.current !== reqToken ||
        reqSeq !== seqRef.current ||
        inFlightMutationsRef.current > 0 ||
        pendingSyncRef.current
      ) {
        return;
      }
      if (data && typeof data === 'object') {
        syncServerTime(data.serverNow);
        if ('myTimer' in data) {
          const nextTimer = (data.myTimer as LiveTimerState | null) ?? null;
          commitMyTimer(nextTimer, reqToken);
          patchMeInMembers(nextTimer, reqToken);
          saveLocalTimer(reqToken, nextTimer);
        }
      }
    } catch {
      // ignore transient network errors
    }
  }, [enabled, token, syncServerTime, commitMyTimer, patchMeInMembers]);

  const refresh = useCallback(async (options?: { force?: boolean }) => {
    if (!enabled || !token) return;
    if (!options?.force && inFlightMutationsRef.current > 0) return;
    const reqToken = token;
    const reqSeq = ++seqRef.current;
    try {
      const pending = pendingSyncRef.current;
      if (pending === 'cancel' || pending === 'sync') {
        if (syncingPendingRef.current) return;
        syncingPendingRef.current = true;
        inFlightMutationsRef.current += 1;
        try {
          if (pending === 'cancel') {
            const cancelRes = await fetch('/api/live', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'cancel' }),
              keepalive: true,
            });
            const cancelData = (await cancelRes.json().catch(() => null)) as {
              serverNow?: string;
              myTimer?: LiveTimerState | null;
              error?: string;
              code?: string;
              quotaExceeded?: boolean;
            } | null;
            if (!cancelRes.ok) {
              inspectQuotaResponse(cancelRes, cancelData);
              return;
            }
            if (
              activeTokenRef.current !== reqToken ||
              reqSeq !== seqRef.current ||
              inFlightMutationsRef.current > 1
            ) {
              return;
            }
            updatePendingSync(null, reqToken);
            commitMyTimer(null, reqToken);
            patchMeInMembers(null, reqToken);
            saveLocalTimer(reqToken, null);
            setLoadedState(true);
            setTickNow(Date.now());
          } else {
            const rawLocal = myTimerRef.current ?? loadLocalTimer(reqToken);
            if (rawLocal) {
              const nowServerMs = Date.now() + serverOffsetMsRef.current;
              const { timer: local } = applyClientStaleIfNeeded(rawLocal, nowServerMs);
              if (local) {
                const syncRes = await fetch('/api/live', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(buildSyncStateBody(local, nowServerMs)),
                  keepalive: true,
                });
                const syncData = (await syncRes.json().catch(() => null)) as {
                  serverNow?: string;
                  myTimer?: LiveTimerState | null;
                  error?: string;
                  code?: string;
                  quotaExceeded?: boolean;
                } | null;
                if (!syncRes.ok) {
                  inspectQuotaResponse(syncRes, syncData);
                  return;
                }
                if (
                  activeTokenRef.current !== reqToken ||
                  reqSeq !== seqRef.current ||
                  inFlightMutationsRef.current > 1
                ) {
                  return;
                }
                syncServerTime(syncData?.serverNow);
                lastHeartbeatSentAtRef.current = Date.now();
                const synced = (syncData?.myTimer as LiveTimerState | null | undefined) ?? local;
                commitMyTimer(synced, reqToken);
                patchMeInMembers(synced, reqToken);
                setLoadedState(true);
                saveLocalTimer(reqToken, synced);
              }
            }
            if (
              activeTokenRef.current !== reqToken ||
              reqSeq !== seqRef.current ||
              inFlightMutationsRef.current > 1
            ) {
              return;
            }
            updatePendingSync(null, reqToken);
          }
        } finally {
          syncingPendingRef.current = false;
          inFlightMutationsRef.current = Math.max(0, inFlightMutationsRef.current - 1);
        }
      }
      if (
        activeTokenRef.current !== reqToken ||
        reqSeq !== seqRef.current ||
        inFlightMutationsRef.current > 0
      ) {
        return;
      }
      const res = await fetch('/api/live', {
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => null)) as {
        serverNow?: string;
        myTimer?: LiveTimerState | null;
        liveMembers?: LiveMember[];
        error?: string;
        code?: string;
        quotaExceeded?: boolean;
      } | null;
      if (!res.ok) {
        inspectQuotaResponse(res, data);
        return;
      }
      if (
        !data ||
        activeTokenRef.current !== reqToken ||
        reqSeq !== seqRef.current ||
        inFlightMutationsRef.current > 0
      ) {
        return;
      }
      clearQuotaExceeded();
      syncServerTime(data.serverNow);
      const nextTimer = data.myTimer ?? null;
      commitMyTimer(nextTimer, reqToken);
      setLoadedState(true);
      saveLocalTimer(reqToken, nextTimer);
      commitRawMembers(Array.isArray(data.liveMembers) ? data.liveMembers : [], reqToken);
      const now = Date.now();
      lastRefreshAtRef.current = now;
      setTickNow(now);
    } catch {
      // ignore transient network errors
    }
  }, [enabled, token, syncServerTime, updatePendingSync, commitMyTimer, commitRawMembers, patchMeInMembers]);

  const hasActivePresence = Boolean(myTimer) || rawMembers.length > 0;
  const pollIntervalMs = hasActivePresence ? ACTIVE_POLL_INTERVAL_MS : IDLE_POLL_INTERVAL_MS;

  // 初回取得 + visibility / online / 他タブ storage 同期
  useEffect(() => {
    if (!isActive) return;
    const currentToken = token;

    // オフライン・クォータ超過時でも前回のタイマーを復元して表示を消さない（2時間超のスリープは自動一時停止に整合）
    const hydrateId = window.setTimeout(() => {
      if (activeTokenRef.current !== currentToken) return;
      const rawLocal = loadLocalTimer(currentToken);
      const { timer: local, changed } = applyClientStaleIfNeeded(
        rawLocal,
        Date.now() + serverOffsetMsRef.current
      );
      if (local && changed) {
        saveLocalTimer(currentToken, local);
      }
      setStateOwnerToken(currentToken);
      setBusy(busyCountRef.current > 0);
      if (local) {
        if (!myTimerRef.current) {
          myTimerRef.current = local;
          setMyTimer(local);
        }
        setTickNow(Date.now());
      } else if (!myTimerRef.current) {
        setMyTimer(null);
        rawMembersRef.current = [];
        setRawMembers([]);
      }
      if (quotaExceeded) setLoadedState(true);
    }, 0);

    const { timerKey, pendingKey } = getLocalTimerStorageKeys(currentToken);
    const onStorage = (event: StorageEvent) => {
      if (activeTokenRef.current !== currentToken) return;
      if (event.key !== timerKey && event.key !== pendingKey) return;
      if (inFlightMutationsRef.current > 0) return;
      pendingSyncRef.current = loadLocalTimerPending(currentToken);
      const rawLocal = loadLocalTimer(currentToken);
      const { timer: local } = applyClientStaleIfNeeded(
        rawLocal,
        Date.now() + serverOffsetMsRef.current
      );
      commitMyTimer(local, currentToken);
      patchMeInMembers(local, currentToken);
      setTickNow(Date.now());
    };
    window.addEventListener('storage', onStorage);

    if (quotaExceeded) {
      return () => {
        window.clearTimeout(hydrateId);
        window.removeEventListener('storage', onStorage);
      };
    }

    let active = true;
    const initialId = window.setTimeout(() => {
      if (!active || isQuotaExceededNow()) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      void refresh();
    }, 0);

    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      const nowMs = Date.now();
      const { timer: checked, changed } = applyClientStaleIfNeeded(
        myTimerRef.current,
        nowMs + serverOffsetMsRef.current
      );
      if (changed && checked) {
        commitMyTimer(checked, currentToken);
        patchMeInMembers(checked, currentToken);
        saveLocalTimer(currentToken, checked);
      }
      setTickNow(nowMs);
      if (isQuotaExceededNow()) return;
      const hasPending = pendingSyncRef.current !== null;
      if (hasPending || nowMs - lastRefreshAtRef.current >= VISIBILITY_REFRESH_COOLDOWN_MS) {
        void refresh();
      }
      if (
        !hasPending &&
        myTimerRef.current?.status === 'running' &&
        nowMs - lastHeartbeatSentAtRef.current >= VISIBILITY_HEARTBEAT_MIN_GAP_MS
      ) {
        void sendHeartbeat();
      }
    };
    const onOnline = () => {
      if (isQuotaExceededNow()) return;
      if (pendingSyncRef.current !== null || Date.now() - lastRefreshAtRef.current >= VISIBILITY_REFRESH_COOLDOWN_MS) {
        void refresh();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);

    return () => {
      active = false;
      window.clearTimeout(hydrateId);
      window.clearTimeout(initialId);
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    };
  }, [isActive, quotaExceeded, refresh, sendHeartbeat, token, commitMyTimer, patchMeInMembers]);

  // 状態に応じた低頻度ポーリング（上限到達時・ミューテーション中はスキップ）
  useEffect(() => {
    if (!isActive || quotaExceeded) return;
    const pollId = window.setInterval(() => {
      if (isQuotaExceededNow() || inFlightMutationsRef.current > 0) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      void refresh();
    }, pollIntervalMs);
    return () => window.clearInterval(pollId);
  }, [isActive, quotaExceeded, pollIntervalMs, refresh]);

  // 誰か1人でも勉強中なら tickIntervalMs（デフォルト15秒）ごとにローカル補間を更新
  const hasAnyRunning = useMemo(() => {
    if (myTimer?.status === 'running') return true;
    return rawMembers.some((m) => m.status === 'running');
  }, [myTimer, rawMembers]);

  useEffect(() => {
    if (!enabled || !hasAnyRunning) return;
    lastVisibleTickMsRef.current = Date.now();
    const tick = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const nowMs = Date.now();
      const prevTickMs = lastVisibleTickMsRef.current;
      lastVisibleTickMsRef.current = nowMs;
      const cur = myTimerRef.current;
      // オフライン・クォータ超過中に画面表示したまま連続学習している場合、ローカルのハートビート時刻を維持する
      if (
        cur?.status === 'running' &&
        (isQuotaExceededNow() || pendingSyncRef.current === 'sync') &&
        prevTickMs > 0 &&
        nowMs - prevTickMs < LIVE_HEARTBEAT_TIMEOUT_SEC * 1000
      ) {
        const nowServerMs = nowMs + serverOffsetMsRef.current;
        const hbMs = Date.parse(cur.lastHeartbeatAt || cur.resumedAt || cur.startedAt);
        if (!Number.isNaN(hbMs) && nowServerMs - hbMs >= HEARTBEAT_INTERVAL_MS) {
          const refreshed: LiveTimerState = {
            ...cur,
            lastHeartbeatAt: new Date(nowServerMs).toISOString(),
          };
          commitMyTimer(refreshed, token);
          saveLocalTimer(token, refreshed);
        }
      }
      setTickNow(nowMs);
    };
    const id = window.setInterval(tick, tickIntervalMs);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        setTickNow(Date.now());
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enabled, hasAnyRunning, tickIntervalMs, token, commitMyTimer]);

  // 自分が勉強中なら180秒ごとにハートビートを送信（上限到達時・ミューテーション中は停止）
  useEffect(() => {
    if (!enabled || !token || myTimer?.status !== 'running' || quotaExceeded) return;
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      void sendHeartbeat();
    }, HEARTBEAT_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [enabled, token, myTimer?.status, quotaExceeded, sendHeartbeat]);

  const estimatedServerNowMs = tickNow > 0 ? tickNow + serverOffsetMs : 0;

  const applyLocalTransition = useCallback(
    (
      action: 'start' | 'pause' | 'resume' | 'cancel',
      studyNote?: string,
      studySpot?: StudySpot
    ): LiveTimerState | null => {
      if (!token) return null;
      const nowServerMs = Date.now() + serverOffsetMsRef.current;
      const nowIso = new Date(nowServerMs).toISOString();
      const { timer: current } = applyClientStaleIfNeeded(myTimerRef.current, nowServerMs);
      let next: LiveTimerState | null = null;

      if (action === 'start') {
        const cleanedNote = (studyNote || '').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
        const nextSpot: StudySpot = studySpot || 'communal';
        const rest = isRestSpot(nextSpot);
        next = {
          status: rest ? 'paused' : 'running',
          elapsedSec: 0,
          accumulatedSec: 0,
          startedAt: nowIso,
          resumedAt: rest ? null : nowIso,
          lastHeartbeatAt: nowIso,
          isStale: false,
          isCapped: false,
          studyNote: Array.from(cleanedNote).slice(0, 24).join(''),
          studySpot: nextSpot,
        };
      } else if (action === 'pause' && current) {
        const currentSec = computeInterpolatedSec(current, nowServerMs);
        next = {
          ...current,
          status: 'paused',
          elapsedSec: currentSec,
          accumulatedSec: currentSec,
          resumedAt: null,
          lastHeartbeatAt: nowIso,
          isStale: false,
          isCapped: currentSec >= LIVE_MAX_SESSION_SEC,
          autoPausedReason: null,
          offlineSince: null,
          studyNote: current.studyNote || '',
          studySpot: current.studySpot,
        };
      } else if (action === 'resume' && current) {
        const currentSec = computeInterpolatedSec(current, nowServerMs);
        const isCapped = currentSec >= LIVE_MAX_SESSION_SEC;
        // 休憩スポットからの再開時は勉強スポットへ戻す（サーバー resume と一致）
        const nextSpot =
          !isCapped && current.studySpot && isRestSpot(current.studySpot)
            ? 'communal'
            : current.studySpot;
        const nextPhase = !isCapped && current.phase === 'rest' ? 'work' : current.phase;
        const continueRunning =
          !isCapped &&
          current.status === 'running' &&
          !(current.studySpot && isRestSpot(current.studySpot));
        next = {
          ...current,
          status: isCapped ? 'paused' : 'running',
          elapsedSec: currentSec,
          accumulatedSec: continueRunning ? current.accumulatedSec : currentSec,
          resumedAt: isCapped ? null : continueRunning ? current.resumedAt : nowIso,
          lastHeartbeatAt: nowIso,
          isStale: false,
          isCapped,
          autoPausedReason: isCapped ? 'capped' : null,
          offlineSince: null,
          studyNote: current.studyNote || '',
          studySpot: nextSpot,
          ...(nextPhase ? { phase: nextPhase } : {}),
        };
      } else if (action === 'cancel') {
        next = null;
      }

      commitMyTimer(next, token);
      setLoadedState(true);
      saveLocalTimer(token, next);
      patchMeInMembers(next, token);
      setTickNow(Date.now());
      return next;
    },
    [token, commitMyTimer, patchMeInMembers]
  );

  const clearLocalTimer = useCallback(() => {
    if (!token) return;
    seqRef.current += 1;
    updatePendingSync(null, token);
    commitMyTimer(null, token);
    patchMeInMembers(null, token);
    saveLocalTimer(token, null);
    setTickNow(Date.now());
  }, [token, updatePendingSync, commitMyTimer, patchMeInMembers]);

  const enqueueMutation = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const run = mutationQueueRef.current.then(task, task);
    mutationQueueRef.current = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }, []);

  const postAction = useCallback(
    async (
      action: string,
      extra?: Record<string, unknown>,
      options?: {
        silent?: boolean;
        skipRefresh?: boolean;
        optimisticSnapshot?: LiveTimerState | null;
      }
    ): Promise<{ ok: boolean; fallbackEligible: boolean; stale?: boolean; data?: Record<string, unknown> }> => {
      if (!enabled || !token) return { ok: false, fallbackEligible: false };
      const reqToken = token;
      const reqSeq = ++seqRef.current;
      inFlightMutationsRef.current += 1;
      if (!options?.silent) {
        busyCountRef.current += 1;
        setBusy(true);
      }

      try {
        return await enqueueMutation(async () => {
          if (activeTokenRef.current !== reqToken) {
            return { ok: false, fallbackEligible: false, stale: true };
          }
          const pending = pendingSyncRef.current;
          let requestBody: Record<string, unknown> = { action, ...extra };
          let usedSyncFallback = false;

          if (pending === 'cancel' && action === 'start') {
            requestBody = { action, ...extra, force: true };
          } else if (pending === 'sync' && action !== 'start' && action !== 'cancel') {
            const snap =
              options?.optimisticSnapshot ?? myTimerRef.current ?? loadLocalTimer(reqToken);
            if (snap) {
              const nowServerMs = Date.now() + serverOffsetMsRef.current;
              const { timer: checked } = applyClientStaleIfNeeded(snap, nowServerMs);
              if (checked) {
                requestBody = buildSyncStateBody(
                  checked,
                  nowServerMs,
                  action === 'prepare-finish' ? 'paused' : undefined
                );
                usedSyncFallback = true;
              }
            }
          }

          const res = await fetch('/api/live', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(requestBody),
            keepalive: true,
          });
          const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
          const isStale = reqSeq !== seqRef.current || activeTokenRef.current !== reqToken;
          if (!res.ok) {
            const isQuota = inspectQuotaResponse(res, data);
            return {
              ok: false,
              fallbackEligible: isQuota || res.status >= 500,
              stale: isStale,
            };
          }
          clearQuotaExceeded();
          lastHeartbeatSentAtRef.current = Date.now();
          let normalizedData = data ?? undefined;
          if (usedSyncFallback && action === 'prepare-finish' && data && typeof data === 'object') {
            const syncedTimer = (data.myTimer as LiveTimerState | null | undefined) ?? null;
            const totalSec = syncedTimer ? syncedTimer.elapsedSec : 0;
            normalizedData = {
              ...data,
              totalSec,
              flooredMinutes: Math.floor(totalSec / 60),
              startedAt: syncedTimer?.startedAt || new Date().toISOString(),
              endedAt: typeof data.serverNow === 'string' ? data.serverNow : new Date().toISOString(),
            };
          }
          if (data && !isStale) {
            updatePendingSync(null, reqToken);
            syncServerTime(typeof data.serverNow === 'string' ? data.serverNow : undefined);
            if ('myTimer' in data) {
              const nextTimer = (data.myTimer as LiveTimerState | null) ?? null;
              commitMyTimer(nextTimer, reqToken);
              setLoadedState(true);
              saveLocalTimer(reqToken, nextTimer);
              patchMeInMembers(nextTimer, reqToken);
            }
            setTickNow(Date.now());
            if (!options?.skipRefresh) {
              void refresh();
            }
          }
          return { ok: true, fallbackEligible: false, stale: isStale, data: normalizedData };
        });
      } catch {
        return {
          ok: false,
          fallbackEligible: true,
          stale: reqSeq !== seqRef.current || activeTokenRef.current !== reqToken,
        };
      } finally {
        inFlightMutationsRef.current = Math.max(0, inFlightMutationsRef.current - 1);
        if (!options?.silent) {
          busyCountRef.current = Math.max(0, busyCountRef.current - 1);
          setBusy(busyCountRef.current > 0);
        }
      }
    },
    [
      enabled,
      token,
      enqueueMutation,
      syncServerTime,
      refresh,
      updatePendingSync,
      commitMyTimer,
      patchMeInMembers,
    ]
  );

  const rollbackLocal = useCallback(
    (prevTimer: LiveTimerState | null, prevMembers: LiveMember[]) => {
      commitMyTimer(prevTimer, token);
      commitRawMembers(prevMembers, token);
      if (token) saveLocalTimer(token, prevTimer);
      setTickNow(Date.now());
    },
    [token, commitMyTimer, commitRawMembers]
  );

  const start = useCallback(
    async (studyNote?: string, studySpot: StudySpot = 'communal') => {
      const cleaned = (studyNote || '').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
      const clipped = Array.from(cleaned).slice(0, 24).join('');
      const prevTimer = myTimerRef.current;
      const prevMembers = rawMembersRef.current;
      const optimistic = applyLocalTransition('start', clipped, studySpot);
      if (isQuotaExceededNow()) {
        if (optimistic) updatePendingSync('sync');
        return Boolean(optimistic);
      }
      const res = await postAction(
        'start',
        { ...(clipped ? { studyNote: clipped } : {}), studySpot },
        { skipRefresh: true, optimisticSnapshot: optimistic }
      );
      if (res.ok) return true;
      if (res.fallbackEligible) {
        if (optimistic) updatePendingSync('sync');
        return Boolean(optimistic);
      }
      if (!res.stale) rollbackLocal(prevTimer, prevMembers);
      return false;
    },
    [applyLocalTransition, postAction, rollbackLocal, updatePendingSync]
  );

  const updateSpot = useCallback(
    async (studySpot: StudySpot) => {
      const currentRaw = myTimerRef.current;
      if (!currentRaw || !token) return false;
      const prevTimer = currentRaw;
      const prevMembers = rawMembersRef.current;
      const nowServerMs = Date.now() + serverOffsetMsRef.current;
      const nowIso = new Date(nowServerMs).toISOString();
      const { timer: current } = applyClientStaleIfNeeded(currentRaw, nowServerMs);
      if (!current) return false;
      const currentSec = computeInterpolatedSec(current, nowServerMs);
      const rest = isRestSpot(studySpot);
      const isCapped = currentSec >= LIVE_MAX_SESSION_SEC;
      const nextStatus: 'running' | 'paused' = rest || isCapped ? 'paused' : 'running';
      const continueRunning = current.status === 'running' && nextStatus === 'running';
      const nextPhase = nextStatus === 'running' && current.phase === 'rest' ? 'work' : current.phase;
      const optimistic: LiveTimerState = {
        ...current,
        status: nextStatus,
        elapsedSec: currentSec,
        accumulatedSec: continueRunning ? current.accumulatedSec : currentSec,
        resumedAt: nextStatus === 'running' ? (continueRunning ? current.resumedAt : nowIso) : null,
        lastHeartbeatAt: nowIso,
        isStale: false,
        isCapped,
        autoPausedReason: isCapped ? 'capped' : null,
        offlineSince: null,
        studySpot,
        ...(nextPhase ? { phase: nextPhase } : {}),
      };
      commitMyTimer(optimistic, token);
      saveLocalTimer(token, optimistic);
      patchMeInMembers(optimistic, token);
      setTickNow(Date.now());
      if (isQuotaExceededNow()) {
        updatePendingSync('sync');
        return true;
      }
      const res = await postAction(
        'update-spot',
        { studySpot },
        { silent: true, skipRefresh: true, optimisticSnapshot: optimistic }
      );
      if (res.ok) return true;
      if (res.fallbackEligible) {
        updatePendingSync('sync');
        return true;
      }
      if (!res.stale) rollbackLocal(prevTimer, prevMembers);
      return false;
    },
    [token, postAction, rollbackLocal, updatePendingSync, commitMyTimer, patchMeInMembers]
  );

  const updateNote = useCallback(
    async (studyNote: string) => {
      const current = myTimerRef.current;
      if (!current || !token) return false;
      const cleaned = (studyNote || '').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
      const clipped = Array.from(cleaned).slice(0, 24).join('');
      const prevTimer = current;
      const prevMembers = rawMembersRef.current;
      const optimistic: LiveTimerState = { ...current, studyNote: clipped };
      commitMyTimer(optimistic, token);
      saveLocalTimer(token, optimistic);
      patchMeInMembers(optimistic, token);
      setTickNow(Date.now());
      if (isQuotaExceededNow()) {
        updatePendingSync('sync');
        return true;
      }
      const res = await postAction(
        'update-note',
        { studyNote: clipped },
        { silent: true, skipRefresh: true, optimisticSnapshot: optimistic }
      );
      if (res.ok) return true;
      if (res.fallbackEligible) {
        updatePendingSync('sync');
        return true;
      }
      if (!res.stale) rollbackLocal(prevTimer, prevMembers);
      return false;
    },
    [token, postAction, rollbackLocal, updatePendingSync, commitMyTimer, patchMeInMembers]
  );

  const pause = useCallback(async () => {
    const prevTimer = myTimerRef.current;
    const prevMembers = rawMembersRef.current;
    const optimistic = applyLocalTransition('pause');
    if (isQuotaExceededNow()) {
      if (optimistic) updatePendingSync('sync');
      return Boolean(optimistic);
    }
    const res = await postAction('pause', undefined, {
      skipRefresh: true,
      optimisticSnapshot: optimistic,
    });
    if (res.ok) return true;
    if (res.fallbackEligible) {
      if (optimistic) updatePendingSync('sync');
      return Boolean(optimistic);
    }
    if (!res.stale) rollbackLocal(prevTimer, prevMembers);
    return false;
  }, [applyLocalTransition, postAction, rollbackLocal, updatePendingSync]);

  const resume = useCallback(async () => {
    const prevTimer = myTimerRef.current;
    const prevMembers = rawMembersRef.current;
    const optimistic = applyLocalTransition('resume');
    if (isQuotaExceededNow()) {
      if (optimistic) updatePendingSync('sync');
      return Boolean(optimistic);
    }
    const res = await postAction('resume', undefined, {
      skipRefresh: true,
      optimisticSnapshot: optimistic,
    });
    if (res.ok) return true;
    if (res.fallbackEligible) {
      if (optimistic) updatePendingSync('sync');
      return Boolean(optimistic);
    }
    if (!res.stale) rollbackLocal(prevTimer, prevMembers);
    return false;
  }, [applyLocalTransition, postAction, rollbackLocal, updatePendingSync]);

  const cancel = useCallback(async () => {
    const prevTimer = myTimerRef.current;
    const prevMembers = rawMembersRef.current;
    applyLocalTransition('cancel');
    if (isQuotaExceededNow()) {
      updatePendingSync('cancel');
      return true;
    }
    const res = await postAction('cancel', undefined, { skipRefresh: true });
    if (res.ok) return true;
    if (res.fallbackEligible) {
      updatePendingSync('cancel');
      return true;
    }
    if (!res.stale) rollbackLocal(prevTimer, prevMembers);
    return false;
  }, [applyLocalTransition, postAction, rollbackLocal, updatePendingSync]);

  const prepareFinish = useCallback(async (): Promise<PrepareFinishResult | null> => {
    const finishLocally = (): PrepareFinishResult | null => {
      const currentRaw = myTimerRef.current;
      if (!currentRaw) return null;
      const nowMs = Date.now() + serverOffsetMsRef.current;
      const { timer: current } = applyClientStaleIfNeeded(currentRaw, nowMs);
      if (!current) return null;
      const totalSec = computeInterpolatedSec(current, nowMs);
      const startedAt = current.startedAt || new Date().toISOString();
      const endedAt = new Date(nowMs).toISOString();
      const studyNote = current.studyNote || '';
      applyLocalTransition('pause');
      updatePendingSync('sync');
      return {
        totalSec,
        flooredMinutes: Math.floor(totalSec / 60),
        startedAt,
        endedAt,
        studyNote,
      };
    };

    if (isQuotaExceededNow()) {
      return finishLocally();
    }

    const res = await postAction('prepare-finish', undefined, { skipRefresh: true });
    if (res.ok && res.data) {
      const returnedTimer = (res.data.myTimer as LiveTimerState | null | undefined) ?? null;
      return {
        totalSec: Number(res.data.totalSec) || 0,
        flooredMinutes: Number(res.data.flooredMinutes) || 0,
        startedAt: typeof res.data.startedAt === 'string' ? res.data.startedAt : new Date().toISOString(),
        endedAt: typeof res.data.endedAt === 'string' ? res.data.endedAt : new Date().toISOString(),
        studyNote: returnedTimer?.studyNote ?? myTimerRef.current?.studyNote ?? '',
        alreadyCleared: returnedTimer === null,
      };
    }

    if (res.fallbackEligible) {
      return finishLocally();
    }

    return null;
  }, [applyLocalTransition, postAction, updatePendingSync]);

  const myElapsedSec = useMemo(() => {
    if (!myTimer) return 0;
    return computeInterpolatedSec(myTimer, estimatedServerNowMs);
  }, [myTimer, estimatedServerNowMs]);

  const liveMembers = useMemo<LiveMemberComputed[]>(() => {
    return rawMembers.map((m) => {
      const liveElapsedSec = computeInterpolatedSec(m, estimatedServerNowMs);
      return {
        ...m,
        liveElapsedSec,
        liveFlooredMinutes: Math.floor(liveElapsedSec / 60),
      };
    });
  }, [rawMembers, estimatedServerNowMs]);

  const otherRunningMembers = useMemo(
    () => liveMembers.filter((m) => !m.isMe && m.status === 'running'),
    [liveMembers]
  );

  // 誰かのライブ状態（開始・一時停止・再開・終了・付箋メモ）が変化したことを検知するための署名
  const liveSignature = useMemo(() => {
    const myPart = myTimer
      ? `me:${myTimer.status}:${myTimer.startedAt}:${myTimer.resumedAt || ''}:${myTimer.accumulatedSec}:${myTimer.studyNote || ''}:${myTimer.studySpot || ''}`
      : 'me:none';
    const membersPart = rawMembers
      .map((m) => `${m.studentId}:${m.status}:${m.startedAt}:${m.resumedAt || ''}:${m.accumulatedSec}:${m.studyNote || ''}:${m.studySpot || ''}`)
      .sort()
      .join(',');
    return `${myPart}|${membersPart}`;
  }, [myTimer, rawMembers]);

  // ランキング再取得トリガー用署名（自分の付箋メモ変更では重い /api/ranking 再取得を行わない）
  const rankingLiveSignature = useMemo(() => {
    const myPart = myTimer
      ? `me:${myTimer.status}:${myTimer.startedAt}:${myTimer.resumedAt || ''}:${myTimer.accumulatedSec}:${myTimer.sourceApp || ''}`
      : 'me:none';
    const membersPart = rawMembers
      .filter((m) => !m.isMe || m.sourceApp === 'studyquest')
      .map((m) => `${m.studentId}:${m.status}:${m.startedAt}:${m.resumedAt || ''}:${m.accumulatedSec}:${m.studyNote || ''}:${m.studySpot || ''}:${m.sourceApp || ''}`)
      .sort()
      .join(',');
    return `${myPart}|${membersPart}`;
  }, [myTimer, rawMembers]);

  return {
    myTimer,
    myElapsedSec,
    serverOffsetMs,
    liveMembers,
    otherRunningMembers,
    liveSignature,
    rankingLiveSignature,
    loaded,
    busy,
    start,
    pause,
    resume,
    cancel,
    updateNote,
    updateSpot,
    prepareFinish,
    refresh,
    clearLocalTimer,
  };
}
