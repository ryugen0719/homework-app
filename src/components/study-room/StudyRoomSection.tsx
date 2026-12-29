'use client';

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Aperture,
  BookOpen,
  Box,
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  Flag,
  Home,
  LayoutGrid,
  Maximize2,
  MessageCircle,
  Minimize2,
  Moon,
  MoonStar,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Sun,
  Sunrise,
  Sunset,
  Tag,
  Trophy,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  getRoomStatusPreset,
  MAX_ROOM_STATUS_LENGTH,
  ROOM_STATUS_PRESETS,
  type DeskRoomStatus,
  type RoomStatusPresetId,
  type StudySpot,
} from '../../lib/study-desk';
import StudentAvatar from '../StudentAvatar';
import { formatDuration } from '../../lib/format-duration';
import {
  formatJstClockTime,
  formatTimerClock,
  type LiveTimerState,
} from '../../hooks/useLiveTimer';
import type { CameraPresetId, ZoomCommand } from './StudyRoom3D';
import type { LibraryRaceBoardData } from './textures';
import {
  computeBookStackCount,
  formatStudyRoomActivityLine,
  getCurrentTimeModeJst,
  getJstClockParts,
  MAX_STUDY_NOTE_CHARS,
  TIME_PRESETS,
  type StudyRoomEvent,
  type StudyRoomMember,
  type StudyRoomTimeMode,
  type StudyRoomWeatherCondition,
  type StudyRoomWeatherData,
} from './types';

function StudyRoomStageSkeleton() {
  return (
    <div
      aria-label="自習室を読み込み中"
      className="h-full w-full flex items-center justify-center bg-[#ECF2F8] dark:bg-[#1F2B3F]"
    >
      <div className="flex flex-col items-center gap-2.5 opacity-80 animate-pulse">
        <div className="h-16 w-28 rounded-2xl bg-slate-300/60 dark:bg-slate-600/50" />
        <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
          自習室を準備中…
        </span>
      </div>
    </div>
  );
}

const StudyRoom3D = dynamic(() => import('./StudyRoom3D'), {
  ssr: false,
  loading: () => <StudyRoomStageSkeleton />,
});

const StudyRoom2D = dynamic(() => import('./StudyRoom2D'), {
  ssr: false,
  loading: () => <StudyRoomStageSkeleton />,
});

const CAMERA_PRESETS: Array<{ id: CameraPresetId; label: string; shortLabel: string }> = [
  { id: 'overview', label: '俯瞰', shortLabel: '俯瞰' },
  { id: 'personal', label: '個人ルーム', shortLabel: '個室' },
  { id: 'myroom', label: 'マイルーム', shortLabel: '自室' },
  { id: 'race', label: 'レース板', shortLabel: 'レース' },
  { id: 'board', label: '掲示板', shortLabel: '掲示板' },
  { id: 'table', label: '大机', shortLabel: '大机' },
  { id: 'lounge', label: 'ラウンジ', shortLabel: '休憩' },
  { id: 'window', label: '窓辺', shortLabel: '窓辺' },
  { id: 'booths', label: 'ブース', shortLabel: 'ブース' },
];

const STORAGE_KEY_DOF = 'homework_study_room_dof';
const STORAGE_KEY_PREFER_2D = 'homework_study_room_2d_v1';
const WEATHER_REFRESH_COOLDOWN_MS = 5 * 60_000;

const JST_TIME_FMT = new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'Asia/Tokyo',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function readStoredBool(key: string, fallback: boolean): boolean {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === '1' || raw === 'true') return true;
    if (raw === '0' || raw === 'false') return false;
  } catch {
    // ignore
  }
  return fallback;
}

function renderTimeIcon(mode: StudyRoomTimeMode) {
  switch (mode) {
    case 'dawn':
      return <Sunrise size={12} className="text-amber-500" aria-hidden="true" />;
    case 'morning':
      return <Sun size={12} className="text-sky-500" aria-hidden="true" />;
    case 'day':
      return <Sun size={12} className="text-amber-500" aria-hidden="true" />;
    case 'sunset':
      return <Sunset size={12} className="text-orange-500" aria-hidden="true" />;
    case 'evening':
      return <Moon size={12} className="text-amber-300" aria-hidden="true" />;
    case 'night':
      return <MoonStar size={12} className="text-amber-200" aria-hidden="true" />;
  }
}

function renderWeatherIcon(condition: StudyRoomWeatherCondition, mode: StudyRoomTimeMode) {
  switch (condition) {
    case 'rain':
    case 'drizzle':
      return <CloudRain size={12} className="text-sky-400" aria-hidden="true" />;
    case 'snow':
      return <CloudSnow size={12} className="text-sky-200" aria-hidden="true" />;
    case 'thunder':
      return <CloudLightning size={12} className="text-amber-400" aria-hidden="true" />;
    case 'clouds':
      return <Cloud size={12} className="text-slate-400" aria-hidden="true" />;
    case 'mist':
      return <CloudFog size={12} className="text-slate-400" aria-hidden="true" />;
    case 'clear':
      return renderTimeIcon(mode);
  }
}

function formatUnixTimeJst(unixSec: number): string {
  if (!unixSec) return '';
  try {
    return JST_TIME_FMT.format(new Date(unixSec * 1000));
  } catch {
    return '';
  }
}

interface StudyRoomSectionProps {
  groupName: string;
  periodLabel: string;
  members: StudyRoomMember[];
  myStanding: {
    computedRank: number;
    isTied: boolean;
    hasScore: boolean;
    metricValue: number;
    totalCount: number;
  } | null;
  serverEvents: StudyRoomEvent[];
  weeklyGoalMinutes?: number;
  raceBoardData?: LibraryRaceBoardData;
  overrideTimeMode?: StudyRoomTimeMode;
  isDemo?: boolean;
  compact?: boolean;
  showControls: boolean;
  paused?: boolean;
  customizingDesk?: boolean;
  pendingChestCount?: number;
  myRoomStatus?: DeskRoomStatus | null;
  onToggleCustomizeDesk?: () => void;
  onSetRoomStatus?: (status: { preset?: RoomStatusPresetId; text?: string } | null) => void;
  myTimer: LiveTimerState | null;
  myElapsedSec: number;
  liveBusy: boolean;
  onStartLive?: (studyNote?: string, studySpot?: StudySpot) => void;
  onPauseLive?: () => void;
  onResumeLive?: () => void;
  onFinishLive?: () => void;
  onUpdateLiveNote?: (studyNote: string) => void;
  onUpdateLiveSpot?: (studySpot: StudySpot) => void;
  onOpenRaceSheet: () => void;
}

function StudyRoomSection({
  groupName,
  periodLabel,
  members,
  myStanding,
  serverEvents,
  weeklyGoalMinutes = 120,
  raceBoardData,
  overrideTimeMode,
  isDemo = false,
  compact = false,
  showControls,
  paused = false,
  customizingDesk = false,
  pendingChestCount = 0,
  myRoomStatus = null,
  onToggleCustomizeDesk,
  onSetRoomStatus,
  myTimer,
  myElapsedSec,
  liveBusy,
  onStartLive,
  onPauseLive,
  onResumeLive,
  onFinishLive,
  onUpdateLiveNote,
  onUpdateLiveSpot,
  onOpenRaceSheet,
}: StudyRoomSectionProps) {
  const [webglUnsupported, setWebglUnsupported] = useState(false);
  const [prefer2D, setPrefer2D] = useState<boolean>(() => readStoredBool(STORAGE_KEY_PREFER_2D, false));
  const [isPc, setIsPc] = useState(false);
  const [dofEnabled, setDofEnabled] = useState<boolean>(() => readStoredBool(STORAGE_KEY_DOF, false));
  const lastWeatherFetchRef = useRef<number>(0);

  const toggle2DMode = () => {
    setPrefer2D((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(STORAGE_KEY_PREFER_2D, String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  useEffect(() => {
    const mq = window.matchMedia('(pointer: fine) and (min-width: 768px)');
    const sync = () => setIsPc(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  // 時間帯は OpenWeather の日の出・日の入り（未設定時は実時刻JST）に自動連動
  const [weather, setWeather] = useState<StudyRoomWeatherData | null>(null);
  const weatherRef = useRef<StudyRoomWeatherData | null>(null);
  const [timeMode, setTimeMode] = useState<StudyRoomTimeMode>(() => getCurrentTimeModeJst());
  const [clockLabel, setClockLabel] = useState<string>(() => getJstClockParts().label);

  useEffect(() => {
    if (isDemo) return;
    let active = true;
    const fetchWeather = async (force = false) => {
      if (!force && typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      if (!force && Date.now() - lastWeatherFetchRef.current < WEATHER_REFRESH_COOLDOWN_MS) {
        return;
      }
      lastWeatherFetchRef.current = Date.now();
      try {
        const res = await fetch('/api/weather', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { available?: boolean } & Partial<StudyRoomWeatherData>;
        if (!active) return;
        if (data.available) {
          const next = data as StudyRoomWeatherData;
          weatherRef.current = next;
          setWeather(next);
          setTimeMode(getCurrentTimeModeJst(next));
        }
      } catch {
        // ignore network errors silently
      }
    };
    void fetchWeather(true);
    const id = window.setInterval(() => void fetchWeather(false), 15 * 60_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void fetchWeather(false);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isDemo]);

  useEffect(() => {
    const syncClock = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      setTimeMode(getCurrentTimeModeJst(weatherRef.current));
      setClockLabel(getJstClockParts().label);
    };
    const id = window.setInterval(syncClock, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncClock();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const [immersiveMode, setImmersiveMode] = useState(false);
  const [hudQuiet, setHudQuiet] = useState(false);
  const [enterTrigger, setEnterTrigger] = useState(0);
  const [focusedStudentId, setFocusedStudentId] = useState<string | null>(null);
  const [focusedPersonalRoomId, setFocusedPersonalRoomId] = useState<string | null>(null);
  const [zoomCommand, setZoomCommand] = useState<ZoomCommand>({ seq: 0, action: 'reset' });
  const [activePresetIdx, setActivePresetIdx] = useState<number>(0);
  const [entryNoteDraft, setEntryNoteDraft] = useState('');
  const [entrySpotDraft, setEntrySpotDraft] = useState<StudySpot>('communal');
  const [activeNoteDraft, setActiveNoteDraft] = useState('');
  const [notePopoverOpen, setNotePopoverOpen] = useState(false);
  const [statusPopoverOpen, setStatusPopoverOpen] = useState(false);
  const [customStatusDraft, setCustomStatusDraft] = useState('');
  const [presetMenuOpen, setPresetMenuOpen] = useState(false);
  const [showAllLogs, setShowAllLogs] = useState(false);
  const dockContainerRef = useRef<HTMLDivElement | null>(null);
  const presetMenuRef = useRef<HTMLDivElement | null>(null);
  const bubblePresets = ['集中中🔥', 'あと少し！', '英単語', '数学', 'テスト対策', 'ひと休み☕'];

  useEffect(() => {
    if (!presetMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (presetMenuRef.current && !presetMenuRef.current.contains(e.target as Node)) {
        setPresetMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPresetMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [presetMenuOpen]);

  useEffect(() => {
    if (!notePopoverOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (dockContainerRef.current && !dockContainerRef.current.contains(e.target as Node)) {
        setNotePopoverOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNotePopoverOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [notePopoverOpen]);

  // 没入モード：Fullscreen API / Escape / Wake Lock
  useEffect(() => {
    if (!immersiveMode) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setImmersiveMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    const root = document.documentElement;
    if (!document.fullscreenElement && typeof root.requestFullscreen === 'function') {
      root.requestFullscreen().catch(() => undefined);
    }

    let active = true;
    let sentinel: WakeLockSentinel | null = null;
    if ('wakeLock' in navigator && navigator.wakeLock) {
      navigator.wakeLock
        .request('screen')
        .then((lock) => {
          if (!active) void lock.release().catch(() => undefined);
          else sentinel = lock;
        })
        .catch(() => undefined);
    }

    return () => {
      active = false;
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      if (sentinel) void sentinel.release().catch(() => undefined);
      if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
        document.exitFullscreen().catch(() => undefined);
      }
    };
  }, [immersiveMode]);

  const hudQuietRef = useRef(hudQuiet);
  useEffect(() => {
    hudQuietRef.current = hudQuiet;
  }, [hudQuiet]);

  const isMyRunning = myTimer?.status === 'running';
  useEffect(() => {
    if (!immersiveMode || !isMyRunning) {
      const id = window.setTimeout(() => setHudQuiet(false), 0);
      return () => window.clearTimeout(id);
    }
    let timerId = window.setTimeout(() => setHudQuiet(true), 5000);
    let lastWakeMs = 0;
    const wake = () => {
      const now = Date.now();
      if (now - lastWakeMs < 500 && !hudQuietRef.current) return;
      lastWakeMs = now;
      if (hudQuietRef.current) setHudQuiet(false);
      window.clearTimeout(timerId);
      timerId = window.setTimeout(() => setHudQuiet(true), 5000);
    };
    window.addEventListener('pointermove', wake, { passive: true });
    window.addEventListener('pointerdown', wake, { passive: true });
    window.addEventListener('keydown', wake);
    return () => {
      window.clearTimeout(timerId);
      window.removeEventListener('pointermove', wake);
      window.removeEventListener('pointerdown', wake);
      window.removeEventListener('keydown', wake);
    };
  }, [immersiveMode, isMyRunning]);

  // クライアント側で検知した入退室遷移を付箋・計測時間付きで即時ログ反映
  const [localEvents, setLocalEvents] = useState<StudyRoomEvent[]>([]);
  const prevSnapshotMapRef = useRef<
    Map<string, { status: 'idle' | 'running' | 'paused'; studyNote: string; liveElapsedSec: number }>
  >(new Map());
  const initializedStatusRef = useRef(false);

  useEffect(() => {
    const prevMap = prevSnapshotMapRef.current;
    const nextMap = new Map<
      string,
      { status: 'idle' | 'running' | 'paused'; studyNote: string; liveElapsedSec: number }
    >();
    const detected: StudyRoomEvent[] = [];
    const nowIso = new Date().toISOString();

    for (const m of members) {
      const note = m.studyNote || '';
      nextMap.set(m.studentId, {
        status: m.status,
        studyNote: note,
        liveElapsedSec: m.liveElapsedSec || 0,
      });
      if (!initializedStatusRef.current) continue;
      const prev = prevMap.get(m.studentId);
      const prevStatus = prev?.status ?? 'idle';
      if (prevStatus === m.status) continue;
      if (prevStatus === 'idle' && m.status === 'running') {
        detected.push({
          id: `local-${m.studentId}-enter-${nowIso}`,
          studentId: m.studentId,
          displayName: m.displayName,
          type: 'enter',
          at: nowIso,
          ...(note ? { note } : {}),
        });
      } else if (prevStatus === 'running' && m.status === 'paused') {
        detected.push({
          id: `local-${m.studentId}-pause-${nowIso}`,
          studentId: m.studentId,
          displayName: m.displayName,
          type: 'pause',
          at: nowIso,
        });
      } else if (prevStatus === 'paused' && m.status === 'running') {
        detected.push({
          id: `local-${m.studentId}-resume-${nowIso}`,
          studentId: m.studentId,
          displayName: m.displayName,
          type: 'resume',
          at: nowIso,
          ...(note ? { note } : {}),
        });
      } else if (prevStatus !== 'idle' && m.status === 'idle') {
        const durMin = Math.floor((prev?.liveElapsedSec || 0) / 60);
        detected.push({
          id: `local-${m.studentId}-leave-${nowIso}`,
          studentId: m.studentId,
          displayName: m.displayName,
          type: 'leave',
          at: nowIso,
          ...(durMin > 0 ? { durationMinutes: durMin } : {}),
        });
      }
    }

    prevSnapshotMapRef.current = nextMap;
    initializedStatusRef.current = true;

    if (detected.length > 0) {
      const id = window.setTimeout(() => {
        setLocalEvents((prev) => [...detected, ...prev].slice(0, 10));
      }, 0);
      return () => window.clearTimeout(id);
    }
    return undefined;
  }, [members]);

  const toggleDof = () => {
    setDofEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(STORAGE_KEY_DOF, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  const selectCameraPreset = (presetId: CameraPresetId) => {
    const idx = CAMERA_PRESETS.findIndex((p) => p.id === presetId);
    setActivePresetIdx(idx >= 0 ? idx : 0);
    setFocusedStudentId(null);
    if (presetId !== 'myroom') {
      setFocusedPersonalRoomId(null);
    }
    setPresetMenuOpen(false);
    setZoomCommand((prev) => ({ seq: prev.seq + 1, action: 'preset', preset: presetId }));
  };

  const sendZoom = (action: 'in' | 'out' | 'reset') => {
    if (action === 'reset') {
      const nextIdx = (activePresetIdx + 1) % CAMERA_PRESETS.length;
      const nextPreset = CAMERA_PRESETS[nextIdx];
      selectCameraPreset(nextPreset.id);
      return;
    }
    setZoomCommand((prev) => ({ seq: prev.seq + 1, action }));
  };

  const runningCount = members.filter((m) => m.status === 'running').length;
  const pausedCount = members.filter((m) => m.status === 'paused').length;
  const effective3D = !webglUnsupported && !prefer2D;
  const effectiveTimeMode = overrideTimeMode ?? timeMode;
  const preset = TIME_PRESETS[effectiveTimeMode];
  const isDark = preset.isDarkSurface;

  const focusedMember = focusedStudentId
    ? members.find((m) => m.studentId === focusedStudentId) ?? null
    : null;

  const boardSummary = useMemo(
    () => ({
      groupName,
      totalMinutes: members.reduce((sum, m) => sum + (m.studyMinutes || 0), 0),
      goalMinutes: Math.max(120, Math.round(weeklyGoalMinutes || 120) * Math.max(1, members.length)),
      activeCount: runningCount + pausedCount,
      memberCount: members.length,
    }),
    [groupName, members, weeklyGoalMinutes, runningCount, pausedCount]
  );

  const computedRaceBoard = useMemo<LibraryRaceBoardData>(() => {
    if (raceBoardData) return raceBoardData;
    const goalMin = Math.max(60, Math.round(weeklyGoalMinutes || 120));
    const sorted = [...members].sort(
      (a, b) =>
        a.rank - b.rank ||
        b.studyPoints - a.studyPoints ||
        b.studyMinutes - a.studyMinutes
    );
    const maxMin = Math.max(goalMin, ...sorted.map((m) => m.studyMinutes || 0));
    return {
      title: 'クラスレース',
      periodLabel: periodLabel || '今週',
      goalLabel: `目標 ${formatDuration(goalMin)}`,
      goalRatio: Math.min(1, goalMin / maxMin),
      entries: sorted.slice(0, 5).map((m) => ({
        studentId: m.studentId,
        displayName: m.displayName,
        color: m.color || '#6E8EA8',
        rank: m.rank,
        isTied: m.isTied,
        metricLabel: formatDuration(m.studyMinutes),
        progressRatio: Math.min(1, (m.studyMinutes || 0) / maxMin),
        isMe: m.isMe,
        status: m.status,
        goalReached: m.goalReached,
      })),
    };
  }, [raceBoardData, members, weeklyGoalMinutes, periodLabel]);

  const memberNotesSig = members
    .map(
      (m) =>
        `${m.studentId}:${m.status}:${m.displayName}:${m.startedAt || ''}:${Math.floor(
          (m.liveElapsedSec || 0) / 1800
        )}:${m.studyNote || ''}`
    )
    .join('|');

  const mergedEvents = useMemo(() => {
    const memberById = new Map<string, StudyRoomMember>();
    for (const m of members) memberById.set(m.studentId, m);

    // サーバーイベントへ現在の付箋メモを補完（Firestore 構造変更なし）
    const enrichedServer: StudyRoomEvent[] = serverEvents.map((ev) => {
      if (ev.note || (ev.type !== 'enter' && ev.type !== 'resume')) return ev;
      const m = memberById.get(ev.studentId);
      if (!m || m.status === 'idle' || !m.studyNote) return ev;
      return { ...ev, note: m.studyNote };
    });

    const all: StudyRoomEvent[] = [...enrichedServer, ...localEvents];

    // 現在入室中メンバーの開始イベント＆30分刻み連続学習マイルストーンを合成
    const milestones = [30, 60, 90, 120];
    for (const m of members) {
      if (m.status === 'idle' || !m.startedAt) continue;
      const startedMs = Date.parse(m.startedAt);
      all.push({
        id: `active-${m.studentId}-${m.startedAt}`,
        studentId: m.studentId,
        displayName: m.displayName,
        type: 'enter',
        at: m.startedAt,
        ...(m.studyNote ? { note: m.studyNote } : {}),
      });
      if (!Number.isNaN(startedMs) && m.liveElapsedSec >= 1800) {
        for (const minMark of milestones) {
          if (m.liveElapsedSec >= minMark * 60) {
            const atMs = startedMs + minMark * 60_000;
            all.push({
              id: `milestone-${m.studentId}-${m.startedAt}-${minMark}`,
              studentId: m.studentId,
              displayName: m.displayName,
              type: 'milestone',
              at: new Date(atMs).toISOString(),
              milestoneMinutes: minMark,
            });
          }
        }
      }
    }

    const deduped: StudyRoomEvent[] = [];
    for (const ev of all) {
      const evMs = Date.parse(ev.at);
      const evTimeLabel = formatStudyRoomActivityLine(ev).time;
      const isDuplicate = deduped.some((existing) => {
        if (existing.id === ev.id) return true;
        if (existing.studentId !== ev.studentId || existing.type !== ev.type) return false;
        if (ev.type === 'milestone') {
          return existing.milestoneMinutes === ev.milestoneMinutes;
        }
        if (evTimeLabel && evTimeLabel === formatStudyRoomActivityLine(existing).time) {
          const exMs = Date.parse(existing.at);
          if (!Number.isNaN(evMs) && !Number.isNaN(exMs) && Math.abs(evMs - exMs) <= 120_000) {
            return true;
          }
        }
        const exMs = Date.parse(existing.at);
        if (Number.isNaN(evMs) || Number.isNaN(exMs)) return false;
        return Math.abs(evMs - exMs) <= 90_000;
      });
      if (!isDuplicate) deduped.push(ev);
    }

    deduped.sort((a, b) => {
      const ta = Date.parse(a.at);
      const tb = Date.parse(b.at);
      return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
    });
    return deduped.slice(0, 8);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [localEvents, serverEvents, memberNotesSig]);

  const visibleEvents = showAllLogs ? mergedEvents : mergedEvents.slice(0, 3);

  const handleEnter = () => {
    const note = entryNoteDraft.trim();
    setEnterTrigger((v) => v + 1);
    onStartLive?.(note || undefined, entrySpotDraft);
    setEntryNoteDraft('');
    setNotePopoverOpen(false);
    setStatusPopoverOpen(false);
  };

  const handleSaveActiveNote = () => {
    const cleaned = activeNoteDraft.replace(/[\r\n\t]+/g, ' ').trim();
    onUpdateLiveNote?.(Array.from(cleaned).slice(0, MAX_STUDY_NOTE_CHARS).join(''));
    setNotePopoverOpen(false);
  };

  const toggleNotePopover = () => {
    if (!notePopoverOpen && myTimer) {
      setActiveNoteDraft(myTimer.studyNote || '');
    }
    setNotePopoverOpen((prev) => !prev);
  };

  // 全時間帯で背景から自然に浮き立つボーダレスHUDサーフェス（モバイルは不透明寄りで軽量描画）
  const surfaceClass = isDark
    ? 'bg-[#1E293B]/92 sm:bg-[#1E293B]/78 text-slate-50 shadow-[0_8px_28px_rgba(0,0,0,0.28)]'
    : 'bg-white/94 sm:bg-white/82 text-slate-900 shadow-[0_6px_22px_rgba(15,23,42,0.10)]';

  const mutedTextClass = isDark ? 'text-slate-300' : 'text-slate-600';

  const secondaryBtnClass = isDark
    ? 'bg-white/10 text-slate-50 hover:bg-white/18'
    : 'bg-slate-900/6 text-slate-800 hover:bg-slate-900/10';

  const inputClass = isDark
    ? 'bg-[#131C2B]/70 text-slate-50 placeholder:text-slate-400 focus:bg-[#131C2B]'
    : 'bg-slate-900/5 text-slate-900 placeholder:text-slate-500 focus:bg-white';

  return (
    <section
      aria-label="みんなの自習室"
      className={
        immersiveMode
          ? 'fixed inset-0 z-40 h-[100dvh] w-[100vw] overflow-hidden'
          : 'relative isolate h-full w-full overflow-hidden'
      }
    >
      {/* フルブリード自習室ステージ（isolate z-0 で内部ネームタグを完全隔離） */}
      {effective3D ? (
        <StudyRoom3D
          members={members}
          timeMode={effectiveTimeMode}
          autoRotate={false}
          enterTrigger={enterTrigger}
          focusedStudentId={focusedStudentId}
          onSelectStudent={setFocusedStudentId}
          focusedPersonalRoomId={focusedPersonalRoomId}
          onSelectPersonalRoom={(sid) => {
            setFocusedPersonalRoomId(sid);
            if (sid) setFocusedStudentId(null);
          }}
          zoomCommand={zoomCommand}
          enableDof={dofEnabled}
          dofLite={!isPc}
          paused={paused}
          compact={compact}
          customizingDesk={customizingDesk}
          weather={isDemo ? null : weather}
          boardSummary={boardSummary}
          raceBoardData={computedRaceBoard}
          onClickRaceBoard={onOpenRaceSheet}
          onClickMyBubble={
            showControls && myTimer && onUpdateLiveNote
              ? () => {
                  setActiveNoteDraft(myTimer.studyNote || '');
                  setNotePopoverOpen(true);
                }
              : undefined
          }
          onWebGLUnsupported={() => {
            setWebglUnsupported(true);
          }}
        />
      ) : (
        <StudyRoom2D
          members={members}
          timeMode={effectiveTimeMode}
          enterTrigger={enterTrigger}
          focusedStudentId={focusedStudentId}
          onSelectStudent={setFocusedStudentId}
        />
      )}

      {/* 上部フローティング HUD */}
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-wrap items-start justify-between gap-2 ${
          compact ? 'p-2' : 'p-3 sm:p-4'
        } transition-opacity duration-500 ${
          hudQuiet ? 'opacity-35 hover:opacity-100' : 'opacity-100'
        }`}
      >
        {/* 左上：ステータス・グループ名・読み取り専用時間帯 */}
        <div
          className={`pointer-events-auto inline-flex flex-wrap items-center gap-1.5 sm:gap-2 rounded-2xl ${
            compact ? 'px-2.5 py-1' : 'px-3 py-1.5'
          } sm:backdrop-blur-md ${surfaceClass}`}
        >
          <span
            className={`size-2 rounded-full shrink-0 ${
              runningCount > 0 ? 'bg-amber-400' : isDark ? 'bg-slate-400' : 'bg-slate-400'
            }`}
            style={runningCount > 0 ? { boxShadow: '0 0 8px rgba(245,158,11,0.65)' } : undefined}
            aria-hidden="true"
          />
          <span className={`${compact ? 'text-[11px] max-w-[120px]' : 'text-xs sm:text-sm max-w-[140px] sm:max-w-none'} font-extrabold tracking-tight truncate`}>
            {groupName}
          </span>
          <span className={`${compact ? 'hidden sm:inline text-[10px]' : 'text-[11px]'} font-semibold font-numbers ${mutedTextClass}`}>
            {runningCount > 0
              ? `${runningCount}人が勉強中${pausedCount > 0 ? ` · 休憩${pausedCount}` : ''}`
              : pausedCount > 0
                ? `${pausedCount}人が休憩中`
                : '静かな時間'}
          </span>
          {!compact && periodLabel && (
            <span
              className={`hidden md:inline text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                isDark ? 'bg-white/12 text-slate-200' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {periodLabel}
            </span>
          )}
        </div>

        {/* 右上：時間帯インジケーター（変更不可）・3D/レース切替・自動回転・没入 */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          {/* 現在の時間帯・天気（OpenWeather日の出/日の入り連動・変更不可） */}
          {(() => {
            const sunriseLabel = weather ? formatUnixTimeJst(weather.sunrise) : '';
            const sunsetLabel = weather ? formatUnixTimeJst(weather.sunset) : '';
            const tooltip = weather
              ? `${weather.cityName} · ${weather.description} ${weather.tempC}°C${
                  sunriseLabel && sunsetLabel
                    ? ` · 日の出 ${sunriseLabel} / 日の入り ${sunsetLabel}`
                    : ''
                } (${preset.label} ${clockLabel})`
              : `現在の時間帯（自動連動）: ${preset.label} ${clockLabel}`;
            return (
              <div
                className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 sm:backdrop-blur-md text-[11px] font-bold font-numbers tabular-nums ${surfaceClass}`}
                title={tooltip}
                aria-label={tooltip}
              >
                {weather && !isDemo
                  ? renderWeatherIcon(weather.condition, effectiveTimeMode)
                  : renderTimeIcon(effectiveTimeMode)}
                <span>{preset.label}</span>
                {weather && !isDemo && (
                  <span className={`font-semibold ${mutedTextClass}`}>{weather.tempC}°</span>
                )}
                {!isDemo && (
                  <span className={`hidden sm:inline font-semibold ${mutedTextClass}`}>{clockLabel}</span>
                )}
              </div>
            );
          })()}

          <div
            role="group"
            aria-label="自習室・レース切替"
            className={`inline-flex items-center rounded-xl p-0.5 sm:backdrop-blur-md text-[11px] font-bold ${surfaceClass}`}
          >
            <button
              type="button"
              aria-pressed={!prefer2D && !webglUnsupported}
              onClick={webglUnsupported ? undefined : toggle2DMode}
              disabled={webglUnsupported}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg transition-colors ${
                webglUnsupported ? 'cursor-default opacity-70' : 'cursor-pointer'
              } ${
                isDark ? 'bg-blue-600 text-white' : 'bg-slate-900 text-white'
              }`}
              title={
                webglUnsupported
                  ? '2D軽量モード'
                  : prefer2D
                    ? '3D表示に戻す'
                    : '軽量2D表示に切り替え'
              }
            >
              {effective3D ? <Box size={12} /> : <LayoutGrid size={12} />}
              <span>{effective3D ? '3D' : '2D'}</span>
            </button>
            {effective3D && (
              <button
                type="button"
                aria-pressed={
                  CAMERA_PRESETS[activePresetIdx]?.id === 'personal' ||
                  CAMERA_PRESETS[activePresetIdx]?.id === 'myroom' ||
                  Boolean(focusedPersonalRoomId)
                }
                onClick={() => {
                  const isViewingPersonal =
                    CAMERA_PRESETS[activePresetIdx]?.id === 'personal' ||
                    CAMERA_PRESETS[activePresetIdx]?.id === 'myroom' ||
                    Boolean(focusedPersonalRoomId);
                  selectCameraPreset(isViewingPersonal ? 'overview' : 'personal');
                }}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg transition-colors cursor-pointer ${
                  CAMERA_PRESETS[activePresetIdx]?.id === 'personal' ||
                  CAMERA_PRESETS[activePresetIdx]?.id === 'myroom' ||
                  Boolean(focusedPersonalRoomId)
                    ? 'bg-[#536C80] text-white'
                    : isDark
                      ? 'text-slate-300 hover:text-white hover:bg-white/10'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
                title="みんなの個人ルーム棟を見る"
              >
                <Home size={12} />
                <span>個人ルーム</span>
              </button>
            )}
            <button
              type="button"
              aria-pressed="false"
              onClick={onOpenRaceSheet}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg transition-colors cursor-pointer ${
                isDark
                  ? 'text-slate-300 hover:text-white hover:bg-white/10'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
              title="クラスレース・順位表を開く"
            >
              <Trophy size={12} className="text-amber-500" />
              <span>レース</span>
            </button>
          </div>

          {effective3D && !compact && (
            <button
              type="button"
              aria-pressed={dofEnabled}
              onClick={toggleDof}
              className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 sm:backdrop-blur-md text-[11px] font-bold transition-colors cursor-pointer ${
                dofEnabled
                  ? 'bg-blue-600 text-white shadow-sm'
                  : surfaceClass
              }`}
              title={dofEnabled ? '被写界深度（ボケ）をオフ' : '被写界深度（ボケ）をオン'}
            >
              <Aperture size={12} />
              <span className="hidden sm:inline">被写界深度</span>
            </button>
          )}

          {!compact && (
          <button
            type="button"
            onClick={() => setImmersiveMode((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 sm:backdrop-blur-md text-[11px] font-bold transition-colors cursor-pointer ${
              immersiveMode
                ? 'bg-slate-900 text-white shadow-sm'
                : surfaceClass
            }`}
            title={immersiveMode ? '没入モードを終了' : '完全全画面（没入モード）'}
            aria-label={immersiveMode ? '没入モードを終了' : '完全全画面'}
          >
            {immersiveMode ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
            <span className="hidden sm:inline">{immersiveMode ? '戻る' : '没入'}</span>
          </button>
          )}
        </div>
      </div>

      {/* 個人ルーム棟閲覧時のメンバー切替ピル */}
      {effective3D &&
        !compact &&
        !customizingDesk &&
        (CAMERA_PRESETS[activePresetIdx]?.id === 'personal' ||
          CAMERA_PRESETS[activePresetIdx]?.id === 'myroom' ||
          Boolean(focusedPersonalRoomId)) && (
          <div className="pointer-events-none absolute inset-x-0 top-28 sm:top-[68px] z-20 flex justify-center px-3">
            <div
              className={`pointer-events-auto inline-flex items-center gap-1 overflow-x-auto max-w-full rounded-2xl px-2 py-1.5 sm:backdrop-blur-md ${surfaceClass}`}
            >
              <button
                type="button"
                onClick={() => selectCameraPreset('personal')}
                className={`px-2.5 py-1 rounded-xl text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  !focusedPersonalRoomId
                    ? 'bg-[#536C80] text-white'
                    : `${mutedTextClass} hover:bg-current/5`
                }`}
              >
                全員の部屋
              </button>
              {members.map((m) => {
                const active = focusedPersonalRoomId === m.studentId;
                const lv = m.deskConfig?.level ?? 1;
                return (
                  <button
                    key={m.studentId}
                    type="button"
                    onClick={() => {
                      setFocusedStudentId(null);
                      setFocusedPersonalRoomId(active ? null : m.studentId);
                      if (active) {
                        selectCameraPreset('personal');
                      }
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'bg-[#536C80] text-white'
                        : `${mutedTextClass} hover:bg-current/5`
                    }`}
                  >
                    <span>{m.displayName}</span>
                    {m.deskConfig?.roomStatus && m.status === 'idle' && (
                      <span className="text-[9.5px] opacity-90">
                        {getRoomStatusPreset(m.deskConfig.roomStatus.preset)?.emoji || '📌'}
                        {m.deskConfig.roomStatus.text}
                      </span>
                    )}
                    <span className="text-[9.5px] font-numbers opacity-80">Lv.{lv}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => selectCameraPreset('overview')}
                className={`grid size-6 place-items-center rounded-lg cursor-pointer shrink-0 ${secondaryBtnClass}`}
                title="自習室全体に戻る"
                aria-label="自習室全体に戻る"
              >
                <X size={13} />
              </button>
            </div>
          </div>
        )}

      {/* 席フォーカス時のミニ詳細カード */}
      {focusedMember && (
        <div className="pointer-events-none absolute inset-x-0 top-16 sm:top-[68px] z-20 flex justify-center px-3">
          <div
            className={`pointer-events-auto flex items-center gap-3 rounded-2xl px-3.5 py-2.5 sm:backdrop-blur-md max-w-md w-full sm:w-auto ${surfaceClass}`}
          >
            <StudentAvatar
              avatarUrl={focusedMember.avatarUrl}
              icon={focusedMember.icon}
              color={focusedMember.isMe ? '#0057FF' : focusedMember.color}
              name={focusedMember.displayName}
              size="sm"
              shape="circle"
              className={`!ring-2 ${
                focusedMember.status === 'running'
                  ? focusedMember.isMe
                    ? '!ring-blue-500'
                    : '!ring-emerald-500'
                  : focusedMember.status === 'paused'
                    ? '!ring-amber-400'
                    : '!ring-slate-300'
              }`}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="text-xs sm:text-sm font-extrabold truncate">
                  {focusedMember.displayName}
                </span>
                {focusedMember.hasScore && (
                  <span
                    className={`text-[10px] font-bold font-numbers px-1.5 py-0.5 rounded-md ${
                      focusedMember.rank === 1
                        ? isDark
                          ? 'bg-amber-500/25 text-amber-200'
                          : 'bg-amber-100 text-amber-800'
                        : isDark
                          ? 'bg-white/12 text-slate-200'
                          : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {focusedMember.isTied ? `${focusedMember.rank}位タイ` : `${focusedMember.rank}位`}
                  </span>
                )}
                {focusedMember.goalReached && (
                  <Flag size={11} className="text-amber-500 shrink-0" aria-label="目標達成" />
                )}
              </div>
              <div className={`mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-semibold font-numbers ${mutedTextClass}`}>
                <span className="inline-flex items-center gap-1">
                  <BookOpen size={11} className="shrink-0" />
                  <span>{formatDuration(focusedMember.studyMinutes)}（{computeBookStackCount(focusedMember.studyMinutes)}冊相当）</span>
                </span>
                {focusedMember.status === 'running' && (
                  <span className={isDark ? 'text-emerald-300' : 'text-emerald-700'}>
                    勉強中 {formatTimerClock(focusedMember.liveElapsedSec)}
                  </span>
                )}
                {focusedMember.status === 'paused' && (
                  <span className={isDark ? 'text-amber-300' : 'text-amber-700'}>
                    休憩中
                  </span>
                )}
              </div>
              {focusedMember.studyNote && (
                <p className={`m-0 mt-1 text-[11px] font-semibold truncate ${isDark ? 'text-amber-200' : 'text-slate-800'}`}>
                  付箋: {focusedMember.studyNote}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setFocusedStudentId(null)}
              className={`grid size-7 place-items-center rounded-lg transition-colors cursor-pointer shrink-0 ${
                isDark ? 'hover:bg-white/15 text-slate-200' : 'hover:bg-slate-200/70 text-slate-600'
              }`}
              title="全体表示に戻る"
              aria-label="全体表示に戻る"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* 右中央：ズームコントロール（3D時のみ・下部ドック/付箋と干渉しない位置） */}
      {effective3D && (
        <div
          className={`absolute right-3 sm:right-4 top-1/2 -translate-y-1/2 z-20 flex flex-col gap-1.5 transition-opacity duration-500 ${
            hudQuiet ? 'opacity-25 hover:opacity-100' : 'opacity-100'
          }`}
        >
          <button
            type="button"
            onClick={() => sendZoom('in')}
            className={`grid size-10 sm:size-9 place-items-center rounded-xl sm:backdrop-blur-md cursor-pointer active:scale-95 transition-all ${surfaceClass}`}
            title="拡大（+ キー）"
            aria-label="拡大"
          >
            <ZoomIn size={16} />
          </button>
          <button
            type="button"
            onClick={() => sendZoom('out')}
            className={`grid size-10 sm:size-9 place-items-center rounded-xl sm:backdrop-blur-md cursor-pointer active:scale-95 transition-all ${surfaceClass}`}
            title="縮小（- キー）"
            aria-label="縮小"
          >
            <ZoomOut size={16} />
          </button>
          <div ref={presetMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setPresetMenuOpen((v) => !v)}
              aria-expanded={presetMenuOpen}
              aria-haspopup="menu"
              className={`flex flex-col items-center justify-center w-10 sm:w-9 min-h-[42px] sm:min-h-[38px] py-1 gap-0.5 rounded-xl sm:backdrop-blur-md cursor-pointer active:scale-95 transition-all ${
                presetMenuOpen ? 'bg-[#536C80] text-white shadow-sm' : surfaceClass
              }`}
              title={`視点を選択（現在: ${CAMERA_PRESETS[activePresetIdx].label} / Rキー・ダブルタップで全体）`}
              aria-label={`視点を選択（現在: ${CAMERA_PRESETS[activePresetIdx].label}）`}
            >
              <RotateCcw size={13} />
              <span className="text-[8.5px] font-bold leading-none whitespace-nowrap">
                {CAMERA_PRESETS[activePresetIdx].shortLabel}
              </span>
            </button>

            {presetMenuOpen && (
              <div
                role="menu"
                aria-label="カメラ視点プリセット"
                className={`absolute right-full top-1/2 -translate-y-1/2 mr-2 flex flex-col gap-0.5 rounded-2xl p-1.5 min-w-[104px] sm:backdrop-blur-md z-30 ${surfaceClass}`}
              >
                {CAMERA_PRESETS.map((p, idx) => {
                  const isActive = idx === activePresetIdx;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="menuitem"
                      onClick={() => selectCameraPreset(p.id)}
                      className={`w-full text-left px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        isActive
                          ? 'bg-[#536C80] text-white'
                          : isDark
                            ? 'text-slate-100 hover:bg-white/12'
                            : 'text-slate-700 hover:bg-slate-900/8'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 左下：最近の活動カード（デスクトップのみ・コンパクトプレビューとポップオーバー表示中は自動で退避） */}
      {!compact && (
      <div
        className={`hidden md:block absolute left-4 bottom-24 z-20 w-[252px] transition-opacity duration-300 ${
          notePopoverOpen
            ? 'opacity-0 pointer-events-none'
            : hudQuiet
              ? 'opacity-20 hover:opacity-100'
              : 'opacity-100'
        }`}
      >
        <div className={`rounded-2xl px-3.5 py-2.5 sm:backdrop-blur-md ${surfaceClass}`}>
          {mergedEvents.length === 0 ? (
            <p className={`m-0 text-[11px] font-medium ${mutedTextClass}`}>
              ドラッグ回転 · 右ドラッグ/2本指/WASD移動 · R/ダブルタップ全体
            </p>
          ) : (
            <div>
              <div className="flex items-center gap-1.5 mb-2">
                <span
                  className={`size-1.5 rounded-full shrink-0 ${
                    runningCount > 0 ? 'bg-[#829E91]' : 'bg-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <span className={`text-[10px] font-extrabold tracking-wide ${mutedTextClass}`}>
                  最近の活動
                </span>
              </div>
              <div className="space-y-2">
                {visibleEvents.map((ev) => {
                  const line = formatStudyRoomActivityLine(ev);
                  const dotColor =
                    line.kind === 'milestone'
                      ? 'bg-amber-400'
                      : line.kind === 'enter'
                        ? 'bg-[#829E91]'
                        : line.kind === 'resume'
                          ? 'bg-[#536C80]'
                          : line.kind === 'pause'
                            ? 'bg-amber-300'
                            : 'bg-slate-400';
                  return (
                    <div key={ev.id} className="flex items-start gap-2">
                      <span
                        className={`mt-1.5 size-1.5 rounded-full shrink-0 ${dotColor}`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <p
                          className={`m-0 text-[11px] font-bold leading-snug truncate ${
                            isDark ? 'text-slate-100' : 'text-slate-800'
                          }`}
                        >
                          {line.headline}
                        </p>
                        <p
                          className={`m-0 mt-0.5 text-[10px] font-medium font-numbers tabular-nums truncate ${mutedTextClass}`}
                        >
                          {line.time}
                          {line.detail ? ` · ${line.detail}` : ''}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
              {mergedEvents.length > 3 && (
                <button
                  type="button"
                  onClick={() => setShowAllLogs((v) => !v)}
                  className={`inline-flex items-center gap-0.5 mt-2 text-[10px] font-bold cursor-pointer ${
                    isDark ? 'text-[#DCE8EF] hover:text-white' : 'text-[#536C80] hover:text-slate-900'
                  }`}
                >
                  {showAllLogs ? (
                    <>
                      <ChevronUp size={11} />
                      <span>閉じる</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown size={11} />
                      <span>ほか {mergedEvents.length - 3}件</span>
                    </>
                  )}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
      )}

      {/* 下部中央：スリム固定高の操作ドック ＋ 分離された付箋ポップオーバー */}
      <div
        className={`pointer-events-none absolute inset-x-0 bottom-3 sm:bottom-4 z-20 flex justify-center px-3 transition-opacity duration-500 ${
          hudQuiet ? 'opacity-45 hover:opacity-100' : 'opacity-100'
        }`}
      >
        <div ref={dockContainerRef} className="pointer-events-auto relative w-full max-w-2xl">
          {/* 付箋・ふきだし設定ポップオーバー（ドックの真上に独立表示して操作ボタンと干渉させない） */}
          {showControls && notePopoverOpen && (
            <div
              role="dialog"
              aria-label="ふきだし（付箋）の設定"
              className={`absolute bottom-full left-1/2 -translate-x-1/2 mb-2.5 w-[min(calc(100vw-1.5rem),26rem)] rounded-2xl p-3 sm:backdrop-blur-md z-30 ${surfaceClass}`}
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-1.5 text-[11px] font-extrabold">
                  <MessageCircle size={13} className="text-amber-500 shrink-0" />
                  <span>{myTimer ? 'いまのふきだし（付箋）' : '入室時のふきだし（任意）'}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className={`text-[10px] font-semibold font-numbers ${mutedTextClass}`}>
                    {Array.from(myTimer ? activeNoteDraft : entryNoteDraft).length}/{MAX_STUDY_NOTE_CHARS}
                  </span>
                  <button
                    type="button"
                    onClick={() => setNotePopoverOpen(false)}
                    className={`grid size-6 place-items-center rounded-lg cursor-pointer transition-colors ${secondaryBtnClass}`}
                    aria-label="ふきだしパネルを閉じる"
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>

              <form
                className="flex items-center gap-1.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (myTimer) {
                    handleSaveActiveNote();
                  } else {
                    setNotePopoverOpen(false);
                  }
                }}
              >
                <input
                  type="text"
                  autoFocus
                  maxLength={MAX_STUDY_NOTE_CHARS}
                  value={myTimer ? activeNoteDraft : entryNoteDraft}
                  onChange={(e) =>
                    myTimer
                      ? setActiveNoteDraft(e.target.value)
                      : setEntryNoteDraft(e.target.value)
                  }
                  placeholder="例: 英単語 / 数学プリント / 集中中"
                  aria-label="ひとことふきだし"
                  className={`flex-1 min-w-0 px-3 py-1.5 rounded-xl text-xs focus:outline-none transition-colors ${inputClass}`}
                />
                {myTimer ? (
                  <>
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-bold cursor-pointer hover:bg-blue-700 active:scale-95 transition-all shrink-0"
                    >
                      表示
                    </button>
                    {(myTimer.studyNote || activeNoteDraft) && (
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateLiveNote?.('');
                          setActiveNoteDraft('');
                          setNotePopoverOpen(false);
                        }}
                        className={`px-2.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors shrink-0 ${secondaryBtnClass}`}
                      >
                        消す
                      </button>
                    )}
                  </>
                ) : (
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer hover:bg-emerald-700 active:scale-95 transition-all shrink-0"
                  >
                    決定
                  </button>
                )}
              </form>

              <div className="mt-2 flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {bubblePresets.map((presetText) => {
                  const isActivePreset = myTimer
                    ? activeNoteDraft === presetText || myTimer.studyNote === presetText
                    : entryNoteDraft === presetText;
                  return (
                    <button
                      key={presetText}
                      type="button"
                      onClick={() => {
                        if (myTimer) {
                          onUpdateLiveNote?.(presetText);
                          setActiveNoteDraft(presetText);
                          setNotePopoverOpen(false);
                        } else {
                          setEntryNoteDraft(presetText);
                          setNotePopoverOpen(false);
                        }
                      }}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                        isActivePreset
                          ? 'bg-amber-500 text-white'
                          : secondaryBtnClass
                      }`}
                    >
                      {presetText}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 部屋ステータス掛札ポップオーバー（ご飯中・外出中・自由入力） */}
          {showControls && onSetRoomStatus && statusPopoverOpen && (
            <div
              role="dialog"
              aria-label="部屋のステータス掛札"
              className={`absolute bottom-full left-1/2 -translate-x-1/2 mb-2.5 w-[min(calc(100vw-1.5rem),26rem)] rounded-2xl p-3 sm:backdrop-blur-md z-30 ${surfaceClass}`}
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-1.5 text-[11px] font-extrabold">
                  <Tag size={13} className="text-amber-500 shrink-0" />
                  <span>2F個人ルームの掛札</span>
                </div>
                <button
                  type="button"
                  onClick={() => setStatusPopoverOpen(false)}
                  className={`grid size-6 place-items-center rounded-lg cursor-pointer transition-colors ${secondaryBtnClass}`}
                  aria-label="掛札パネルを閉じる"
                >
                  <X size={13} />
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {ROOM_STATUS_PRESETS.map((p) => {
                  const active = myRoomStatus?.preset === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        onSetRoomStatus({ preset: p.id, text: p.label });
                        setStatusPopoverOpen(false);
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer transition-colors ${
                        active ? 'text-white shadow-xs' : secondaryBtnClass
                      }`}
                      style={active ? { backgroundColor: p.color } : undefined}
                    >
                      <span>{p.emoji}</span>
                      <span>{p.label}</span>
                    </button>
                  );
                })}
                {myRoomStatus && (
                  <button
                    type="button"
                    onClick={() => {
                      onSetRoomStatus(null);
                      setCustomStatusDraft('');
                      setStatusPopoverOpen(false);
                    }}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer ${secondaryBtnClass}`}
                  >
                    外す
                  </button>
                )}
              </div>
              <form
                className="flex items-center gap-1.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  const cleaned = customStatusDraft.trim();
                  if (!cleaned) return;
                  onSetRoomStatus({ text: cleaned });
                  setCustomStatusDraft('');
                  setStatusPopoverOpen(false);
                }}
              >
                <input
                  type="text"
                  maxLength={MAX_ROOM_STATUS_LENGTH}
                  value={customStatusDraft}
                  onChange={(e) => setCustomStatusDraft(e.target.value)}
                  placeholder="自由入力（例: テスト前集中）"
                  className={`flex-1 min-w-0 px-3 py-1.5 rounded-xl text-xs focus:outline-none ${inputClass}`}
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-xl bg-[#536C80] text-white text-xs font-bold cursor-pointer shrink-0"
                >
                  表示
                </button>
              </form>
            </div>
          )}

          {/* スリム固定1行ドック */}
          <div className={`w-full rounded-2xl px-2.5 sm:px-3 py-2 sm:backdrop-blur-md ${surfaceClass}`}>
            {showControls && myTimer ? (
              (() => {
                const running = myTimer.status === 'running';
                const startedLabel = formatJstClockTime(myTimer.startedAt);
                return (
                  <div className="flex items-center justify-between gap-2 min-h-[38px]">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="relative flex size-2.5 shrink-0" aria-hidden="true">
                        {running && (
                          <span className="live-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75" />
                        )}
                        <span
                          className={`relative inline-flex rounded-full size-2.5 ${
                            running ? 'bg-emerald-500' : 'bg-amber-400'
                          }`}
                        />
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-baseline gap-1.5 font-numbers tabular-nums">
                          <span className="text-sm sm:text-base font-extrabold leading-none">
                            {formatTimerClock(myElapsedSec)}
                          </span>
                          <span
                            className={`text-[10px] sm:text-[11px] font-bold truncate ${
                              running
                                ? isDark
                                  ? 'text-emerald-300'
                                  : 'text-emerald-700'
                                : isDark
                                  ? 'text-amber-300'
                                  : 'text-amber-700'
                            }`}
                          >
                            {running
                              ? '勉強中'
                              : myTimer.sourceApp === 'studyquest' && myTimer.phase === 'rest'
                                ? '休憩(SQ)'
                                : '休憩中'}
                          </span>
                          {myTimer.sourceApp === 'studyquest' && (
                            <span
                              className={`hidden sm:inline text-[9px] font-bold px-1 py-0.5 rounded shrink-0 ${
                                isDark
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-emerald-50 text-emerald-700'
                              }`}
                            >
                              SQ
                            </span>
                          )}
                        </div>
                        {startedLabel && (
                          <p className={`hidden sm:block m-0 mt-0.5 text-[10px] font-medium truncate ${mutedTextClass}`}>
                            {myTimer.studyNote ? `ふきだし: ${myTimer.studyNote}` : `${startedLabel}入室`}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {onUpdateLiveSpot && (
                        <div
                          role="group"
                          aria-label="勉強場所を切り替え"
                          className={`inline-flex items-center rounded-xl p-0.5 text-[10.5px] font-bold ${
                            isDark ? 'bg-white/10' : 'bg-slate-900/6'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onUpdateLiveSpot('communal')}
                            className={`px-2 py-1 rounded-lg cursor-pointer transition-colors ${
                              myTimer.studySpot !== 'personal'
                                ? 'bg-[#536C80] text-white'
                                : mutedTextClass
                            }`}
                          >
                            1F大机
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateLiveSpot('personal')}
                            className={`px-2 py-1 rounded-lg cursor-pointer transition-colors ${
                              myTimer.studySpot === 'personal'
                                ? 'bg-[#536C80] text-white'
                                : mutedTextClass
                            }`}
                          >
                            2F個室
                          </button>
                        </div>
                      )}
                      {onSetRoomStatus && (
                        <button
                          type="button"
                          onClick={() => {
                            setNotePopoverOpen(false);
                            setStatusPopoverOpen((v) => !v);
                          }}
                          className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                            statusPopoverOpen ? 'bg-amber-500 text-white' : secondaryBtnClass
                          }`}
                          title="2F個人ルームのステータス掛札"
                        >
                          <Tag size={13} />
                          <span className="hidden md:inline max-w-[78px] truncate">
                            {myRoomStatus
                              ? `${getRoomStatusPreset(myRoomStatus.preset)?.emoji || ''}${myRoomStatus.text}`
                              : '掛札'}
                          </span>
                        </button>
                      )}
                      {onToggleCustomizeDesk && (
                        <button
                          type="button"
                          onClick={onToggleCustomizeDesk}
                          aria-expanded={customizingDesk}
                          className={`relative inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                            customizingDesk ? 'bg-[#536C80] text-white' : secondaryBtnClass
                          }`}
                          title="デスクの模様替え・宝箱"
                        >
                          <Palette size={13} />
                          <span className="hidden sm:inline">模様替え</span>
                          {pendingChestCount > 0 && (
                            <span className="inline-grid min-w-[16px] h-4 px-1 place-items-center rounded-full bg-amber-400 text-slate-900 text-[9px] font-extrabold font-numbers">
                              {pendingChestCount}
                            </span>
                          )}
                        </button>
                      )}
                      {onUpdateLiveNote && (
                        <button
                          type="button"
                          onClick={toggleNotePopover}
                          aria-expanded={notePopoverOpen}
                          className={`relative inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                            notePopoverOpen
                              ? 'bg-amber-500 text-white'
                              : secondaryBtnClass
                          }`}
                          title={myTimer.studyNote ? `ふきだし編集: ${myTimer.studyNote}` : 'ふきだしを出す'}
                          aria-label="ふきだしを編集"
                        >
                          <MessageCircle size={13} />
                          <span className="hidden sm:inline max-w-[92px] truncate">
                            {myTimer.studyNote || 'ふきだし'}
                          </span>
                          {myTimer.studyNote && !notePopoverOpen && (
                            <span
                              className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-amber-400 ring-2 ring-white dark:ring-slate-800"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      )}
                      {running
                        ? onPauseLive && (
                            <button
                              type="button"
                              disabled={liveBusy}
                              onClick={onPauseLive}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors disabled:opacity-50 ${secondaryBtnClass}`}
                            >
                              <Pause size={12} />
                              <span>休憩</span>
                            </button>
                          )
                        : !myTimer.isCapped &&
                          onResumeLive && (
                            <button
                              type="button"
                              disabled={liveBusy}
                              onClick={onResumeLive}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors disabled:opacity-50 ${secondaryBtnClass}`}
                            >
                              <Play size={12} />
                              <span>再開</span>
                            </button>
                          )}
                      {onFinishLive && (
                        <button
                          type="button"
                          disabled={liveBusy}
                          onClick={onFinishLive}
                          className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                        >
                          <Check size={13} strokeWidth={2.5} />
                          <span>退室</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={onOpenRaceSheet}
                        className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${secondaryBtnClass}`}
                        title="クラスレース・順位表を開く"
                      >
                        <Trophy size={13} className="text-amber-500" />
                        {myStanding?.hasScore && (
                          <span className={`font-numbers text-[11px] font-extrabold ${isDark ? 'text-blue-300' : 'text-blue-700'}`}>
                            {myStanding.computedRank}位
                          </span>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })()
            ) : (
              <div className="flex items-center justify-between gap-2 min-h-[38px]">
                {showControls ? (
                  <div className="flex items-center gap-1.5 sm:gap-2 flex-1 min-w-0">
                    <div
                      role="group"
                      aria-label="勉強場所を選ぶ"
                      className={`inline-flex items-center rounded-xl p-0.5 text-[10.5px] font-bold shrink-0 ${
                        isDark ? 'bg-white/10' : 'bg-slate-900/6'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setEntrySpotDraft('communal')}
                        className={`px-2 py-1 rounded-lg cursor-pointer transition-colors ${
                          entrySpotDraft === 'communal' ? 'bg-[#536C80] text-white' : mutedTextClass
                        }`}
                      >
                        1F大机
                      </button>
                      <button
                        type="button"
                        onClick={() => setEntrySpotDraft('personal')}
                        className={`px-2 py-1 rounded-lg cursor-pointer transition-colors ${
                          entrySpotDraft === 'personal' ? 'bg-[#536C80] text-white' : mutedTextClass
                        }`}
                      >
                        2F個室
                      </button>
                    </div>
                    {onStartLive && (
                      <button
                        type="button"
                        disabled={liveBusy}
                        onClick={handleEnter}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold active:scale-95 transition-all cursor-pointer disabled:opacity-50 shrink-0 shadow-sm"
                      >
                        <Play size={12} className="fill-current" />
                        <span>入室</span>
                      </button>
                    )}
                    {onSetRoomStatus && (
                      <button
                        type="button"
                        onClick={() => {
                          setNotePopoverOpen(false);
                          setStatusPopoverOpen((v) => !v);
                        }}
                        className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors shrink-0 ${
                          statusPopoverOpen
                            ? 'bg-amber-500 text-white'
                            : myRoomStatus
                              ? isDark
                                ? 'bg-amber-500/20 text-amber-200'
                                : 'bg-amber-50 text-amber-800'
                              : secondaryBtnClass
                        }`}
                        title="2F個人ルームの掛札を設定"
                      >
                        <Tag size={13} />
                        <span className="hidden sm:inline max-w-[78px] truncate">
                          {myRoomStatus
                            ? `${getRoomStatusPreset(myRoomStatus.preset)?.emoji || ''}${myRoomStatus.text}`
                            : '掛札'}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={toggleNotePopover}
                      aria-expanded={notePopoverOpen}
                      className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors min-w-0 max-w-[140px] ${
                        notePopoverOpen
                          ? 'bg-amber-500 text-white'
                          : entryNoteDraft
                            ? isDark
                              ? 'bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                              : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                            : secondaryBtnClass
                      }`}
                      title="入室時のふきだしを設定"
                    >
                      <MessageCircle size={13} className="shrink-0" />
                      <span className="hidden md:inline truncate">
                        {entryNoteDraft || 'ふきだし'}
                      </span>
                    </button>
                  </div>
                ) : (
                  <span className={`text-xs font-semibold flex-1 truncate ${mutedTextClass}`}>
                    みんなの様子を見守っています
                  </span>
                )}

                <div className="flex items-center gap-1.5 shrink-0">
                  {onToggleCustomizeDesk && (
                    <button
                      type="button"
                      onClick={onToggleCustomizeDesk}
                      aria-expanded={customizingDesk}
                      className={`relative inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors shrink-0 ${
                        customizingDesk ? 'bg-[#536C80] text-white' : secondaryBtnClass
                      }`}
                      title="デスクの模様替え・宝箱"
                    >
                      <Palette size={13} />
                      <span className="hidden sm:inline">模様替え</span>
                      {pendingChestCount > 0 && (
                        <span className="inline-grid min-w-[16px] h-4 px-1 place-items-center rounded-full bg-amber-400 text-slate-900 text-[9px] font-extrabold font-numbers">
                          {pendingChestCount}
                        </span>
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onOpenRaceSheet}
                    className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors shrink-0 ${secondaryBtnClass}`}
                  >
                    <Trophy size={13} className="text-amber-500" />
                    <span className="hidden sm:inline">レース・順位</span>
                    <span className="sm:hidden">順位</span>
                    {myStanding?.hasScore && (
                      <span className={`font-numbers text-[11px] font-extrabold ${isDark ? 'text-blue-300' : 'text-blue-700'}`}>
                        {myStanding.computedRank}位
                      </span>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

export default memo(StudyRoomSection);
