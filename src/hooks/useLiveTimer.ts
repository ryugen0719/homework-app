'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  clearQuotaExceeded,
  inspectQuotaResponse,
  isQuotaExceededNow,
  useQuotaState,
} from '../lib/quota-state';
import {
  loadLocalTimer,
  loadLocalTimerPending,
  saveLocalTimer,
  saveLocalTimerPending,
  type LocalTimerPendingAction,
} from '../lib/offline-queue';
import { isRestSpot, type StudySpot } from '../lib/study-desk';

export const LIVE_LAP_SECONDS = 30 * 60; // 30分 = 1周
export const LIVE_MAX_SESSION_SEC = 4 * 60 * 60; // 4時間上限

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
  item: { status: 'running' | 'paused'; elapsedSec: number; accumulatedSec: number; resumedAt: string | null },
  serverNowMs: number
): number {
  if (item.status !== 'running' || !item.resumedAt || serverNowMs <= 0) {
    return Math.min(LIVE_MAX_SESSION_SEC, Math.max(0, Math.floor(item.elapsedSec)));
  }
  const resumedMs = Date.parse(item.resumedAt);
  if (Number.isNaN(resumedMs)) {
    return Math.min(LIVE_MAX_SESSION_SEC, Math.max(0, Math.floor(item.elapsedSec)));
  }
  const deltaSec = Math.max(0, Math.floor((serverNowMs - resumedMs) / 1000));
  return Math.min(LIVE_MAX_SESSION_SEC, Math.max(0, Math.floor(item.accumulatedSec) + deltaSec));
}

const ACTIVE_POLL_INTERVAL_MS = 30_000;
const IDLE_POLL_INTERVAL_MS = 90_000;
const HEARTBEAT_INTERVAL_MS = 180_000;
const VISIBILITY_REFRESH_COOLDOWN_MS = 15_000;

export function useLiveTimer(
  token: string,
  enabled: boolean,
  options?: { tickIntervalMs?: number }
) {
  const tickIntervalMs = options?.tickIntervalMs ?? 15_000;
  const { quotaExceeded } = useQuotaState();
  const [myTimerState, setMyTimer] = useState<LiveTimerState | null>(null);
  const [rawMembersState, setRawMembers] = useState<LiveMember[]>([]);
  const [loadedState, setLoadedState] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tickNow, setTickNow] = useState<number>(0);
  const [serverOffsetMs, setServerOffsetMs] = useState<number>(0);
  // 古いレスポンスが新しい操作結果を上書きしないための単調増加シーケンス
  const seqRef = useRef<number>(0);
  const inFlightMutationsRef = useRef<number>(0);
  const lastRefreshAtRef = useRef<number>(0);
  const myTimerRef = useRef<LiveTimerState | null>(null);
  const rawMembersRef = useRef<LiveMember[]>([]);
  const pendingSyncRef = useRef<LocalTimerPendingAction | null>(null);
  const serverOffsetMsRef = useRef<number>(0);

  const isActive = enabled && Boolean(token);
  const myTimer = isActive ? myTimerState : null;
  const loaded = isActive && loadedState;
  const rawMembers = useMemo(
    () => (isActive ? rawMembersState : []),
    [isActive, rawMembersState]
  );

  useEffect(() => {
    myTimerRef.current = myTimer;
  }, [myTimer]);

  useEffect(() => {
    rawMembersRef.current = rawMembers;
  }, [rawMembers]);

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
    (next: LocalTimerPendingAction | null) => {
      pendingSyncRef.current = next;
      if (token) saveLocalTimerPending(token, next);
    },
    [token]
  );

  useEffect(() => {
    pendingSyncRef.current = token ? loadLocalTimerPending(token) : null;
  }, [token]);

  const refresh = useCallback(async (options?: { force?: boolean }) => {
    if (!enabled || !token) return;
    if (!options?.force && inFlightMutationsRef.current > 0) return;
    const reqSeq = ++seqRef.current;
    try {
      const pending = pendingSyncRef.current;
      if (pending === 'cancel') {
        const cancelRes = await fetch('/api/live', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'cancel' }),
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
        if (reqSeq !== seqRef.current || inFlightMutationsRef.current > 0) return;
        updatePendingSync(null);
        setMyTimer(null);
        setRawMembers((prev) => prev.filter((m) => !m.isMe));
        setLoadedState(true);
        setTickNow(Date.now());
      } else if (pending === 'sync') {
        const local = myTimerRef.current ?? loadLocalTimer(token);
        if (local) {
          const nowMs = Date.now() + serverOffsetMsRef.current;
          const totalSec = computeInterpolatedSec(local, nowMs);
          const status: 'running' | 'paused' =
            local.status === 'running' && totalSec < LIVE_MAX_SESSION_SEC ? 'running' : 'paused';
          const syncRes = await fetch('/api/live', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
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
            }),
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
          if (reqSeq !== seqRef.current || inFlightMutationsRef.current > 0) return;
          syncServerTime(syncData?.serverNow);
          const synced = (syncData?.myTimer as LiveTimerState | null | undefined) ?? local;
          setMyTimer(synced);
          setLoadedState(true);
          saveLocalTimer(token, synced);
        }
        if (reqSeq !== seqRef.current || inFlightMutationsRef.current > 0) return;
        updatePendingSync(null);
      }
      if (reqSeq !== seqRef.current || inFlightMutationsRef.current > 0) return;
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
      if (!data || reqSeq !== seqRef.current || inFlightMutationsRef.current > 0) return;
      clearQuotaExceeded();
      syncServerTime(data.serverNow);
      const nextTimer = data.myTimer ?? null;
      setMyTimer(nextTimer);
      setLoadedState(true);
      saveLocalTimer(token, nextTimer);
      setRawMembers(Array.isArray(data.liveMembers) ? data.liveMembers : []);
      const now = Date.now();
      lastRefreshAtRef.current = now;
      setTickNow(now);
    } catch {
      // ignore transient network errors
    }
  }, [enabled, token, syncServerTime, updatePendingSync]);

  const hasActivePresence = Boolean(myTimer) || rawMembers.length > 0;
  const pollIntervalMs = hasActivePresence ? ACTIVE_POLL_INTERVAL_MS : IDLE_POLL_INTERVAL_MS;

  // 初回取得 + visibility 復帰（入室/退室による pollIntervalMs 変化では即時再取得しない）
  useEffect(() => {
    if (!isActive) return;

    // オフライン・クォータ超過時でも前回のタイマーを復元して表示を消さない
    const hydrateId = window.setTimeout(() => {
      const local = loadLocalTimer(token);
      if (local) {
        setMyTimer((prev) => prev ?? local);
        setTickNow(Date.now());
      }
      if (quotaExceeded) setLoadedState(true);
    }, 0);

    if (quotaExceeded) {
      return () => window.clearTimeout(hydrateId);
    }

    let active = true;
    const initialId = window.setTimeout(() => {
      if (!active || isQuotaExceededNow()) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      void refresh();
    }, 0);

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && !isQuotaExceededNow()) {
        if (Date.now() - lastRefreshAtRef.current >= VISIBILITY_REFRESH_COOLDOWN_MS) {
          void refresh();
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      active = false;
      window.clearTimeout(hydrateId);
      window.clearTimeout(initialId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isActive, quotaExceeded, refresh, token]);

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
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      setTickNow(Date.now());
    }, tickIntervalMs);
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
  }, [enabled, hasAnyRunning, tickIntervalMs]);

  // 自分が勉強中なら180秒ごとにハートビートを送信（上限到達時・ミューテーション中は停止）
  useEffect(() => {
    if (!enabled || !token || myTimer?.status !== 'running' || quotaExceeded) return;
    const id = window.setInterval(() => {
      if (isQuotaExceededNow() || inFlightMutationsRef.current > 0) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const reqSeq = seqRef.current;
      void fetch('/api/live', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'heartbeat' }),
      })
        .then(async (res) => {
          const data = await res.json().catch(() => null);
          if (!res.ok) {
            inspectQuotaResponse(res, data);
            return;
          }
          if (reqSeq !== seqRef.current || inFlightMutationsRef.current > 0) return;
          if (pendingSyncRef.current) return;
          if (data && typeof data === 'object') {
            syncServerTime(data.serverNow);
            if ('myTimer' in data) {
              setMyTimer(data.myTimer ?? null);
              saveLocalTimer(token, data.myTimer ?? null);
            }
          }
        })
        .catch(() => {});
    }, HEARTBEAT_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [enabled, token, myTimer?.status, quotaExceeded, syncServerTime]);

  const estimatedServerNowMs = tickNow + serverOffsetMs;

  const applyLocalTransition = useCallback(
    (
      action: 'start' | 'pause' | 'resume' | 'cancel',
      studyNote?: string,
      studySpot?: StudySpot
    ): LiveTimerState | null => {
      if (!token) return null;
      const nowServerMs = Date.now() + serverOffsetMsRef.current;
      const nowIso = new Date(nowServerMs).toISOString();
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
      } else if (action === 'pause' && myTimer) {
        const currentSec = computeInterpolatedSec(myTimer, nowServerMs);
        next = {
          ...myTimer,
          status: 'paused',
          elapsedSec: currentSec,
          accumulatedSec: currentSec,
          resumedAt: null,
          lastHeartbeatAt: nowIso,
          isStale: false,
          isCapped: currentSec >= LIVE_MAX_SESSION_SEC,
          autoPausedReason: null,
          offlineSince: null,
          studyNote: myTimer.studyNote || '',
          studySpot: myTimer.studySpot,
        };
      } else if (action === 'resume' && myTimer) {
        const currentSec = computeInterpolatedSec(myTimer, nowServerMs);
        next = {
          ...myTimer,
          status: currentSec >= LIVE_MAX_SESSION_SEC ? 'paused' : 'running',
          elapsedSec: currentSec,
          accumulatedSec: currentSec,
          resumedAt: currentSec >= LIVE_MAX_SESSION_SEC ? null : nowIso,
          lastHeartbeatAt: nowIso,
          isStale: false,
          isCapped: currentSec >= LIVE_MAX_SESSION_SEC,
          autoPausedReason: null,
          offlineSince: null,
          studyNote: myTimer.studyNote || '',
          studySpot: myTimer.studySpot,
        };
      } else if (action === 'cancel') {
        next = null;
      }

      setMyTimer(next);
      setLoadedState(true);
      saveLocalTimer(token, next);
      setRawMembers((prev) => {
        if (!next) return prev.filter((m) => !m.isMe);
        const idx = prev.findIndex((m) => m.isMe);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = {
            ...updated[idx],
            status: next.status,
            elapsedSec: next.elapsedSec,
            accumulatedSec: next.accumulatedSec,
            startedAt: next.startedAt,
            resumedAt: next.resumedAt,
            isStale: next.isStale,
            isCapped: next.isCapped,
            studyNote: next.studyNote || '',
            studySpot: next.studySpot,
          };
          return updated;
        }
        return prev;
      });
      setTickNow(Date.now());
      return next;
    },
    [token, myTimer]
  );

  const clearLocalTimer = useCallback(() => {
    if (!token) return;
    seqRef.current += 1;
    updatePendingSync(null);
    setMyTimer(null);
    setRawMembers((prev) => prev.filter((m) => !m.isMe));
    saveLocalTimer(token, null);
    setTickNow(Date.now());
  }, [token, updatePendingSync]);

  const postAction = useCallback(
    async (
      action: string,
      extra?: Record<string, unknown>,
      options?: { silent?: boolean; skipRefresh?: boolean }
    ): Promise<{ ok: boolean; fallbackEligible: boolean; stale?: boolean; data?: Record<string, unknown> }> => {
      if (!enabled || !token) return { ok: false, fallbackEligible: false };
      const reqSeq = ++seqRef.current;
      inFlightMutationsRef.current += 1;
      if (!options?.silent) setBusy(true);
      try {
        const res = await fetch('/api/live', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ action, ...extra }),
        });
        const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
        if (!res.ok) {
          const isQuota = inspectQuotaResponse(res, data);
          return {
            ok: false,
            fallbackEligible: isQuota || res.status >= 500,
            stale: reqSeq !== seqRef.current,
          };
        }
        if (data && reqSeq === seqRef.current) {
          clearQuotaExceeded();
          updatePendingSync(null);
          syncServerTime(typeof data.serverNow === 'string' ? data.serverNow : undefined);
          if ('myTimer' in data) {
            const nextTimer = (data.myTimer as LiveTimerState | null) ?? null;
            setMyTimer(nextTimer);
            setLoadedState(true);
            saveLocalTimer(token, nextTimer);
            setRawMembers((prev) => {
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
            });
          }
          setTickNow(Date.now());
          if (!options?.skipRefresh) {
            void refresh();
          }
        }
        return { ok: true, fallbackEligible: false, stale: reqSeq !== seqRef.current, data: data ?? undefined };
      } catch {
        return { ok: false, fallbackEligible: true, stale: reqSeq !== seqRef.current };
      } finally {
        inFlightMutationsRef.current = Math.max(0, inFlightMutationsRef.current - 1);
        if (!options?.silent) setBusy(false);
      }
    },
    [enabled, token, syncServerTime, refresh, updatePendingSync]
  );

  const rollbackLocal = useCallback(
    (prevTimer: LiveTimerState | null, prevMembers: LiveMember[]) => {
      setMyTimer(prevTimer);
      setRawMembers(prevMembers);
      if (token) saveLocalTimer(token, prevTimer);
      setTickNow(Date.now());
    },
    [token]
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
        { skipRefresh: true }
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
      if (!myTimer || !token) return false;
      const prevTimer = myTimerRef.current;
      const prevMembers = rawMembersRef.current;
      const nowServerMs = Date.now() + serverOffsetMsRef.current;
      const nowIso = new Date(nowServerMs).toISOString();
      const currentSec = computeInterpolatedSec(myTimer, nowServerMs);
      const rest = isRestSpot(studySpot);
      const isCapped = currentSec >= LIVE_MAX_SESSION_SEC;
      const nextStatus: 'running' | 'paused' = rest || isCapped ? 'paused' : 'running';
      const continueRunning = myTimer.status === 'running' && nextStatus === 'running';
      const optimistic: LiveTimerState = {
        ...myTimer,
        status: nextStatus,
        elapsedSec: currentSec,
        accumulatedSec: continueRunning ? myTimer.accumulatedSec : currentSec,
        resumedAt: nextStatus === 'running' ? (continueRunning ? myTimer.resumedAt : nowIso) : null,
        lastHeartbeatAt: nowIso,
        isCapped,
        studySpot,
      };
      setMyTimer(optimistic);
      saveLocalTimer(token, optimistic);
      setRawMembers((prev) =>
        prev.map((m) =>
          m.isMe
            ? {
                ...m,
                status: optimistic.status,
                elapsedSec: optimistic.elapsedSec,
                accumulatedSec: optimistic.accumulatedSec,
                resumedAt: optimistic.resumedAt,
                isCapped: optimistic.isCapped,
                studySpot,
              }
            : m
        )
      );
      setTickNow(Date.now());
      if (isQuotaExceededNow()) {
        updatePendingSync('sync');
        return true;
      }
      const res = await postAction(
        'update-spot',
        { studySpot },
        { silent: true, skipRefresh: true }
      );
      if (res.ok) return true;
      if (res.fallbackEligible) {
        updatePendingSync('sync');
        return true;
      }
      if (!res.stale) rollbackLocal(prevTimer, prevMembers);
      return false;
    },
    [myTimer, token, postAction, rollbackLocal, updatePendingSync]
  );

  const updateNote = useCallback(
    async (studyNote: string) => {
      if (!myTimer || !token) return false;
      const cleaned = (studyNote || '').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
      const clipped = Array.from(cleaned).slice(0, 24).join('');
      const prevTimer = myTimerRef.current;
      const prevMembers = rawMembersRef.current;
      const optimistic: LiveTimerState = { ...myTimer, studyNote: clipped };
      setMyTimer(optimistic);
      saveLocalTimer(token, optimistic);
      setRawMembers((prev) =>
        prev.map((m) => (m.isMe ? { ...m, studyNote: clipped } : m))
      );
      setTickNow(Date.now());
      if (isQuotaExceededNow()) {
        updatePendingSync('sync');
        return true;
      }
      const res = await postAction(
        'update-note',
        { studyNote: clipped },
        { silent: true, skipRefresh: true }
      );
      if (res.ok) return true;
      if (res.fallbackEligible) {
        updatePendingSync('sync');
        return true;
      }
      if (!res.stale) rollbackLocal(prevTimer, prevMembers);
      return false;
    },
    [myTimer, token, postAction, rollbackLocal, updatePendingSync]
  );

  const pause = useCallback(async () => {
    const prevTimer = myTimerRef.current;
    const prevMembers = rawMembersRef.current;
    const optimistic = applyLocalTransition('pause');
    if (isQuotaExceededNow()) {
      if (optimistic) updatePendingSync('sync');
      return Boolean(optimistic);
    }
    const res = await postAction('pause', undefined, { skipRefresh: true });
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
    const res = await postAction('resume', undefined, { skipRefresh: true });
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
      if (!myTimer) return null;
      const nowMs = Date.now() + serverOffsetMsRef.current;
      const totalSec = computeInterpolatedSec(myTimer, nowMs);
      const startedAt = myTimer.startedAt || new Date().toISOString();
      const endedAt = new Date().toISOString();
      applyLocalTransition('pause');
      updatePendingSync('sync');
      return {
        totalSec,
        flooredMinutes: Math.floor(totalSec / 60),
        startedAt,
        endedAt,
      };
    };

    if (isQuotaExceededNow()) {
      return finishLocally();
    }

    const res = await postAction('prepare-finish', undefined, { skipRefresh: true });
    if (res.ok && res.data) {
      return {
        totalSec: Number(res.data.totalSec) || 0,
        flooredMinutes: Number(res.data.flooredMinutes) || 0,
        startedAt: typeof res.data.startedAt === 'string' ? res.data.startedAt : new Date().toISOString(),
        endedAt: typeof res.data.endedAt === 'string' ? res.data.endedAt : new Date().toISOString(),
      };
    }

    if (res.fallbackEligible) {
      return finishLocally();
    }

    return null;
  }, [applyLocalTransition, myTimer, postAction, updatePendingSync]);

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
      ? `me:${myTimer.status}:${myTimer.startedAt}:${myTimer.resumedAt || ''}:${myTimer.accumulatedSec}`
      : 'me:none';
    const membersPart = rawMembers
      .filter((m) => !m.isMe)
      .map((m) => `${m.studentId}:${m.status}:${m.startedAt}:${m.resumedAt || ''}:${m.accumulatedSec}:${m.studyNote || ''}`)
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
