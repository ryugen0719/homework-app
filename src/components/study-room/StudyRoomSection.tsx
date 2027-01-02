'use client';

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Aperture,
  Armchair,
  BookOpen,
  Briefcase,
  Check,
  ChevronUp,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  Coffee,
  Droplets,
  Eye,
  Flag,
  Footprints,
  HelpCircle,
  Home,
  MapPin,
  Maximize2,
  MessageCircle,
  Minimize2,
  Moon,
  MoonStar,
  MoreHorizontal,
  Package,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Shirt,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Sunrise,
  Sunset,
  Tag,
  Trees,
  Trophy,
  Users,
  Utensils,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  getDeskItemById,
  getStudySpotLabel,
  isRestSpot,
  MAX_ROOM_STATUS_LENGTH,
  ROOM_STATUS_PRESETS,
  type DeskItemDef,
  type DeskMemberCollection,
  type DeskRoomStatus,
  type DeskSlotId,
  type RoomStatusPresetId,
  type StudySpot,
} from '../../lib/study-desk';
import MemberDeskDrawer from './MemberDeskDrawer';
import DeskItemPreviewModal from './DeskItemPreviewModal';
import StudentAvatar from '../StudentAvatar';
import { formatDuration } from '../../lib/format-duration';
import { useModalBackgroundLock } from '../../hooks/useModalBackgroundLock';
import {
  formatTimerClock,
  type LiveTimerState,
} from '../../hooks/useLiveTimer';
import type { CameraPresetId, EditorCameraAngle, FpvAnchorId, ZoomCommand } from './StudyRoom3D';
import type { LibraryRaceBoardData } from './textures';
import {
  computeBookStackCount,
  formatStudyRoomActivityLine,
  getCurrentTimeModeJst,
  getJstClockParts,
  getStickyNotePalette,
  MAX_STUDY_NOTE_CHARS,
  selectDisplayRoomMembers,
  TIME_PRESETS,
  type StudyRoomEvent,
  type StudyRoomMember,
  type StudyRoomTimeMode,
  type StudyRoomWeatherCondition,
  type StudyRoomWeatherData,
} from './types';

function renderRoomStatusIcon(preset?: RoomStatusPresetId, size = 12) {
  switch (preset) {
    case 'meal':
      return <Utensils size={size} className="shrink-0" aria-hidden="true" />;
    case 'out':
      return <Footprints size={size} className="shrink-0" aria-hidden="true" />;
    case 'break':
      return <Coffee size={size} className="shrink-0" aria-hidden="true" />;
    case 'club':
      return <Briefcase size={size} className="shrink-0" aria-hidden="true" />;
    case 'bath':
      return <Droplets size={size} className="shrink-0" aria-hidden="true" />;
    case 'sleep':
      return <Moon size={size} className="shrink-0" aria-hidden="true" />;
    case 'free':
      return <Sparkles size={size} className="shrink-0" aria-hidden="true" />;
    default:
      return <Tag size={size} className="shrink-0" aria-hidden="true" />;
  }
}

function renderSpotIcon(spot: StudySpot, size = 14) {
  switch (spot) {
    case 'personal':
      return <Home size={size} className="shrink-0" aria-hidden="true" />;
    case 'lounge':
      return <Armchair size={size} className="shrink-0" aria-hidden="true" />;
    case 'courtyard':
      return <Trees size={size} className="shrink-0" aria-hidden="true" />;
    default:
      return <BookOpen size={size} className="shrink-0" aria-hidden="true" />;
  }
}

import StudyRoomLoader from './StudyRoomLoader';

const StudyRoom3D = dynamic(() => import('./StudyRoom3D'), {
  ssr: false,
  loading: () => (
    <StudyRoomLoader
      label="3D自習室を構築しています"
      sublabel="ジオラマ・照明をセットアップ中"
    />
  ),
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
  { id: 'piloti', label: '中庭', shortLabel: '中庭' },
];

const STORAGE_KEY_DOF = 'homework_study_room_dof_v2';
const WEATHER_REFRESH_COOLDOWN_MS = 5 * 60_000;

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
  selectedEditSlot?: DeskSlotId | null;
  onSelectEditSlot?: (slot: DeskSlotId) => void;
  pendingChestCount?: number;
  myRoomStatus?: DeskRoomStatus | null;
  onToggleCustomizeDesk?: () => void;
  onFetchMemberDesk?: (studentId: string) => Promise<DeskMemberCollection | null>;
  onOpenAvatarCustomize?: () => void;
  onOpenGroupManage?: () => void;
  rankingOptOut?: boolean;
  onToggleRankingOptOut?: () => void;
  togglingRankingOptOut?: boolean;
  onSetRoomStatus?: (status: { preset?: RoomStatusPresetId; text?: string } | null) => void;
  myTimer: LiveTimerState | null;
  myElapsedSec: number;
  liveBusy: boolean;
  onStartLive?: (studyNote?: string, studySpot?: StudySpot) => void;
  onPauseLive?: () => void;
  onResumeLive?: () => void;
  onFinishLive?: () => void;
  onCancelLive?: () => void;
  onUpdateLiveNote?: (studyNote: string) => void;
  onUpdateLiveSpot?: (studySpot: StudySpot) => void;
  onOpenRaceSheet: () => void;
}

function StudyRoomSection({
  groupName,
  periodLabel,
  members,
  serverEvents,
  weeklyGoalMinutes = 120,
  raceBoardData,
  overrideTimeMode,
  isDemo = false,
  compact = false,
  showControls,
  paused = false,
  customizingDesk = false,
  selectedEditSlot = null,
  onSelectEditSlot,
  pendingChestCount = 0,
  myRoomStatus = null,
  onToggleCustomizeDesk,
  onFetchMemberDesk,
  onOpenAvatarCustomize,
  onOpenGroupManage,
  rankingOptOut = false,
  onToggleRankingOptOut,
  togglingRankingOptOut = false,
  onSetRoomStatus,
  myTimer,
  myElapsedSec,
  liveBusy,
  onStartLive,
  onPauseLive,
  onResumeLive,
  onFinishLive,
  onCancelLive,
  onUpdateLiveNote,
  onUpdateLiveSpot,
  onOpenRaceSheet,
}: StudyRoomSectionProps) {
  const [webglUnsupported, setWebglUnsupported] = useState(false);
  const [isPc, setIsPc] = useState(false);
  const [dofEnabled, setDofEnabled] = useState<boolean>(() => {
    const defaultDof =
      typeof window !== 'undefined' &&
      window.matchMedia('(pointer: fine) and (min-width: 768px)').matches;
    return readStoredBool(STORAGE_KEY_DOF, defaultDof);
  });
  const lastWeatherFetchRef = useRef<number>(0);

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
  const [editorAngleCommand, setEditorAngleCommand] = useState<{
    seq: number;
    angle: EditorCameraAngle;
  } | null>(null);
  const [activeEditorAngle, setActiveEditorAngle] = useState<EditorCameraAngle>('front');
  const [firstPersonMode, setFirstPersonMode] = useState(false);
  const [fpvAnchorCommand, setFpvAnchorCommand] = useState<{
    seq: number;
    anchor: FpvAnchorId;
  } | null>(null);
  const [cameraModified, setCameraModified] = useState(false);
  const [cameraHelpOpen, setCameraHelpOpen] = useState(false);
  const [entryNoteDraft, setEntryNoteDraft] = useState('');
  const [activeNoteDraft, setActiveNoteDraft] = useState('');
  const [notePopoverOpen, setNotePopoverOpen] = useState(false);
  const [statusPopoverOpen, setStatusPopoverOpen] = useState(false);
  const [customStatusDraft, setCustomStatusDraft] = useState('');
  const [presetMenuOpen, setPresetMenuOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [topMoreOpen, setTopMoreOpen] = useState(false);
  const [dockMoreOpen, setDockMoreOpen] = useState(false);
  const [movePopoverOpen, setMovePopoverOpen] = useState(false);
  const [inspectedMemberId, setInspectedMemberId] = useState<string | null>(null);
  const [memberDeskCache, setMemberDeskCache] = useState<Record<string, DeskMemberCollection>>({});
  const [memberDeskLoadingId, setMemberDeskLoadingId] = useState<string | null>(null);
  const [memberDeskError, setMemberDeskError] = useState<string | null>(null);
  const [previewItemState, setPreviewItemState] = useState<{
    item: DeskItemDef;
    ownerName?: string;
    slotLabel?: string;
  } | null>(null);
  const memberDeskReqRef = useRef<number>(0);
  const dockContainerRef = useRef<HTMLDivElement | null>(null);
  const presetMenuRef = useRef<HTMLDivElement | null>(null);
  const cameraHelpRef = useRef<HTMLDivElement | null>(null);
  const activityRef = useRef<HTMLDivElement | null>(null);
  const topMoreRef = useRef<HTMLDivElement | null>(null);

  const openMemberDesk = (studentId: string) => {
    if (!onFetchMemberDesk) return;
    const target = members.find((m) => m.studentId === studentId);
    if (!target || target.isMe) return;
    setInspectedMemberId(studentId);
    setMemberDeskError(null);
    if (memberDeskCache[studentId]) {
      setMemberDeskLoadingId(null);
      return;
    }
    const reqId = memberDeskReqRef.current + 1;
    memberDeskReqRef.current = reqId;
    setMemberDeskLoadingId(studentId);
    void onFetchMemberDesk(studentId)
      .then((data) => {
        if (memberDeskReqRef.current !== reqId) return;
        if (data) {
          setMemberDeskCache((prev) => ({ ...prev, [studentId]: data }));
          setMemberDeskError(null);
        } else {
          setMemberDeskError('持ち物を読み込めませんでした');
        }
      })
      .catch(() => {
        if (memberDeskReqRef.current !== reqId) return;
        setMemberDeskError('通信エラーが発生しました');
      })
      .finally(() => {
        if (memberDeskReqRef.current === reqId) {
          setMemberDeskLoadingId(null);
        }
      });
  };

  const [prevCustomizingDesk, setPrevCustomizingDesk] = useState(customizingDesk);
  if (customizingDesk !== prevCustomizingDesk) {
    setPrevCustomizingDesk(customizingDesk);
    if (customizingDesk) {
      setActiveEditorAngle('front');
      setFirstPersonMode(false);
      setInspectedMemberId(null);
    }
  }

  const selectEditorAngle = (angle: EditorCameraAngle) => {
    setActiveEditorAngle(angle);
    setEditorAngleCommand((prev) => ({ seq: (prev?.seq ?? 0) + 1, angle }));
  };

  const enterFirstPerson = (anchor: FpvAnchorId = 'here') => {
    setPresetMenuOpen(false);
    setCameraHelpOpen(false);
    setActivityOpen(false);
    setTopMoreOpen(false);
    setDockMoreOpen(false);
    setMovePopoverOpen(false);
    setStatusPopoverOpen(false);
    setNotePopoverOpen(false);
    setFocusedStudentId(null);
    setFocusedPersonalRoomId(null);
    setInspectedMemberId(null);
    setFirstPersonMode(true);
    setFpvAnchorCommand((prev) => ({ seq: (prev?.seq ?? 0) + 1, anchor }));
  };

  const exitFirstPerson = () => {
    setFirstPersonMode(false);
  };
  const bubblePresets: Array<{ text: string; bg: string; textColor: string }> = [
    { text: '集中中', bg: '#FFF3B0', textColor: '#4A3908' },
    { text: 'あと少し！', bg: '#FFDCD1', textColor: '#5B2518' },
    { text: '英単語', bg: '#D6ECFF', textColor: '#163D5E' },
    { text: '数学', bg: '#D3F4DF', textColor: '#144228' },
    { text: 'テスト対策', bg: '#E7DDFC', textColor: '#362364' },
    { text: '質問OK', bg: '#E0F7FA', textColor: '#114B57' },
  ];

  useEffect(() => {
    if (!activityOpen && !topMoreOpen && !dockMoreOpen && !movePopoverOpen && !statusPopoverOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (activityOpen && activityRef.current && !activityRef.current.contains(target)) {
        setActivityOpen(false);
      }
      if (topMoreOpen && topMoreRef.current && !topMoreRef.current.contains(target)) {
        setTopMoreOpen(false);
      }
      if (
        (dockMoreOpen || movePopoverOpen || statusPopoverOpen) &&
        dockContainerRef.current &&
        !dockContainerRef.current.contains(target)
      ) {
        setDockMoreOpen(false);
        setMovePopoverOpen(false);
        setStatusPopoverOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setActivityOpen(false);
        setTopMoreOpen(false);
        setDockMoreOpen(false);
        setMovePopoverOpen(false);
        setStatusPopoverOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [activityOpen, topMoreOpen, dockMoreOpen, movePopoverOpen, statusPopoverOpen]);

  useEffect(() => {
    if (!presetMenuOpen && !cameraHelpOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (presetMenuOpen && presetMenuRef.current && !presetMenuRef.current.contains(e.target as Node)) {
        setPresetMenuOpen(false);
      }
      if (cameraHelpOpen && cameraHelpRef.current && !cameraHelpRef.current.contains(e.target as Node)) {
        setCameraHelpOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setPresetMenuOpen(false);
        setCameraHelpOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [presetMenuOpen, cameraHelpOpen]);

  useEffect(() => {
    if (!notePopoverOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (dockContainerRef.current && !dockContainerRef.current.contains(e.target as Node)) {
        setNotePopoverOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setNotePopoverOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [notePopoverOpen]);

  useEffect(() => {
    if (!firstPersonMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setFirstPersonMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [firstPersonMode]);

  useEffect(() => {
    if (!inspectedMemberId || previewItemState) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setInspectedMemberId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [inspectedMemberId, previewItemState]);

  // 没入モード：Fullscreen API / Escape / Wake Lock
  useModalBackgroundLock(immersiveMode);
  useEffect(() => {
    if (!immersiveMode) return;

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

  const displayMembers = useMemo(() => selectDisplayRoomMembers(members), [members]);
  const runningCount = displayMembers.filter((m) => m.status === 'running').length;
  const pausedCount = displayMembers.filter((m) => m.status === 'paused').length;
  const effective3D = !webglUnsupported;
  const effectiveTimeMode = overrideTimeMode ?? timeMode;
  const preset = TIME_PRESETS[effectiveTimeMode];
  const isDark = preset.isDarkSurface;

  const focusedMember = focusedStudentId
    ? displayMembers.find((m) => m.studentId === focusedStudentId) ?? null
    : null;

  const focusedPersonalMember = focusedPersonalRoomId
    ? displayMembers.find((m) => m.studentId === focusedPersonalRoomId) ?? null
    : null;

  const inspectedMember = inspectedMemberId
    ? displayMembers.find((m) => m.studentId === inspectedMemberId && !m.isMe) ?? null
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

  const visibleEvents = mergedEvents.slice(0, 6);

  const handleMoveSpot = (spot: StudySpot) => {
    if (liveBusy) return;
    setDockMoreOpen(false);
    setMovePopoverOpen(false);
    setNotePopoverOpen(false);
    setStatusPopoverOpen(false);
    if (myTimer) {
      const currentSpot: StudySpot = myTimer.studySpot || 'communal';
      if (myTimer.status === 'running' && currentSpot === spot) {
        return;
      }
      if (myTimer.status === 'paused' && isRestSpot(spot) && currentSpot === spot) {
        return;
      }
      onUpdateLiveSpot?.(spot);
      return;
    }
    const note = entryNoteDraft.trim();
    if (!isRestSpot(spot)) {
      setEnterTrigger((v) => v + 1);
    }
    onStartLive?.(note || undefined, spot);
    setEntryNoteDraft('');
  };

  const spotOccupancy = useMemo<Record<StudySpot, number>>(() => {
    const counts: Record<StudySpot, number> = {
      communal: 0,
      personal: 0,
      lounge: 0,
      courtyard: 0,
    };
    for (const m of displayMembers) {
      if (m.status === 'idle') continue;
      if (m.status === 'paused') {
        counts[m.studySpot === 'courtyard' ? 'courtyard' : 'lounge'] += 1;
      } else {
        counts[m.studySpot === 'personal' ? 'personal' : 'communal'] += 1;
      }
    }
    return counts;
  }, [displayMembers]);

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
          members={displayMembers}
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
          selectedEditSlot={selectedEditSlot}
          onSelectEditSlot={onSelectEditSlot}
          editorAngleCommand={editorAngleCommand}
          firstPersonMode={firstPersonMode}
          fpvAnchorCommand={fpvAnchorCommand}
          onCameraStateChange={({ isModified }) => setCameraModified(isModified)}
          weather={isDemo ? null : weather}
          boardSummary={boardSummary}
          raceBoardData={computedRaceBoard}
          onClickRaceBoard={onOpenRaceSheet}
          onMoveSpot={showControls ? handleMoveSpot : undefined}
          onInspectItem={(itemId, meta) => {
            const def = getDeskItemById(itemId);
            if (def) setPreviewItemState({ item: def, ...meta });
          }}
          canControl={showControls && (Boolean(onStartLive) || Boolean(onUpdateLiveSpot))}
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
        <div
          className={`flex h-full w-full items-center justify-center p-6 ${
            isDark ? 'bg-[#1E2C3E] text-slate-100' : 'bg-[#EEF2F6] text-slate-800'
          }`}
        >
          <div
            className={`w-full max-w-sm rounded-3xl px-6 py-7 text-center shadow-lg ${
              isDark ? 'bg-white/8 text-slate-100' : 'bg-white/90 text-slate-800'
            }`}
          >
            <p className="m-0 text-sm font-extrabold">3D自習室を表示できません</p>
            <p className={`m-0 mt-2 text-xs leading-relaxed ${mutedTextClass}`}>
              このブラウザまたは端末では WebGL が利用できないため、3D自習室を描画できません。ブラウザのハードウェアアクセラレーションを有効にするか、別のブラウザでお試しください。
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 inline-flex items-center justify-center gap-1.5 rounded-full bg-[#3E5870] px-5 py-2 text-xs font-bold text-white transition hover:bg-[#334A5F] cursor-pointer"
            >
              <RotateCcw size={13} aria-hidden="true" />
              <span>再読み込み</span>
            </button>
          </div>
        </div>
      )}

      {/* 上部フローティング HUD */}
      {!customizingDesk && !firstPersonMode && (
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-wrap items-start justify-between gap-2 ${
          compact ? 'p-2' : 'p-3 sm:p-4'
        } transition-opacity duration-500 ${
          hudQuiet ? 'opacity-35 hover:opacity-100' : 'opacity-100'
        }`}
      >
        {/* 左上：超シンプル状態ピル（クリックで活動ログ展開） */}
        <div ref={activityRef} className="pointer-events-auto relative flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActivityOpen((v) => !v)}
            aria-expanded={activityOpen}
            className={`inline-flex items-center gap-1.5 rounded-full cursor-pointer transition-all hover:opacity-95 ${
              compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
            } sm:backdrop-blur-md ${surfaceClass}`}
            title="最近の活動を見る"
          >
            <span
              className={`size-2 rounded-full shrink-0 ${
                runningCount > 0 ? 'bg-emerald-500' : pausedCount > 0 ? 'bg-amber-400' : 'bg-slate-400'
              }`}
              aria-hidden="true"
            />
            <span className="font-bold font-numbers">
              {runningCount > 0
                ? `${runningCount}人勉強中`
                : pausedCount > 0
                  ? `${pausedCount}人休憩中`
                  : groupName}
            </span>
          </button>

          {!myTimer && (() => {
            const meSq = displayMembers.find(
              (m) => m.isMe && m.status === 'running' && m.sourceApp === 'studyquest'
            );
            if (!meSq) return null;
            return (
              <button
                type="button"
                onClick={() => selectCameraPreset('myroom')}
                className={`inline-flex items-center gap-1.5 rounded-full cursor-pointer transition-all hover:opacity-95 ${
                  compact ? 'px-2.5 py-1 text-[10.5px]' : 'px-3 py-1.5 text-[11px]'
                } font-bold font-numbers sm:backdrop-blur-md ${
                  isDark
                    ? 'bg-teal-500/22 text-teal-200 border border-teal-400/30'
                    : 'bg-teal-50/95 text-teal-800 border border-teal-300/70'
                }`}
                title="自分の2F個室を見る"
              >
                <span className="size-1.5 rounded-full bg-teal-400 shrink-0" aria-hidden="true" />
                <span>2F個室 · Study Questで勉強中 {Math.max(0, Math.floor(meSq.liveElapsedSec / 60))}分</span>
              </button>
            );
          })()}

          {activityOpen && (
            <div
              className={`absolute left-0 top-full mt-2 w-[260px] rounded-2xl p-3 sm:backdrop-blur-md z-30 ${surfaceClass}`}
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[11px] font-extrabold truncate">{groupName}</span>
                {periodLabel && (
                  <span className={`text-[10px] font-semibold shrink-0 ${mutedTextClass}`}>
                    {periodLabel}
                  </span>
                )}
              </div>
              {mergedEvents.length === 0 ? (
                <p className={`m-0 text-[11px] font-medium ${mutedTextClass}`}>
                  ドラッグ回転 · 右ドラッグ移動 · 家具タップで移動
                </p>
              ) : (
                <div className="space-y-2">
                  {visibleEvents.map((ev) => {
                    const line = formatStudyRoomActivityLine(ev);
                    const dotColor =
                      line.kind === 'milestone'
                        ? 'bg-amber-400'
                        : line.kind === 'enter'
                          ? 'bg-emerald-500'
                          : line.kind === 'resume'
                            ? 'bg-blue-500'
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
                          <p className="m-0 text-[11px] font-bold leading-snug truncate">
                            {line.headline}
                          </p>
                          <p className={`m-0 mt-0.5 text-[10px] font-medium font-numbers tabular-nums truncate ${mutedTextClass}`}>
                            {line.time}
                            {line.detail ? ` · ${line.detail}` : ''}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 右上：個人ルーム / レース / ⋯メニュー（最小限の情報量） */}
        <div ref={topMoreRef} className="pointer-events-auto relative flex items-center gap-1.5">
          <div
            role="group"
            aria-label="自習室・レース切替"
            className={`inline-flex items-center rounded-xl p-0.5 sm:backdrop-blur-md text-[11px] font-bold ${surfaceClass}`}
          >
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
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                  CAMERA_PRESETS[activePresetIdx]?.id === 'personal' ||
                  CAMERA_PRESETS[activePresetIdx]?.id === 'myroom' ||
                  Boolean(focusedPersonalRoomId)
                    ? 'bg-[#3E5870] text-white ring-1 ring-white/40 shadow-xs'
                    : isDark
                      ? 'text-slate-200 hover:text-white hover:bg-white/10'
                      : 'text-slate-700 hover:text-slate-900 hover:bg-slate-100'
                }`}
                title="2F個人ルームを見る"
              >
                <Home size={12} />
                <span>個人ルーム</span>
              </button>
            )}
            <button
              type="button"
              aria-pressed="false"
              onClick={onOpenRaceSheet}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                isDark
                  ? 'text-slate-200 hover:text-white hover:bg-white/10'
                  : 'text-slate-700 hover:text-slate-900 hover:bg-slate-100'
              }`}
              title="クラスレース・順位表を開く"
            >
              <Trophy size={12} className="text-amber-500" />
              <span>レース</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setTopMoreOpen((v) => !v)}
            aria-expanded={topMoreOpen}
            aria-label="表示設定"
            title="表示設定（時間帯・ミニチュアぼかし・没入）"
            className={`grid size-8 place-items-center rounded-xl sm:backdrop-blur-md cursor-pointer transition-colors ${
              topMoreOpen ? 'bg-[#3E5870] text-white' : surfaceClass
            }`}
          >
            <SlidersHorizontal size={14} />
          </button>

          {topMoreOpen && (
            <div
              className={`absolute right-0 top-full mt-2 w-[228px] rounded-2xl p-2 space-y-1 sm:backdrop-blur-md z-30 ${surfaceClass}`}
            >
              <div className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-[11px] font-bold ${isDark ? 'bg-white/8' : 'bg-slate-900/5'}`}>
                <span className="inline-flex items-center gap-1.5">
                  {weather && !isDemo
                    ? renderWeatherIcon(weather.condition, effectiveTimeMode)
                    : renderTimeIcon(effectiveTimeMode)}
                  <span>{preset.label}</span>
                  {weather && !isDemo && <span className={mutedTextClass}>{weather.tempC}°</span>}
                </span>
                {!isDemo && <span className={`font-numbers ${mutedTextClass}`}>{clockLabel}</span>}
              </div>

              {effective3D && !compact && (
                <button
                  type="button"
                  onClick={() => {
                    toggleDof();
                    setTopMoreOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer transition-colors ${secondaryBtnClass}`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Aperture size={13} />
                    <span>ミニチュアぼかし</span>
                  </span>
                  <span className={mutedTextClass}>{dofEnabled ? 'ON' : 'OFF'}</span>
                </button>
              )}

              {!compact && (
                <button
                  type="button"
                  onClick={() => {
                    setImmersiveMode((v) => !v);
                    setTopMoreOpen(false);
                  }}
                  className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer transition-colors ${secondaryBtnClass}`}
                >
                  {immersiveMode ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                  <span>{immersiveMode ? '没入モードを終了' : '全画面（没入）'}</span>
                </button>
              )}

              {(onOpenAvatarCustomize || (!isDemo && (onOpenGroupManage || onToggleRankingOptOut))) && (
                <div className={`mt-1.5 space-y-1 border-t pt-1.5 ${isDark ? 'border-white/10' : 'border-slate-900/10'}`}>
                  <p className={`m-0 px-2.5 py-0.5 text-[10px] font-bold ${mutedTextClass}`}>
                    自習室設定
                  </p>
                  {onOpenAvatarCustomize && (
                    <button
                      type="button"
                      onClick={() => {
                        setTopMoreOpen(false);
                        onOpenAvatarCustomize();
                      }}
                      className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer transition-colors ${secondaryBtnClass}`}
                    >
                      <Shirt size={13} />
                      <span>キャラクター設定</span>
                    </button>
                  )}
                  {!isDemo && onOpenGroupManage && (
                    <button
                      type="button"
                      onClick={() => {
                        setTopMoreOpen(false);
                        onOpenGroupManage();
                      }}
                      className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer transition-colors ${secondaryBtnClass}`}
                    >
                      <Users size={13} />
                      <span>メンバー・友達招待</span>
                    </button>
                  )}
                  {!isDemo && onToggleRankingOptOut && (
                    <button
                      type="button"
                      disabled={togglingRankingOptOut}
                      onClick={() => {
                        onToggleRankingOptOut();
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer transition-colors disabled:opacity-50 ${secondaryBtnClass}`}
                    >
                      <span className="inline-flex items-center gap-2">
                        <Trophy size={13} />
                        <span>レース表示</span>
                      </span>
                      <span className={rankingOptOut ? mutedTextClass : 'text-emerald-500'}>
                        {rankingOptOut ? '非表示' : '参加中'}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      )}

      {/* 模様替えモード用フローティング・エディタバー */}
      {effective3D && customizingDesk && (
        <div className="pointer-events-none absolute inset-x-0 top-3 sm:top-4 z-30 flex justify-center px-3 md:pr-[396px]">
          <div
            className={`pointer-events-auto inline-flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 rounded-2xl px-2.5 py-1.5 sm:backdrop-blur-md ${surfaceClass}`}
          >
            <span className="inline-flex items-center gap-1.5 px-1.5 text-[11px] font-extrabold whitespace-nowrap">
              <Palette size={13} className="text-amber-500 shrink-0" />
              <span>マイルーム模様替え</span>
            </span>
            <div
              role="group"
              aria-label="カメラ角度"
              className={`inline-flex items-center gap-0.5 rounded-xl p-0.5 ${
                isDark ? 'bg-white/10' : 'bg-slate-900/6'
              }`}
            >
              {(
                [
                  { id: 'front', label: '正面' },
                  { id: 'iso', label: '斜め' },
                  { id: 'top', label: '真上' },
                ] as const
              ).map((ang) => {
                const active = activeEditorAngle === ang.id;
                return (
                  <button
                    key={ang.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => selectEditorAngle(ang.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#3E5870] text-white shadow-xs'
                        : `${mutedTextClass} hover:bg-current/5`
                    }`}
                  >
                    {ang.label}
                  </button>
                );
              })}
            </div>
            {onToggleCustomizeDesk && (
              <button
                type="button"
                onClick={onToggleCustomizeDesk}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold cursor-pointer active:scale-95 transition-all whitespace-nowrap"
              >
                <Check size={12} strokeWidth={2.5} />
                <span>完了</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 一人称モード用ミニマルHUD */}
      {effective3D && firstPersonMode && !customizingDesk && (
        <>
          <div className="pointer-events-none absolute inset-x-0 top-3 sm:top-4 z-30 flex justify-center px-3">
            <div
              className={`pointer-events-auto inline-flex flex-wrap items-center justify-center gap-1 rounded-full px-2 py-1.5 sm:backdrop-blur-md ${surfaceClass}`}
            >
              <span className="inline-flex items-center gap-1 pl-1.5 pr-1 text-[11px] font-extrabold whitespace-nowrap">
                <Eye size={12} className="text-sky-500 shrink-0" />
                <span>一人称</span>
              </span>
              {showControls && (
                <div
                  role="group"
                  aria-label="移動する場所"
                  className={`inline-flex items-center gap-0.5 rounded-full p-0.5 ${
                    isDark ? 'bg-white/10' : 'bg-slate-900/6'
                  }`}
                >
                  {(
                    [
                      { id: 'communal', label: '1F大机' },
                      { id: 'personal', label: '2F個室' },
                      { id: 'lounge', label: '1Fソファ' },
                      { id: 'courtyard', label: '中庭' },
                    ] as const
                  ).map((spot) => {
                    const effectiveSpot: StudySpot | null = !myTimer
                      ? null
                      : myTimer.status === 'paused'
                        ? myTimer.studySpot === 'courtyard'
                          ? 'courtyard'
                          : 'lounge'
                        : myTimer.studySpot === 'personal'
                          ? 'personal'
                          : 'communal';
                    const active = effectiveSpot === spot.id;
                    return (
                      <button
                        key={spot.id}
                        type="button"
                        disabled={liveBusy}
                        aria-pressed={active}
                        onClick={() => handleMoveSpot(spot.id)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer transition-colors whitespace-nowrap disabled:opacity-50 ${
                          active
                            ? 'bg-[#3E5870] text-white shadow-xs'
                            : `${mutedTextClass} hover:bg-current/5`
                        }`}
                      >
                        {spot.label}
                      </button>
                    );
                  })}
                </div>
              )}
              <button
                type="button"
                onClick={exitFirstPerson}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold active:scale-95 transition-all cursor-pointer whitespace-nowrap ${
                  isDark
                    ? 'bg-white/18 text-white hover:bg-white/28'
                    : 'bg-slate-900/85 text-white hover:bg-slate-900'
                }`}
              >
                <X size={12} />
                <span>俯瞰に戻る</span>
              </button>
            </div>
          </div>

          <div className="pointer-events-none absolute inset-x-0 bottom-3 sm:bottom-4 z-20 flex flex-col items-center gap-1.5 px-3">
            {showControls && myTimer && (
              <div className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-full pl-3 pr-1.5 py-1.5 sm:backdrop-blur-md ${surfaceClass}`}>
                <span className="relative flex size-2 shrink-0" aria-hidden="true">
                  <span
                    className={`relative inline-flex rounded-full size-2 ${
                      myTimer.status === 'running' ? 'bg-emerald-500' : 'bg-amber-400'
                    }`}
                  />
                </span>
                <span className="text-sm font-extrabold font-numbers tabular-nums leading-none">
                  {formatTimerClock(myElapsedSec)}
                </span>
                {myTimer.status === 'running'
                  ? onPauseLive && (
                      <button
                        type="button"
                        disabled={liveBusy}
                        onClick={onPauseLive}
                        aria-label="一時停止"
                        title="一時停止"
                        className={`grid size-8 place-items-center rounded-full cursor-pointer transition-colors disabled:opacity-50 ${secondaryBtnClass}`}
                      >
                        <Pause size={13} />
                      </button>
                    )
                  : !myTimer.isCapped && onResumeLive && (
                      <button
                        type="button"
                        disabled={liveBusy}
                        onClick={onResumeLive}
                        aria-label="再開"
                        title="再開"
                        className="grid size-8 place-items-center rounded-full bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer transition-colors disabled:opacity-50"
                      >
                        <Play size={13} className="translate-x-[0.5px]" />
                      </button>
                    )}
                {onFinishLive && (
                  <button
                    type="button"
                    disabled={liveBusy}
                    onClick={onFinishLive}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                  >
                    <Check size={12} strokeWidth={2.5} />
                    <span>退室</span>
                  </button>
                )}
                {onCancelLive && (
                  <button
                    type="button"
                    disabled={liveBusy}
                    onClick={onCancelLive}
                    aria-label="記録せずに退出"
                    title="記録せずに退出"
                    className={`grid size-8 place-items-center rounded-full cursor-pointer transition-colors disabled:opacity-50 ${secondaryBtnClass} hover:!bg-error-soft hover:!text-danger`}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            )}
            <p
              className={`m-0 rounded-full px-3 py-1 text-[10.5px] font-semibold sm:backdrop-blur-md ${
                isDark
                  ? 'bg-[#1E293B]/72 text-slate-200'
                  : 'bg-white/75 text-slate-700'
              }`}
            >
              ドラッグで目線を変更 · 移動すると自動でついていきます · Escで終了
            </p>
          </div>
        </>
      )}

      {/* 個人ルーム棟閲覧時のメンバー切替ピル */}
      {effective3D &&
        !compact &&
        !customizingDesk &&
        !firstPersonMode &&
        (CAMERA_PRESETS[activePresetIdx]?.id === 'personal' ||
          CAMERA_PRESETS[activePresetIdx]?.id === 'myroom' ||
          Boolean(focusedPersonalRoomId)) && (
          <div
            className={`pointer-events-none absolute inset-x-0 top-28 sm:top-[68px] z-20 flex justify-center px-3 transition-all duration-300 ${
              inspectedMember ? 'md:pr-[396px]' : ''
            }`}
          >
            <div
              className={`pointer-events-auto inline-flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden max-w-full rounded-2xl px-2 py-1.5 sm:backdrop-blur-md ${surfaceClass}`}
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
              {displayMembers.map((m) => {
                const active = focusedPersonalRoomId === m.studentId;
                const lv = m.deskConfig?.level ?? 1;
                return (
                  <button
                    key={m.studentId}
                    type="button"
                    onClick={() => {
                      setFocusedStudentId(null);
                      const nextId = active ? null : m.studentId;
                      setFocusedPersonalRoomId(nextId);
                      if (active) {
                        setInspectedMemberId(null);
                        selectCameraPreset('personal');
                      } else if (inspectedMemberId) {
                        if (m.isMe) {
                          setInspectedMemberId(null);
                        } else {
                          openMemberDesk(m.studentId);
                        }
                      }
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'bg-[#536C80] text-white'
                        : `${mutedTextClass} hover:bg-current/5`
                    }`}
                  >
                    <span>{m.displayName}</span>
                    {m.status === 'running' && m.sourceApp === 'studyquest' && (
                      <span
                        className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9.5px] font-bold font-numbers ${
                          active
                            ? 'bg-teal-400/25 text-teal-100'
                            : isDark
                              ? 'bg-teal-500/20 text-teal-300'
                              : 'bg-teal-100 text-teal-800'
                        }`}
                      >
                        Study Quest {Math.max(0, Math.floor(m.liveElapsedSec / 60))}分
                      </span>
                    )}
                    {m.deskConfig?.roomStatus && m.status === 'idle' && (
                      <span className="inline-flex items-center gap-0.5 text-[9.5px] opacity-90">
                        {renderRoomStatusIcon(m.deskConfig.roomStatus.preset, 10)}
                        <span>{m.deskConfig.roomStatus.text}</span>
                      </span>
                    )}
                    <span className="text-[9.5px] font-numbers opacity-80">Lv.{lv}</span>
                  </button>
                );
              })}
              {focusedPersonalMember && !focusedPersonalMember.isMe && onFetchMemberDesk && (
                <button
                  type="button"
                  onClick={() => {
                    if (inspectedMemberId === focusedPersonalMember.studentId) {
                      setInspectedMemberId(null);
                    } else {
                      openMemberDesk(focusedPersonalMember.studentId);
                    }
                  }}
                  aria-pressed={inspectedMemberId === focusedPersonalMember.studentId}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                    inspectedMemberId === focusedPersonalMember.studentId
                      ? 'bg-[#3E5870] text-white'
                      : isDark
                        ? 'bg-sky-500/20 text-sky-200 hover:bg-sky-500/30'
                        : 'bg-sky-100 text-[#3E5870] hover:bg-sky-200/80'
                  }`}
                >
                  <Package size={12} />
                  <span>{inspectedMemberId === focusedPersonalMember.studentId ? '持ち物' : '持ち物を見る'}</span>
                </button>
              )}
              {showControls && onToggleCustomizeDesk && (
                <button
                  type="button"
                  onClick={() => {
                    setInspectedMemberId(null);
                    onToggleCustomizeDesk();
                  }}
                  className={`relative inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 bg-amber-500/18 hover:bg-amber-500/28 transition-colors ${isDark ? 'text-amber-200' : 'text-amber-800'}`}
                >
                  <Palette size={12} />
                  <span>マイルームを飾る</span>
                  {pendingChestCount > 0 && (
                    <span className="inline-grid min-w-[16px] h-4 px-1 place-items-center rounded-full bg-amber-400 text-slate-900 text-[9px] font-extrabold font-numbers">
                      {pendingChestCount}
                    </span>
                  )}
                </button>
              )}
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

      {/* 席フォーカス時の詳細ガラスカード */}
      {!customizingDesk && !firstPersonMode && focusedMember && (() => {
        const spotLabel = getStudySpotLabel(focusedMember.studySpot);
        const roomLv = focusedMember.deskConfig?.level ?? 1;
        const postItStyle = getStickyNotePalette(focusedMember.studentId);
        return (
          <div className="pointer-events-none absolute inset-x-0 top-16 sm:top-[68px] z-20 flex justify-center px-3">
            <div
              className={`pointer-events-auto rounded-2xl px-3.5 py-3 sm:backdrop-blur-md max-w-md w-full sm:w-[340px] space-y-2.5 ${surfaceClass}`}
            >
              <div className="flex items-start gap-3">
                <StudentAvatar
                  avatarUrl={focusedMember.avatarUrl}
                  icon={focusedMember.icon}
                  color={focusedMember.isMe ? '#0057FF' : focusedMember.color}
                  name={focusedMember.displayName}
                  size="sm"
                  shape="circle"
                  className={`!ring-2 mt-0.5 shrink-0 ${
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
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs sm:text-sm font-extrabold truncate">
                      {focusedMember.displayName}
                    </span>
                    <span
                      className={`text-[9.5px] font-extrabold font-numbers px-1.5 py-0.5 rounded-md ${
                        isDark ? 'bg-slate-600/70 text-amber-200' : 'bg-[#47627A] text-white'
                      }`}
                    >
                      Lv.{roomLv}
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

                  {/* 現在地ピル＆タイマー状態 */}
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        isDark ? 'bg-white/12 text-slate-100' : 'bg-slate-900/7 text-slate-700'
                      }`}
                    >
                      {spotLabel}
                    </span>
                    {focusedMember.status === 'running' ? (
                      focusedMember.sourceApp === 'studyquest' ? (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold font-numbers ${
                            isDark ? 'bg-teal-500/22 text-teal-200' : 'bg-teal-100 text-teal-800'
                          }`}
                        >
                          <span className="size-1.5 rounded-full bg-teal-500" aria-hidden="true" />
                          Study Questで勉強中 · {Math.max(0, Math.floor(focusedMember.liveElapsedSec / 60))}分（{formatTimerClock(focusedMember.liveElapsedSec)}）
                        </span>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold font-numbers ${
                            isDark ? 'bg-emerald-500/20 text-emerald-300' : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                          勉強中 {formatTimerClock(focusedMember.liveElapsedSec)}
                        </span>
                      )
                    ) : focusedMember.status === 'paused' ? (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          isDark ? 'bg-amber-500/20 text-amber-300' : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        <span className="size-1.5 rounded-full bg-amber-400" aria-hidden="true" />
                        休憩中
                      </span>
                    ) : (
                      <span className={`text-[10px] font-semibold ${mutedTextClass}`}>オフライン</span>
                    )}
                  </div>

                  <div className={`mt-1 flex items-center gap-1.5 text-[11px] font-semibold font-numbers ${mutedTextClass}`}>
                    <BookOpen size={11} className="shrink-0" />
                    <span>
                      {formatDuration(focusedMember.studyMinutes)}（{computeBookStackCount(focusedMember.studyMinutes)}冊）
                    </span>
                  </div>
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

              {/* パステル付箋バナー */}
              {focusedMember.studyNote && (
                <div
                  className="relative px-3 py-1.5 rounded-sm shadow-xs border text-[11.5px] font-bold leading-snug -rotate-[0.6deg]"
                  style={{
                    backgroundColor: isDark ? postItStyle.bgDark : postItStyle.bg,
                    borderColor: postItStyle.border,
                    color: isDark ? postItStyle.textDark : postItStyle.text,
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-1.5 left-1/2 -translate-x-1/2 h-2.5 w-10 rounded-[1px] bg-white/55"
                  />
                  <span className="break-words">{focusedMember.studyNote}</span>
                </div>
              )}

              {/* クイックアクション */}
              <div className="flex items-center gap-1.5 pt-0.5">
                {effective3D && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetId = focusedMember.studentId;
                      setFocusedStudentId(null);
                      setFocusedPersonalRoomId(targetId);
                      const idx = CAMERA_PRESETS.findIndex((p) => p.id === 'personal');
                      setActivePresetIdx(idx >= 0 ? idx : 0);
                    }}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer transition-colors ${secondaryBtnClass}`}
                  >
                    <Home size={12} />
                    <span>部屋をのぞく</span>
                  </button>
                )}
                {!focusedMember.isMe && onFetchMemberDesk && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetId = focusedMember.studentId;
                      setFocusedStudentId(null);
                      setFocusedPersonalRoomId(targetId);
                      const idx = CAMERA_PRESETS.findIndex((p) => p.id === 'personal');
                      setActivePresetIdx(idx >= 0 ? idx : 0);
                      openMemberDesk(targetId);
                    }}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer transition-colors ${
                      isDark
                        ? 'bg-sky-500/20 text-sky-200 hover:bg-sky-500/30'
                        : 'bg-sky-100 text-[#3E5870] hover:bg-sky-200/80'
                    }`}
                  >
                    <Package size={12} />
                    <span>持ち物を見る</span>
                  </button>
                )}
                {focusedMember.isMe && showControls && myTimer && focusedMember.sourceApp !== 'studyquest' && onUpdateLiveNote && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveNoteDraft(myTimer.studyNote || '');
                      setNotePopoverOpen(true);
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer bg-[#FFF3B0] text-[#4A3908] border border-[#E6CA56] hover:brightness-95 active:scale-[0.98] transition-all"
                  >
                    <MessageCircle size={12} />
                    <span>{focusedMember.studyNote ? '付箋を編集' : '付箋を貼る'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* 右中央：ズーム・視点コントロール（模様替え・持ち物閲覧時はPCはドロワー左、モバイルは上側へシフト） */}
      {effective3D && !firstPersonMode && (
        <div
          className={`absolute right-3 sm:right-4 z-20 flex flex-col transition-all duration-300 ${
            customizingDesk || Boolean(inspectedMember)
              ? 'top-24 sm:top-20 translate-y-0 gap-1 md:top-1/2 md:-translate-y-1/2 md:gap-1.5 md:right-[388px]'
              : 'top-1/2 -translate-y-1/2 gap-1.5'
          } ${hudQuiet ? 'opacity-25 hover:opacity-100' : 'opacity-100'}`}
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
              className={`flex flex-col items-center justify-center w-11 sm:w-10 min-h-[46px] sm:min-h-[44px] py-1.5 gap-1 rounded-xl sm:backdrop-blur-md cursor-pointer active:scale-95 transition-all ${
                presetMenuOpen ? 'bg-[#536C80] text-white shadow-sm' : surfaceClass
              }`}
              title={`視点を選択（現在: ${CAMERA_PRESETS[activePresetIdx].label} / Rキー・ダブルタップで全体）`}
              aria-label={`視点を選択（現在: ${CAMERA_PRESETS[activePresetIdx].label}）`}
            >
              <RotateCcw size={12} />
              <span className="text-[8.5px] font-bold leading-tight whitespace-nowrap">視点</span>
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
                <div className={`my-1 border-t ${isDark ? 'border-white/12' : 'border-slate-900/10'}`} />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => enterFirstPerson('here')}
                  className={`w-full inline-flex items-center gap-1.5 text-left px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    isDark
                      ? 'text-sky-200 hover:bg-white/12'
                      : 'text-[#3E5870] hover:bg-slate-900/8'
                  }`}
                >
                  <Eye size={12} className="shrink-0" />
                  <span>一人称で見る</span>
                </button>
              </div>
            )}
          </div>
          {(cameraModified ||
            activePresetIdx !== 0 ||
            Boolean(focusedStudentId) ||
            Boolean(focusedPersonalRoomId)) && (
            <button
              type="button"
              onClick={() => selectCameraPreset('overview')}
              className={`flex flex-col items-center justify-center w-11 sm:w-10 min-h-[38px] py-1 gap-0.5 rounded-xl sm:backdrop-blur-md cursor-pointer active:scale-95 transition-all ${surfaceClass}`}
              title="全体表示に戻す（Rキー）"
              aria-label="全体表示に戻す"
            >
              <Maximize2 size={11} />
              <span className="text-[8.5px] font-bold leading-tight whitespace-nowrap">全体</span>
            </button>
          )}
          <div ref={cameraHelpRef} className="relative">
            <button
              type="button"
              onClick={() => setCameraHelpOpen((v) => !v)}
              aria-expanded={cameraHelpOpen}
              aria-label="カメラ操作ガイド"
              title="カメラ操作ガイド"
              className={`grid size-10 sm:size-9 place-items-center rounded-xl sm:backdrop-blur-md cursor-pointer active:scale-95 transition-all ${
                cameraHelpOpen ? 'bg-[#536C80] text-white' : surfaceClass
              }`}
            >
              <HelpCircle size={15} />
            </button>
            {cameraHelpOpen && (
              <div
                role="dialog"
                aria-label="カメラ操作ガイド"
                className={`absolute right-full top-1/2 -translate-y-1/2 mr-2 w-[236px] rounded-2xl p-3 space-y-2 sm:backdrop-blur-md z-30 ${surfaceClass}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold">カメラ操作</span>
                  <button
                    type="button"
                    onClick={() => setCameraHelpOpen(false)}
                    className={`grid size-5 place-items-center rounded-md cursor-pointer ${secondaryBtnClass}`}
                    aria-label="閉じる"
                  >
                    <X size={11} />
                  </button>
                </div>
                <div className="space-y-1.5 text-[10.5px] leading-snug">
                  <div>
                    <p className="m-0 font-extrabold">PC</p>
                    <p className={`m-0 ${mutedTextClass}`}>
                      左ドラッグ回転 / 右ドラッグ・WASD移動 / ホイール拡大縮小 / R全体
                    </p>
                  </div>
                  <div>
                    <p className="m-0 font-extrabold">タッチ</p>
                    <p className={`m-0 ${mutedTextClass}`}>
                      1本指回転 / 2本指移動・ピンチ / ダブルタップ全体
                    </p>
                  </div>
                  <p className={`m-0 pt-1 border-t border-current/10 font-bold ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                    いつでも自由に拡大・縮小・移動できます
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 左下の常時表示「最近の活動」カードは撤去し、左上ピルクリック時のドロップダウンへ集約 */}

      {/* 下部中央：スリム固定高の操作ドック ＋ 分離された付箋ポップオーバー（模様替え・持ち物閲覧中は非表示） */}
      {!customizingDesk && !firstPersonMode && !inspectedMember && (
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

              <div className="mt-2.5 grid grid-cols-3 gap-2 pb-0.5">
                {bubblePresets.map((chip) => {
                  const isActivePreset = myTimer
                    ? activeNoteDraft === chip.text || myTimer.studyNote === chip.text
                    : entryNoteDraft === chip.text;
                  return (
                    <button
                      key={chip.text}
                      type="button"
                      onClick={() => {
                        if (myTimer) {
                          onUpdateLiveNote?.(chip.text);
                          setActiveNoteDraft(chip.text);
                          setNotePopoverOpen(false);
                        } else {
                          setEntryNoteDraft(chip.text);
                          setNotePopoverOpen(false);
                        }
                      }}
                      className={`px-2 py-1.5 rounded-full text-[11px] font-bold cursor-pointer transition-all whitespace-nowrap text-center hover:-translate-y-0.5 active:scale-95 ${
                        isActivePreset ? `ring-2 -translate-y-0.5 ${isDark ? 'ring-white/55' : 'ring-slate-800/35'}` : ''
                      }`}
                      style={{
                        backgroundColor: chip.bg,
                        color: chip.textColor,
                      }}
                    >
                      {chip.text}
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
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer transition-colors border ${
                        active
                          ? 'text-white border-transparent shadow-xs'
                          : isDark
                            ? 'bg-white/10 text-slate-100 border-white/15 hover:bg-white/18'
                            : 'bg-slate-100 text-slate-800 border-slate-300/80 hover:bg-slate-200/80'
                      }`}
                      style={active ? { backgroundColor: p.color } : undefined}
                    >
                      {renderRoomStatusIcon(p.id, 12)}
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

          {/* 場所移動専用ポップオーバー（勉強エリア／休憩エリアを明確分離） */}
          {showControls && movePopoverOpen && (
            <div
              role="dialog"
              aria-label="移動する場所を選ぶ"
              className={`absolute bottom-full left-1/2 -translate-x-1/2 mb-2.5 w-[min(calc(100vw-1.5rem),23rem)] rounded-2xl p-3 space-y-2.5 sm:backdrop-blur-md z-30 ${surfaceClass}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11.5px] font-extrabold">
                  <MapPin size={13} className={`shrink-0 ${isDark ? 'text-slate-200' : 'text-[#47627A]'}`} />
                  <span>{myTimer ? 'どこへ移動する？' : '場所を選んで入室'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMovePopoverOpen(false)}
                  className={`grid size-6 place-items-center rounded-lg cursor-pointer transition-colors ${secondaryBtnClass}`}
                  aria-label="移動パネルを閉じる"
                >
                  <X size={13} />
                </button>
              </div>

              {(
                [
                  {
                    title: '勉強エリア · 計測',
                    dot: 'bg-emerald-500',
                    spots: ['communal', 'personal'] as StudySpot[],
                    activeCls: 'bg-[#3E5870] text-white ring-1 ring-white/25',
                  },
                  {
                    title: '休憩エリア · 一時停止',
                    dot: 'bg-amber-400',
                    spots: ['lounge', 'courtyard'] as StudySpot[],
                    activeCls: 'bg-amber-600 text-white ring-1 ring-white/25',
                  },
                ] as const
              ).map((group) => (
                <div key={group.title} className="space-y-1.5">
                  <div className="flex items-center gap-1.5 px-0.5">
                    <span className={`size-1.5 rounded-full shrink-0 ${group.dot}`} aria-hidden="true" />
                    <span className={`text-[10px] font-extrabold tracking-wide ${mutedTextClass}`}>
                      {group.title}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {group.spots.map((sp) => {
                      const effectiveSpot: StudySpot | null = !myTimer
                        ? null
                        : myTimer.status === 'paused'
                          ? myTimer.studySpot === 'courtyard'
                            ? 'courtyard'
                            : 'lounge'
                          : myTimer.studySpot === 'personal'
                            ? 'personal'
                            : 'communal';
                      const isHere = effectiveSpot === sp;
                      const count = spotOccupancy[sp];
                      return (
                        <button
                          key={sp}
                          type="button"
                          disabled={liveBusy}
                          onClick={() => handleMoveSpot(sp)}
                          className={`flex items-center gap-2 px-2.5 py-2 rounded-xl text-left transition-all cursor-pointer disabled:opacity-50 ${
                            isHere ? group.activeCls : secondaryBtnClass
                          }`}
                        >
                          {renderSpotIcon(sp, 14)}
                          <div className="min-w-0 flex-1">
                            <p className="m-0 text-[11px] font-extrabold leading-tight truncate">
                              {getStudySpotLabel(sp)}
                            </p>
                            <p className={`m-0 mt-0.5 text-[9.5px] font-semibold font-numbers leading-none ${isHere ? 'opacity-90' : mutedTextClass}`}>
                              {isHere ? 'いまここ' : count > 0 ? `${count}人利用中` : '空席'}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              <p className={`m-0 pt-1.5 border-t border-current/10 text-[10px] font-medium text-center ${mutedTextClass}`}>
                3Dの机・個室・ソファ・中庭を直接タップしても移動できます
              </p>
            </div>
          )}

          {/* ⋯ ドックその他メニュー（模様替え・掛札・ふきだしに専念） */}
          {showControls && dockMoreOpen && (
            <div
              role="dialog"
              aria-label="自習室ツール"
              className={`absolute bottom-full left-1/2 -translate-x-1/2 mb-2.5 w-[min(calc(100vw-1.5rem),19rem)] rounded-2xl p-2.5 sm:backdrop-blur-md z-30 ${surfaceClass}`}
            >
              <div className={`grid gap-1.5 ${onOpenAvatarCustomize ? 'grid-cols-4' : 'grid-cols-3'}`}>
                {onOpenAvatarCustomize && (
                  <button
                    type="button"
                    onClick={() => {
                      setDockMoreOpen(false);
                      onOpenAvatarCustomize();
                    }}
                    className={`flex flex-col items-center justify-center gap-1 py-2.5 px-1.5 rounded-xl text-[11px] font-bold cursor-pointer transition-colors ${secondaryBtnClass}`}
                  >
                    <Shirt size={15} />
                    <span>キャラ</span>
                  </button>
                )}
                {onToggleCustomizeDesk && (
                  <button
                    type="button"
                    onClick={() => {
                      setDockMoreOpen(false);
                      onToggleCustomizeDesk();
                    }}
                    className={`relative flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-xl text-[11px] font-bold cursor-pointer transition-colors ${
                      customizingDesk ? 'bg-[#3E5870] text-white' : secondaryBtnClass
                    }`}
                  >
                    <Palette size={15} />
                    <span>模様替え</span>
                    {pendingChestCount > 0 && (
                      <span className="absolute top-1 right-1 inline-grid min-w-[16px] h-4 px-1 place-items-center rounded-full bg-amber-400 text-slate-900 text-[9px] font-extrabold font-numbers">
                        {pendingChestCount}
                      </span>
                    )}
                  </button>
                )}
                {onSetRoomStatus && (
                  <button
                    type="button"
                    onClick={() => {
                      setDockMoreOpen(false);
                      setMovePopoverOpen(false);
                      setNotePopoverOpen(false);
                      setStatusPopoverOpen(true);
                    }}
                    className={`flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-xl text-[11px] font-bold cursor-pointer transition-colors ${secondaryBtnClass}`}
                  >
                    <Tag size={15} />
                    <span>掛札</span>
                  </button>
                )}
                {(onUpdateLiveNote || !myTimer) && (
                  <button
                    type="button"
                    onClick={() => {
                      setDockMoreOpen(false);
                      setMovePopoverOpen(false);
                      setStatusPopoverOpen(false);
                      toggleNotePopover();
                    }}
                    className={`flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-xl text-[11px] font-bold cursor-pointer transition-colors ${secondaryBtnClass}`}
                  >
                    <MessageCircle size={15} />
                    <span>ふきだし</span>
                  </button>
                )}
              </div>
              {onCancelLive && myTimer && (
                <div className={`mt-2 pt-2 border-t ${isDark ? 'border-white/10' : 'border-slate-900/10'}`}>
                  <button
                    type="button"
                    disabled={liveBusy}
                    onClick={() => {
                      setDockMoreOpen(false);
                      setMovePopoverOpen(false);
                      setNotePopoverOpen(false);
                      setStatusPopoverOpen(false);
                      onCancelLive();
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-[11px] font-bold text-danger hover:bg-error-soft active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
                  >
                    <X size={13} />
                    <span>記録せずに退出</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 下部操作ドック（場所切替ピルを直接クリック可能に昇格） */}
          <div className="flex justify-center">
            {showControls && myTimer ? (
              (() => {
                const running = myTimer.status === 'running';
                return (
                  <div className={`inline-flex max-w-full items-center gap-1 sm:gap-1.5 rounded-full pl-3 pr-1.5 py-1.5 sm:backdrop-blur-md ${surfaceClass}`}>
                    <span className="relative flex size-2 shrink-0" aria-hidden="true">
                      {running && (
                        <span className="live-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75" />
                      )}
                      <span
                        className={`relative inline-flex rounded-full size-2 ${
                          running ? 'bg-emerald-500' : 'bg-amber-400'
                        }`}
                      />
                    </span>
                    <div className="flex items-baseline gap-1 font-numbers tabular-nums">
                      <span className="text-sm font-extrabold leading-none">
                        {formatTimerClock(myElapsedSec)}
                      </span>
                      {!running && (
                        <span className={`hidden sm:inline text-[9.5px] font-extrabold leading-none ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
                          停止中
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setDockMoreOpen(false);
                        setNotePopoverOpen(false);
                        setStatusPopoverOpen(false);
                        setMovePopoverOpen((v) => !v);
                      }}
                      aria-expanded={movePopoverOpen}
                      className={`inline-flex min-w-0 items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-bold cursor-pointer transition-colors ${
                        movePopoverOpen ? 'bg-[#3E5870] text-white' : secondaryBtnClass
                      }`}
                      title="移動する場所を選ぶ"
                    >
                      <MapPin size={12} className="shrink-0" />
                      <span className="truncate">{getStudySpotLabel(myTimer.studySpot)}</span>
                      <ChevronUp size={12} className={`shrink-0 transition-transform ${movePopoverOpen ? 'rotate-180' : ''}`} />
                    </button>
                    {myTimer.status === 'running'
                      ? onPauseLive && (
                          <button
                            type="button"
                            disabled={liveBusy}
                            onClick={() => {
                              setDockMoreOpen(false);
                              setMovePopoverOpen(false);
                              setNotePopoverOpen(false);
                              setStatusPopoverOpen(false);
                              onPauseLive();
                            }}
                            aria-label="一時停止"
                            title="一時停止"
                            className={`grid size-8 place-items-center rounded-full cursor-pointer transition-colors disabled:opacity-50 ${secondaryBtnClass}`}
                          >
                            <Pause size={13} />
                          </button>
                        )
                      : !myTimer.isCapped && onResumeLive && (
                          <button
                            type="button"
                            disabled={liveBusy}
                            onClick={() => {
                              setDockMoreOpen(false);
                              setMovePopoverOpen(false);
                              setNotePopoverOpen(false);
                              setStatusPopoverOpen(false);
                              onResumeLive();
                            }}
                            aria-label="再開"
                            title="再開"
                            className="grid size-8 place-items-center rounded-full bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer transition-colors disabled:opacity-50"
                          >
                            <Play size={13} className="translate-x-[0.5px]" />
                          </button>
                        )}
                    {onFinishLive && (
                      <button
                        type="button"
                        disabled={liveBusy}
                        onClick={onFinishLive}
                        className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-full bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                      >
                        <Check size={12} strokeWidth={2.5} />
                        <span>退室</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setMovePopoverOpen(false);
                        setNotePopoverOpen(false);
                        setStatusPopoverOpen(false);
                        setDockMoreOpen((v) => !v);
                      }}
                      aria-expanded={dockMoreOpen}
                      aria-label="その他の操作"
                      title="その他の操作"
                      className={`relative grid size-8 place-items-center rounded-full cursor-pointer transition-colors ${
                        dockMoreOpen ? 'bg-[#3E5870] text-white' : secondaryBtnClass
                      }`}
                    >
                      <MoreHorizontal size={15} />
                      {pendingChestCount > 0 && !dockMoreOpen && (
                        <span className={`absolute top-0.5 right-0.5 size-2 rounded-full bg-amber-400 ring-2 ${isDark ? 'ring-slate-800' : 'ring-white'}`} />
                      )}
                    </button>
                  </div>
                );
              })()
            ) : showControls ? (
              <div className={`inline-flex max-w-full items-center gap-1 rounded-full p-1.5 sm:backdrop-blur-md ${surfaceClass}`}>
                <button
                  type="button"
                  onClick={() => {
                    setDockMoreOpen(false);
                    setNotePopoverOpen(false);
                    setStatusPopoverOpen(false);
                    setMovePopoverOpen((v) => !v);
                  }}
                  aria-expanded={movePopoverOpen}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#3E5870] hover:bg-[#31475B] text-white text-xs font-bold cursor-pointer active:scale-95 transition-all"
                >
                  <MapPin size={13} />
                  <span>場所を選んで入室</span>
                  <ChevronUp size={13} className={`transition-transform ${movePopoverOpen ? 'rotate-180' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMovePopoverOpen(false);
                    setNotePopoverOpen(false);
                    setStatusPopoverOpen(false);
                    setDockMoreOpen((v) => !v);
                  }}
                  aria-expanded={dockMoreOpen}
                  aria-label="模様替え・掛札・ふきだし"
                  title="模様替え・掛札・ふきだし"
                  className={`relative grid size-8 place-items-center rounded-full cursor-pointer transition-colors ${
                    dockMoreOpen ? 'bg-[#3E5870] text-white' : secondaryBtnClass
                  }`}
                >
                  <MoreHorizontal size={15} />
                  {pendingChestCount > 0 && !dockMoreOpen && (
                    <span className={`absolute top-0.5 right-0.5 size-2 rounded-full bg-amber-400 ring-2 ${isDark ? 'ring-slate-800' : 'ring-white'}`} />
                  )}
                </button>
              </div>
            ) : (
              <div className={`inline-flex items-center gap-2 rounded-full px-4 py-2 sm:backdrop-blur-md ${surfaceClass}`}>
                <span className={`text-xs font-semibold ${mutedTextClass}`}>
                  みんなの様子を見守っています
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
      )}

      {/* 相手メンバーの持ち物閲覧ドロワー */}
      <MemberDeskDrawer
        open={Boolean(inspectedMember) && !customizingDesk && !firstPersonMode}
        member={inspectedMember}
        collection={inspectedMember ? memberDeskCache[inspectedMember.studentId] ?? null : null}
        loading={Boolean(inspectedMember && memberDeskLoadingId === inspectedMember.studentId)}
        error={memberDeskError}
        isDark={isDark}
        onClose={() => setInspectedMemberId(null)}
        onPreviewItem={(item, meta) => setPreviewItemState({ item, ...meta })}
      />

      {/* 閲覧専用 3Dアイテムプレビューモーダル */}
      <DeskItemPreviewModal
        item={previewItemState?.item ?? null}
        ownerName={previewItemState?.ownerName}
        slotLabel={previewItemState?.slotLabel}
        isDark={isDark}
        onClose={() => setPreviewItemState(null)}
      />
    </section>
  );
}

export default memo(StudyRoomSection);
