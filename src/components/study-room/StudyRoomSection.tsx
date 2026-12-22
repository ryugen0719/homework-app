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
  LayoutGrid,
  Maximize2,
  MessageCircle,
  Minimize2,
  Moon,
  MoonStar,
  Pause,
  Play,
  RotateCcw,
  Sun,
  Sunrise,
  Sunset,
  Trophy,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import StudentAvatar from '../StudentAvatar';
import { formatDuration } from '../../lib/format-duration';
import {
  formatJstClockTime,
  formatTimerClock,
  type LiveTimerState,
} from '../../hooks/useLiveTimer';
import type { CameraPresetId, ZoomCommand } from './StudyRoom3D';
import {
  computeBookStackCount,
  formatStudyRoomEventLine,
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

const CAMERA_PRESETS: Array<{ id: CameraPresetId; label: string }> = [
  { id: 'overview', label: '俯瞰' },
  { id: 'table', label: '大机' },
  { id: 'lounge', label: 'ラウンジ' },
  { id: 'window', label: '窓辺' },
  { id: 'booths', label: 'ブース' },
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
  showControls: boolean;
  paused?: boolean;
  myTimer: LiveTimerState | null;
  myElapsedSec: number;
  liveBusy: boolean;
  onStartLive?: (studyNote?: string) => void;
  onPauseLive?: () => void;
  onResumeLive?: () => void;
  onFinishLive?: () => void;
  onUpdateLiveNote?: (studyNote: string) => void;
  onOpenRaceSheet: () => void;
}

function StudyRoomSection({
  groupName,
  periodLabel,
  members,
  myStanding,
  serverEvents,
  showControls,
  paused = false,
  myTimer,
  myElapsedSec,
  liveBusy,
  onStartLive,
  onPauseLive,
  onResumeLive,
  onFinishLive,
  onUpdateLiveNote,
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
  }, []);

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
  const [zoomCommand, setZoomCommand] = useState<ZoomCommand>({ seq: 0, action: 'reset' });
  const [activePresetIdx, setActivePresetIdx] = useState<number>(0);
  const [entryNoteDraft, setEntryNoteDraft] = useState('');
  const [activeNoteDraft, setActiveNoteDraft] = useState('');
  const [notePopoverOpen, setNotePopoverOpen] = useState(false);
  const [showAllLogs, setShowAllLogs] = useState(false);
  const dockContainerRef = useRef<HTMLDivElement | null>(null);
  const bubblePresets = ['集中中🔥', 'あと少し！', '英単語', '数学', 'テスト対策', 'ひと休み☕'];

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

  // クライアント側で検知した入退室遷移を即時ログ反映
  const [localEvents, setLocalEvents] = useState<StudyRoomEvent[]>([]);
  const prevStatusMapRef = useRef<Map<string, 'idle' | 'running' | 'paused'>>(new Map());
  const initializedStatusRef = useRef(false);

  useEffect(() => {
    const prevMap = prevStatusMapRef.current;
    const nextMap = new Map<string, 'idle' | 'running' | 'paused'>();
    const detected: StudyRoomEvent[] = [];
    const nowIso = new Date().toISOString();

    for (const m of members) {
      nextMap.set(m.studentId, m.status);
      if (!initializedStatusRef.current) continue;
      const prev = prevMap.get(m.studentId) ?? 'idle';
      if (prev === m.status) continue;
      if (prev === 'idle' && m.status === 'running') {
        detected.push({
          id: `local-${m.studentId}-enter-${nowIso}`,
          studentId: m.studentId,
          displayName: m.displayName,
          type: 'enter',
          at: nowIso,
        });
      } else if (prev === 'running' && m.status === 'paused') {
        detected.push({
          id: `local-${m.studentId}-pause-${nowIso}`,
          studentId: m.studentId,
          displayName: m.displayName,
          type: 'pause',
          at: nowIso,
        });
      } else if (prev === 'paused' && m.status === 'running') {
        detected.push({
          id: `local-${m.studentId}-resume-${nowIso}`,
          studentId: m.studentId,
          displayName: m.displayName,
          type: 'resume',
          at: nowIso,
        });
      } else if (prev !== 'idle' && m.status === 'idle') {
        detected.push({
          id: `local-${m.studentId}-leave-${nowIso}`,
          studentId: m.studentId,
          displayName: m.displayName,
          type: 'leave',
          at: nowIso,
        });
      }
    }

    prevStatusMapRef.current = nextMap;
    initializedStatusRef.current = true;

    if (detected.length > 0) {
      const id = window.setTimeout(() => {
        setLocalEvents((prev) => [...detected, ...prev].slice(0, 8));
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

  const sendZoom = (action: 'in' | 'out' | 'reset') => {
    if (action === 'reset') {
      const nextIdx = (activePresetIdx + 1) % CAMERA_PRESETS.length;
      const nextPreset = CAMERA_PRESETS[nextIdx];
      setActivePresetIdx(nextIdx);
      setFocusedStudentId(null);
      setZoomCommand((prev) => ({ seq: prev.seq + 1, action: 'preset', preset: nextPreset.id }));
      return;
    }
    setZoomCommand((prev) => ({ seq: prev.seq + 1, action }));
  };

  const runningCount = members.filter((m) => m.status === 'running').length;
  const pausedCount = members.filter((m) => m.status === 'paused').length;
  const effective3D = !webglUnsupported && !prefer2D;
  const preset = TIME_PRESETS[timeMode];
  const isDark = preset.isDarkSurface;

  const focusedMember = focusedStudentId
    ? members.find((m) => m.studentId === focusedStudentId) ?? null
    : null;

  const activeMembersEventSig = members
    .filter((m) => (m.status === 'running' || m.status === 'paused') && m.startedAt)
    .map((m) => `${m.studentId}:${m.displayName}:${m.startedAt}`)
    .join('|');

  const mergedEvents = useMemo(() => {
    const all: StudyRoomEvent[] = [...localEvents, ...serverEvents];
    if (activeMembersEventSig) {
      for (const entry of activeMembersEventSig.split('|')) {
        const firstColon = entry.indexOf(':');
        const secondColon = entry.indexOf(':', firstColon + 1);
        if (firstColon > 0 && secondColon > firstColon) {
          const studentId = entry.slice(0, firstColon);
          const displayName = entry.slice(firstColon + 1, secondColon);
          const at = entry.slice(secondColon + 1);
          all.push({
            id: `active-${studentId}-${at}`,
            studentId,
            displayName,
            type: 'enter',
            at,
          });
        }
      }
    }
    const deduped: StudyRoomEvent[] = [];
    for (const ev of all) {
      const evMs = Date.parse(ev.at);
      const isDuplicate = deduped.some((existing) => {
        if (existing.id === ev.id) return true;
        if (existing.studentId !== ev.studentId || existing.type !== ev.type) return false;
        const exMs = Date.parse(existing.at);
        if (Number.isNaN(evMs) || Number.isNaN(exMs)) return false;
        return Math.abs(evMs - exMs) <= 15_000;
      });
      if (!isDuplicate) deduped.push(ev);
    }
    deduped.sort((a, b) => {
      const ta = Date.parse(a.at);
      const tb = Date.parse(b.at);
      return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
    });
    return deduped.slice(0, 6);
  }, [localEvents, serverEvents, activeMembersEventSig]);

  const visibleEvents = showAllLogs ? mergedEvents : mergedEvents.slice(0, 2);

  const handleEnter = () => {
    const note = entryNoteDraft.trim();
    setEnterTrigger((v) => v + 1);
    onStartLive?.(note || undefined);
    setEntryNoteDraft('');
    setNotePopoverOpen(false);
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
          timeMode={timeMode}
          autoRotate={false}
          enterTrigger={enterTrigger}
          focusedStudentId={focusedStudentId}
          onSelectStudent={setFocusedStudentId}
          zoomCommand={zoomCommand}
          enableDof={dofEnabled}
          dofLite={!isPc}
          paused={paused}
          weather={weather}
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
          timeMode={timeMode}
          enterTrigger={enterTrigger}
          focusedStudentId={focusedStudentId}
          onSelectStudent={setFocusedStudentId}
        />
      )}

      {/* 上部フローティング HUD */}
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-wrap items-start justify-between gap-2 p-3 sm:p-4 transition-opacity duration-500 ${
          hudQuiet ? 'opacity-35 hover:opacity-100' : 'opacity-100'
        }`}
      >
        {/* 左上：ステータス・グループ名・読み取り専用時間帯 */}
        <div
          className={`pointer-events-auto inline-flex flex-wrap items-center gap-2 rounded-2xl px-3 py-1.5 sm:backdrop-blur-md ${surfaceClass}`}
        >
          <span
            className={`size-2 rounded-full shrink-0 ${
              runningCount > 0 ? 'bg-amber-400' : isDark ? 'bg-slate-400' : 'bg-slate-400'
            }`}
            style={runningCount > 0 ? { boxShadow: '0 0 8px rgba(245,158,11,0.65)' } : undefined}
            aria-hidden="true"
          />
          <span className="text-xs sm:text-sm font-extrabold tracking-tight truncate max-w-[140px] sm:max-w-none">
            {groupName}
          </span>
          <span className={`text-[11px] font-semibold font-numbers ${mutedTextClass}`}>
            {runningCount > 0
              ? `${runningCount}人が勉強中${pausedCount > 0 ? ` · 休憩${pausedCount}` : ''}`
              : pausedCount > 0
                ? `${pausedCount}人が休憩中`
                : '静かな時間'}
          </span>
          {periodLabel && (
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
                {weather ? renderWeatherIcon(weather.condition, timeMode) : renderTimeIcon(timeMode)}
                <span>{preset.label}</span>
                {weather && (
                  <span className={`font-semibold ${mutedTextClass}`}>{weather.tempC}°</span>
                )}
                <span className={`hidden sm:inline font-semibold ${mutedTextClass}`}>{clockLabel}</span>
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

          {effective3D && (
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
        </div>
      </div>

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
          <button
            type="button"
            onClick={() => sendZoom('reset')}
            className={`flex flex-col items-center justify-center w-10 sm:w-9 min-h-[42px] sm:min-h-[38px] py-1 gap-0.5 rounded-xl sm:backdrop-blur-md cursor-pointer active:scale-95 transition-all ${surfaceClass}`}
            title={`視点を切り替え（次: ${CAMERA_PRESETS[(activePresetIdx + 1) % CAMERA_PRESETS.length].label} / Rキー・ダブルタップで全体）`}
            aria-label={`視点を切り替え（現在: ${CAMERA_PRESETS[activePresetIdx].label}）`}
          >
            <RotateCcw size={13} />
            <span className="text-[9px] font-bold leading-none">
              {CAMERA_PRESETS[activePresetIdx].label}
            </span>
          </button>
        </div>
      )}

      {/* 左下：控えめな入退室ログ（デスクトップのみ・付箋ポップオーバー表示中は自動で退避） */}
      <div
        className={`hidden md:block absolute left-4 bottom-24 z-20 max-w-[270px] transition-opacity duration-300 ${
          notePopoverOpen
            ? 'opacity-0 pointer-events-none'
            : hudQuiet
              ? 'opacity-20 hover:opacity-100'
              : 'opacity-100'
        }`}
      >
        <div className={`rounded-2xl px-3 py-2 sm:backdrop-blur-md ${surfaceClass}`}>
          {mergedEvents.length === 0 ? (
            <p className={`m-0 text-[11px] font-medium ${mutedTextClass}`}>
              ドラッグ回転 · 右ドラッグ/2本指/WASD移動 · R/ダブルタップ全体
            </p>
          ) : (
            <div className="space-y-0.5">
              {visibleEvents.map((ev) => {
                const line = formatStudyRoomEventLine(ev);
                return (
                  <p
                    key={ev.id}
                    className={`m-0 text-[11px] font-medium font-numbers tabular-nums flex items-center gap-1.5 ${
                      isDark ? 'text-slate-200' : 'text-slate-700'
                    }`}
                  >
                    {line.time && (
                      <span className={`font-semibold shrink-0 ${mutedTextClass}`}>
                        {line.time}
                      </span>
                    )}
                    <span className="truncate">{line.text}</span>
                  </p>
                );
              })}
              {mergedEvents.length > 2 && (
                <button
                  type="button"
                  onClick={() => setShowAllLogs((v) => !v)}
                  className={`inline-flex items-center gap-0.5 pt-0.5 text-[10px] font-bold cursor-pointer ${
                    isDark ? 'text-blue-300 hover:text-blue-200' : 'text-blue-700 hover:text-blue-800'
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
                      <span>ほか {mergedEvents.length - 2}件</span>
                    </>
                  )}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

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
                    {onStartLive && (
                      <button
                        type="button"
                        disabled={liveBusy}
                        onClick={handleEnter}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold active:scale-95 transition-all cursor-pointer disabled:opacity-50 shrink-0 shadow-sm"
                      >
                        <Play size={12} className="fill-current" />
                        <span>入室する</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={toggleNotePopover}
                      aria-expanded={notePopoverOpen}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors min-w-0 flex-1 sm:flex-initial max-w-[220px] ${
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
                      <span className="truncate">
                        {entryNoteDraft || 'ふきだしを設定'}
                      </span>
                    </button>
                  </div>
                ) : (
                  <span className={`text-xs font-semibold flex-1 truncate ${mutedTextClass}`}>
                    みんなの様子を見守っています
                  </span>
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
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

export default memo(StudyRoomSection);
