'use client';

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { m } from 'motion/react';
import {
  ArrowLeft,
  ArrowUpRight,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  Crown,
  Flag,
  Flame,
  History,
  Info,
  Maximize2,
  RefreshCw,
  Target,
  Timer,
  Trophy,
  X,
} from 'lucide-react';
import StudentAvatar from '../components/StudentAvatar';
import StudyRoomLoader from '../components/study-room/StudyRoomLoader';
import CountUp from '../components/CountUp/CountUp';
import GlideSelect from '../components/GlideSelect/GlideSelect';
import StudyRoomSection from '../components/study-room/StudyRoomSection';
const DeskCustomizeDrawer = dynamic(
  () => import('../components/study-room/DeskCustomizeDrawer'),
  { ssr: false }
);
const AvatarCustomizeModal = dynamic(
  () => import('../components/study-room/AvatarCustomizeModal'),
  { ssr: false }
);
const DateRangePicker = dynamic(() => import('../components/DateRangePicker'), { ssr: false });
const RaceFullscreenOverlay = dynamic(() => import('../components/RaceFullscreenOverlay'), {
  ssr: false,
});
import type { StudyRoomEvent, StudyRoomMember } from '../components/study-room/types';
import type { LibraryRaceBoardData } from '../components/study-room/textures';
import type { VoxelAvatarConfig } from '../lib/avatar-config';
import {
  DESK_SLOTS,
  type DeskChestCategory,
  type DeskMemberCollection,
  type DeskProgressView,
  type DeskPublicConfig,
  type DeskSlotId,
  type RoomStatusPresetId,
  type StudySpot,
} from '../lib/study-desk';
import { playAppSound } from '../components/sounds';
import { formatDuration } from '../lib/format-duration';
import {
  clearQuotaExceeded,
  inspectQuotaResponse,
  isQuotaExceededNow,
  useQuotaState,
} from '../lib/quota-state';
import {
  computeInterpolatedSec,
  formatTimerClock,
  getLapProgress,
  LiveMemberComputed,
  LiveTimerState,
} from '../hooks/useLiveTimer';
import { useModalBackgroundLock } from '../hooks/useModalBackgroundLock';

type RankingPeriod =
  | 'this-week'
  | 'last-week'
  | 'this-month'
  | 'last-month'
  | 'last-30'
  | 'all'
  | 'custom';

type CompareMetric = 'points' | 'minutes';

interface RankingMemberLiveTimer {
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
}

interface RankingMember {
  studentId: string;
  displayName: string;
  color: string;
  icon: string;
  avatarUrl?: string;
  avatarConfig?: VoxelAvatarConfig;
  deskConfig?: DeskPublicConfig;
  weekMinutes: number;
  weekStreakBonus: number;
  weekPhotoBonus?: number;
  weekLiveBonus?: number;
  weekPoints: number;
  currentStreak?: number;
  currentMultiplier?: number;
  rank: number;
  isMe?: boolean;
  isOptedOut?: boolean;
  liveTimer?: RankingMemberLiveTimer | null;
}

interface RecentWeekSummary {
  weekStart: string;
  weekEnd: string;
  totalPoints: number;
  participantCount: number;
  winner: {
    studentId: string;
    displayName: string;
    color: string;
    avatarUrl?: string;
    weekPoints: number;
    isTied?: boolean;
  } | null;
  myRank?: number;
  myPoints?: number;
  myTied?: boolean;
}

interface RankingData {
  serverNow?: string;
  group: {
    id: string;
    name: string;
    inviteCode?: string;
    weeklyGoalMinutes?: number;
    weeklyGoalPoints?: number;
  };
  period?: RankingPeriod;
  rangeStart?: string;
  rangeEnd?: string;
  isWeeklyMode?: boolean;
  targetWeekStart: string;
  currentWeekStart?: string;
  isCurrentWeek?: boolean;
  maxPoints: number;
  members: RankingMember[];
  studyRoomEvents?: StudyRoomEvent[];
  recentWeeks?: RecentWeekSummary[];
  currentUser: {
    role: 'teacher' | 'student';
    studentId?: string;
    rankingOptOut?: boolean;
    weeklyGoalMinutes?: number;
    weeklyGoalPoints?: number;
  };
}

interface RankedStanding extends RankingMember {
  metricValue: number;
  computedRank: number;
  isTied: boolean;
  hasScore: boolean;
}

interface RankingViewProps {
  token: string;
  role: '生徒' | '先生';
  currentStudentId?: string;
  refreshKey?: number;
  liveSignature?: string;
  liveLoaded?: boolean;
  liveMembers?: LiveMemberComputed[];
  myAvatarConfig?: VoxelAvatarConfig;
  onAvatarUpdated?: (nextConfig?: VoxelAvatarConfig, message?: string) => void;
  onOpenGroupManage?: () => void;
  myTimer?: LiveTimerState | null;
  myElapsedSec?: number;
  serverOffsetMs?: number;
  liveBusy?: boolean;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  onStartLive?: (studyNote?: string, studySpot?: StudySpot) => void;
  onPauseLive?: () => void;
  onResumeLive?: () => void;
  onFinishLive?: () => void;
  onCancelLive?: () => void;
  onUpdateLiveNote?: (studyNote: string) => void;
  onUpdateLiveSpot?: (studySpot: StudySpot) => void;
}

const PERIOD_OPTIONS = [
  { value: 'this-week', label: '今週' },
  { value: 'last-week', label: '先週' },
  { value: 'this-month', label: '今月' },
  { value: 'last-month', label: '先月' },
  { value: 'last-30', label: '直近30日' },
  { value: 'all', label: '全期間' },
  { value: 'custom', label: '期間を指定' },
] as const;

const INITIAL_HISTORY_COUNT = 4;

const RANKING_JST_DATE_FMT = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' });

function todayJstStr(): string {
  return RANKING_JST_DATE_FMT.format(new Date());
}

function offsetDateStr(dateStr: string, offsetDays: number): string {
  const d = new Date(`${dateStr}T12:00:00+09:00`);
  d.setDate(d.getDate() + offsetDays);
  return RANKING_JST_DATE_FMT.format(d);
}

function formatRangeShort(start?: string, end?: string): string {
  if (!start) return '';
  const s = `${Number(start.slice(5, 7))}/${Number(start.slice(8, 10))}`;
  if (!end || start === end) return s;
  const e = `${Number(end.slice(5, 7))}/${Number(end.slice(8, 10))}`;
  return `${s}〜${e}`;
}

function formatWeekRange(weekStart: string): string {
  if (!weekStart) return '';
  return formatRangeShort(weekStart, offsetDateStr(weekStart, 6));
}

function formatRankText(rank: number, isTied: boolean, hasAnyScore: boolean): string {
  if (!hasAnyScore) return '—';
  return isTied ? `${rank}位タイ` : `${rank}位`;
}

function computeStandings(members: RankingMember[], metric: CompareMetric): RankedStanding[] {
  const getVal = (m: RankingMember) => (metric === 'minutes' ? m.weekMinutes : m.weekPoints);
  const sorted = [...members].sort((a, b) => {
    const diff = getVal(b) - getVal(a);
    if (diff !== 0) return diff;
    return b.weekPoints - a.weekPoints;
  });

  let currentRank = 1;
  let prevVal = -1;
  const withRanks = sorted.map((m, index) => {
    const val = getVal(m);
    if (index === 0) {
      currentRank = 1;
      prevVal = val;
    } else if (val < prevVal) {
      currentRank = index + 1;
      prevVal = val;
    }
    return {
      ...m,
      metricValue: val,
      computedRank: currentRank,
      hasScore: val > 0,
    };
  });

  return withRanks.map((m) => ({
    ...m,
    isTied: withRanks.filter((other) => other.computedRank === m.computedRank).length > 1,
  }));
}

/**
 * トラックの表示基準値（スケール）と目標値を明確に分離して算出する
 * - 目標値（goalValue）を超過しても上限なしで加算され、バーは安全にスケール内に収まる
 * - 進捗率（%）とバー位置は必ず同一の scaleValue を基準にする
 */
function computeTrackScale(
  maxVal: number,
  metric: CompareMetric,
  period: RankingPeriod,
  weeklyGoalMinutes = 120,
  weeklyGoalPoints = 100
): { scaleValue: number; goalValue: number; isGoalExceeded: boolean } {
  const isWeekly = period === 'this-week' || period === 'last-week';
  const baseMinutes = Math.max(30, Math.min(1800, Math.round(weeklyGoalMinutes || 120)));
  const basePoints = Math.max(30, Math.min(2000, Math.round(weeklyGoalPoints || 100)));
  const goalValue =
    metric === 'minutes'
      ? isWeekly
        ? baseMinutes
        : baseMinutes * 3
      : isWeekly
        ? basePoints
        : basePoints * 3;

  if (maxVal <= goalValue) {
    return { scaleValue: goalValue, goalValue, isGoalExceeded: false };
  }

  const step = metric === 'minutes' ? 60 : 50;
  const scaleValue = Math.ceil(maxVal / step) * step;
  return { scaleValue, goalValue, isGoalExceeded: true };
}

// クエリ単位の簡易メモリキャッシュ
const rankingCache = new Map<string, RankingData>();
// トークン単位の過去8週履歴キャッシュ（2回目以降の再読込で過去週クエリを省略）
const recentWeeksCache = new Map<string, RecentWeekSummary[]>();

function SummaryCardSkeleton() {
  return (
    <section
      aria-label="成績サマリーを読み込み中"
      aria-busy="true"
      className="rounded-2xl bg-card p-5 sm:p-6 shadow-card animate-pulse"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 sm:gap-6 items-end">
        <div>
          <div className="h-3.5 w-16 rounded-md bg-card-subtle mb-2.5" />
          <div className="flex items-baseline gap-2">
            <div className="h-9 w-20 rounded-lg bg-card-subtle" />
            <div className="h-4 w-10 rounded-md bg-card-subtle/80" />
          </div>
        </div>
        <div className="sm:border-l sm:border-line/50 sm:pl-6">
          <div className="h-3.5 w-20 rounded-md bg-card-subtle mb-2.5" />
          <div className="h-8 w-24 rounded-lg bg-card-subtle" />
        </div>
      </div>

      <div className="mt-5 pt-3.5 border-t border-line/50 flex flex-wrap items-center gap-5">
        <div className="h-4 w-32 rounded-md bg-card-subtle/85" />
        <div className="h-4 w-36 rounded-md bg-card-subtle/85" />
      </div>
    </section>
  );
}

const SKELETON_TRACK_PCTS = [68, 46, 30, 54, 22] as const;

function RaceTrackSkeleton({ laneCount = 3 }: { laneCount?: number }) {
  const rows = Math.max(2, Math.min(laneCount, 8));
  return (
    <section
      aria-label="クラスレースを読み込み中"
      aria-busy="true"
      className="rounded-2xl bg-card shadow-card overflow-hidden animate-pulse"
    >
      <div className="grid grid-cols-1 sm:grid-cols-[172px_1fr_156px] items-center bg-[#E5ECF4] dark:bg-card-subtle/60 px-4 sm:px-6 py-3">
        <div className="hidden sm:block h-3.5 w-14 rounded-md bg-card-subtle" />
        <div className="flex items-center justify-between px-4 sm:px-5">
          <div className="h-3.5 w-12 rounded-md bg-card-subtle" />
          <div className="h-3.5 w-20 rounded-md bg-card-subtle" />
          <div className="h-3.5 w-24 rounded-md bg-card-subtle" />
        </div>
        <div className="hidden sm:flex justify-end">
          <div className="h-3.5 w-20 rounded-md bg-card-subtle" />
        </div>
      </div>

      <div className="divide-y divide-line/50">
        {Array.from({ length: rows }).map((_, idx) => {
          const pct = SKELETON_TRACK_PCTS[idx % SKELETON_TRACK_PCTS.length];
          return (
            <div
              key={idx}
              className="grid grid-cols-1 sm:grid-cols-[172px_1fr_156px] items-center gap-3 sm:gap-4 px-4 sm:px-6 py-4 sm:py-5"
            >
              <div className="flex items-center gap-2.5">
                <div className="h-6 w-9 rounded-lg bg-card-subtle shrink-0" />
                <div className="space-y-1.5 flex-1">
                  <div className="h-4 w-24 rounded-md bg-card-subtle" />
                  <div className="h-3 w-16 rounded-md bg-card-subtle/75" />
                </div>
              </div>

              <div className="px-4 sm:px-5 py-2">
                <div className="relative h-2.5 w-full rounded-full bg-card-subtle/80">
                  <div
                    className="h-full rounded-full bg-card-subtle"
                    style={{ width: `${pct}%` }}
                  />
                  <div
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 size-8 rounded-full bg-card-subtle ring-2 ring-card"
                    style={{ left: `${pct}%` }}
                  />
                </div>
              </div>

              <div className="flex sm:flex-col items-baseline sm:items-end justify-between gap-1.5">
                <div className="h-5 w-16 rounded-md bg-card-subtle" />
                <div className="h-3.5 w-20 rounded-md bg-card-subtle/75" />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function RankingView({
  token,
  role,
  currentStudentId,
  refreshKey = 0,
  liveSignature = '',
  liveLoaded = false,
  liveMembers,
  myAvatarConfig,
  onAvatarUpdated,
  onOpenGroupManage,
  myTimer = null,
  myElapsedSec: propMyElapsedSec = 0,
  serverOffsetMs: propServerOffsetMs = 0,
  liveBusy = false,
  theme = 'light',
  onToggleTheme,
  onStartLive,
  onPauseLive,
  onResumeLive,
  onFinishLive,
  onCancelLive,
  onUpdateLiveNote,
  onUpdateLiveSpot,
}: RankingViewProps) {
  const [period, setPeriod] = useState<RankingPeriod>('this-week');
  const [detailWeekStart, setDetailWeekStart] = useState<string>('');
  const [metric, setMetric] = useState<CompareMetric>('points');
  const [customStart, setCustomStart] = useState<string>(() => offsetDateStr(todayJstStr(), -6));
  const [customEnd, setCustomEnd] = useState<string>(() => todayJstStr());
  const [showAllHistory, setShowAllHistory] = useState(false);

  const queryString = useMemo(() => {
    if (detailWeekStart) {
      return `weekStart=${encodeURIComponent(detailWeekStart)}`;
    }
    if (period === 'custom') {
      return `period=custom&startDate=${encodeURIComponent(customStart)}&endDate=${encodeURIComponent(customEnd)}`;
    }
    if (period === 'this-week') {
      return '';
    }
    return `period=${encodeURIComponent(period)}`;
  }, [detailWeekStart, period, customStart, customEnd]);

  const cacheKey = `${token}:${queryString || 'current'}`;
  const { quotaExceeded } = useQuotaState();
  const [fetched, setFetched] = useState<{ key: string; data: RankingData } | null>(() => {
    const cached = rankingCache.get(cacheKey);
    return cached ? { key: cacheKey, data: cached } : null;
  });
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [showGoalEditor, setShowGoalEditor] = useState(false);
  const [goalMinutesInput, setGoalMinutesInput] = useState<string>('120');
  const [goalPointsInput, setGoalPointsInput] = useState<string>('100');
  const [savingGoal, setSavingGoal] = useState(false);
  const [goalError, setGoalError] = useState('');
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [raceSheetOpen, setRaceSheetOpen] = useState(false);
  const [deskDrawerOpen, setDeskDrawerOpen] = useState(false);
  const [selectedEditSlot, setSelectedEditSlot] = useState<DeskSlotId>('leftProp');
  const [deskProgress, setDeskProgress] = useState<DeskProgressView | null>(null);
  const [deskLoading, setDeskLoading] = useState(false);
  const [deskBusy, setDeskBusy] = useState(false);

  const fetchDeskProgress = useCallback(async () => {
    if (role !== '生徒' || !token) return;
    setDeskLoading(true);
    try {
      const res = await fetch('/api/desk', {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const json = (await res.json().catch(() => null)) as { progress?: DeskProgressView } | null;
      if (json?.progress) setDeskProgress(json.progress);
    } catch {
      // ignore
    } finally {
      setDeskLoading(false);
    }
  }, [role, token]);

  useEffect(() => {
    if (role !== '生徒' || !token) return;
    let active = true;
    const timer = window.setTimeout(() => {
      if (active) void fetchDeskProgress();
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [role, token, refreshKey, fetchDeskProgress]);

  const handleEquipDeskItem = useCallback(
    async (slot: DeskSlotId, itemId: string | null) => {
      if (!token) return;
      setDeskBusy(true);
      // 楽観的更新で3D即座反映（別スロットにある同じアイテムは移動扱いにして重複防止）
      setDeskProgress((prev) => {
        if (!prev) return prev;
        const nextEq = { ...prev.equipped };
        if (itemId) {
          for (const meta of DESK_SLOTS) {
            if (nextEq[meta.id] === itemId) delete nextEq[meta.id];
          }
          nextEq[slot] = itemId;
        } else {
          delete nextEq[slot];
        }
        return { ...prev, equipped: nextEq };
      });
      try {
        const res = await fetch('/api/desk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'equip', slot, itemId }),
        });
        const json = (await res.json().catch(() => null)) as { progress?: DeskProgressView } | null;
        if (res.ok && json?.progress) {
          setDeskProgress(json.progress);
        } else {
          void fetchDeskProgress();
        }
      } catch {
        void fetchDeskProgress();
      } finally {
        setDeskBusy(false);
      }
    },
    [token, fetchDeskProgress]
  );

  const handleSetRoomStatus = useCallback(
    async (status: { preset?: RoomStatusPresetId; text?: string } | null) => {
      if (!token) return;
      // 楽観更新で3D掛札を即時反映
      setDeskProgress((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          roomStatus: status
            ? {
                preset: status.preset,
                text: status.text || '',
                updatedAt: new Date().toISOString(),
              }
            : null,
        };
      });
      try {
        const res = await fetch('/api/desk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            status
              ? { action: 'set-status', preset: status.preset, text: status.text }
              : { action: 'set-status', clear: true }
          ),
        });
        const json = (await res.json().catch(() => null)) as { progress?: DeskProgressView } | null;
        if (res.ok && json?.progress) {
          setDeskProgress(json.progress);
        } else {
          void fetchDeskProgress();
        }
      } catch {
        void fetchDeskProgress();
      }
    },
    [token, fetchDeskProgress]
  );

  const handleFetchMemberDesk = useCallback(
    async (studentId: string): Promise<DeskMemberCollection | null> => {
      if (!studentId) return null;
      try {
        const res = await fetch(`/api/desk?studentId=${encodeURIComponent(studentId)}`, {
          cache: 'no-store',
        });
        const json = (await res.json().catch(() => null)) as {
          memberDesk?: DeskMemberCollection;
          error?: string;
        } | null;
        if (!res.ok) {
          inspectQuotaResponse(res, json);
          return null;
        }
        return json?.memberDesk ?? null;
      } catch {
        return null;
      }
    },
    []
  );

  const handleOpenDeskChest = useCallback(
    async (category: DeskChestCategory): Promise<string | null> => {
      if (!token) return null;
      setDeskBusy(true);
      try {
        const res = await fetch('/api/desk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'open-chest', category }),
        });
        const json = (await res.json().catch(() => null)) as {
          itemId?: string;
          progress?: DeskProgressView;
        } | null;
        if (res.ok && json?.progress && json.itemId) {
          setDeskProgress(json.progress);
          return json.itemId;
        }
        return null;
      } catch {
        return null;
      } finally {
        setDeskBusy(false);
      }
    },
    [token]
  );
  const [rankDelta, setRankDelta] = useState<number>(0);
  const [avatarModalOpen, setAvatarModalOpen] = useState(false);
  const [togglingOptOut, setTogglingOptOut] = useState(false);
  const prevRankRef = useRef<{ key: string; rank: number } | null>(null);
  const requestSeqRef = useRef<number>(0);
  const lastFetchedAtRef = useRef<number>(0);
  const [tickNow, setTickNow] = useState<number>(0);
  const [serverOffsetMs, setServerOffsetMs] = useState<number>(0);

  // レースシート・エラートースト用状態
  const [optOutError, setOptOutError] = useState('');
  const raceSheetRef = useRef<HTMLDivElement>(null);
  useModalBackgroundLock(raceSheetOpen);

  const cachedForKey = rankingCache.get(cacheKey) ?? null;
  const currentData = fetched?.key === cacheKey ? fetched.data : cachedForKey;
  const displayData = currentData ?? fetched?.data ?? null;
  const isInitialLoading = !displayData && !error && !quotaExceeded;
  const isPeriodLoading = !currentData && Boolean(displayData) && !error && !quotaExceeded;
  const loading = isRefreshing || isInitialLoading || isPeriodLoading;

  const buildUrl = (qs: string, includeHistory: boolean) => {
    const params = new URLSearchParams(qs);
    if (includeHistory) {
      params.set('includeHistory', '1');
    }
    const str = params.toString();
    return str ? `/api/ranking?${str}` : '/api/ranking';
  };

  const todayStr = todayJstStr();
  const isDetailView = Boolean(detailWeekStart);
  const isLiveEligible =
    !isDetailView &&
    (period === 'this-week' ||
      period === 'this-month' ||
      period === 'last-30' ||
      period === 'all' ||
      (period === 'custom' && customEnd >= todayStr));

  // 単一スナップショット取得（古いレスポンスはシーケンス番号で破棄）
  const loadSnapshot = useCallback(
    async (options: { showError?: boolean; force?: boolean; signal?: AbortSignal } = {}) => {
      if (!token) return;
      if (isQuotaExceededNow() && !options.force) return;
      const reqSeq = ++requestSeqRef.current;
      const cachedHistory = recentWeeksCache.get(token);
      const needsHistory = !cachedHistory || Boolean(options.force);
      try {
        const res = await fetch(buildUrl(queryString, needsHistory), {
          cache: 'no-store',
          signal: options.signal,
        });
        const rawJson = (await res.json().catch(() => null)) as
          | (RankingData & { error?: string; code?: string; quotaExceeded?: boolean })
          | null;
        if (!res.ok) {
          const isQuota = inspectQuotaResponse(res, rawJson);
          if (isQuota) {
            if (reqSeq === requestSeqRef.current) {
              setError('データベースの利用上限に達しているため、レースの更新を一時停止しています。');
            }
            return;
          }
          throw new Error((rawJson && typeof rawJson.error === 'string' && rawJson.error) || 'ランキングの取得に失敗しました');
        }
        if (!rawJson || reqSeq !== requestSeqRef.current) return;
        clearQuotaExceeded();
        lastFetchedAtRef.current = Date.now();

        if (Array.isArray(rawJson.recentWeeks)) {
          recentWeeksCache.set(token, rawJson.recentWeeks);
        }
        const mergedJson: RankingData = {
          ...rawJson,
          recentWeeks: rawJson.recentWeeks ?? cachedHistory ?? [],
        };

        if (mergedJson.serverNow) {
          const parsed = Date.parse(mergedJson.serverNow);
          if (!Number.isNaN(parsed)) {
            setServerOffsetMs(parsed - Date.now());
          }
        }
        rankingCache.set(cacheKey, mergedJson);
        setFetched({ key: cacheKey, data: mergedJson });
        setTickNow(Date.now());
        setError('');
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return;
        if (reqSeq === requestSeqRef.current && (options.showError || !rankingCache.has(cacheKey))) {
          setError(e instanceof Error ? e.message : '取得に失敗しました');
        }
      }
    },
    [token, queryString, cacheKey]
  );

  const fetchRanking = useCallback(async () => {
    setIsRefreshing(true);
    setError('');
    try {
      await loadSnapshot({ showError: true, force: true });
    } finally {
      setIsRefreshing(false);
    }
  }, [loadSnapshot]);

  useEffect(() => {
    if (!optOutError) return;
    const id = window.setTimeout(() => setOptOutError(''), 4000);
    return () => window.clearTimeout(id);
  }, [optOutError]);

  useEffect(() => {
    if (!raceSheetOpen) return;
    const prevActive = document.activeElement as HTMLElement | null;
    const container = raceSheetRef.current;
    const focusables = () =>
      container
        ? Array.from(
            container.querySelectorAll<HTMLElement>(
              'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
            )
          )
        : [];
    const first = focusables()[0];
    if (first) first.focus();
    else container?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (fullscreenOpen) return;
      if (event.key === 'Escape') {
        setRaceSheetOpen(false);
        return;
      }
      if (event.key === 'Tab' && container) {
        const list = focusables();
        if (list.length === 0) {
          event.preventDefault();
          return;
        }
        const firstEl = list[0];
        const lastEl = list[list.length - 1];
        if (event.shiftKey && document.activeElement === firstEl) {
          event.preventDefault();
          lastEl.focus();
        } else if (!event.shiftKey && document.activeElement === lastEl) {
          event.preventDefault();
          firstEl.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      prevActive?.focus();
    };
  }, [raceSheetOpen, fullscreenOpen]);

  // 初回・期間変更・自分の記録保存・誰かのライブ状態変化時に同期
  useEffect(() => {
    if (quotaExceeded) return;
    const controller = new AbortController();
    const timerId = window.setTimeout(() => {
      void loadSnapshot({ signal: controller.signal });
    }, 0);
    return () => {
      window.clearTimeout(timerId);
      controller.abort();
    };
  }, [loadSnapshot, refreshKey, liveSignature, quotaExceeded]);

  // 低頻度（180秒ごと）＋ タブ復帰時の安全網同期（上限到達時は完全停止）
  useEffect(() => {
    if (!isLiveEligible || !token || quotaExceeded) return;

    const pollId = window.setInterval(() => {
      if (isQuotaExceededNow()) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      void loadSnapshot();
    }, 180_000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && !isQuotaExceededNow()) {
        if (Date.now() - lastFetchedAtRef.current >= 30_000) {
          void loadSnapshot();
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(pollId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isLiveEligible, token, quotaExceeded, loadSnapshot]);

  // スナップショット内または自分が勉強中なら1秒ごとにローカル補間を更新（非表示時は停止）
  const weeklySourceData = rankingCache.get(`${token}:current`) ?? currentData;

  const hasAnyRunningInSnapshot = useMemo(() => {
    if (myTimer?.status === 'running') return true;
    if (liveMembers?.some((m) => m.status === 'running')) return true;
    if (isLiveEligible && currentData?.members.some((m) => m.liveTimer?.status === 'running')) {
      return true;
    }
    if (weeklySourceData?.members.some((m) => m.liveTimer?.status === 'running')) {
      return true;
    }
    return false;
  }, [myTimer, liveMembers, isLiveEligible, currentData, weeklySourceData]);

  useEffect(() => {
    if (!hasAnyRunningInSnapshot) return;
    const syncTick = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      setTickNow(Date.now());
    };
    const initId = window.setTimeout(syncTick, 0);
    const id = window.setInterval(syncTick, 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        setTickNow(Date.now());
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearTimeout(initId);
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [hasAnyRunningInSnapshot]);

  const effectiveOffsetMs = propServerOffsetMs || serverOffsetMs;
  const estimatedServerNowMs = tickNow > 0 ? tickNow + effectiveOffsetMs : 0;
  const myElapsedSec =
    myTimer && myTimer.status === 'running' && estimatedServerNowMs > 0
      ? computeInterpolatedSec(myTimer, estimatedServerNowMs)
      : myTimer
        ? myTimer.elapsedSec
        : propMyElapsedSec;

  const buildLiveOverlayMap = useCallback(
    (source: RankingData | null) => {
      const map = new Map<string, LiveMemberComputed>();
      if (!source) return map;
      for (const m of source.members) {
        if (!m.liveTimer) continue;
        const liveElapsedSec = computeInterpolatedSec(m.liveTimer, estimatedServerNowMs);
        map.set(m.studentId, {
          studentId: m.studentId,
          displayName: m.displayName,
          color: m.color,
          icon: m.icon,
          avatarUrl: m.avatarUrl || '',
          isMe: Boolean(m.isMe),
          status: m.liveTimer.status,
          elapsedSec: m.liveTimer.elapsedSec,
          accumulatedSec: m.liveTimer.accumulatedSec,
          startedAt: m.liveTimer.startedAt,
          resumedAt: m.liveTimer.resumedAt,
          isStale: m.liveTimer.isStale,
          isCapped: m.liveTimer.isCapped,
          studyNote: m.liveTimer.studyNote || '',
          studySpot: m.liveTimer.studySpot,
          sourceApp: m.liveTimer.sourceApp,
          liveElapsedSec,
          liveFlooredMinutes: Math.floor(liveElapsedSec / 60),
        });
      }
      // Merge fresher liveMembers prop entries for one-way Study Quest presence
      if (liveMembers) {
        const activeSqIds = new Set<string>();
        for (const lm of liveMembers) {
          if (lm.sourceApp !== 'studyquest') continue;
          activeSqIds.add(lm.studentId);
          const existing = map.get(lm.studentId);
          if (existing && existing.sourceApp !== 'studyquest') continue;
          const liveElapsedSec =
            lm.status === 'running' && estimatedServerNowMs > 0
              ? computeInterpolatedSec(lm, estimatedServerNowMs)
              : lm.elapsedSec;
          map.set(lm.studentId, {
            ...lm,
            liveElapsedSec,
            liveFlooredMinutes: Math.floor(liveElapsedSec / 60),
          });
        }
        if (liveLoaded) {
          for (const [id, entry] of Array.from(map.entries())) {
            if (entry.sourceApp === 'studyquest' && !activeSqIds.has(id)) {
              map.delete(id);
            }
          }
        }
      }
      const meMember = source.members.find(
        (m) => m.isMe || (currentStudentId && m.studentId === currentStudentId)
      );
      if (meMember) {
        if (myTimer) {
          const liveElapsedSec =
            myTimer.status === 'running' && estimatedServerNowMs > 0
              ? computeInterpolatedSec(myTimer, estimatedServerNowMs)
              : myTimer.elapsedSec;
          map.set(meMember.studentId, {
            studentId: meMember.studentId,
            displayName: meMember.displayName,
            color: meMember.color,
            icon: meMember.icon,
            avatarUrl: meMember.avatarUrl || '',
            isMe: true,
            status: myTimer.status,
            elapsedSec: myTimer.elapsedSec,
            accumulatedSec: myTimer.accumulatedSec,
            startedAt: myTimer.startedAt,
            resumedAt: myTimer.resumedAt,
            isStale: myTimer.isStale,
            isCapped: myTimer.isCapped,
            studyNote: myTimer.studyNote || '',
            studySpot: myTimer.studySpot,
            sourceApp: myTimer.sourceApp,
            liveElapsedSec,
            liveFlooredMinutes: Math.floor(liveElapsedSec / 60),
          });
        } else if (liveLoaded) {
          const meSqFromProp = liveMembers?.find(
            (lm) =>
              (lm.isMe || lm.studentId === meMember.studentId) && lm.sourceApp === 'studyquest'
          );
          if (meSqFromProp) {
            const liveElapsedSec =
              meSqFromProp.status === 'running' && estimatedServerNowMs > 0
                ? computeInterpolatedSec(meSqFromProp, estimatedServerNowMs)
                : meSqFromProp.elapsedSec;
            map.set(meMember.studentId, {
              ...meSqFromProp,
              isMe: true,
              liveElapsedSec,
              liveFlooredMinutes: Math.floor(liveElapsedSec / 60),
            });
          } else if (liveMembers === undefined && meMember.liveTimer?.sourceApp === 'studyquest') {
            // Keep snapshot SQ presence when liveMembers prop is not provided
          } else {
            map.delete(meMember.studentId);
          }
        }
      }
      return map;
    },
    [estimatedServerNowMs, myTimer, liveLoaded, liveMembers, currentStudentId]
  );

  // 確定スコアと同じスナップショット由来の liveTimer に、自分の最新 myTimer を即時オーバーレイ（0ms反映）
  const liveByStudentId = useMemo(
    () => (isLiveEligible ? buildLiveOverlayMap(currentData) : new Map<string, LiveMemberComputed>()),
    [isLiveEligible, buildLiveOverlayMap, currentData]
  );

  // 3D自習室はレースシートで過去期間を閲覧していても常に現在の入室状態を表示する
  const studyRoomLiveByStudentId = useMemo(
    () => buildLiveOverlayMap(weeklySourceData),
    [buildLiveOverlayMap, weeklySourceData]
  );

  const activeRunningCount = useMemo(() => {
    let count = 0;
    for (const m of liveByStudentId.values()) {
      if (m.status === 'running') count += 1;
    }
    return count;
  }, [liveByStudentId]);

  // 分単位のスコア変化のみ検知する署名（毎秒の再ソート・ランク再計算を抑制）
  const liveMinutesMap = useMemo(() => {
    const out = new Map<string, number>();
    for (const [id, m] of liveByStudentId.entries()) {
      if (m.sourceApp === 'studyquest') continue;
      if (m.liveFlooredMinutes > 0) out.set(id, m.liveFlooredMinutes);
    }
    return out;
  }, [liveByStudentId]);

  const liveMinutesKey = useMemo(() => {
    if (liveMinutesMap.size === 0) return '';
    return Array.from(liveMinutesMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, min]) => `${id}:${min}`)
      .join(',');
  }, [liveMinutesMap]);

  const stableLiveMinutes = useMemo(() => {
    const map = new Map<string, number>();
    if (!liveMinutesKey) return map;
    for (const part of liveMinutesKey.split(',')) {
      const idx = part.lastIndexOf(':');
      if (idx > 0) {
        map.set(part.slice(0, idx), Number(part.slice(idx + 1)) || 0);
      }
    }
    return map;
  }, [liveMinutesKey]);

  const standings = useMemo(() => {
    if (!currentData) return [];
    const mergedMembers = isLiveEligible
      ? currentData.members.map((m) => {
          const addMin = stableLiveMinutes.get(m.studentId) ?? 0;
          if (addMin <= 0) return m;
          return {
            ...m,
            weekMinutes: m.weekMinutes + addMin,
            weekPoints: m.weekPoints + addMin,
          };
        })
      : currentData.members;
    return computeStandings(mergedMembers, metric);
  }, [currentData, metric, isLiveEligible, stableLiveMinutes]);

  const myStanding = useMemo(() => standings.find((m) => m.isMe) ?? null, [standings]);

  // 初期スケルトン・エラーはフルブリード中央表示にするためここで分岐前に goalValue を参照できるよう後段で構築
  const studyRoomLiveMinutesKey = useMemo(() => {
    const parts: string[] = [];
    for (const [id, m] of studyRoomLiveByStudentId.entries()) {
      if (m.sourceApp === 'studyquest') continue;
      if (m.liveFlooredMinutes > 0) parts.push(`${id}:${m.liveFlooredMinutes}`);
    }
    return parts.sort().join(',');
  }, [studyRoomLiveByStudentId]);

  const stableStudyRoomLiveMinutes = useMemo(() => {
    const map = new Map<string, number>();
    if (!studyRoomLiveMinutesKey) return map;
    for (const part of studyRoomLiveMinutesKey.split(',')) {
      const idx = part.lastIndexOf(':');
      if (idx > 0) {
        map.set(part.slice(0, idx), Number(part.slice(idx + 1)) || 0);
      }
    }
    return map;
  }, [studyRoomLiveMinutesKey]);

  const studyRoomStandings = useMemo(() => {
    if (!weeklySourceData) return [];
    const mergedMembers = weeklySourceData.members.map((m) => {
      const addMin = stableStudyRoomLiveMinutes.get(m.studentId) ?? 0;
      if (addMin <= 0) return m;
      return {
        ...m,
        weekMinutes: m.weekMinutes + addMin,
        weekPoints: m.weekPoints + addMin,
      };
    });
    return computeStandings(mergedMembers, 'minutes');
  }, [weeklySourceData, stableStudyRoomLiveMinutes]);

  // 自習室では順位変動で席が入れ替わらないよう安定した順序（studentId順）に配置
  const studyRoomMembers = useMemo<StudyRoomMember[]>(() => {
    if (studyRoomStandings.length === 0) return [];
    const weeklyGoalMin =
      weeklySourceData?.currentUser?.weeklyGoalMinutes ??
      weeklySourceData?.group?.weeklyGoalMinutes ??
      120;
    const sorted = [...studyRoomStandings].sort((a, b) => a.studentId.localeCompare(b.studentId));
    return sorted.map((m) => {
      const live = studyRoomLiveByStudentId.get(m.studentId);
      return {
        studentId: m.studentId,
        displayName: m.displayName,
        color: m.color,
        icon: m.icon,
        avatarUrl: m.avatarUrl,
        avatarConfig: m.isMe && myAvatarConfig !== undefined ? myAvatarConfig : m.avatarConfig,
        deskConfig:
          m.isMe && deskProgress
            ? {
                level: deskProgress.level,
                totalMinutes: deskProgress.totalMinutes,
                equipped: deskProgress.equipped,
                roomStatus: deskProgress.roomStatus ?? null,
              }
            : m.deskConfig,
        isMe: Boolean(m.isMe),
        status: live ? live.status : 'idle',
        studySpot: live?.studySpot,
        sourceApp: live?.sourceApp,
        liveElapsedSec: live ? live.liveElapsedSec : 0,
        startedAt: live?.startedAt,
        studyNote: live?.studyNote || '',
        studyMinutes: m.weekMinutes,
        studyPoints: m.weekPoints,
        rank: m.computedRank,
        isTied: m.isTied,
        hasScore: m.hasScore,
        goalReached: m.hasScore && m.weekMinutes >= weeklyGoalMin,
      };
    });
  }, [studyRoomStandings, weeklySourceData, studyRoomLiveByStudentId, myAvatarConfig, deskProgress]);

  // 同一期間内での順位変動フィードバック
  useEffect(() => {
    if (!myStanding || !myStanding.hasScore) return;
    const prev = prevRankRef.current;
    const trackKey = `${cacheKey}:${metric}`;
    if (prev && prev.key === trackKey && prev.rank !== myStanding.computedRank) {
      const improvement = prev.rank - myStanding.computedRank;
      const timer = window.setTimeout(() => setRankDelta(improvement), 0);
      prevRankRef.current = { key: trackKey, rank: myStanding.computedRank };
      return () => window.clearTimeout(timer);
    }
    prevRankRef.current = { key: trackKey, rank: myStanding.computedRank };
    return undefined;
  }, [myStanding, cacheKey, metric]);

  const copyInviteCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 2000);
  };

  if (isInitialLoading) {
    return (
      <StudyRoomLoader
        label="自習室を準備しています"
        sublabel="メンバーとデスク配置を読み込み中"
      />
    );
  }

  if (!displayData) {
    return (
      <div className="h-full w-full flex items-center justify-center p-6 bg-canvas">
        <div className="rounded-2xl bg-card p-8 text-center max-w-md w-full shadow-card border border-line/70">
          <p className="text-danger text-sm mb-4">
            {error || (quotaExceeded ? 'データベースの利用上限に達しているため、更新を一時停止しています。' : 'データを読み込めませんでした')}
          </p>
          <button
            type="button"
            onClick={() => void fetchRanking()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-xl bg-card-subtle hover:bg-card text-ink cursor-pointer focus-visible:outline-2 focus-visible:outline-primary"
          >
            <RefreshCw size={14} />
            再読み込み
          </button>
        </div>
      </div>
    );
  }

  const { group, targetWeekStart, currentWeekStart, recentWeeks = [], studyRoomEvents = [] } = displayData;
  const isStudent = role === '生徒';
  const showStudyRoomControls = isStudent;
  const myWeeklyStanding = studyRoomStandings.find((m) => m.isMe) ?? null;
  const hasAnyScore = standings.some((m) => m.hasScore);
  const topVal = standings[0]?.metricValue ?? 0;
  const effectivePeriod: RankingPeriod = isDetailView ? 'last-week' : period;
  const savedWeeklyGoalMinutes = displayData.currentUser?.weeklyGoalMinutes ?? group.weeklyGoalMinutes ?? 120;
  const savedWeeklyGoalPoints = displayData.currentUser?.weeklyGoalPoints ?? group.weeklyGoalPoints ?? 100;
  const { scaleValue, goalValue, isGoalExceeded } = computeTrackScale(
    topVal,
    metric,
    effectivePeriod,
    savedWeeklyGoalMinutes,
    savedWeeklyGoalPoints
  );

  const openGoalEditor = () => {
    setGoalError('');
    setGoalMinutesInput(String(savedWeeklyGoalMinutes));
    setGoalPointsInput(String(savedWeeklyGoalPoints));
    setShowGoalEditor((v) => {
      const next = !v;
      if (next) setShowRules(false);
      return next;
    });
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const mins = Math.round(Number(goalMinutesInput));
    const pts = Math.round(Number(goalPointsInput));
    if (!Number.isFinite(mins) || mins < 30 || mins > 1800) {
      setGoalError('週の目標時間は30分〜30時間（1800分）の間で指定してください');
      return;
    }
    if (!Number.isFinite(pts) || pts < 30 || pts > 2000) {
      setGoalError('週の目標ポイントは30〜2000ptの間で指定してください');
      return;
    }

    setSavingGoal(true);
    setGoalError('');
    try {
      const res = await fetch('/api/ranking', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'update-goal',
          weeklyGoalMinutes: mins,
          weeklyGoalPoints: pts,
        }),
      });
      const json = (await res.json().catch(() => null)) as { error?: string; code?: string; quotaExceeded?: boolean } | null;
      if (!res.ok) {
        inspectQuotaResponse(res, json);
        setGoalError(json?.error || '目標の保存に失敗しました');
        return;
      }
      // 同一トークンのキャッシュをクリアして即時再取得
      for (const key of Array.from(rankingCache.keys())) {
        if (key.startsWith(`${token}:`)) {
          rankingCache.delete(key);
        }
      }
      setShowGoalEditor(false);
      playAppSound('heart');
      await loadSnapshot({ showError: true });
    } catch {
      setGoalError('通信エラーが発生しました');
    } finally {
      setSavingGoal(false);
    }
  };
  const goalPct = scaleValue > 0 ? Math.min(100, Math.round((goalValue / scaleValue) * 100)) : 100;
  const showMidpointLabel = !isGoalExceeded || Math.abs(goalPct - 50) >= 20;
  const leader = standings[0] ?? null;
  const second = standings[1] ?? null;
  const myBonusTotal =
    (myStanding?.weekStreakBonus || 0) +
    (myStanding?.weekPhotoBonus || 0) +
    (myStanding?.weekLiveBonus || 0);
  const myGoalReached = Boolean(myStanding && myStanding.hasScore && myStanding.metricValue >= goalValue);

  const formatMetric = (val: number) =>
    metric === 'minutes' ? formatDuration(val) : `${val}pt`;

  // 相手との差（1位は2位とのリード、2位以下は1位との差）
  const getGapInfo = (member: RankedStanding): { label: string; value: string; tone: 'gold' | 'blue' | 'muted' } => {
    if (!hasAnyScore) {
      return { label: '1位との差', value: '—', tone: 'muted' };
    }
    if (member.computedRank === 1) {
      if (member.isTied) {
        return { label: 'トップ状況', value: '同率1位', tone: 'gold' };
      }
      if (second && second.metricValue < member.metricValue) {
        return {
          label: '2位との差',
          value: `+${formatMetric(member.metricValue - second.metricValue)}`,
          tone: 'gold',
        };
      }
      return { label: 'トップ状況', value: '単独1位', tone: 'gold' };
    }
    if (!leader) return { label: '1位との差', value: '—', tone: 'muted' };
    const diff = leader.metricValue - member.metricValue;
    return {
      label: '1位まであと',
      value: formatMetric(diff),
      tone: 'blue',
    };
  };

  // ヘッダー表示用の期間テキスト（custom時は日付入力欄と重複させない）
  const periodRangeText = isDetailView
    ? `${formatWeekRange(detailWeekStart)}（週次確定）`
    : period === 'all'
      ? '全期間'
      : currentData?.rangeStart && currentData?.rangeEnd
        ? formatRangeShort(currentData.rangeStart, currentData.rangeEnd)
        : formatWeekRange(targetWeekStart);

  const shiftDetailWeek = (deltaWeeks: number) => {
    const base = detailWeekStart || targetWeekStart || currentWeekStart;
    if (!base) return;
    const next = offsetDateStr(base, deltaWeeks * 7);
    if (currentWeekStart && next >= currentWeekStart) {
      setDetailWeekStart('');
      setPeriod('this-week');
    } else {
      setDetailWeekStart(next);
    }
  };

  const visibleHistoryWeeks = showAllHistory
    ? recentWeeks
    : recentWeeks.slice(0, INITIAL_HISTORY_COUNT);

  const raceBoardData: LibraryRaceBoardData = {
    title: 'クラスレース',
    periodLabel: periodRangeText,
    goalLabel: `目標 ${formatMetric(goalValue)}`,
    goalRatio: scaleValue > 0 ? Math.min(1, goalValue / scaleValue) : 1,
    entries: standings.slice(0, 5).map((m) => {
      const live = liveByStudentId.get(m.studentId);
      return {
        studentId: m.studentId,
        displayName: m.displayName,
        color: m.color || '#6E8EA8',
        rank: m.computedRank,
        isTied: m.isTied,
        metricLabel: formatMetric(m.metricValue),
        progressRatio: scaleValue > 0 ? Math.min(1, m.metricValue / scaleValue) : 0,
        isMe: Boolean(m.isMe),
        status: live ? live.status : 'idle',
        goalReached: m.hasScore && m.metricValue >= goalValue,
      };
    }),
  };

  return (
    <div className="relative h-full w-full overflow-hidden">
      {/* メイン主役：画面全体の3Dボクセル自習室 */}
      <StudyRoomSection
        groupName={group.name}
        periodLabel={periodRangeText}
        members={studyRoomMembers}
        myStanding={
          myWeeklyStanding
            ? {
                computedRank: myWeeklyStanding.computedRank,
                isTied: myWeeklyStanding.isTied,
                hasScore: myWeeklyStanding.hasScore,
                metricValue: myWeeklyStanding.metricValue,
                totalCount: studyRoomStandings.length,
              }
            : null
        }
        serverEvents={studyRoomEvents}
        weeklyGoalMinutes={
          weeklySourceData?.group?.weeklyGoalMinutes ??
          weeklySourceData?.currentUser?.weeklyGoalMinutes ??
          120
        }
        raceBoardData={raceBoardData}
        showControls={showStudyRoomControls}
        paused={raceSheetOpen || fullscreenOpen}
        customizingDesk={deskDrawerOpen}
        selectedEditSlot={deskDrawerOpen ? selectedEditSlot : null}
        onSelectEditSlot={setSelectedEditSlot}
        pendingChestCount={deskProgress?.totalPendingChests ?? 0}
        myRoomStatus={deskProgress?.roomStatus ?? null}
        onToggleCustomizeDesk={
          isStudent
            ? () => {
                setDeskDrawerOpen((v) => {
                  const next = !v;
                  if (next) void fetchDeskProgress();
                  return next;
                });
              }
            : undefined
        }
        onFetchMemberDesk={handleFetchMemberDesk}
        onSetRoomStatus={isStudent ? handleSetRoomStatus : undefined}
        onOpenAvatarCustomize={isStudent ? () => setAvatarModalOpen(true) : undefined}
        onOpenGroupManage={onOpenGroupManage}
        rankingOptOut={Boolean(weeklySourceData?.currentUser?.rankingOptOut)}
        togglingRankingOptOut={togglingOptOut}
        onToggleRankingOptOut={
          isStudent
            ? () => {
                if (togglingOptOut) return;
                const nextOptOut = !Boolean(weeklySourceData?.currentUser?.rankingOptOut);
                setTogglingOptOut(true);
                setOptOutError('');
                void (async () => {
                  try {
                    const res = await fetch('/api/ranking', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ action: 'toggle-opt-out', optOut: nextOptOut }),
                    });
                    if (!res.ok) {
                      const json = (await res.json().catch(() => null)) as { error?: string } | null;
                      inspectQuotaResponse(res, json);
                      setOptOutError(json?.error || 'ランキング参加設定の更新に失敗しました');
                      return;
                    }
                    void fetchRanking();
                  } catch {
                    setOptOutError('通信エラーが発生しました。時間をおいて再度お試しください。');
                  } finally {
                    setTogglingOptOut(false);
                  }
                })();
              }
            : undefined
        }
        myTimer={myTimer}
        myElapsedSec={myElapsedSec}
        liveBusy={liveBusy}
        onStartLive={onStartLive}
        onPauseLive={onPauseLive}
        onResumeLive={onResumeLive}
        onFinishLive={onFinishLive}
        onCancelLive={onCancelLive}
        onUpdateLiveNote={onUpdateLiveNote}
        onUpdateLiveSpot={onUpdateLiveSpot}
        onOpenRaceSheet={() => setRaceSheetOpen(true)}
      />

      {isStudent && (
        <AvatarCustomizeModal
          open={avatarModalOpen}
          initialConfig={myAvatarConfig}
          onClose={() => setAvatarModalOpen(false)}
          onSaved={(nextConfig, message) => {
            onAvatarUpdated?.(nextConfig, message);
            void fetchRanking();
          }}
        />
      )}

      {isStudent && (
        <DeskCustomizeDrawer
          open={deskDrawerOpen}
          loading={deskLoading}
          busy={deskBusy}
          progress={deskProgress}
          isDark={theme === 'dark'}
          selectedSlot={selectedEditSlot}
          onSelectSlot={setSelectedEditSlot}
          onClose={() => setDeskDrawerOpen(false)}
          onEquip={handleEquipDeskItem}
          onOpenChest={handleOpenDeskChest}
        />
      )}

      {/* 下部から開くスライドアップシート：既存のクラスレースUIをそのまま格納 */}
      {raceSheetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="class-race-sheet-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-[2px] p-0 sm:p-4 overscroll-contain touch-none animate-fade-in"
          onClick={() => setRaceSheetOpen(false)}
        >
          <div
            ref={raceSheetRef}
            tabIndex={-1}
            className="w-full max-w-4xl max-h-[88dvh] rounded-t-3xl sm:rounded-3xl bg-canvas border border-line/80 shadow-2xl flex flex-col overflow-hidden overscroll-contain touch-auto focus:outline-none"
            onClick={(e) => e.stopPropagation()}
          >
            {/* シートヘッダー（固定） */}
            <div className="flex items-center justify-between gap-2 px-4 sm:px-6 py-3.5 bg-card border-b border-line/70 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <Trophy size={17} className="text-amber-500 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <h2
                    id="class-race-sheet-title"
                    className="m-0 text-sm sm:text-base font-extrabold text-ink tracking-tight truncate"
                  >
                    クラスレース・順位表
                  </h2>
                  <p className="m-0 text-[11px] font-semibold text-muted font-numbers tabular-nums truncate">
                    {group.name} · {periodRangeText}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setFullscreenOpen(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-card-subtle hover:bg-line/70 text-xs font-bold text-ink transition-colors cursor-pointer"
                  title="レースを全画面で表示"
                >
                  <Maximize2 size={13} />
                  <span className="hidden sm:inline">全画面レース</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRaceSheetOpen(false)}
                  className="grid size-8 place-items-center rounded-xl text-muted hover:text-ink hover:bg-card-subtle transition-colors cursor-pointer"
                  aria-label="閉じる"
                >
                  <X size={17} />
                </button>
              </div>
            </div>

            {/* シート本体（スクロール可能） */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 sm:space-y-6">
              {/* 過去週の詳細ビュー用ナビゲーションバー */}
              {isDetailView && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-card px-4 py-3 shadow-card">
                  <button
                    type="button"
                    onClick={() => {
                      setDetailWeekStart('');
                      setPeriod('this-week');
                      setRankDelta(0);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-primary hover:underline cursor-pointer focus-visible:outline-2 focus-visible:outline-primary rounded-md px-1 py-0.5"
                  >
                    <ArrowLeft size={15} />
                    <span>今週のレースに戻る</span>
                  </button>

                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => shiftDetailWeek(-1)}
                      className="grid size-8 place-items-center rounded-xl text-muted hover:text-ink hover:bg-card-subtle active:scale-95 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-primary"
                      title="前の週を見る"
                      aria-label="前の週を見る"
                    >
                      <ChevronLeft size={16} />
                    </button>
                    <span className="px-2.5 text-xs sm:text-sm font-bold font-numbers text-ink tabular-nums">
                      {formatWeekRange(detailWeekStart)}
                      <span className="ml-1.5 text-[11px] font-semibold text-muted">確定</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => shiftDetailWeek(1)}
                      className="grid size-8 place-items-center rounded-xl text-muted hover:text-ink hover:bg-card-subtle active:scale-95 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-primary"
                      title="次の週を見る"
                      aria-label="次の週を見る"
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </div>
              )}

              {/* ヘッダー：期間・比較軸・ツール */}
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <h3 className="text-base sm:text-lg font-extrabold text-ink tracking-tight m-0 truncate">
                        {group.name}
                      </h3>
                      {activeRunningCount > 0 && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-reward-soft text-reward-ink text-xs font-bold">
                          <span className="relative flex size-2" aria-hidden="true">
                            <span className="live-ping absolute inline-flex h-full w-full rounded-full bg-reward opacity-75" />
                            <span className="relative inline-flex rounded-full size-2 bg-reward" />
                          </span>
                          <span>{activeRunningCount}人が入室中</span>
                        </span>
                      )}
                    </div>
                    {(isDetailView || period !== 'custom') && (
                      isPeriodLoading && !isDetailView && period !== 'all' ? (
                        <span
                          aria-label="期間を読み込み中"
                          className="mt-1 block h-4 w-24 rounded-md bg-card-subtle animate-pulse"
                        />
                      ) : (
                        <p className="m-0 mt-0.5 text-xs sm:text-sm font-semibold text-muted font-numbers tabular-nums">
                          {periodRangeText}
                        </p>
                      )
                    )}
                  </div>

                  {/* ツール群 */}
                  <div className="flex items-center gap-0.5 shrink-0">
                    {role === '先生' && group.inviteCode && (
                      <button
                        type="button"
                        onClick={() => copyInviteCode(group.inviteCode!)}
                        className="inline-flex items-center gap-1.5 mr-1 px-2.5 py-1.5 text-xs font-semibold rounded-xl bg-card-subtle/70 hover:bg-card-subtle text-ink transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-primary"
                        title="招待コードをコピー"
                      >
                        {copiedInvite ? (
                          <>
                            <Check size={13} className="text-reward" />
                            <span>コピー済</span>
                          </>
                        ) : (
                          <>
                            <Copy size={13} className="text-muted" />
                            <span className="font-mono text-primary font-bold">{group.inviteCode}</span>
                          </>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setShowRules((v) => {
                          const next = !v;
                          if (next) setShowGoalEditor(false);
                          return next;
                        });
                      }}
                      className={`grid size-9 place-items-center rounded-xl transition-all cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-primary ${showRules
                          ? 'bg-primary-soft text-primary-ink'
                          : 'text-muted hover:text-ink hover:bg-card-subtle'
                        }`}
                      title="ポイントルール"
                      aria-label="ポイントルール"
                      aria-expanded={showRules}
                    >
                      <Info size={16} />
                    </button>

                    <button
                      type="button"
                      onClick={() => void fetchRanking()}
                      className="grid size-9 place-items-center rounded-xl text-muted hover:text-ink hover:bg-card-subtle transition-all cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-primary"
                      title="最新の状態に更新"
                      aria-label="更新"
                    >
                      <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
                    </button>
                  </div>
                </div>

        {/* 2段目：期間・比較軸 */}
        <div className="flex flex-wrap items-center gap-2">
          {!isDetailView && (
            <GlideSelect
              ariaLabel="比較期間を選択"
              value={period}
              onChange={(val) => {
                setPeriod(val as RankingPeriod);
                setRankDelta(0);
              }}
              size="sm"
              radius={10}
              menuWidth={156}
              surfaceColor="var(--card)"
              highlightColor="var(--card-subtle)"
              textColor="var(--text)"
              accentColor="var(--primary)"
              options={PERIOD_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
            />
          )}

          <div
            role="radiogroup"
            aria-label="比較する指標"
            className="inline-flex items-center p-0.5 rounded-xl bg-card-subtle text-xs font-bold"
          >
            {(
              [
                { value: 'points', label: 'ポイント' },
                { value: 'minutes', label: '勉強時間' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={metric === opt.value}
                onClick={() => {
                  setMetric(opt.value);
                  setRankDelta(0);
                }}
                className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-primary ${metric === opt.value
                    ? 'bg-card text-ink shadow-subtle'
                    : 'text-muted hover:text-ink'
                  }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={openGoalEditor}
            aria-expanded={showGoalEditor}
            title="自分の週間目標を変更"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold font-numbers transition-all cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-primary ${showGoalEditor
                ? 'border-primary/40 bg-primary-soft text-primary-ink'
                : 'border-line/80 bg-card text-muted hover:border-line-strong hover:text-ink'
              }`}
          >
            <Target size={13} className="text-primary shrink-0" aria-hidden="true" />
            <span>目標 {formatMetric(goalValue)}</span>
          </button>
        </div>

        {/* 期間指定コントロール（custom 選択時のみリッチなカレンダーピッカーを表示） */}
        {!isDetailView && period === 'custom' && (
          <DateRangePicker
            startDate={customStart}
            endDate={customEnd}
            maxDate={todayStr}
            onChange={(nextStart, nextEnd) => {
              setCustomStart(nextStart);
              setCustomEnd(nextEnd);
            }}
            presets={[
              { label: '過去2日', start: offsetDateStr(todayStr, -1), end: todayStr },
              { label: '過去7日', start: offsetDateStr(todayStr, -6), end: todayStr },
              { label: '過去14日', start: offsetDateStr(todayStr, -13), end: todayStr },
              { label: '今月1日〜今日', start: `${todayStr.slice(0, 7)}-01`, end: todayStr },
            ]}
          />
        )}

        {/* 週の目標設定パネル */}
        {showGoalEditor && (
          <form
            onSubmit={handleSaveGoal}
            className="rounded-2xl border border-line bg-card p-4 shadow-card space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-ink">
                <Target size={14} className="text-primary" />
                <span>{isStudent ? 'あなたの週間目標を設定' : '表示用の週間目標を設定'}</span>
              </div>
              <span className="text-[11px] text-muted">
                個人設定・月間などは自動で3倍になります
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* 週の目標時間 */}
              <div className="space-y-1.5">
                <label htmlFor="race-goal-minutes" className="block text-[11px] font-bold text-muted">
                  勉強時間の目標（週あたり）
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: '1時間', val: 60 },
                    { label: '2時間', val: 120 },
                    { label: '3時間', val: 180 },
                    { label: '5時間', val: 300 },
                    { label: '10時間', val: 600 },
                  ].map((p) => (
                    <button
                      key={p.val}
                      type="button"
                      onClick={() => setGoalMinutesInput(String(p.val))}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold font-numbers transition-all cursor-pointer ${Number(goalMinutesInput) === p.val
                          ? 'bg-primary text-white'
                          : 'bg-card-subtle text-muted hover:text-ink'
                        }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2 pt-0.5">
                  <input
                    id="race-goal-minutes"
                    type="number"
                    min={30}
                    max={1800}
                    step={10}
                    value={goalMinutesInput}
                    onChange={(e) => setGoalMinutesInput(e.target.value)}
                    className="w-24 px-2.5 py-1.5 rounded-xl border border-line bg-card text-sm font-bold font-numbers text-ink focus:outline-none focus:border-primary"
                  />
                  <span className="text-xs font-semibold text-muted font-numbers">
                    分（{Number(goalMinutesInput) >= 30 ? formatDuration(Math.round(Number(goalMinutesInput))) : '—'}）
                  </span>
                </div>
              </div>

              {/* 週の目標ポイント */}
              <div className="space-y-1.5">
                <label htmlFor="race-goal-points" className="block text-[11px] font-bold text-muted">
                  ポイントの目標（週あたり）
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[100, 150, 200, 300, 500].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setGoalPointsInput(String(val))}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold font-numbers transition-all cursor-pointer ${Number(goalPointsInput) === val
                          ? 'bg-primary text-white'
                          : 'bg-card-subtle text-muted hover:text-ink'
                        }`}
                    >
                      {val}pt
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2 pt-0.5">
                  <input
                    id="race-goal-points"
                    type="number"
                    min={30}
                    max={2000}
                    step={10}
                    value={goalPointsInput}
                    onChange={(e) => setGoalPointsInput(e.target.value)}
                    className="w-24 px-2.5 py-1.5 rounded-xl border border-line bg-card text-sm font-bold font-numbers text-ink focus:outline-none focus:border-primary"
                  />
                  <span className="text-xs font-semibold text-muted font-numbers">pt</span>
                </div>
              </div>
            </div>

            {goalError && (
              <p className="m-0 text-xs font-semibold text-danger">{goalError}</p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={savingGoal}
                onClick={() => setShowGoalEditor(false)}
                className="px-3.5 py-1.5 rounded-xl text-xs font-bold text-muted hover:text-ink hover:bg-card-subtle transition-colors cursor-pointer"
              >
                キャンセル
              </button>
              <button
                type="submit"
                disabled={savingGoal}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-primary-fill !text-white text-xs font-bold hover:bg-primary-hover active:scale-95 transition-all shadow-subtle cursor-pointer disabled:opacity-50"
              >
                <Check size={13} strokeWidth={2.6} className="!text-white" />
                <span className="!text-white">{savingGoal ? '保存中…' : '目標を保存'}</span>
              </button>
            </div>
          </form>
        )}

        {/* 開閉式ルールガイド */}
        {showRules && (
          <div className="px-4 py-3 rounded-2xl bg-card-subtle/75 space-y-2.5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="flex items-center gap-2 text-ink">
                <Clock size={14} className="text-primary shrink-0" />
                <span>勉強時間: <strong className="font-numbers">1分 = 1pt</strong></span>
              </div>
              <div className="flex items-center gap-2 text-ink">
                <Flame size={14} className="text-amber-500 shrink-0" />
                <span>
                  連続ブースト（1日10分+）:{' '}
                  <strong className="font-numbers">2日 ×1.1 / 3日 ×1.2 / 5日〜 ×1.3</strong>
                </span>
              </div>
              <div className="flex items-center gap-2 text-ink">
                <Camera size={14} className="text-reward shrink-0" />
                <span>写真提出: <strong className="font-numbers">+3pt/日</strong></span>
              </div>
              <div className="flex items-center gap-2 text-ink">
                <Timer size={14} className="text-emerald-500 shrink-0" />
                <span>ライブ計測（15分+）: <strong className="font-numbers">+3pt/日</strong></span>
              </div>
            </div>
            <p className="m-0 text-[11px] font-medium text-muted">
              連続ブーストは 1日上限 120分まで適用・1日休みなら1段階ダウンで維持（2日連続休みでリセット）。目標 {formatMetric(goalValue)} は目安の到達ラインです。
            </p>
          </div>
        )}
      </div>

      {/* クラスレース（これまでの積み上げ）サマリーカード */}
      {isStudent && isPeriodLoading ? (
        <SummaryCardSkeleton />
      ) : isStudent && myStanding ? (
        <section aria-label="あなたの成績サマリー" className="rounded-2xl bg-card p-5 sm:p-6 shadow-card">
          {/* 上段：主役KPI 2列（現在順位・1位との差） */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 sm:gap-6 items-end">
            {/* 1. 現在順位 */}
            <div>
              <span className="block text-xs font-semibold text-muted mb-1.5">
                {isDetailView ? '確定順位' : '現在順位'}
              </span>
              <div className="flex items-baseline gap-2">
                {myStanding.computedRank === 1 && myStanding.hasScore && (
                  <Crown size={22} className="text-amber-500 self-center shrink-0" aria-hidden="true" />
                )}
                <span
                  className={`text-3xl sm:text-4xl font-extrabold font-numbers tabular-nums tracking-tight leading-none ${myStanding.computedRank === 1 && myStanding.hasScore
                      ? 'text-amber-700 dark:text-amber-300'
                      : 'text-ink'
                    }`}
                >
                  {formatRankText(myStanding.computedRank, myStanding.isTied, hasAnyScore)}
                </span>
                <span className="text-xs sm:text-sm font-semibold text-muted font-numbers">
                  / {standings.length}人
                </span>
                {rankDelta > 0 && (
                  <m.span
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-primary-soft text-primary-ink text-[11px] font-bold self-center"
                  >
                    <ArrowUpRight size={12} />
                    {rankDelta}UP
                  </m.span>
                )}
              </div>
            </div>

            {/* 2. 1位との差（1位は2位とのリード） */}
            {(() => {
              const gap = getGapInfo(myStanding);
              return (
                <div className="sm:border-l sm:border-line/50 sm:pl-6">
                  <span className="block text-xs font-semibold text-muted mb-1.5">
                    {gap.label}
                  </span>
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-2xl sm:text-3xl font-extrabold font-numbers tabular-nums tracking-tight leading-none ${gap.tone === 'gold'
                          ? 'text-amber-700 dark:text-amber-300'
                          : gap.tone === 'blue'
                            ? 'text-ink'
                            : 'text-muted'
                        }`}
                    >
                      {gap.value}
                    </span>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* 下段：ポイント内訳（学習時間＋連続学習ボーナス＋写真提出ボーナス）と目標達成 */}
          <div className="mt-5 pt-3.5 border-t border-line/50 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm font-numbers tabular-nums">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-muted">
              <span className="inline-flex items-center gap-1.5">
                <Clock size={14} className="text-primary shrink-0" aria-hidden="true" />
                <span>学習時間</span>
                <strong className="text-ink font-bold">{formatDuration(myStanding.weekMinutes)}</strong>
                {metric === 'points' && (
                  <span className="text-xs text-muted">（{myStanding.weekMinutes}pt）</span>
                )}
              </span>

              {myBonusTotal > 0 ? (
                <>
                  {myStanding.weekStreakBonus > 0 && (
                    <span
                      className="inline-flex items-center gap-1.5"
                      title="1日10分以上の連続学習による倍率ブースト（×1.1〜×1.3・上限120分/日・1日セーフティ付き）"
                    >
                      <Flame size={14} className="text-amber-500 shrink-0" aria-hidden="true" />
                      <span>
                        連続ブースト
                        {(myStanding.currentMultiplier || 1) > 1
                          ? `（×${(myStanding.currentMultiplier || 1).toFixed(1)}）`
                          : ''}
                      </span>
                      <strong className="text-ink font-bold">+{myStanding.weekStreakBonus}pt</strong>
                    </span>
                  )}
                  {(myStanding.weekPhotoBonus || 0) > 0 && (
                    <span
                      className="inline-flex items-center gap-1.5"
                      title="写真付き記録の提出によるボーナス（+3pt/日）"
                    >
                      <Camera size={14} className="text-reward shrink-0" aria-hidden="true" />
                      <span>写真提出</span>
                      <strong className="text-ink font-bold">+{myStanding.weekPhotoBonus}pt</strong>
                    </span>
                  )}
                  {(myStanding.weekLiveBonus || 0) > 0 && (
                    <span
                      className="inline-flex items-center gap-1.5"
                      title="ライブタイマーで15分以上計測した記録によるボーナス（+3pt/日）"
                    >
                      <Timer size={14} className="text-emerald-500 shrink-0" aria-hidden="true" />
                      <span>ライブ計測</span>
                      <strong className="text-ink font-bold">+{myStanding.weekLiveBonus}pt</strong>
                    </span>
                  )}
                </>
              ) : (
                <span className="inline-flex items-center gap-1.5">
                  <Flame size={14} className="text-muted shrink-0" aria-hidden="true" />
                  <span>ボーナス</span>
                  <strong className="text-ink font-bold">0pt</strong>
                </span>
              )}
            </div>

            {myGoalReached && (
              <m.span
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.25 }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-bold"
              >
                <CheckCircle2 size={13} aria-hidden="true" />
                <span>
                  目標 {formatMetric(goalValue)} 達成
                  {myStanding.metricValue > goalValue
                    ? `（+${formatMetric(myStanding.metricValue - goalValue)}）`
                    : ''}
                </span>
              </m.span>
            )}
          </div>
        </section>
      ) : null}

      {/* メイン主役：レーストラック */}
      {error && !currentData ? (
        <div className="rounded-2xl bg-card p-8 text-center shadow-card">
          <p className="text-danger text-sm mb-4">{error}</p>
          <button
            type="button"
            onClick={() => void fetchRanking()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-xl bg-card-subtle hover:bg-card text-ink cursor-pointer focus-visible:outline-2 focus-visible:outline-primary"
          >
            <RefreshCw size={14} />
            再読み込み
          </button>
        </div>
      ) : isPeriodLoading ? (
        <RaceTrackSkeleton laneCount={displayData.members.length || 3} />
      ) : standings.length === 0 ? (
        <div className="rounded-2xl bg-card py-16 text-center text-muted text-sm shadow-card">
          <p className="m-0">まだ参加メンバーがいません</p>
        </div>
      ) : (
        <section
          aria-label="クラスレース進行トラック"
          className={`rounded-2xl bg-card shadow-card overflow-hidden transition-opacity ${isRefreshing ? 'opacity-65' : ''}`}
        >
          {/* トラック目盛りヘッダー（START・目標/中間・上限をガイドライン位置と完全一致させる） */}
          <div className="grid grid-cols-1 sm:grid-cols-[172px_1fr_156px] items-center bg-card-subtle/75 px-4 sm:px-6 py-2.5 text-xs font-semibold text-muted font-numbers tabular-nums">
            <span className="hidden sm:block text-ink/80">メンバー</span>
            <div className="relative h-5 mx-4 sm:mx-5">
              <span className="absolute left-0 top-1/2 -translate-y-1/2 font-bold text-ink">
                START
              </span>
              {isGoalExceeded ? (
                <>
                  <span
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 inline-flex items-center gap-1 font-bold text-amber-700 dark:text-amber-300 whitespace-nowrap"
                    style={{ left: `${goalPct}%` }}
                  >
                    <Flag size={11} className="shrink-0" aria-hidden="true" />
                    <span>目標 {formatMetric(goalValue)}</span>
                  </span>
                  {showMidpointLabel && (
                    <span className="hidden md:inline absolute left-1/2 top-1/2 -translate-y-1/2 -translate-x-1/2 font-semibold text-muted whitespace-nowrap">
                      中間 {formatMetric(Math.round(scaleValue * 0.5))}
                    </span>
                  )}
                  <span className="absolute right-0 top-1/2 -translate-y-1/2 font-bold text-ink/80 whitespace-nowrap">
                    上限 {formatMetric(scaleValue)}
                  </span>
                </>
              ) : (
                <>
                  <span className="absolute left-1/2 top-1/2 -translate-y-1/2 -translate-x-1/2 font-semibold text-muted whitespace-nowrap">
                    中間 {formatMetric(Math.round(scaleValue * 0.5))}
                  </span>
                  <span className="absolute right-0 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 font-bold text-primary whitespace-nowrap">
                    <Flag size={11} className="shrink-0" aria-hidden="true" />
                    <span>目標 {formatMetric(goalValue)}</span>
                  </span>
                </>
              )}
            </div>
            <span className="hidden sm:block text-right text-ink/80">
              {metric === 'minutes' ? '時間 / 進捗' : 'ポイント / 進捗'}
            </span>
          </div>

          {/* 各プレイヤーのレーン */}
          <div className="divide-y divide-line/50">
            {standings.map((member) => {
              const rawRatio = scaleValue > 0 ? Math.min(1, member.metricValue / scaleValue) : 0;
              const barPct = Number((rawRatio * 100).toFixed(2));
              const progressPct = Math.round(rawRatio * 100);
              const reachedGoal = member.hasScore && member.metricValue >= goalValue;
              const isFirst = member.computedRank === 1 && member.hasScore;
              const liveMember = liveByStudentId.get(member.studentId) ?? null;
              const isLiveRunning = liveMember?.status === 'running';
              const isLivePaused = Boolean(liveMember && !isLiveRunning);
              const lapInfo = liveMember ? getLapProgress(liveMember.liveElapsedSec) : null;
              const liveDelta = liveMember?.liveFlooredMinutes ?? 0;

              // 統一カラーシステム: ブルー=自分 / グリーン=相手（1位はゴールドアクセント）
              const barColor = member.isMe ? 'var(--primary)' : 'var(--reward)';

              return (
                <div
                  key={member.studentId}
                  className={`relative px-4 sm:px-6 py-4 sm:py-5 transition-colors ${member.isMe
                      ? 'bg-primary-soft/20'
                      : isLiveRunning
                        ? 'bg-reward-soft/25'
                        : 'hover:bg-card-subtle/35'
                    }`}
                >
                  {/* 自分のレーン左端アクセント（ブルー） */}
                  {member.isMe && (
                    <span
                      className="absolute inset-y-2.5 left-0 w-1 rounded-r bg-primary"
                      aria-hidden="true"
                    />
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-[172px_1fr_156px] items-center gap-3 sm:gap-5">
                    {/* 1列目：順位・メンバー名・目標達成・勉強中バッジ */}
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`inline-flex items-center gap-1 min-w-[46px] text-xs sm:text-sm font-extrabold font-numbers tabular-nums shrink-0 ${isFirst ? 'text-amber-700 dark:text-amber-300' : 'text-muted'
                              }`}
                          >
                            {isFirst && <Crown size={15} className="shrink-0" aria-hidden="true" />}
                            <span>{formatRankText(member.computedRank, member.isTied, hasAnyScore)}</span>
                          </span>

                          <span className="font-bold text-sm sm:text-[15px] text-ink truncate">
                            {member.displayName}
                          </span>

                          {member.isMe && (
                            <span className="px-1.5 py-0.5 rounded-md bg-primary-soft text-primary-ink text-[11px] font-bold shrink-0">
                              あなた
                            </span>
                          )}
                        </div>

                        {(liveMember || reachedGoal) && (
                          <div className="mt-1 ml-[54px] flex flex-wrap items-center gap-1.5 min-w-0">
                            {liveMember && (
                              isLiveRunning ? (
                                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-reward-soft text-reward-ink text-[11px] font-bold font-numbers tabular-nums">
                                  <span className="relative flex size-1.5 shrink-0" aria-hidden="true">
                                    <span className="live-ping absolute inline-flex h-full w-full rounded-full bg-reward opacity-75" />
                                    <span className="relative inline-flex rounded-full size-1.5 bg-reward" />
                                  </span>
                                  <span>勉強中 {formatTimerClock(liveMember.liveElapsedSec)}</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-bold font-numbers tabular-nums">
                                  <span>一時停止 {formatTimerClock(liveMember.liveElapsedSec)}</span>
                                </span>
                              )
                            )}
                            {reachedGoal && (
                              <span
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-bold"
                                title={`目標 ${formatMetric(goalValue)} 達成`}
                              >
                                <Flag size={10} aria-hidden="true" />
                                <span>目標達成</span>
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* モバイル用スコア・進捗率 */}
                      <div className="flex sm:hidden items-baseline gap-1.5 font-numbers tabular-nums shrink-0">
                        <span className={`text-base font-extrabold ${member.isMe ? 'text-primary' : 'text-ink'}`}>
                          {formatMetric(member.metricValue)}
                        </span>
                        {liveDelta > 0 && (
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[11px] font-extrabold ${member.isMe
                                ? 'bg-primary-soft text-primary-ink'
                                : 'bg-reward-soft text-reward-ink'
                              }`}
                          >
                            +{metric === 'minutes' ? `${liveDelta}分` : `${liveDelta}pt`}
                          </span>
                        )}
                        <span className="text-xs font-bold text-muted">
                          {progressPct}%
                        </span>
                      </div>
                    </div>

                    {/* 2列目：ワイドレーストラック＋進行バー＋アバター */}
                    <div className="relative h-12 flex items-center px-4 sm:px-5">
                      {/* START / 50% / 目標 / 上限 ガイドライン */}
                      <div className="absolute inset-y-1 left-4 right-4 sm:left-5 sm:right-5 pointer-events-none">
                        {/* START ライン */}
                        <div className="absolute inset-y-0 left-0 border-l-2 border-line-strong/80" />
                        {/* 50% 中間ライン（目標ラインと重ならない場合のみ描画） */}
                        {(!isGoalExceeded || goalPct !== 50) && (
                          <div className="absolute inset-y-0 left-1/2 border-l border-dashed border-line-strong/65" />
                        )}
                        {/* 目標超過時の目標ライン（goalValue < scaleValue のとき） */}
                        {isGoalExceeded && (
                          <div
                            className="absolute inset-y-0 border-l-2 border-dashed border-amber-500/75"
                            style={{ left: `${goalPct}%` }}
                            title={`目標 ${formatMetric(goalValue)}`}
                          />
                        )}
                        {/* GOAL / 上限ライン */}
                        <div
                          className={`absolute inset-y-0 right-0 border-l-2 ${!isGoalExceeded && reachedGoal
                              ? 'border-amber-500/85'
                              : 'border-line-strong/80'
                            }`}
                        />
                      </div>

                      {/* 落ち着いたトラックレール + 明確なソリッド進行ライン */}
                      <div className="relative w-full h-2.5 rounded-full bg-card-subtle">
                        <m.div
                          initial={{ width: 0 }}
                          animate={{ width: `${barPct}%` }}
                          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                          className={`absolute inset-y-0 left-0 rounded-full ${isLiveRunning ? 'live-shimmer' : ''}`}
                          style={{ backgroundColor: barColor }}
                        />

                        {/* 進行位置のプレイヤーアバター */}
                        <m.div
                          initial={{ left: '0%' }}
                          animate={{ left: `${barPct}%` }}
                          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 z-10"
                        >
                          <div className="relative size-10 grid place-items-center">
                            {isLiveRunning && (
                              <>
                                <span
                                  className="pointer-events-none absolute left-1 top-1/2 -translate-y-1/2"
                                  aria-hidden="true"
                                >
                                  {[
                                    { y: '-6px', delay: '0s', size: 'size-[5px]' },
                                    { y: '5px', delay: '0.42s', size: 'size-1' },
                                    { y: '-2px', delay: '0.85s', size: 'size-[4.5px]' },
                                    { y: '2px', delay: '1.28s', size: 'size-[3.5px]' },
                                  ].map((p, idx) => (
                                    <span
                                      key={idx}
                                      className={`live-trail-particle absolute left-0 top-0 rounded-full ${p.size}`}
                                      style={{
                                        backgroundColor: barColor,
                                        color: barColor,
                                        animationDelay: p.delay,
                                        ['--trail-y' as string]: p.y,
                                      }}
                                    />
                                  ))}
                                </span>
                                <span
                                  className="live-avatar-glow absolute inset-0 rounded-full pointer-events-none"
                                  style={{ ['--glow-color' as string]: barColor }}
                                  aria-hidden="true"
                                />
                              </>
                            )}
                            {isFirst && (
                              <span
                                className="absolute -top-3.5 left-1/2 -translate-x-1/2 text-amber-500"
                                aria-hidden="true"
                              >
                                <Crown size={12} className="fill-amber-500/20" />
                              </span>
                            )}
                            <StudentAvatar
                              avatarUrl={member.avatarUrl}
                              icon={member.icon}
                              color={member.isMe ? '#3B82F6' : member.color}
                              name={member.displayName}
                              size="md"
                              shape="circle"
                              className={`!ring-2 ${isLivePaused
                                  ? '!ring-amber-500/80'
                                  : member.isMe
                                    ? '!ring-primary'
                                    : isLiveRunning
                                      ? '!ring-reward'
                                      : isFirst
                                        ? '!ring-amber-500'
                                        : '!ring-reward/70'
                                } shadow-card`}
                            />
                          </div>
                        </m.div>
                      </div>
                    </div>

                    {/* 3列目：ポイント（または時間）と進捗率 */}
                    <div className="hidden sm:flex flex-col items-end justify-center gap-0.5 font-numbers tabular-nums">
                      <div className="flex items-baseline gap-1.5">
                        {liveDelta > 0 && (
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[11px] font-extrabold self-center ${member.isMe
                                ? 'bg-primary-soft text-primary-ink'
                                : 'bg-reward-soft text-reward-ink'
                              }`}
                            title="今回のライブ計測による加算"
                          >
                            +{metric === 'minutes' ? `${liveDelta}分` : `${liveDelta}pt`}
                          </span>
                        )}
                        <span className={`text-lg font-extrabold tracking-tight leading-none ${member.isMe ? 'text-primary' : 'text-ink'}`}>
                          {metric === 'minutes' ? (
                            formatDuration(member.weekMinutes)
                          ) : (
                            <>
                              <CountUp
                                key={`${cacheKey}-${member.studentId}`}
                                to={member.weekPoints}
                                duration={0.5}
                                trigger="load"
                              />
                              <span className="text-xs font-bold text-muted ml-0.5">pt</span>
                            </>
                          )}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 text-xs font-semibold text-muted">
                        <span>
                          {metric === 'points'
                            ? formatDuration(member.weekMinutes)
                            : `${member.weekPoints}pt`}
                        </span>
                        <span className="text-line-strong" aria-hidden="true">·</span>
                        <span className="font-bold text-ink/75">{progressPct}%</span>
                      </div>
                    </div>
                  </div>

                  {/* 勉強中メンバーのみ：30分周回のスリムな1行バー（数時間差でも1分=3.3%ずつ前進） */}
                  {liveMember && lapInfo && (
                    <div className="mt-2 grid grid-cols-1 sm:grid-cols-[172px_1fr_156px] items-center gap-1.5 sm:gap-5">
                      <span className="hidden sm:block" aria-hidden="true" />
                      <div className="flex items-center gap-2.5 px-4 sm:px-5 text-[11px] font-bold font-numbers tabular-nums">
                        <span
                          className={`shrink-0 px-1.5 py-0.5 rounded-md ${member.isMe
                              ? 'bg-primary-soft text-primary-ink'
                              : 'bg-reward-soft text-reward-ink'
                            }`}
                          title="30分で1周"
                        >
                          LAP {lapInfo.lapNumber}
                        </span>
                        <div className="relative flex-1 h-1.5 rounded-full bg-card-subtle overflow-hidden">
                          {/* 5分ごとの目盛り */}
                          {[1, 2, 3, 4, 5].map((tick) => (
                            <span
                              key={tick}
                              className="absolute inset-y-0 w-px bg-card/90 z-10 pointer-events-none"
                              style={{ left: `${(tick / 6) * 100}%` }}
                              aria-hidden="true"
                            />
                          ))}
                          <div
                            className={`h-full rounded-full transition-[width] duration-700 ease-linear ${isLiveRunning ? 'live-shimmer' : ''
                              }`}
                            style={{
                              width: `${Math.max(2, lapInfo.lapProgressPct)}%`,
                              backgroundColor: barColor,
                            }}
                          />
                        </div>
                        <span className="shrink-0 text-muted">
                          <span className="text-ink">{formatTimerClock(lapInfo.lapElapsedSec)}</span>
                          <span className="font-semibold"> / 30:00</span>
                        </span>
                      </div>
                      {member.isMe && isLiveRunning ? (
                        <span className="hidden sm:inline-flex items-center justify-end gap-1.5 text-[11px] font-bold text-primary-ink">
                          <span>次の+1分</span>
                          <span className="inline-block w-12 h-1.5 rounded-full bg-card-subtle overflow-hidden">
                            <span
                              className="block h-full bg-primary transition-[width] duration-700 ease-linear"
                              style={{ width: `${lapInfo.minuteProgressPct}%` }}
                            />
                          </span>
                        </span>
                      ) : (
                        <span className="hidden sm:block text-right text-[11px] font-semibold text-muted font-numbers">
                          今回 +{liveMember.liveFlooredMinutes}分
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 過去の週次レース履歴（比較期間とは明確に区別して表示） */}
      {recentWeeks.length > 0 && (
        <section aria-label="過去の週次レース履歴" className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
            <h3 className="m-0 text-sm sm:text-base font-extrabold text-ink flex items-center gap-2">
              <History size={16} className="text-primary" />
              <span>過去の週次レース履歴</span>
            </h3>
            <span className="text-xs text-muted">毎週月曜〜日曜の確定結果・タップで詳細へ</span>
          </div>

          <div className="rounded-2xl bg-card shadow-card overflow-hidden divide-y divide-line/50">
            {visibleHistoryWeeks.map((week) => {
              const isSelected = isDetailView && week.weekStart === detailWeekStart;
              const hasRecords = week.totalPoints > 0 && Boolean(week.winner);

              if (!hasRecords) {
                return (
                  <div
                    key={week.weekStart}
                    className="w-full px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2 min-w-[116px] sm:min-w-[140px] shrink-0">
                      <span className="text-xs sm:text-sm font-semibold font-numbers tabular-nums text-muted">
                        {formatWeekRange(week.weekStart)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <span className="text-xs font-medium text-muted">記録なし</span>
                    </div>
                    <span className="text-xs text-muted shrink-0" aria-hidden="true">—</span>
                  </div>
                );
              }

              return (
                <button
                  key={week.weekStart}
                  type="button"
                  onClick={() => {
                    setDetailWeekStart(week.weekStart);
                    setRankDelta(0);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`group w-full text-left px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 transition-colors cursor-pointer active:bg-card-subtle focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-primary ${isSelected
                      ? 'bg-primary-soft/35'
                      : 'hover:bg-card-subtle/60'
                    }`}
                >
                  {/* 期間（視認性を維持） */}
                  <div className="flex items-center gap-2 min-w-[116px] sm:min-w-[140px] shrink-0">
                    <span className="text-xs sm:text-sm font-bold font-numbers tabular-nums text-ink">
                      {formatWeekRange(week.weekStart)}
                    </span>
                    {isSelected && (
                      <span className="px-2 py-0.5 rounded-md bg-primary-fill text-white text-[11px] font-bold">
                        表示中
                      </span>
                    )}
                  </div>

                  {/* 1位の結果 */}
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    {week.winner && (
                      <>
                        <Crown size={14} className="text-amber-500 shrink-0" aria-hidden="true" />
                        <StudentAvatar
                          avatarUrl={week.winner.avatarUrl}
                          color={week.winner.color}
                          name={week.winner.displayName}
                          size="xs"
                          shape="circle"
                        />
                        <span className="text-xs sm:text-sm font-bold text-ink truncate">
                          {week.winner.displayName}
                          {week.winner.isTied ? ' ほか' : ''}
                        </span>
                        <span className="text-xs sm:text-sm font-bold font-numbers tabular-nums text-muted shrink-0">
                          {week.winner.weekPoints}pt
                        </span>
                      </>
                    )}
                  </div>

                  {/* 自分の順位とポイント + 詳細導線 */}
                  <div className="flex items-center gap-2.5 shrink-0 font-numbers tabular-nums">
                    {isStudent && week.myRank && (
                      <span
                        className={`text-xs sm:text-sm font-extrabold ${week.myRank === 1
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'text-primary'
                          }`}
                      >
                        {formatRankText(week.myRank, Boolean(week.myTied), true)}
                        <span className="text-ink font-semibold ml-1.5">{week.myPoints}pt</span>
                      </span>
                    )}
                    <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-muted group-hover:text-primary transition-colors">
                      <span className="hidden sm:inline">詳細</span>
                      <ChevronRight size={15} />
                    </span>
                  </div>
                </button>
              );
            })}

            {/* 履歴展開・折りたたみ */}
            {recentWeeks.length > INITIAL_HISTORY_COUNT && (
              <button
                type="button"
                onClick={() => setShowAllHistory((v) => !v)}
                className="w-full py-2.5 px-4 flex items-center justify-center gap-1.5 text-xs font-bold text-muted hover:text-ink hover:bg-card-subtle/50 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-primary"
              >
                {showAllHistory ? (
                  <>
                    <ChevronUp size={14} />
                    <span>直近{INITIAL_HISTORY_COUNT}週のみ表示</span>
                  </>
                ) : (
                  <>
                    <ChevronDown size={14} />
                    <span>さらに過去の履歴を表示（全{recentWeeks.length}週）</span>
                  </>
                )}
              </button>
            )}
          </div>
        </section>
      )}
            </div>
          </div>
        </div>
      )}

      {/* 勉強中の全画面クラスレース表示（開いているときだけロード＆マウント） */}
      {fullscreenOpen && (
        <RaceFullscreenOverlay
          open={fullscreenOpen}
          onClose={() => setFullscreenOpen(false)}
          groupName={group.name}
          periodLabel={periodRangeText}
          metric={metric}
          scaleValue={scaleValue}
          goalValue={goalValue}
          isGoalExceeded={isGoalExceeded}
          standings={standings}
          liveByStudentId={liveByStudentId}
          myTimer={myTimer}
          myElapsedSec={myElapsedSec}
          liveBusy={liveBusy}
          theme={theme}
          onToggleTheme={onToggleTheme}
          onStartLive={onStartLive ? () => onStartLive() : undefined}
          onPauseLive={onPauseLive}
          onResumeLive={onResumeLive}
          onFinishLive={onFinishLive}
          onCancelLive={onCancelLive}
        />
      )}

      {optOutError && (
        <div
          role="alert"
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[70] max-w-sm w-[calc(100%-2rem)] rounded-2xl border border-error/30 bg-error-soft px-4 py-2.5 text-xs font-semibold text-error-ink shadow-lg text-center"
        >
          {optOutError}
        </div>
      )}
    </div>
  );
}

export default memo(RankingView);
