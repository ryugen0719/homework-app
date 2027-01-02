'use client';
/* eslint-disable @next/next/no-img-element */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import dynamic from 'next/dynamic';
import { upload } from '@vercel/blob/client';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  BarChart3,
  Calendar,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  ImagePlus,
  LampDesk,
  LoaderCircle,
  Lock,
  LogOut,
  MessageCircle,
  Moon,
  PencilLine,
  Play,
  Plus,
  RotateCcw,
  Settings,
  Sun,
  Trash2,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { ui } from './ui';
import RubberSegment from '../components/RubberSegment/RubberSegment';
import StudentAvatar from '../components/StudentAvatar';
import type { ConfirmDialogOptions } from '../components/ConfirmDialog';
import LivePresencePill from '../components/LivePresencePill';
import LiveStudyBar from '../components/LiveStudyBar';
import SubjectBadge from '../components/SubjectBadge';
import AppTitle from '../components/AppTitle';
import PageLoadingView from '../components/PageLoadingView';
import BoardView from '../components/BoardView';
import { useLiveTimer } from '../hooks/useLiveTimer';
import { useModalBackgroundLock } from '../hooks/useModalBackgroundLock';
import type { VoxelAvatarConfig } from '../lib/avatar-config';
import QuotaBanner from '../components/QuotaBanner';
import {
  clearQuotaExceeded,
  inspectQuotaResponse,
  isQuotaExceededNow,
  useQuotaState,
} from '../lib/quota-state';
import {
  applyPendingOpsToEntries,
  compactEnqueueOp,
  loadEntriesCache,
  loadPendingOps,
  loadStudentsCache,
  makeStorageScope,
  PendingOp,
  PendingOpPayload,
  PendingSessionDeletePayload,
  PendingSessionSavePayload,
  saveEntriesCache,
  savePendingOps,
  saveStudentsCache,
} from '../lib/offline-queue';
import { formatDuration, formatDurationCompact } from '../lib/format-duration';
import { APP_VERSION } from '../lib/release-notes';
import type { DeskRewardDelta, StudySpot } from '../lib/study-desk';
import { calculateSavePointsBreakdown, PHOTO_DAILY_BONUS } from '../lib/points';
import {
  normalizeSubjectName,
  resolveSessionSubject,
  type CustomSubject,
  type SchoolLevel,
} from '../lib/subject-classifier';
import {
  getSoundMuted,
  playAppSound,
  setAppSoundMuted,
  setAppSoundRole,
} from '../components/sounds';

const TabLoadingFallback = () => (
  <div className="py-12 flex items-center justify-center text-xs font-semibold text-muted animate-pulse">
    読み込み中…
  </div>
);

const StatsView = dynamic(() => import('./StatsView'), { ssr: false, loading: TabLoadingFallback });
const RankingView = dynamic(() => import('./RankingView'), { ssr: false, loading: TabLoadingFallback });
const ChatView = dynamic(() => import('../components/ChatView'), { ssr: false, loading: TabLoadingFallback });
const LandingView = dynamic(() => import('../components/LandingView'), { ssr: false, loading: TabLoadingFallback });
const DeskRewardModal = dynamic(() => import('../components/study-room/DeskRewardModal'), { ssr: false });
const ProfileModal = dynamic(() => import('../components/ProfileModal'), { ssr: false });
const OnboardingModal = dynamic(() => import('../components/OnboardingModal'), { ssr: false });
const GroupManageModal = dynamic(() => import('../components/GroupManageModal'), { ssr: false });
const ImageCropModal = dynamic(() => import('../components/ImageCropModal'), { ssr: false });
const StudyComposerModal = dynamic(() => import('../components/StudyComposerModal'), { ssr: false });
const ConfirmDialog = dynamic(() => import('../components/ConfirmDialog'), { ssr: false });

import type { SavedAccountSummary, SessionPayloadResponse } from './LoginView';
import { signOutFirebase } from '../lib/firebase-client';

type StudySession = { id: string; content: string; subject?: string; minutes?: number; evidencePath?: string; source?: 'manual' | 'live'; shareToBoard?: boolean; createdAt?: string; updatedAt?: string };
type Review = { comment?: string; reviewedAt?: string };
type DayEntry = { date: string; sessions: StudySession[]; review?: Review };
type Draft = { id: string; content: string; minutes: string; subject: string; shareToBoard?: boolean };

type StudentInfo = {
  id: string;
  teacherId: string;
  name: string;
  displayName: string;
  color: string;
  icon: string;
  avatarUrl?: string;
  token: string;
  status: 'active' | 'suspended';
  rankingOptOut?: boolean;
  schoolLevel?: SchoolLevel;
  customSubjects?: CustomSubject[];
  pinnedSubjects?: string[];
  avatarConfig?: VoxelAvatarConfig;
  passwordPlain?: string;
  createdAt?: string;
};

const emptySubscribe = () => () => { };
const getThemeSnapshot = (): 'light' | 'dark' => {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = localStorage.getItem('theme');
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore
  }
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
};
const subscribeTheme = (callback: () => void) => {
  window.addEventListener('storage', callback);
  const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const handleMediaChange = () => {
    try {
      const saved = localStorage.getItem('theme');
      if (saved !== 'dark' && saved !== 'light') {
        document.documentElement.setAttribute('data-theme', mq?.matches ? 'dark' : 'light');
      }
    } catch {
      // ignore
    }
    callback();
  };
  mq?.addEventListener('change', handleMediaChange);
  return () => {
    window.removeEventListener('storage', callback);
    mq?.removeEventListener('change', handleMediaChange);
  };
};
const subscribeDesktop = (callback: () => void) => {
  if (typeof window === 'undefined') return () => { };
  const mq = window.matchMedia('(min-width: 1024px)');
  mq.addEventListener('change', callback);
  return () => mq.removeEventListener('change', callback);
};
const getDesktopSnapshot = () => {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(min-width: 1024px)').matches;
};
const JST_DATE_FMT = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' });
const JST_WEEKDAY_FMT = new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', weekday: 'short' });
const JST_TIME_FMT = new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'Asia/Tokyo',
  hour: '2-digit',
  minute: '2-digit',
});

const todayJst = () => JST_DATE_FMT.format(new Date());
const dateAtJst = (date: string) => new Date(`${date}T12:00:00+09:00`);
function offsetDate(date: string, offset: number) {
  const value = dateAtJst(date);
  value.setDate(value.getDate() + offset);
  return JST_DATE_FMT.format(value);
}
function formatDate(date: string) {
  const weekday = JST_WEEKDAY_FMT.format(dateAtJst(date));
  return `${Number(date.slice(5, 7))}月${Number(date.slice(8, 10))}日（${weekday}）`;
}
function formatRecordedTime(isoString?: string) {
  if (!isoString) return '';
  try {
    return JST_TIME_FMT.format(new Date(isoString));
  } catch {
    return '';
  }
}
function monthLabel(monthStr: string) {
  if (!monthStr) return '';
  const [year, month] = monthStr.split('-');
  return `${year}年 ${Number(month)}月`;
}
function blankEntry(date: string): DayEntry {
  return { date, sessions: [] };
}

/**
 * 勉強完了シール（lucide-react の Check を使用）
 */
function RecordSeal({ size = 20, className = '' }: { size?: number; className?: string }) {
  return (
    <span
      style={{ width: size, height: size }}
      className={`stamp-seal inline-grid place-items-center rounded-full bg-reward text-on-reward ${className}`}
      aria-label="勉強完了シール"
    >
      <Check size={Math.round(size * 0.62)} strokeWidth={3} className="stroke-current" />
    </span>
  );
}

function EvidencePreview({
  pathname,
  token,
  label,
  onOpenPreview,
}: {
  pathname: string;
  token: string;
  label: string;
  onOpenPreview?: (src: string, label: string) => void;
}) {
  const [src, setSrc] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let objectUrl = '';
    let active = true;
    fetch(`/api/evidence?pathname=${encodeURIComponent(pathname)}`)
      .then((response) => { if (!response.ok) throw new Error(); return response.blob(); })
      .then((blob) => { objectUrl = URL.createObjectURL(blob); if (active) setSrc(objectUrl); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [pathname, token]);
  if (failed) return <span className={ui.quiet}>写真を表示できません</span>;
  if (!src) return <span className={ui.quiet}>写真を読み込み中…</span>;
  return (
    <button
      type="button"
      className={ui.evidence}
      onClick={() => (onOpenPreview ? onOpenPreview(src, label) : window.open(src, '_blank'))}
      aria-label={`${label}の写真を開く`}
    >
      <img src={src} alt={`${label}の写真`} loading="lazy" decoding="async" />
      <span><ImagePlus size={16} />写真を見る</span>
    </button>
  );
}

export default function Home() {
  const [sessionUser, setSessionUser] = useState<SessionPayloadResponse['user'] | null>(null);
  const [sessionGroup, setSessionGroup] = useState<SessionPayloadResponse['group'] | null>(null);
  const [savedAccounts, setSavedAccounts] = useState<SavedAccountSummary[]>([]);
  const [switchingAccountId, setSwitchingAccountId] = useState<string | null>(null);
  const [sessionState, setSessionState] = useState<'loading' | 'unauthenticated' | 'authenticated'>('loading');
  const [groupModalOpen, setGroupModalOpen] = useState(false);

  const [selectedStudentId, setSelectedStudentId] = useState<string>('default-student');
  const [students, setStudents] = useState<StudentInfo[]>([]);
  const token = sessionUser?.accountId || '';
  const role = '生徒' as '生徒' | '先生';

  const applySessionPayload = useCallback((data: SessionPayloadResponse) => {
    if (Array.isArray(data.accounts)) {
      setSavedAccounts(data.accounts);
    }
    if (data.authenticated && data.user) {
      setSessionUser(data.user);
      setSessionGroup(data.group || null);
      setSessionState('authenticated');
      setSelectedStudentId(data.user.accountId);
      setStudents((prev) =>
        prev.length > 0 && prev[0].id === data.user?.accountId
          ? prev
          : [
              {
                id: data.user!.accountId,
                teacherId: '',
                name: data.user!.displayName,
                displayName: data.user!.displayName,
                color: data.user!.color,
                icon: data.user!.icon,
                avatarUrl: data.user!.avatarUrl || '',
                token: data.user!.accountId,
                status: 'active',
                rankingOptOut: data.user!.rankingOptOut,
                schoolLevel: data.user!.schoolLevel as SchoolLevel,
              },
            ]
      );
    } else {
      setSessionUser(null);
      setSessionGroup(null);
      setSessionState('unauthenticated');
    }
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/session', { cache: 'no-store' });
      const data = (await res.json().catch(() => ({ authenticated: false }))) as SessionPayloadResponse;
      applySessionPayload(data);
    } catch {
      setSessionUser(null);
      setSessionGroup(null);
      setSessionState('unauthenticated');
    }
  }, [applySessionPayload]);

  useEffect(() => {
    let active = true;
    try {
      localStorage.removeItem('homework_auth');
    } catch {
      // ignore
    }
    fetch('/api/auth/session', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : { authenticated: false }))
      .then((data: SessionPayloadResponse) => {
        if (active) applySessionPayload(data);
      })
      .catch(() => {
        if (active) {
          setSessionUser(null);
          setSessionGroup(null);
          setSessionState('unauthenticated');
        }
      });
    return () => {
      active = false;
    };
  }, [applySessionPayload]);

  const today = useSyncExternalStore(emptySubscribe, todayJst, () => '');
  const storedTheme = useSyncExternalStore(subscribeTheme, getThemeSnapshot, () => 'light' as const);
  const [themeOverride, setThemeOverride] = useState<'light' | 'dark' | null>(null);
  const theme = themeOverride ?? storedTheme;
  const soundRole = role === '先生' ? 'teacher' : 'student';
  const storedSoundMuted = useSyncExternalStore(
    subscribeTheme,
    () => getSoundMuted(soundRole),
    () => soundRole === 'teacher'
  );
  const [soundMutedOverride, setSoundMutedOverride] = useState<{ role: 'teacher' | 'student'; muted: boolean } | null>(null);
  const soundMuted = soundMutedOverride?.role === soundRole ? soundMutedOverride.muted : storedSoundMuted;
  const [previewImage, setPreviewImage] = useState<{ src: string; label: string } | null>(null);

  useEffect(() => {
    setAppSoundRole(soundRole);
  }, [soundRole]);

  function toggleSound() {
    const nextMuted = !soundMuted;
    setSoundMutedOverride({ role: soundRole, muted: nextMuted });
    setAppSoundMuted(nextMuted, soundRole);
    if (!nextMuted) {
      playAppSound('clasp');
    }
  }

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setThemeOverride(next);
    document.documentElement.setAttribute('data-theme', next);
    playAppSound(next === 'dark' ? 'nightfall' : 'daylight');
    try {
      localStorage.setItem('theme', next);
    } catch {
      // ignore
    }
  }

  // 生徒一覧と選択中の生徒（セッション反映より先に宣言済み）
  const [profileModalMode, setProfileModalMode] = useState<'profile' | 'settings' | null>(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAccountMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [accountMenuOpen]);
  const [profileRefreshKey, setProfileRefreshKey] = useState(0);
  const [boardRefreshKey, setBoardRefreshKey] = useState(0);
  const [focusBoardPostId, setFocusBoardPostId] = useState<string | null>(null);

  // 表示中の月（YYYY-MM）
  const [selectedMonth, setSelectedMonth] = useState('');
  const currentMonth = selectedMonth || (today ? today.slice(0, 7) : '');

  // 選択中の日付（YYYY-MM-DD）
  const [selectedDate, setSelectedDate] = useState('');
  const isDesktop = useSyncExternalStore(subscribeDesktop, getDesktopSnapshot, () => true);
  const [calendarViewOverride, setCalendarView] = useState<'week' | 'month' | null>(null);
  const calendarView = calendarViewOverride ?? (isDesktop ? 'month' : 'week');
  const [activeTab, setActiveTab] = useState<'timeline' | 'calendar' | 'ranking' | 'stats' | 'chat'>('timeline');
  const currentTab = activeTab;
  const lastNonChatTabRef = useRef<'timeline' | 'calendar' | 'ranking' | 'stats'>('timeline');
  const selectNonChatTab = useCallback(
    (next: 'timeline' | 'calendar' | 'ranking' | 'stats') => {
      lastNonChatTabRef.current = next;
      setActiveTab(next);
    },
    []
  );
  const toggleChatTab = useCallback(() => {
    if (currentTab === 'chat') {
      setActiveTab(lastNonChatTabRef.current);
    } else {
      lastNonChatTabRef.current = currentTab;
      setActiveTab('chat');
    }
  }, [currentTab]);
  const [hasUnreadChat, setHasUnreadChat] = useState(false);
  const [hasUnreadBoard, setHasUnreadBoard] = useState(false);
  const lastUnreadCheckAtRef = useRef(0);
  const lastBoardCheckAtRef = useRef(0);
  const [hasLoadedAll, setHasLoadedAll] = useState(false);
  const [loadingAll, setLoadingAll] = useState(false);
  const day = selectedDate || today || '';

  const { quotaExceeded, message: quotaMessage } = useQuotaState();
  const [baseEntries, setBaseEntries] = useState<Record<string, DayEntry>>({});
  const [pendingOps, setPendingOps] = useState<PendingOp[]>([]);
  const pendingOpsRef = useRef<PendingOp[]>([]);
  const [syncingQueue, setSyncingQueue] = useState(false);
  const syncingRef = useRef(false);
  const lastAutoSyncProbeAtRef = useRef(0);
  const storageScope = token
    ? makeStorageScope(token, role, role === '先生' ? selectedStudentId : 'self')
    : '';
  const storageScopeRef = useRef(storageScope);

  useEffect(() => {
    pendingOpsRef.current = pendingOps;
  }, [pendingOps]);

  useEffect(() => {
    storageScopeRef.current = storageScope;
  }, [storageScope]);

  const { entries, pendingSessionIds } = useMemo(
    () => applyPendingOpsToEntries(baseEntries, pendingOps),
    [baseEntries, pendingOps]
  );

  // ローカルキャッシュと未同期キューの復元
  useEffect(() => {
    if (!storageScope) return;
    const timerId = window.setTimeout(() => {
      if (storageScopeRef.current !== storageScope) return;
      const cached = loadEntriesCache<DayEntry>(storageScope);
      const savedOps = loadPendingOps(storageScope);
      if (Object.keys(cached).length > 0) {
        setBaseEntries((prev) => ({ ...cached, ...prev }));
      }
      setPendingOps(savedOps);
    }, 0);
    return () => window.clearTimeout(timerId);
  }, [storageScope]);

  const [loadedMonths, setLoadedMonths] = useState<Record<string, boolean>>({});
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState('');
  const [uploadPercent, setUploadPercent] = useState(0);
  const [showPastComposer, setShowPastComposer] = useState(false);
  const [deskReward, setDeskReward] = useState<DeskRewardDelta | null>(null);
  const [composerMounted, setComposerMounted] = useState(false);
  useEffect(() => {
    if (showPastComposer) {
      const id = window.setTimeout(() => setComposerMounted(true), 0);
      return () => window.clearTimeout(id);
    }
    return undefined;
  }, [showPastComposer]);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogOptions | null>(null);
  const [pendingLiveMeta, setPendingLiveMeta] = useState<{ startedAt: string; endedAt: string } | null>(null);
  const live = useLiveTimer(token, Boolean(token), { tickIntervalMs: 15_000 });
  const navItems = useMemo(
    () => [
      {
        value: 'timeline',
        label: (
          <span className="inline-flex items-center gap-1.5">
            <span>タイムライン</span>
            {hasUnreadBoard && currentTab !== 'timeline' && (
              <span
                className="size-1.5 rounded-full bg-danger shrink-0"
                aria-label="新着投稿あり"
              />
            )}
          </span>
        ),
        icon: <Clock size={14} />,
      },
      { value: 'calendar', label: 'カレンダー', icon: <Calendar size={14} /> },
      { value: 'ranking', label: '自習室', icon: <LampDesk size={14} /> },
      { value: 'stats', label: '統計', icon: <BarChart3 size={14} /> },
    ],
    [hasUnreadBoard, currentTab]
  );
  const [cropTask, setCropTask] = useState<{ mode: 'evidence'; file: File; session: StudySession } | null>(null);
  useModalBackgroundLock(Boolean(previewImage));

  useEffect(() => {
    if (!previewImage) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPreviewImage(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewImage]);

  useEffect(() => {
    let active = true;
    if (!token) return;
    const cachedStudents = loadStudentsCache<StudentInfo>(token);
    const hydrateTimer = cachedStudents.length
      ? window.setTimeout(() => {
        if (!active) return;
        setStudents((prev) => (prev.length > 0 ? prev : cachedStudents));
      }, 0)
      : undefined;

    if (!isQuotaExceededNow()) {
      fetch('/api/students', {
        cache: 'no-store',
      })
        .then(async (res) => {
          const data = await res.json().catch(() => null);
          if (!res.ok) {
            inspectQuotaResponse(res, data);
            return null;
          }
          clearQuotaExceeded();
          return data;
        })
        .then((data) => {
          if (!active || !data) return;
          if (data.students && Array.isArray(data.students)) {
            setStudents(data.students);
            saveStudentsCache(token, data.students);
            setSelectedStudentId((prev) => {
              if (data.students.length > 0 && (!prev || !data.students.some((s: StudentInfo) => s.id === prev))) {
                return data.students[0].id;
              }
              return prev;
            });
          } else if (data.student) {
            setStudents([data.student]);
            saveStudentsCache(token, [data.student]);
            setSelectedStudentId(data.student.id);
          }
        })
        .catch(() => { });
    }
    return () => {
      active = false;
      if (hydrateTimer !== undefined) window.clearTimeout(hydrateTimer);
    };
  }, [token]);

  const resetAccountData = useCallback(() => {
    setBaseEntries({});
    setPendingOps([]);
    pendingOpsRef.current = [];
    setLoadedMonths({});
    setDrafts({});
    setHasLoadedAll(false);
    setStudents([]);
    setHasUnreadChat(false);
    setHasUnreadBoard(false);
    lastUnreadCheckAtRef.current = 0;
    lastBoardCheckAtRef.current = 0;
  }, []);

  const prevTokenRef = useRef<string>('');
  useEffect(() => {
    if (!token) {
      prevTokenRef.current = '';
      return;
    }
    if (prevTokenRef.current && prevTokenRef.current !== token) {
      const id = window.setTimeout(() => {
        resetAccountData();
      }, 0);
      prevTokenRef.current = token;
      return () => window.clearTimeout(id);
    }
    prevTokenRef.current = token;
    return undefined;
  }, [token, resetAccountData]);

  // 選択中の生徒オブジェクト
  const currentStudent = useMemo(() => {
    return students.find((s) => s.id === selectedStudentId) || (students[0] as StudentInfo | undefined);
  }, [students, selectedStudentId]);

  const schoolLevel: SchoolLevel = currentStudent?.schoolLevel === 'junior_high' ? 'junior_high' : 'high_school';
  const customSubjects = useMemo(
    () => currentStudent?.customSubjects || [],
    [currentStudent]
  );
  const pinnedSubjects = useMemo(
    () => currentStudent?.pinnedSubjects || [],
    [currentStudent]
  );

  // チャット未読の軽量チェック（起動時・タブ復帰時に最小120秒間隔、チャット画面中・上限到達時はスキップ）
  useEffect(() => {
    if (!token || currentTab === 'chat' || quotaExceeded) return;

    const checkUnread = () => {
      if (isQuotaExceededNow()) return;
      const now = Date.now();
      if (now - lastUnreadCheckAtRef.current < 120_000) return;
      lastUnreadCheckAtRef.current = now;
      fetch('/api/chat?mode=rooms', {
        cache: 'no-store',
      })
        .then(async (res) => {
          const data = await res.json().catch(() => null);
          if (!res.ok) {
            inspectQuotaResponse(res, data);
            return null;
          }
          return data as {
            rooms?: Array<{ unread?: boolean }>;
            hasUnreadNotifications?: boolean;
          } | null;
        })
        .then((data) => {
          if (data) {
            const roomUnread = Array.isArray(data.rooms) && data.rooms.some((r) => Boolean(r.unread));
            setHasUnreadChat(roomUnread || Boolean(data.hasUnreadNotifications));
          }
        })
        .catch(() => undefined);
    };

    const timerId = window.setTimeout(checkUnread, 800);
    const onVis = () => {
      if (document.visibilityState === 'visible') checkUnread();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [token, currentTab, quotaExceeded]);

  // タイムラインの新着チェック（最小120秒間隔、タイムライン表示中・上限到達時はスキップ）
  useEffect(() => {
    if (!token || currentTab === 'timeline' || quotaExceeded) return;

    const checkBoardUnread = () => {
      if (isQuotaExceededNow()) return;
      const now = Date.now();
      if (now - lastBoardCheckAtRef.current < 120_000) return;
      lastBoardCheckAtRef.current = now;
      fetch('/api/board?mode=status', {
        cache: 'no-store',
      })
        .then(async (res) => {
          const data = await res.json().catch(() => null);
          if (!res.ok) {
            inspectQuotaResponse(res, data);
            return null;
          }
          return data as { hasUnread?: boolean } | null;
        })
        .then((data) => {
          if (typeof data?.hasUnread === 'boolean') {
            setHasUnreadBoard(data.hasUnread);
          }
        })
        .catch(() => undefined);
    };

    const timerId = window.setTimeout(checkBoardUnread, 1000);
    const onVis = () => {
      if (document.visibilityState === 'visible') checkBoardUnread();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [token, currentTab, quotaExceeded]);

  const dataReady = Boolean(loadedMonths[currentMonth]);
  const loading = Boolean(token && currentMonth && !dataReady && !error);
  const entry = entries[day] || blankEntry(day);
  const sessions = useMemo(() => entry.sessions || [], [entry.sessions]);
  const displayedSessions = useMemo(() => {
    return sessions
      .map((session, index) => ({ session, index }))
      .sort((a, b) => {
        const aTime = a.session.createdAt ? Date.parse(a.session.createdAt) : Number.NaN;
        const bTime = b.session.createdAt ? Date.parse(b.session.createdAt) : Number.NaN;
        if (!Number.isNaN(aTime) && !Number.isNaN(bTime) && aTime !== bTime) {
          return bTime - aTime;
        }
        return b.index - a.index;
      })
      .map(({ session }) => session);
  }, [sessions]);
  const draft = drafts[day] || { id: '', content: '', minutes: '', subject: '' };
  const recentSubjects = useMemo(() => {
    const names: string[] = [];
    const seen = new Set<string>();
    const sortedDates = Object.keys(entries).sort((a, b) => b.localeCompare(a));
    for (const d of sortedDates) {
      const list = entries[d]?.sessions || [];
      for (let i = list.length - 1; i >= 0; i--) {
        const resolved = resolveSessionSubject(list[i], customSubjects, schoolLevel);
        if (resolved.isOther) continue;
        const key = resolved.name.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        names.push(resolved.name);
        if (names.length >= 10) return names;
      }
    }
    return names;
  }, [entries, customSubjects, schoolLevel]);
  const dayMinutes = sessions.reduce((sum, session) => sum + (session.minutes || 0), 0);
  const canLog = Boolean(today && day <= today);
  const canAddPhoto = Boolean(today && [today, offsetDate(today, -1)].includes(day));

  // 月全体の学習集計
  const monthEntries = useMemo(() => {
    return Object.values(entries).filter((item) => item.date.startsWith(currentMonth));
  }, [entries, currentMonth]);
  const monthRecordedDays = monthEntries.filter((item) => item.sessions.length > 0).length;
  const monthTotalMinutes = monthEntries.reduce((sum, item) => sum + item.sessions.reduce((daySum, session) => daySum + (session.minutes || 0), 0), 0);

  // 保存前ポイント＆ボーナス獲得予告 (Preview) — 共通ロジック src/lib/points.ts と完全一致
  const pointPreview = useMemo(() => {
    if (role !== '生徒') return null;
    const minutesVal = Number(draft.minutes);
    if (!Number.isInteger(minutesVal) || minutesVal <= 0) return null;

    const historyByDate: Record<string, StudySession[]> = {};
    for (const [d, item] of Object.entries(entries)) {
      historyByDate[d] = item.sessions || [];
    }

    return calculateSavePointsBreakdown({
      allHistory: historyByDate,
      targetDate: day,
      newSessionMinutes: minutesVal,
      editingSessionId: draft.id || undefined,
      isLiveSource: Boolean(pendingLiveMeta && !draft.id),
    });
  }, [draft.minutes, draft.id, role, day, entries, pendingLiveMeta]);

  // カレンダーのマス目を生成（月曜始まり）
  const calendarCells = useMemo(() => {
    if (!currentMonth) return [];
    const [yearStr, monthStr] = currentMonth.split('-');
    const year = Number(yearStr);
    const m = Number(monthStr);
    const daysInMonth = new Date(year, m, 0).getDate();
    const firstDayWeekday = new Date(`${currentMonth}-01T12:00:00+09:00`).getDay();
    const startOffset = (firstDayWeekday + 6) % 7;

    const cells: Array<{
      date: string;
      dayNumber: number;
      isCurrentMonth: boolean;
      dayOfWeek: number;
    }> = [];

    // 前月の余白
    const prevMonthDays = new Date(year, m - 1, 0).getDate();
    for (let i = startOffset - 1; i >= 0; i--) {
      const prevDate = offsetDate(`${currentMonth}-01`, -(i + 1));
      cells.push({
        date: prevDate,
        dayNumber: prevMonthDays - i,
        isCurrentMonth: false,
        dayOfWeek: dateAtJst(prevDate).getDay(),
      });
    }

    // 当月
    for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
      const dayStr = String(dayNum).padStart(2, '0');
      const date = `${currentMonth}-${dayStr}`;
      cells.push({
        date,
        dayNumber: dayNum,
        isCurrentMonth: true,
        dayOfWeek: dateAtJst(date).getDay(),
      });
    }

    // 翌月の余白
    const remaining = (7 - (cells.length % 7)) % 7;
    for (let i = 1; i <= remaining; i++) {
      const nextDate = offsetDate(`${currentMonth}-${String(daysInMonth).padStart(2, '0')}`, i);
      cells.push({
        date: nextDate,
        dayNumber: i,
        isCurrentMonth: false,
        dayOfWeek: dateAtJst(nextDate).getDay(),
      });
    }

    return cells;
  }, [currentMonth]);

  const selectedCalendarIndex = calendarCells.findIndex((cell) => cell.date === day);
  const selectedWeekStart = selectedCalendarIndex >= 0 ? Math.floor(selectedCalendarIndex / 7) * 7 : 0;
  const weekCalendarCells = calendarCells.slice(selectedWeekStart, selectedWeekStart + 7);
  const visibleCalendarCells = calendarView === 'week' ? weekCalendarCells : calendarCells;
  const calendarRangeLabel = calendarView === 'week' && weekCalendarCells.length === 7
    ? `${Number(weekCalendarCells[0].date.slice(5, 7))}/${Number(weekCalendarCells[0].date.slice(8, 10))}〜${Number(weekCalendarCells[6].date.slice(5, 7))}/${Number(weekCalendarCells[6].date.slice(8, 10))}`
    : monthLabel(currentMonth);
  const calendarLabel = calendarView === 'week' && weekCalendarCells.length === 7
    ? `${formatDate(weekCalendarCells[0].date)}から${formatDate(weekCalendarCells[6].date)}までの週間カレンダー`
    : `${monthLabel(currentMonth)}のカレンダー`;

  const hasUnsavedChanges = Object.entries(drafts).some(([date, item]) => {
    if (!item.id) return Boolean(item.content.trim() || item.minutes.trim() || item.subject);
    const saved = entries[date]?.sessions.find((session) => session.id === item.id);
    return Boolean(saved && (item.content !== saved.content || item.minutes !== (saved.minutes?.toString() || '') || item.subject !== (saved.subject || '')));
  });

  // 月データのフェッチ（生徒IDをパラメータに含める）
  useEffect(() => {
    if (!token || !currentMonth) return;
    if (loadedMonths[currentMonth]) return;

    if (quotaExceeded) {
      const timerId = window.setTimeout(() => {
        setLoadedMonths((current) =>
          current[currentMonth] ? current : { ...current, [currentMonth]: true }
        );
      }, 0);
      return () => window.clearTimeout(timerId);
    }

    const controller = new AbortController();
    const query = new URLSearchParams({
      month: currentMonth,
      ...(role === '先生' && selectedStudentId ? { studentId: selectedStudentId } : {}),
    });

    fetch(`/api/entries?${query.toString()}`, {
      signal: controller.signal,
      cache: 'no-store',
    })
      .then(async (response) => {
        const data = (await response.json().catch(() => null)) as
          | { entries?: Record<string, DayEntry>; error?: string; code?: string; quotaExceeded?: boolean }
          | null;
        if (!response.ok) {
          const isQuota = inspectQuotaResponse(response, data);
          if (isQuota || response.status >= 500) {
            setLoadedMonths((current) => ({ ...current, [currentMonth]: true }));
            if (isQuota) {
              setError('');
              return null;
            }
          }
          throw new Error();
        }
        clearQuotaExceeded();
        return data;
      })
      .then((data) => {
        if (!data) return;
        setBaseEntries((current) => {
          const next = { ...current, ...(data.entries || {}) };
          if (storageScopeRef.current) saveEntriesCache(storageScopeRef.current, next);
          return next;
        });
        setLoadedMonths((current) => ({ ...current, [currentMonth]: true }));
        setError('');
      })
      .catch((reason: unknown) => {
        if (!(reason instanceof DOMException && reason.name === 'AbortError')) {
          setLoadedMonths((current) => ({ ...current, [currentMonth]: true }));
          if (!isQuotaExceededNow()) {
            setError('記録を読み込めませんでした。通信状況を確認してください（一時保存は利用できます）。');
          }
        }
      });
    return () => controller.abort();
  }, [token, currentMonth, loadedMonths, role, selectedStudentId, quotaExceeded]);

  useEffect(() => {
    if (!hasUnsavedChanges && !saving && !uploading) return;
    const warnBeforeLeave = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warnBeforeLeave);
    return () => window.removeEventListener('beforeunload', warnBeforeLeave);
  }, [hasUnsavedChanges, saving, uploading]);

  function changeCalendarRange(offset: number) {
    if (!currentMonth) return;
    if (calendarView === 'week') {
      const nextDate = offsetDate(day, offset * 7);
      setSelectedMonth(nextDate.slice(0, 7));
      setSelectedDate(nextDate);
    } else {
      const [yearStr, monthStr] = currentMonth.split('-');
      const date = new Date(Number(yearStr), Number(monthStr) - 1 + offset, 1);
      const nextMonth = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      setSelectedMonth(nextMonth);
      if (today && today.startsWith(nextMonth)) {
        setSelectedDate(today);
      } else {
        setSelectedDate(`${nextMonth}-01`);
      }
    }
    setShowPastComposer(false);
    setError('');
  }

  function goToToday() {
    if (!today) return;
    setSelectedMonth(today.slice(0, 7));
    setSelectedDate(today);
    setShowPastComposer(false);
    setError('');
  }

  const enqueueLocalOp = useCallback(
    (payload: PendingOpPayload, options?: { createdOffline?: boolean }) => {
      const scope = storageScopeRef.current;
      const nextOps = compactEnqueueOp(pendingOpsRef.current, payload, options);
      pendingOpsRef.current = nextOps;
      setPendingOps(nextOps);
      if (scope) savePendingOps(scope, nextOps);
    },
    []
  );

  const removePendingSessionOp = useCallback((sessionId: string) => {
    const scope = storageScopeRef.current;
    const nextOps = pendingOpsRef.current.filter(
      (op) =>
        !(op.payload.action === 'session-save' && op.payload.id === sessionId) &&
        !(op.payload.action === 'session-delete' && op.payload.sessionId === sessionId)
    );
    if (nextOps.length !== pendingOpsRef.current.length) {
      pendingOpsRef.current = nextOps;
      setPendingOps(nextOps);
      if (scope) savePendingOps(scope, nextOps);
    }
  }, []);

  const loadAllData = async () => {
    if (!token || loadingAll || hasLoadedAll || isQuotaExceededNow()) return;
    setLoadingAll(true);
    try {
      const query = new URLSearchParams({
        all: 'true',
        ...(role === '先生' && selectedStudentId ? { studentId: selectedStudentId } : {}),
      });
      const res = await fetch(`/api/entries?${query.toString()}`, {
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => null)) as { entries?: Record<string, DayEntry>; error?: string; code?: string; quotaExceeded?: boolean } | null;
      if (!res.ok) {
        inspectQuotaResponse(res, data);
        return;
      }
      if (data?.entries) {
        clearQuotaExceeded();
        setBaseEntries((current) => {
          const next = { ...current, ...data.entries };
          if (storageScopeRef.current) saveEntriesCache(storageScopeRef.current, next);
          return next;
        });
        setHasLoadedAll(true);
      }
    } catch {
      // ignore
    } finally {
      setLoadingAll(false);
    }
  };

  function handleTimelineSelectDate(targetDate: string) {
    setSelectedMonth(targetDate.slice(0, 7));
    setSelectedDate(targetDate);
    setActiveTab('calendar');
    setShowPastComposer(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function updateDraft(patch: Partial<Draft>) {
    setDrafts((current) => ({ ...current, [day]: { ...(current[day] || { id: '', content: '', minutes: '', subject: '' }), ...patch } }));
  }

  const persistSubjectPrefs = useCallback(
    async (patch: { customSubjects?: CustomSubject[]; pinnedSubjects?: string[]; schoolLevel?: SchoolLevel }): Promise<boolean> => {
      if (!token || !currentStudent) return false;
      const targetId = currentStudent.id;
      setStudents((prev) => {
        const next = prev.map((s) => (s.id === targetId ? { ...s, ...patch } : s));
        saveStudentsCache(token, next);
        return next;
      });
      if (isQuotaExceededNow()) return true;
      try {
        const res = await fetch('/api/students', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...(role === '先生' ? { studentId: targetId } : {}),
            ...patch,
          }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          inspectQuotaResponse(res, data);
          return res.status >= 500;
        }
        return true;
      } catch {
        return true;
      }
    },
    [token, currentStudent, role]
  );

  const handleTogglePinSubject = useCallback(
    (subjectName: string) => {
      const normalized = normalizeSubjectName(subjectName);
      if (!normalized) return;
      const exists = pinnedSubjects.some((s) => s.toLowerCase() === normalized.toLowerCase());
      const next = exists
        ? pinnedSubjects.filter((s) => s.toLowerCase() !== normalized.toLowerCase())
        : [normalized, ...pinnedSubjects].slice(0, 12);
      void persistSubjectPrefs({ pinnedSubjects: next });
      toast.success(exists ? `「${normalized}」のピン留めを外しました` : `「${normalized}」をよく使う科目に追加しました`);
    },
    [pinnedSubjects, persistSubjectPrefs]
  );

  const handleAddCustomSubject = useCallback(
    async (newSubject: CustomSubject): Promise<boolean> => {
      const nextCustom = [newSubject, ...customSubjects].slice(0, 20);
      const nextPinned = [newSubject.name, ...pinnedSubjects.filter((s) => s.toLowerCase() !== newSubject.name.toLowerCase())].slice(0, 12);
      const ok = await persistSubjectPrefs({ customSubjects: nextCustom, pinnedSubjects: nextPinned });
      if (ok) {
        toast.success(`科目「${newSubject.name}」を追加しました`);
      }
      return ok;
    },
    [customSubjects, pinnedSubjects, persistSubjectPrefs]
  );

  const handleDeleteCustomSubject = useCallback(
    async (subjectId: string): Promise<boolean> => {
      const removed = customSubjects.find((c) => c.id === subjectId);
      const nextCustom = customSubjects.filter((c) => c.id !== subjectId);
      const nextPinned = removed
        ? pinnedSubjects.filter((s) => s.toLowerCase() !== removed.name.toLowerCase())
        : pinnedSubjects;
      return persistSubjectPrefs({ customSubjects: nextCustom, pinnedSubjects: nextPinned });
    },
    [customSubjects, pinnedSubjects, persistSubjectPrefs]
  );

  const handleChangeSchoolLevel = useCallback(
    (nextLevel: SchoolLevel) => {
      if (nextLevel === schoolLevel) return;
      void persistSubjectPrefs({ schoolLevel: nextLevel });
      toast.success(
        nextLevel === 'junior_high'
          ? '学校区分を「中学（8科目）」に切り替えました'
          : '学校区分を「高校（22科目）」に切り替えました'
      );
    },
    [schoolLevel, persistSubjectPrefs]
  );

  function notify(message: string) { toast.success(message); }

  const sendPut = useCallback(
    async (payload: Record<string, unknown>): Promise<{
      ok: boolean;
      fallbackEligible: boolean;
      errorMessage?: string;
      deskReward?: DeskRewardDelta | null;
    }> => {
      try {
        const res = await fetch('/api/entries', {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            ...payload,
            ...(role === '先生' && selectedStudentId ? { studentId: selectedStudentId } : {}),
          }),
        });
        const data = (await res.json().catch(() => null)) as {
          error?: string;
          code?: string;
          quotaExceeded?: boolean;
          deskReward?: DeskRewardDelta;
        } | null;
        if (!res.ok) {
          const isQuota = inspectQuotaResponse(res, data);
          return {
            ok: false,
            fallbackEligible: isQuota || res.status >= 500,
            errorMessage: typeof data?.error === 'string' ? data.error : undefined,
          };
        }
        return { ok: true, fallbackEligible: false, deskReward: data?.deskReward ?? null };
      } catch {
        return { ok: false, fallbackEligible: true };
      }
    },
    [role, selectedStudentId]
  );

  const flushPendingOps = useCallback(
    async (options: { probeIfEmpty?: boolean; manual?: boolean } = {}) => {
      if (!token || !storageScope || syncingRef.current) return;
      syncingRef.current = true;
      setSyncingQueue(true);
      const scopeAtStart = storageScope;

      try {
        const ops = [...pendingOpsRef.current];
        if (ops.length === 0) {
          if (options.probeIfEmpty && currentMonth) {
            try {
              const query = new URLSearchParams({
                month: currentMonth,
                ...(role === '先生' && selectedStudentId ? { studentId: selectedStudentId } : {}),
              });
              const res = await fetch(`/api/entries?${query.toString()}`, {
                cache: 'no-store',
              });
              const data = (await res.json().catch(() => null)) as {
                entries?: Record<string, DayEntry>;
                error?: string;
                code?: string;
                quotaExceeded?: boolean;
              } | null;
              if (!res.ok) {
                inspectQuotaResponse(res, data);
                if (options.manual) {
                  toast.info('まだ利用上限に達しています。時間をおいて再度お試しください。');
                }
                return;
              }
              if (storageScopeRef.current !== scopeAtStart) return;
              clearQuotaExceeded();
              setBaseEntries((current) => {
                const next = { ...current, ...(data?.entries || {}) };
                saveEntriesCache(scopeAtStart, next);
                return next;
              });
              setLoadedMonths((current) => ({ ...current, [currentMonth]: true }));
              setError('');
              setProfileRefreshKey((k) => k + 1);
              void live.refresh();
              toast.success('データベースとの接続が復旧しました');
            } catch {
              if (options.manual) {
                toast.error('接続を確認できませんでした。通信状況をご確認ください。');
              }
            }
          }
          return;
        }

        let syncedCount = 0;
        let remaining = ops;

        for (let i = 0; i < ops.length; i++) {
          if (storageScopeRef.current !== scopeAtStart) return;
          const op = ops[i];
          try {
            const res = await fetch('/api/entries', {
              method: 'PUT',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(op.payload),
            });
            const data = (await res.json().catch(() => null)) as {
              error?: string;
              code?: string;
              quotaExceeded?: boolean;
            } | null;

            const alreadyDeletedOnServer =
              res.status === 404 && op.payload.action === 'session-delete';

            if (!res.ok && !alreadyDeletedOnServer) {
              const isQuota = inspectQuotaResponse(res, data);
              if (isQuota || res.status >= 500) {
                if (options.manual) {
                  toast.info(`まだ利用上限に達しているため同期を一時停止しました（残り${ops.length - i}件）`);
                }
                break;
              }
              if (options.manual) {
                setError(data?.error || '一部の記録を同期できませんでした');
              }
              break;
            }

            if (storageScopeRef.current !== scopeAtStart) return;
            syncedCount += 1;
            remaining = ops.slice(i + 1);

            setBaseEntries((current) => {
              const applied = applyPendingOpsToEntries(current, [op]);
              saveEntriesCache(scopeAtStart, applied.entries);
              return applied.entries;
            });
            pendingOpsRef.current = remaining;
            setPendingOps(remaining);
            savePendingOps(scopeAtStart, remaining);
          } catch {
            if (options.manual) {
              toast.error('通信エラーのため同期を中断しました（未同期分は保持されています）');
            }
            break;
          }
        }

        if (storageScopeRef.current !== scopeAtStart) return;

        if (syncedCount > 0 && remaining.length === 0) {
          clearQuotaExceeded();
          setError('');
          if (currentMonth) {
            const query = new URLSearchParams({
              month: currentMonth,
              ...(role === '先生' && selectedStudentId ? { studentId: selectedStudentId } : {}),
            });
            fetch(`/api/entries?${query.toString()}`, {
              cache: 'no-store',
            })
              .then(async (res) => (res.ok ? ((await res.json()) as { entries?: Record<string, DayEntry> }) : null))
              .then((data) => {
                if (!data?.entries || storageScopeRef.current !== scopeAtStart) return;
                setBaseEntries((current) => {
                  const next = { ...current, ...data.entries };
                  saveEntriesCache(scopeAtStart, next);
                  return next;
                });
              })
              .catch(() => undefined);
          }
          setProfileRefreshKey((k) => k + 1);
          void live.refresh();
          toast.success(`一時保存していた${syncedCount}件の記録をクラウドに同期しました`);
        } else if (syncedCount > 0) {
          toast.info(`${syncedCount}件を同期しました（残り${remaining.length}件）`);
        }
      } finally {
        syncingRef.current = false;
        setSyncingQueue(false);
      }
    },
    [token, storageScope, currentMonth, role, selectedStudentId, live]
  );

  // オンライン復帰・タブ復帰時の自動同期（上限到達中は最小3分間隔に制御）
  useEffect(() => {
    if (!token || !storageScope) return;

    const tryAutoSync = () => {
      if (pendingOpsRef.current.length === 0) return;
      const now = Date.now();
      if (isQuotaExceededNow() && now - lastAutoSyncProbeAtRef.current < 180_000) {
        return;
      }
      lastAutoSyncProbeAtRef.current = now;
      void flushPendingOps();
    };

    const initialTimer =
      pendingOps.length > 0 && !quotaExceeded
        ? window.setTimeout(tryAutoSync, 400)
        : undefined;

    const onOnline = () => tryAutoSync();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        tryAutoSync();
      }
    };

    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      if (initialTimer !== undefined) window.clearTimeout(initialTimer);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [token, storageScope, pendingOps.length, quotaExceeded, flushPendingOps]);

  function startEdit(session: StudySession) {
    const proceed = () => {
      setDrafts((current) => ({
        ...current,
        [day]: {
          id: session.id,
          content: session.content,
          minutes: session.minutes?.toString() || '',
          subject: session.subject || '',
        },
      }));
      setError('');
      setShowPastComposer(true);
    };
    if (draft.content.trim() && draft.id !== session.id) {
      setConfirmDialog({
        title: '入力中の内容を破棄しますか？',
        description: '保存していない下書きを消して、選んだ記録の編集を開きます。',
        confirmLabel: '破棄して編集',
        cancelLabel: 'そのままにする',
        tone: 'warning',
        icon: 'warning',
        onConfirm: proceed,
      });
      return;
    }
    proceed();
  }

  function openNewComposer() {
    if (draft.id) {
      setDrafts((current) => { const next = { ...current }; delete next[day]; return next; });
    }
    setError('');
    setShowPastComposer(true);
  }

  async function handleStartLiveStudy(studyNote?: string, studySpot: StudySpot = 'communal') {
    if (live.busy) return;
    const ok = await live.start(studyNote, studySpot);
    if (ok) {
      playAppSound('uplink');
      const toastMsg =
        studySpot === 'personal'
          ? '2F個室で勉強を始めました'
          : studySpot === 'lounge'
            ? '1Fソファでひと休み中です'
            : studySpot === 'courtyard'
              ? '中庭ベンチでひと休み中です'
              : '1F大机で勉強を始めました';
      notify(toastMsg);
    } else {
      setError('入室できませんでした。通信状況を確認してください。');
    }
  }

  async function performCancelLiveStudy() {
    if (live.busy) return;
    const ok = await live.cancel();
    if (ok) {
      setPendingLiveMeta(null);
      playAppSound('erase');
      notify('記録せずに退出しました');
    }
  }

  function handleCancelLiveStudy() {
    if (live.busy) return;
    setConfirmDialog({
      title: '記録せずに退出しますか？',
      description: 'これまでの計測時間は記録されずにリセットされます。',
      confirmLabel: '記録せずに退出',
      cancelLabel: '計測を続ける',
      tone: 'danger',
      icon: 'timer',
      onConfirm: performCancelLiveStudy,
    });
  }

  function handleFinishLiveStudy() {
    if (live.busy) return;
    setConfirmDialog({
      title: '退室しますか？',
      description:
        '「記録して退室」を選ぶと、勉強内容を入力して記録を保存できます。\n「記録せずに退出」を選ぶと、これまでの計測時間は保存されません。',
      confirmLabel: '記録して退室',
      alternateLabel: '記録せずに退出',
      cancelLabel: '計測を続ける',
      tone: 'primary',
      icon: 'timer',
      onConfirm: finishLiveStudyWithRecord,
      onAlternate: performCancelLiveStudy,
    });
  }

  async function finishLiveStudyWithRecord() {
    if (live.busy) return;
    const result = await live.prepareFinish();
    if (!result) {
      setError('タイマーを終了できませんでした。もう一度お試しください。');
      return;
    }

    if (result.totalSec === 0) {
      if (!result.alreadyCleared) {
        await live.cancel();
      }
      setPendingLiveMeta(null);
      notify('退室しました');
      return;
    }

    if (result.flooredMinutes < 1) {
      setConfirmDialog({
        title: '1分未満のため記録されません',
        description: 'このままタイマーを終了しますか？\n「計測を続ける」を選ぶと一時停止のまま残り、あとから再開できます。',
        confirmLabel: '記録せず終了',
        cancelLabel: '計測を続ける',
        tone: 'warning',
        icon: 'timer',
        onConfirm: async () => {
          await live.cancel();
          setPendingLiveMeta(null);
          notify('タイマーを終了しました');
        },
      });
      return;
    }

    const targetDay = today || day;
    if (today) {
      setSelectedMonth(today.slice(0, 7));
      setSelectedDate(today);
    }
    const prefillNote = result.studyNote?.trim() || live.myTimer?.studyNote?.trim() || '';
    setDrafts((current) => ({
      ...current,
      [targetDay]: {
        id: '',
        content: current[targetDay]?.id ? prefillNote : current[targetDay]?.content || prefillNote,
        minutes: String(result.flooredMinutes),
        subject: current[targetDay]?.id ? '' : current[targetDay]?.subject || '',
      },
    }));
    setPendingLiveMeta({ startedAt: result.startedAt, endedAt: result.endedAt });
    setError('');
    setShowPastComposer(true);
  }

  async function saveSession(): Promise<boolean> {
    if (savingRef.current) return false;
    const content = draft.content.trim();
    const subjectTrimmed = draft.subject ? normalizeSubjectName(draft.subject) : '';
    const minutes = draft.minutes.trim() ? Number(draft.minutes) : undefined;
    if ((!dataReady && !quotaExceeded) || !canLog || !content) { setError('勉強した内容を入力してください。'); return false; }
    if (minutes !== undefined && (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440)) { setError('学習時間は1〜1440分で入力してください。'); return false; }
    savingRef.current = true;
    const id = draft.id || crypto.randomUUID();
    const existing = sessions.find((session) => session.id === id);
    const now = new Date().toISOString();
    const isLiveFinish = Boolean(pendingLiveMeta && !existing);
    const defaultShare =
      typeof window !== 'undefined'
        ? localStorage.getItem('homework_default_share_to_board') !== 'false'
        : true;
    const shareToBoard =
      typeof draft.shareToBoard === 'boolean'
        ? draft.shareToBoard
        : existing?.shareToBoard !== undefined
          ? existing.shareToBoard
          : defaultShare;
    if (!existing && typeof window !== 'undefined') {
      try {
        localStorage.setItem('homework_default_share_to_board', shareToBoard ? 'true' : 'false');
      } catch {
        // ignore
      }
    }
    const next: StudySession = {
      id,
      content,
      ...(subjectTrimmed ? { subject: subjectTrimmed } : {}),
      ...(minutes ? { minutes } : {}),
      ...(existing?.evidencePath ? { evidencePath: existing.evidencePath } : {}),
      shareToBoard,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    const payload: PendingSessionSavePayload = {
      action: 'session-save',
      date: day,
      id,
      content,
      subject: subjectTrimmed,
      shareToBoard,
      ...(minutes !== undefined ? { minutes } : {}),
      ...(isLiveFinish && pendingLiveMeta
        ? {
          source: 'live',
          startedAt: pendingLiveMeta.startedAt,
          endedAt: pendingLiveMeta.endedAt,
          clearLiveTimer: true,
        }
        : {}),
    };

    const finishOfflineSave = () => {
      // 復旧時のリプレイで後から開始した新しいタイマーを誤消去しないよう、
      // オフラインキュー側の clearLiveTimer は外して live.cancel() に一元化する
      const offlinePayload: PendingSessionSavePayload = payload.clearLiveTimer
        ? { ...payload, clearLiveTimer: false }
        : payload;
      enqueueLocalOp(offlinePayload, { createdOffline: !existing });
      setDrafts((current) => { const nextDrafts = { ...current }; delete nextDrafts[day]; return nextDrafts; });
      if (isLiveFinish) {
        setPendingLiveMeta(null);
        // サーバー側の一時停止タイマーも復旧時に確実に破棄されるようキャンセルを予約する
        void live.cancel();
      }
      savingRef.current = false;
      setSaving(false);
      toast.info('端末に一時保存しました（データベース復旧後に自動同期されます）');
      return true;
    };

    setSaving(true); setError('');
    try {
      if (isQuotaExceededNow()) {
        return finishOfflineSave();
      }

      const result = await sendPut(payload);
      if (!result.ok) {
        if (result.fallbackEligible) {
          return finishOfflineSave();
        }
        setError(result.errorMessage || '記録を保存できませんでした。入力は残っています。もう一度お試しください。');
        return false;
      }

      clearQuotaExceeded();
      setBaseEntries((current) => {
        const baseSessions = current[day]?.sessions || [];
        const existsInBase = baseSessions.some((item) => item.id === id);
        const updatedSessions = existsInBase
          ? baseSessions.map((item) => (item.id === id ? next : item))
          : [...baseSessions, next];
        const nextMap = {
          ...current,
          [day]: { ...blankEntry(day), ...current[day], sessions: updatedSessions },
        };
        if (storageScopeRef.current) saveEntriesCache(storageScopeRef.current, nextMap);
        return nextMap;
      });
      removePendingSessionOp(id);
      setDrafts((current) => { const nextDrafts = { ...current }; delete nextDrafts[day]; return nextDrafts; });
      if (isLiveFinish) {
        setPendingLiveMeta(null);
        live.clearLocalTimer();
        void live.refresh();
      }
      setProfileRefreshKey((k) => k + 1);
      setBoardRefreshKey((k) => k + 1);
      if (role !== '先生' && result.deskReward) {
        playAppSound('treasure');
        setDeskReward(result.deskReward);
      }
      if (existing) {
        notify('記録を更新しました（タイムラインにも反映）');
      } else {
        notify('勉強を記録し、タイムラインに投稿しました');
      }
      return true;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function deleteSession(session: StudySession) {
    setConfirmDialog({
      title: 'この記録を削除しますか？',
      description: '削除した記録と添付写真は元に戻せません。',
      confirmLabel: '削除する',
      cancelLabel: 'やめる',
      tone: 'danger',
      icon: 'trash',
      onConfirm: async () => {
        const payload: PendingSessionDeletePayload = {
          action: 'session-delete',
          date: day,
          sessionId: session.id,
          ...(role === '先生' && selectedStudentId ? { studentId: selectedStudentId } : {}),
        };

        const finishOfflineDelete = () => {
          enqueueLocalOp(payload);
          if (draft.id === session.id) {
            setDrafts((current) => { const next = { ...current }; delete next[day]; return next; });
          }
          setSaving(false);
          playAppSound('erase');
          toast.info('端末上で削除しました（復旧後にクラウドへ反映されます）');
        };

        setSaving(true); setError('');
        if (isQuotaExceededNow()) {
          finishOfflineDelete();
          return;
        }

        const result = await sendPut(payload);
        if (!result.ok) {
          if (result.fallbackEligible) {
            finishOfflineDelete();
            return;
          }
          setError(result.errorMessage || '記録を削除できませんでした。もう一度お試しください。');
          setSaving(false);
          return;
        }

        clearQuotaExceeded();
        setBaseEntries((current) => {
          const baseSessions = current[day]?.sessions || [];
          const nextMap = {
            ...current,
            [day]: {
              ...blankEntry(day),
              ...current[day],
              sessions: baseSessions.filter((item) => item.id !== session.id),
            },
          };
          if (storageScopeRef.current) saveEntriesCache(storageScopeRef.current, nextMap);
          return nextMap;
        });
        removePendingSessionOp(session.id);
        setBoardRefreshKey((k) => k + 1);
        if (draft.id === session.id) setDrafts((current) => { const next = { ...current }; delete next[day]; return next; });
        setSaving(false);
        playAppSound('erase');
        notify('記録を削除しました');
      },
    });
  }

  async function uploadEvidence(session: StudySession, file: File) {
    if (isQuotaExceededNow() || pendingSessionIds.has(session.id)) {
      setError('データベース復旧および同期完了後に写真を添付できます。');
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setError('JPG・PNG・WebP画像を選択してください。'); return; }
    if (file.size > 5 * 1024 * 1024) { setError('画像サイズは5MB以下にしてください。'); return; }
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const studentPrefix = currentStudent?.id || 'default-student';
    const pathname = `evidence/${studentPrefix}/${day}/${session.id}/${crypto.randomUUID()}.${ext}`;
    setUploading(session.id); setUploadPercent(0); setError('');
    try {
      const blob = await upload(pathname, file, {
        access: 'private',
        handleUploadUrl: '/api/evidence/upload',
        clientPayload: JSON.stringify({ date: day, sessionId: session.id, studentId: studentPrefix }),
        onUploadProgress: (progress) => setUploadPercent(Math.round(progress.percentage)),
      });
      const result = await sendPut({ action: 'session-photo', date: day, sessionId: session.id, evidencePath: blob.pathname });
      if (!result.ok) throw new Error();
      const hadPhotoBefore = sessions.some((item) => Boolean(item.evidencePath));
      setBaseEntries((current) => {
        const baseSessions = current[day]?.sessions || [];
        const nextMap = {
          ...current,
          [day]: {
            ...blankEntry(day),
            ...current[day],
            sessions: baseSessions.map((item) =>
              item.id === session.id ? { ...item, evidencePath: blob.pathname } : item
            ),
          },
        };
        if (storageScopeRef.current) saveEntriesCache(storageScopeRef.current, nextMap);
        return nextMap;
      });
      setBoardRefreshKey((k) => k + 1);
      if (!hadPhotoBefore && role === '生徒') {
        playAppSound('treasure');
        toast.success(`写真提出ボーナス +${PHOTO_DAILY_BONUS}pt 獲得！`, {
          description: '今日の学習ノートの写真を提出しました',
          duration: 4500,
        });
        if (
          typeof window !== 'undefined' &&
          !window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ) {
          void import('canvas-confetti').then(({ default: fire }) =>
            fire({
              particleCount: 28,
              spread: 52,
              startVelocity: 24,
              scalar: 0.85,
              ticks: 130,
              origin: { y: 0.2 },
              colors: ['#00A86B', '#34D399', '#0057FF', '#F59E0B'],
              disableForReducedMotion: true,
            })
          );
        }
      } else {
        playAppSound('uplink');
        notify('写真を保存しました');
      }
    } catch {
      setError('画像を保存できませんでした。もう一度お試しください。');
    } finally {
      setUploading(''); setUploadPercent(0);
    }
  }

  const resetPerAccountState = useCallback(() => {
    setBaseEntries({});
    setPendingOps([]);
    setLoadedMonths({});
    setDrafts({});
    setHasLoadedAll(false);
    setHasUnreadChat(false);
    setHasUnreadBoard(false);
    setProfileModalMode(null);
    setGroupModalOpen(false);
    setAccountMenuOpen(false);
    lastUnreadCheckAtRef.current = 0;
    lastBoardCheckAtRef.current = 0;
    setActiveTab('timeline');
  }, []);

  // アカウントワンタップ切り替え
  const handleSwitchAccount = async (targetAccountId: string) => {
    if (switchingAccountId || targetAccountId === token) return;
    if (live.myTimer) {
      toast.error('タイマー計測中はアカウントを切り替えられません。先に終了またはキャンセルしてください。');
      return;
    }
    setSwitchingAccountId(targetAccountId);
    try {
      const res = await fetch('/api/auth/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'switch', accountId: targetAccountId }),
      });
      const data = (await res.json().catch(() => ({ authenticated: false }))) as SessionPayloadResponse & {
        error?: string;
      };
      if (!res.ok || !data.authenticated || !data.user) {
        toast.error(data.error || 'アカウントの切り替えに失敗しました');
        if (Array.isArray(data.accounts)) setSavedAccounts(data.accounts);
        void refreshSession();
        return;
      }
      resetPerAccountState();
      setStudents([]);
      applySessionPayload(data);
      playAppSound('clasp');
      notify(`${data.user.displayName} に切り替えました`);
    } catch {
      toast.error('通信エラーが発生しました');
    } finally {
      setSwitchingAccountId(null);
    }
  };

  // この端末からアカウントを削除
  const handleRemoveSavedAccount = async (targetAccountId: string) => {
    if (switchingAccountId) return;
    try {
      const res = await fetch('/api/auth/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'remove', accountId: targetAccountId }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        accounts?: SavedAccountSummary[];
      };
      if (res.ok && Array.isArray(data.accounts)) {
        setSavedAccounts(data.accounts);
        notify('この端末からアカウントを削除しました');
      }
    } catch {
      toast.error('削除に失敗しました');
    }
  };

  // 全アカウントからログアウト
  const handleLogoutAll = () => {
    if (live.myTimer) {
      toast.error('タイマー計測中はログアウトできません。先に終了またはキャンセルしてください。');
      return;
    }
    setConfirmDialog({
      title: 'すべてのアカウントからログアウトしますか？',
      description: 'この端末に保存されているすべてのアカウントのログイン状態を解除します。',
      confirmLabel: 'すべてログアウト',
      cancelLabel: 'キャンセル',
      tone: 'danger',
      icon: 'logout',
      onConfirm: async () => {
        await fetch('/api/auth/session?all=1', { method: 'DELETE' }).catch(() => undefined);
        await signOutFirebase();
        setSessionUser(null);
        setSessionGroup(null);
        setSavedAccounts([]);
        setSessionState('unauthenticated');
        resetPerAccountState();
        setStudents([]);
        notify('すべてのアカウントからログアウトしました');
      },
    });
  };

  // ログアウト処理
  const handleLogout = () => {
    if (live.myTimer) {
      toast.error('タイマー計測中はアカウントを切り替えられません。先に終了またはキャンセルしてください。');
      return;
    }
    setConfirmDialog({
      title: 'ログアウトしますか？',
      description: 'ログイン画面に戻ります。別のアカウントへ切り替えることもできます。',
      confirmLabel: 'ログアウト',
      cancelLabel: 'キャンセル',
      tone: 'primary',
      icon: 'logout',
      onConfirm: async () => {
        const res = await fetch('/api/auth/session', { method: 'DELETE' }).catch(() => null);
        const data = (await res?.json().catch(() => null)) as { accounts?: SavedAccountSummary[] } | null;
        await signOutFirebase();
        setSessionUser(null);
        setSessionGroup(null);
        if (data && Array.isArray(data.accounts)) {
          setSavedAccounts(data.accounts);
        }
        setSessionState('unauthenticated');
        resetPerAccountState();
        setStudents([]);
        notify('ログアウトしました');
      },
    });
  };

  if (sessionState === 'loading') {
    return <PageLoadingView label="自習室を読み込んでいます" />;
  }

  if (sessionState === 'unauthenticated' || !token) {
    return <LandingView />;
  }

  const isStudyRoomTab = role !== '先生' && currentTab === 'ranking';
  const otherAccounts = savedAccounts.filter((acc) => acc.accountId !== token);

  return (
    <div
      className={
        isStudyRoomTab
          ? 'h-[100dvh] w-full flex flex-col overflow-hidden bg-canvas text-ink [&_svg]:shrink-0 [&_button]:font-medium [&_button:disabled]:cursor-default [&_button:disabled]:opacity-45 [&_button]:[-webkit-tap-highlight-color:transparent] [&_button:focus-visible]:outline-primary [&_button:focus-visible]:outline-offset-2'
          : `${ui.shell} ${role === '生徒' && live.myTimer ? 'pb-24' : ''}`
      }
    >
      {/* 上部固定: Apple HIG Liquid Glass ヘッダー ＋ タブ切り替えバー */}
      <div
        className={
          isStudyRoomTab
            ? 'glass-bar shrink-0 z-30 w-full'
            : 'glass-bar sticky top-0 z-30 -mx-[max(0.875rem,env(safe-area-inset-left))] sm:-mx-6 px-[max(0.875rem,env(safe-area-inset-left))] sm:px-6 pt-3 sm:pt-4 pb-3 mb-4 space-y-2.5'
        }
      >
        <div
          className={
            isStudyRoomTab
              ? 'mx-auto w-full max-w-[1200px] pl-[max(0.875rem,env(safe-area-inset-left))] pr-[max(0.875rem,env(safe-area-inset-right))] sm:px-6 pt-3 sm:pt-4 pb-2.5 space-y-2'
              : 'space-y-2.5'
          }
        >
        <header className="flex min-h-11 flex-wrap items-center justify-between gap-x-2 gap-y-2">
          <AppTitle variant="header" />

        {/* アカウント表示 */}
        <div className="flex items-center gap-1.5 sm:gap-2 ml-auto">
          <div ref={accountMenuRef} className="relative flex items-center gap-1.5 sm:gap-2">
            {currentStudent && (
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={accountMenuOpen}
                onClick={() => setAccountMenuOpen((v) => !v)}
                className="inline-flex items-center gap-2 p-1 sm:pr-3 rounded-full bg-card hover:bg-card-subtle text-xs font-bold text-ink shadow-subtle transition-all cursor-pointer active:scale-95 max-w-[160px] sm:max-w-[200px]"
                title="アカウントメニューを開く"
                aria-label="アカウントメニューを開く"
              >
                <StudentAvatar
                  avatarUrl={currentStudent.avatarUrl}
                  icon={currentStudent.icon}
                  color={currentStudent.color}
                  name={currentStudent.displayName}
                  size="sm"
                  shape="circle"
                />
                <span className="hidden sm:inline truncate">{currentStudent.displayName}</span>
              </button>
            )}

            {accountMenuOpen && currentStudent && (
              <div
                role="menu"
                aria-label="アカウントメニュー"
                className="absolute right-0 top-full z-40 mt-2 w-64 overflow-hidden rounded-2xl bg-card-elevated p-1.5 shadow-[0_18px_48px_-16px_rgba(15,23,42,0.28)]"
              >
                <div className="flex items-center gap-2.5 px-3 py-2.5">
                  <StudentAvatar
                    avatarUrl={currentStudent.avatarUrl}
                    icon={currentStudent.icon}
                    color={currentStudent.color}
                    name={currentStudent.displayName}
                    size="sm"
                    shape="circle"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="m-0 truncate text-xs font-bold text-ink">{currentStudent.displayName}</p>
                    <p className="m-0 truncate text-[11px] text-muted">
                      {sessionUser?.loginId ? `@${sessionUser.loginId}` : sessionUser?.email || ''}
                    </p>
                  </div>
                </div>

                {/* アカウント切り替え */}
                <div className="my-1 rounded-xl bg-card-subtle/60 p-1 space-y-0.5">
                  {otherAccounts.map((acc) => {
                    const isSwitching = switchingAccountId === acc.accountId;
                    return (
                      <div key={acc.accountId} className="group flex items-center gap-0.5 rounded-lg hover:bg-card-subtle transition">
                        <button
                          type="button"
                          role="menuitem"
                          disabled={Boolean(switchingAccountId)}
                          onClick={() => void handleSwitchAccount(acc.accountId)}
                          className="flex flex-1 min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-left cursor-pointer disabled:opacity-60"
                        >
                          <StudentAvatar
                            avatarUrl={acc.avatarUrl}
                            icon={acc.icon}
                            color={acc.color}
                            name={acc.displayName}
                            size="xs"
                            shape="circle"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="m-0 truncate text-[11.5px] font-bold text-ink leading-tight">
                              {acc.displayName}
                            </p>
                            <p className="m-0 truncate text-[10px] text-muted leading-tight">
                              {acc.loginId ? `@${acc.loginId}` : acc.email || ''}
                            </p>
                          </div>
                          {isSwitching && (
                            <LoaderCircle size={13} className="shrink-0 animate-spin text-primary" />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(switchingAccountId)}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleRemoveSavedAccount(acc.accountId);
                          }}
                          aria-label={`${acc.displayName}をこの端末から削除`}
                          title="この端末から削除"
                          className="grid size-6 shrink-0 place-items-center rounded-md text-muted opacity-60 hover:opacity-100 hover:bg-rose-500/10 hover:text-rose-600 cursor-pointer transition"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    );
                  })}
                  <Link
                    href="/login?mode=add"
                    role="menuitem"
                    onClick={(e) => {
                      if (live.myTimer) {
                        e.preventDefault();
                        toast.error('タイマー計測中はアカウントを追加できません。先に終了またはキャンセルしてください。');
                        return;
                      }
                      setAccountMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-[11.5px] font-semibold text-primary-ink transition hover:bg-card-subtle"
                  >
                    <UserPlus size={14} className="shrink-0 text-primary" />
                    <span>別のアカウントを追加</span>
                  </Link>
                </div>

                <div className="py-1">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      setProfileModalMode('profile');
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-ink transition hover:bg-card-subtle cursor-pointer"
                  >
                    <User size={15} className="text-muted" />
                    <span>プロフィール</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      setProfileModalMode('settings');
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-ink transition hover:bg-card-subtle cursor-pointer"
                  >
                    <Settings size={15} className="text-muted" />
                    <span>設定</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      toggleTheme();
                    }}
                    className="flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-ink transition hover:bg-card-subtle cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      {theme === 'dark' ? <Moon size={15} className="text-muted" /> : <Sun size={15} className="text-muted" />}
                      <span>外観テーマ</span>
                    </span>
                    <span className="text-[11px] text-muted">
                      {theme === 'dark' ? 'ダーク' : 'ライト'}
                    </span>
                  </button>
                </div>

                <div className="pt-1 space-y-0.5">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      handleLogout();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-rose-600 transition hover:bg-rose-500/10 cursor-pointer"
                  >
                    <LogOut size={15} />
                    <span>ログアウト</span>
                  </button>
                  {savedAccounts.length > 1 && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        handleLogoutAll();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-1.5 text-left text-[11px] font-medium text-muted transition hover:bg-rose-500/10 hover:text-rose-600 cursor-pointer"
                    >
                      <LogOut size={13} />
                      <span>すべてのアカウントからログアウト</span>
                    </button>
                  )}
                </div>
                <div className="flex items-center justify-center gap-2.5 px-3 py-1.5 text-center">
                  <Link
                    href="/about"
                    onClick={() => setAccountMenuOpen(false)}
                    className="text-[11px] font-medium text-muted transition hover:text-ink hover:underline"
                  >
                    アプリ紹介
                  </Link>
                  <span className="text-[11px] text-muted" aria-hidden="true">·</span>
                  <Link
                    href="/changelog"
                    onClick={() => setAccountMenuOpen(false)}
                    className="text-[11px] font-medium text-muted transition hover:text-ink hover:underline"
                  >
                    v{APP_VERSION} · 更新情報
                  </Link>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            className={ui.themeToggle}
            onClick={() => setGroupModalOpen(true)}
            aria-label="友達を招待・自習室管理"
            title={
              sessionGroup
                ? `${sessionGroup.name}（${sessionGroup.memberCount}/${sessionGroup.maxMembers}人）`
                : '友達を招待・自習室管理'
            }
          >
            <UserPlus size={16} />
          </button>

          <button
            type="button"
            className={`${ui.themeToggle} relative ${currentTab === 'chat'
              ? '!bg-primary-fill !text-white hover:!bg-primary-hover hover:!text-white'
              : ''
              }`}
            onClick={toggleChatTab}
            aria-label={currentTab === 'chat' ? 'チャットを閉じてノートに戻る' : 'チャットを開く'}
            aria-pressed={currentTab === 'chat'}
            title={currentTab === 'chat' ? 'ノートに戻る' : 'チャット'}
          >
            <MessageCircle size={17} />
            {hasUnreadChat && currentTab !== 'chat' && (
              <span
                className="absolute top-1.5 right-1.5 size-2 rounded-full bg-danger ring-2 ring-surface"
                aria-label="未読メッセージあり"
              />
            )}
          </button>

          <button
            type="button"
            className={ui.themeToggle}
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'ライトモードに切り替え' : 'ダークモードに切り替え'}
            title={theme === 'dark' ? 'ライトモードに切り替え' : 'ダークモードに切り替え'}
          >
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </div>
        </header>

        {/* タブ切り替えバー（React Bits RubberSegment）＋ 勉強中プレゼンス */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {currentTab === 'chat' ? (
            <button
              type="button"
              onClick={toggleChatTab}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-card px-4 py-2 text-xs sm:text-sm font-bold text-ink shadow-subtle hover:bg-card-subtle transition-colors cursor-pointer"
            >
              <ChevronLeft size={16} />
              <span>タイムラインに戻る</span>
            </button>
          ) : (
            <div className="rounded-2xl bg-card shadow-subtle p-0.5 max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <RubberSegment
                aria-label="表示モードの切り替え"
                value={currentTab}
                onChange={(val) => {
                  const next = val as 'timeline' | 'calendar' | 'ranking' | 'stats';
                  selectNonChatTab(next);
                  if (next === 'timeline') {
                    setHasUnreadBoard(false);
                  }
                  if (next === 'stats' && !hasLoadedAll) {
                    void loadAllData();
                  }
                }}
                items={navItems}
                trackColor="transparent"
                thumbColor="var(--primary-fill)"
                textColor="var(--text-sub)"
                activeTextColor="#ffffff"
                size={isDesktop ? 'lg' : 'md'}
                radius={14}
                inset={3}
                equalSlots={false}
              />
            </div>
          )}

          {currentTab !== 'ranking' && currentTab !== 'timeline' && live.otherRunningMembers.length > 0 && (
            <LivePresencePill
              members={live.otherRunningMembers}
              serverOffsetMs={live.serverOffsetMs}
              onClick={() => {
                selectNonChatTab('ranking');
              }}
            />
          )}
        </div>
        </div>
      </div>

      {!isStudyRoomTab && (
        <QuotaBanner
          quotaExceeded={quotaExceeded}
          quotaMessage={quotaMessage}
          pendingCount={pendingOps.length}
          syncing={syncingQueue}
          onRetrySync={() => void flushPendingOps({ probeIfEmpty: true, manual: true })}
        />
      )}

      {/* 1. カレンダータブ */}
      {currentTab === 'calendar' && (
        <div className="flex flex-col gap-6 w-full">

          <div className={ui.workspaceGrid}>
            <div className={ui.calendarColumn}>
              <section className={ui.calendarCard} aria-label={calendarView === 'week' ? '週間カレンダー' : '月間カレンダー'}>
                {/* 表示範囲のヘッダー */}
                <div className={ui.monthPicker}>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      className={ui.monthNavBtn}
                      onClick={() => changeCalendarRange(-1)}
                      aria-label={calendarView === 'week' ? '前の週' : '前の月'}
                      title={calendarView === 'week' ? '前の週へ' : '前の月へ'}
                    >
                      <ChevronLeft size={16} />
                    </button>
                    <button
                      type="button"
                      className={ui.monthNavBtn}
                      onClick={() => changeCalendarRange(1)}
                      aria-label={calendarView === 'week' ? '次の週' : '次の月'}
                      title={calendarView === 'week' ? '次の週へ' : '次の月へ'}
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>

                  <div className={ui.monthTitle} title={calendarLabel}>
                    <Calendar size={15} className="text-primary" />
                    <span>{calendarRangeLabel}</span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {today && (day !== today || currentMonth !== today.slice(0, 7)) && (
                      <button
                        type="button"
                        className={ui.todayBadgeBtn}
                        onClick={goToToday}
                        title="今日の日付に戻る"
                      >
                        <RotateCcw size={13} />
                        <span>今日</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className={ui.calendarViewToggle}
                      onClick={() => setCalendarView(calendarView === 'week' ? 'month' : 'week')}
                      aria-expanded={calendarView === 'month'}
                      aria-controls="calendar-days"
                      aria-label={calendarView === 'week' ? '月全体を見る' : '週間表示に戻る'}
                      title={calendarView === 'week' ? '月全体を見る' : '週間表示に戻る'}
                    >
                      <span>{calendarView === 'week' ? '月' : '週'}</span>
                    </button>
                  </div>
                </div>

                {/* 曜日ヘッダー */}
                {calendarView === 'month' && <div className={ui.calendarWeekdays} aria-hidden="true">
                  <span>月</span>
                  <span>火</span>
                  <span>水</span>
                  <span>木</span>
                  <span>金</span>
                  <span className="text-primary-ink">土</span>
                  <span className="text-reward-ink">日</span>
                </div>}

                {loading && (
                  <p className={ui.loadingStatus} role="status" aria-live="polite">
                    <LoaderCircle size={15} aria-hidden="true" />
                    <span>{monthLabel(currentMonth)}の記録を読み込んでいます</span>
                  </p>
                )}

                {/* 日付グリッド */}
                <div id="calendar-days" className={ui.calendarGrid} role="grid" aria-label={calendarLabel}>
                  {visibleCalendarCells.map((cell) => {
                    const isSelected = cell.date === day;
                    const isToday = cell.date === today;
                    const isFuture = Boolean(today && cell.date > today);
                    const cellEntry = entries[cell.date];
                    const hasRecord = Boolean(cellEntry?.sessions?.length);
                    const cellMins = cellEntry?.sessions?.reduce((sum, s) => sum + (s.minutes || 0), 0) || 0;
                    const sessionCount = cellEntry?.sessions?.length || 0;
                    const isSat = cell.dayOfWeek === 6;
                    const isSun = cell.dayOfWeek === 0;
                    const weekdayLabel = ['日', '月', '火', '水', '木', '金', '土'][cell.dayOfWeek];

                    return (
                      <button
                        key={cell.date}
                        type="button"
                        disabled={calendarView === 'month' && !cell.isCurrentMonth}
                        className={`${ui.calendarCell} ${calendarView === 'week' ? ui.calendarCellWeek : ''} ${calendarView === 'month' && !cell.isCurrentMonth ? ui.calendarCellOtherMonth : ''} ${isSelected ? ui.calendarCellSelected : ''} ${isToday && !isSelected ? ui.calendarCellToday : ''} ${isFuture ? ui.calendarCellFuture : ''} ${hasRecord && !isSelected ? 'bg-reward-soft/45' : ''}`}
                        onClick={() => {
                          if (cell.date.slice(0, 7) !== currentMonth) setSelectedMonth(cell.date.slice(0, 7));
                          setSelectedDate(cell.date);
                          setShowPastComposer(false);
                        }}
                        aria-pressed={isSelected}
                        aria-label={`${formatDate(cell.date)}${hasRecord ? `、記録${sessionCount}件` : ''}`}
                      >
                        {calendarView === 'week' && (
                          <span className={`${ui.calendarWeekdayLabel} ${isSat && !isSelected ? 'text-primary-ink' : ''} ${isSun && !isSelected ? 'text-reward-ink' : ''}`}>
                            {weekdayLabel}
                          </span>
                        )}
                        <span className={`${ui.calendarDayNum} ${isSat && !isSelected ? 'text-primary-ink' : ''} ${isSun && !isSelected ? 'text-reward-ink' : ''}`}>
                          {cell.dayNumber}
                        </span>

                        <div className={`${ui.calendarMarkerArea} ${calendarView === 'week' ? ui.calendarMarkerCompact : ''}`}>
                          {hasRecord ? (
                            <RecordSeal size={calendarView === 'week' ? 14 : 18} className={isSelected ? '!bg-white !text-primary-fill [&_svg]:!stroke-primary-fill' : ''} />
                          ) : isToday ? (
                            <span className="today-dot size-1.5 rounded-full bg-primary" title="今日" />
                          ) : null}

                          {calendarView === 'month' && hasRecord && cellMins > 0 && (
                            <span
                              className={`text-[11px] tabular-nums font-bold leading-none tracking-tight whitespace-nowrap mt-0.5 ${isSelected ? '!text-white/95' : 'text-muted'}`}
                              title={formatDuration(cellMins)}
                            >
                              {formatDurationCompact(cellMins)}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* カレンダー下部サマリー */}
                <footer className="mt-4 pt-3.5 border-t border-line/60 flex items-center justify-center gap-3 sm:gap-6 text-xs text-muted flex-wrap">
                  <div className="flex items-center gap-1.5 text-xs text-muted">
                    <RecordSeal size={16} />
                    <span>記録 {monthRecordedDays}日</span>
                  </div>
                  {monthTotalMinutes > 0 && (
                    <div className="flex items-center gap-1 text-xs font-bold text-ink font-numbers">
                      <Clock size={14} className="text-primary" />
                      <span>合計 {formatDuration(monthTotalMinutes)}</span>
                    </div>
                  )}
                </footer>
              </section>
            </div>

            {/* 右カラム: 詳細パネル */}
            <div className="flex flex-col gap-5 min-w-0 w-full">
              {error && <div className="mb-4 rounded-xl border border-danger/30 bg-danger/10 p-4 text-xs font-semibold text-danger" role="alert">{error}</div>}

              <section className={ui.panel}>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <h2 className="m-0 text-lg sm:text-xl font-extrabold tracking-tight text-ink">
                      {day === today ? '今日の勉強' : `${day ? formatDate(day) : ''}の勉強`}
                    </h2>
                    {sessions.length > 0 && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-card-subtle text-xs font-bold text-muted font-numbers shrink-0">
                        <Clock size={12} className="text-primary" />
                        {dayMinutes > 0 ? `${formatDuration(dayMinutes)} · ` : ''}
                        {sessions.length}件
                      </span>
                    )}
                  </div>

                  {/* 上部配置の追加ボタン（モーダルを開く・タイマー開始） */}
                  {canLog && sessions.length > 0 && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      {day === today && !live.myTimer && (
                        <button
                          type="button"
                          disabled={live.busy}
                          onClick={() => void handleStartLiveStudy()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-reward-soft hover:bg-reward/20 text-reward-ink text-xs font-bold active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                          title="リアルタイムで勉強時間を計測する"
                        >
                          <Play size={13} className="fill-current" />
                          <span>タイマー</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={openNewComposer}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary !text-white text-xs font-bold hover:bg-primary-hover active:scale-95 transition-all shadow-subtle cursor-pointer shrink-0"
                      >
                        <Plus size={14} strokeWidth={2.5} className="!text-white" />
                        <span className="!text-white">{!draft.id && draft.content.trim() ? '下書きを再開' : '記録を追加'}</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* 記録がない日の空状態（モーダル起動CTA） */}
                {sessions.length === 0 && (
                  <div className="py-8 px-4 text-center flex flex-col items-center gap-3">
                    <p className="m-0 text-sm text-muted">
                      {day === today ? '今日の勉強記録はまだありません。' : 'この日の勉強記録はまだありません。'}
                    </p>
                    {canLog && (
                      <div className="flex flex-wrap items-center justify-center gap-2.5">
                        {day === today && !live.myTimer && (
                          <button
                            type="button"
                            disabled={live.busy}
                            onClick={() => void handleStartLiveStudy()}
                            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-reward-soft hover:bg-reward/20 text-reward-ink text-sm font-bold active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                          >
                            <Play size={15} className="fill-current" />
                            <span>タイマーで勉強する</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={openNewComposer}
                          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary !text-white text-sm font-bold hover:bg-primary-hover active:scale-95 transition-all shadow-subtle cursor-pointer"
                        >
                          <Plus size={16} strokeWidth={2.5} className="!text-white" />
                          <span className="!text-white">{!draft.id && draft.content.trim() ? '下書きの続きから記録する' : '勉強を記録する'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* セッション一覧（入れ子カードを廃したクリーンなノート行） */}
                {displayedSessions.length > 0 && (
                  <div className="divide-y divide-line/70 -mx-1">
                    {displayedSessions.map((session) => (
                      <article
                        className="group py-3.5 first:pt-1 last:pb-1 px-1 transition-colors"
                        key={session.id}
                      >
                        {/* 上段：記録時刻・学習時間・教科バッジ ＋ 右上に控えめなアイコン操作 */}
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            {formatRecordedTime(session.createdAt) && (
                              <span className="text-xs font-bold font-numbers text-ink tabular-nums">
                                {formatRecordedTime(session.createdAt)}
                              </span>
                            )}
                            {session.minutes && (
                              <span className="inline-flex items-center gap-1 text-xs font-bold font-numbers text-primary-ink">
                                <Clock size={12} />
                                {formatDuration(session.minutes)}
                              </span>
                            )}
                            <SubjectBadge
                              content={session.content}
                              subject={session.subject}
                              customSubjects={customSubjects}
                              schoolLevel={schoolLevel}
                            />
                            {session.shareToBoard === false && (
                              <span
                                className="inline-flex items-center gap-1 rounded-full border border-line bg-card-subtle px-2 py-0.5 text-[11px] font-semibold text-muted"
                                title="タイムラインには共有されない非公開記録"
                              >
                                <Lock size={10} />
                                非公開
                              </span>
                            )}
                            {pendingSessionIds.has(session.id) && (
                              <span className="inline-flex items-center rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                                未同期（端末保存）
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            {canAddPhoto && (
                              <label
                                className={`relative grid place-items-center rounded-lg text-muted hover:text-ink hover:bg-card-subtle active:scale-95 transition-all cursor-pointer ${uploading === session.id ? 'h-9 sm:h-8 px-2 text-primary' : 'size-9 sm:size-8'
                                  } ${(!dataReady && !quotaExceeded) || quotaExceeded || pendingSessionIds.has(session.id) || Boolean(uploading) || saving ? 'opacity-40 pointer-events-none' : ''}`}
                                title={
                                  quotaExceeded || pendingSessionIds.has(session.id)
                                    ? 'データベース復旧および同期完了後に写真を添付できます'
                                    : uploading === session.id
                                      ? `送信中 ${uploadPercent}%`
                                      : session.evidencePath
                                        ? '写真を変更'
                                        : '写真を追加'
                                }
                                aria-label={session.evidencePath ? '写真を変更' : '写真を追加'}
                              >
                                {uploading === session.id ? (
                                  <span className="text-[11px] font-bold font-numbers tabular-nums">
                                    {uploadPercent}%
                                  </span>
                                ) : (
                                  <Camera size={15} />
                                )}
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
                                  className="sr-only"
                                  disabled={(!dataReady && !quotaExceeded) || quotaExceeded || pendingSessionIds.has(session.id) || Boolean(uploading) || saving}
                                  onChange={(event) => {
                                    const file = event.target.files?.[0];
                                    event.target.value = '';
                                    if (!file) return;
                                    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
                                      setError('JPG・PNG・WebP画像を選択してください。');
                                      return;
                                    }
                                    if (file.size > 15 * 1024 * 1024) {
                                      setError('画像サイズは15MB以下にしてください。');
                                      return;
                                    }
                                    setError('');
                                    setCropTask({ mode: 'evidence', file, session });
                                  }}
                                />
                              </label>
                            )}
                            <button
                              type="button"
                              disabled={(!dataReady && !quotaExceeded) || saving || Boolean(uploading)}
                              onClick={() => startEdit(session)}
                              className="grid size-9 sm:size-8 place-items-center rounded-lg text-muted hover:text-ink hover:bg-card-subtle active:scale-95 transition-all cursor-pointer disabled:opacity-40"
                              title="編集"
                              aria-label="編集"
                            >
                              <PencilLine size={15} />
                            </button>
                            <button
                              type="button"
                              disabled={(!dataReady && !quotaExceeded) || saving || Boolean(uploading)}
                              onClick={() => void deleteSession(session)}
                              className="grid size-9 sm:size-8 place-items-center rounded-lg text-muted hover:text-danger hover:bg-error-soft active:scale-95 transition-all cursor-pointer disabled:opacity-40"
                              title="削除"
                              aria-label="削除"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>

                        {/* 中段：主役の勉強内容テキスト */}
                        <p className="m-0 text-sm sm:text-[15px] leading-relaxed text-ink whitespace-pre-wrap [overflow-wrap:anywhere] select-text">
                          {session.content}
                        </p>

                        {/* 下段：写真プレビュー */}
                        {session.evidencePath && (
                          <div className="mt-2.5">
                            <EvidencePreview
                              key={session.evidencePath}
                              pathname={session.evidencePath}
                              token={token}
                              label={session.content}
                              onOpenPreview={(src, label) => setPreviewImage({ src, label })}
                            />
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        </div>
      )}

      {/* タイムラインタブ（旧掲示板＋旧タイムライン統合・SNS風ストリーム） */}
      {currentTab === 'timeline' && (
        <BoardView
          key={`${token}:${sessionGroup?.id || ''}`}
          token={token}
          today={today}
          currentStudent={currentStudent}
          liveMembers={live.liveMembers}
          refreshKey={boardRefreshKey}
          focusPostId={focusBoardPostId}
          onFocusHandled={() => setFocusBoardPostId(null)}
          onUnreadChange={setHasUnreadBoard}
          onSelectDate={handleTimelineSelectDate}
          onOpenComposer={() => {
            if (today) {
              setSelectedMonth(today.slice(0, 7));
              setSelectedDate(today);
            }
            if (draft.id) {
              setDrafts((current) => {
                const next = { ...current };
                delete next[today || day];
                return next;
              });
            }
            setError('');
            setShowPastComposer(true);
          }}
          onOpenPreview={(src, label) => setPreviewImage({ src, label })}
        />
      )}

      {/* 3. 自習室（3Dメインビュー ＋ クラスレースシート）（生徒のみ） */}
      {isStudyRoomTab && (
        <div className="relative flex-1 min-h-0 w-full">
          <RankingView
            key={`${token}:${sessionGroup?.id || ''}`}
            token={token}
            role={role}
            currentStudentId={selectedStudentId}
            refreshKey={profileRefreshKey}
            liveSignature={live.rankingLiveSignature}
            liveLoaded={live.loaded}
            myAvatarConfig={currentStudent?.avatarConfig}
            onAvatarUpdated={(nextConfig, message) => {
              if (currentStudent) {
                setStudents((prev) =>
                  prev.map((s) => (s.id === currentStudent.id ? { ...s, avatarConfig: nextConfig } : s))
                );
              }
              setProfileRefreshKey((k) => k + 1);
              notify(message || 'キャラクターを更新しました');
            }}
            onOpenGroupManage={() => setGroupModalOpen(true)}
            myTimer={live.myTimer}
            myElapsedSec={live.myElapsedSec}
            serverOffsetMs={live.serverOffsetMs}
            liveBusy={live.busy}
            theme={theme}
            onToggleTheme={toggleTheme}
            onStartLive={(studyNote, studySpot) => void handleStartLiveStudy(studyNote, studySpot)}
            onPauseLive={() => {
              playAppSound('unclasp');
              void live.pause();
            }}
            onResumeLive={() => {
              playAppSound('clasp');
              void live.resume();
            }}
            onFinishLive={() => void handleFinishLiveStudy()}
            onCancelLive={handleCancelLiveStudy}
            onUpdateLiveNote={(studyNote) => void live.updateNote(studyNote)}
            onUpdateLiveSpot={(studySpot) => void live.updateSpot(studySpot)}
          />
        </div>
      )}

      {/* 4. 統計タブ（生徒・先生共通） */}
      {currentTab === 'stats' && (
        <StatsView
          key={token}
          entries={entries}
          today={today}
          customSubjects={customSubjects}
          schoolLevel={schoolLevel}
          onChangeSchoolLevel={handleChangeSchoolLevel}
          onRequestAllData={loadAllData}
          hasLoadedAll={hasLoadedAll}
          loadingAll={loadingAll}
        />
      )}

      {/* 5. チャットタブ（クラスチャット ＋ タイムライン通知） */}
      {currentTab === 'chat' && (
        <ChatView
          key={`${token}:${sessionGroup?.id || ''}`}
          token={token}
          role={role}
          selectedStudentId={selectedStudentId}
          onUnreadChange={setHasUnreadChat}
          onOpenPost={(postId) => {
            setFocusBoardPostId(postId);
            selectNonChatTab('timeline');
          }}
        />
      )}

      {/* 勉強記録の追加・編集モーダル（初回オープンまで動的ロード・マウントを遅延） */}
      {canLog && (composerMounted || showPastComposer) && (
        <StudyComposerModal
          open={showPastComposer}
          onOpenChange={(nextOpen) => {
            setShowPastComposer(nextOpen);
            if (!nextOpen) {
              setPendingLiveMeta(null);
            }
          }}
          dateLabel={day === today ? `今日（${day ? formatDate(day) : ''}）` : day ? formatDate(day) : ''}
          dayTotalMinutes={dayMinutes}
          draft={draft}
          onChangeDraft={updateDraft}
          onSave={saveSession}
          onCancelEdit={() => {
            setDrafts((current) => {
              const next = { ...current };
              delete next[day];
              return next;
            });
          }}
          onNotify={notify}
          onError={setError}
          error={error}
          saving={saving}
          disabled={(!dataReady && !quotaExceeded) || Boolean(uploading)}
          pointPreview={pointPreview}
          schoolLevel={schoolLevel}
          onChangeSchoolLevel={handleChangeSchoolLevel}
          customSubjects={customSubjects}
          pinnedSubjects={pinnedSubjects}
          recentSubjects={recentSubjects}
          onTogglePinSubject={handleTogglePinSubject}
          onAddCustomSubject={handleAddCustomSubject}
          onDeleteCustomSubject={handleDeleteCustomSubject}
        />
      )}

      {/* 生徒用: リアルタイム勉強タイマーミニバー（自習室タブでは下部ドックに統合済み） */}
      {role === '生徒' && live.myTimer && !isStudyRoomTab && (
        <LiveStudyBar
          timer={live.myTimer}
          elapsedSec={live.myElapsedSec}
          serverOffsetMs={live.serverOffsetMs}
          busy={live.busy}
          showRaceShortcut={currentTab !== 'ranking'}
          onPause={() => {
            playAppSound('unclasp');
            void live.pause();
          }}
          onResume={() => {
            playAppSound('clasp');
            void live.resume();
          }}
          onFinish={() => void handleFinishLiveStudy()}
          onCancel={handleCancelLiveStudy}
          onOpenRace={() => {
            setActiveTab('ranking');
          }}
        />
      )}

      {/* アプリ統一デザインの確認ダイアログ */}
      {confirmDialog && (
        <ConfirmDialog
          options={confirmDialog}
          busy={saving || live.busy}
          onClose={() => setConfirmDialog(null)}
        />
      )}

      {/* プロフィール・設定モーダル（アカウントドロップダウンから起動） */}
      {profileModalMode && currentStudent && (
        <ProfileModal
          key={profileModalMode}
          initialMode={profileModalMode}
          student={currentStudent}
          token={token}
          theme={theme}
          soundMuted={soundMuted}
          monthRecordedDays={monthRecordedDays}
          monthTotalMinutes={monthTotalMinutes}
          isLiveActive={Boolean(live.myTimer)}
          email={sessionUser?.email}
          provider={sessionUser?.provider}
          loginId={sessionUser?.loginId}
          hasLoginPassword={sessionUser?.hasLoginPassword}
          linkedLegacy={sessionUser?.linkedLegacy}
          groupName={sessionGroup?.name}
          groupMemberCount={sessionGroup?.memberCount}
          groupMaxMembers={sessionGroup?.maxMembers}
          onOpenGroupManage={() => setGroupModalOpen(true)}
          onLegacyMigrated={async (info) => {
            resetAccountData();
            await refreshSession();
            setProfileRefreshKey((k) => k + 1);
            setBoardRefreshKey((k) => k + 1);
            const daysText =
              typeof info?.restoredDaysCount === 'number' && info.restoredDaysCount > 0
                ? `（記録 ${info.restoredDaysCount}日分）`
                : '';
            notify(`「${info?.displayName || 'アカウント'}」${daysText}を完全に復元しました`);
          }}
          onToggleTheme={toggleTheme}
          onToggleSound={toggleSound}
          onSwitchAccount={() => {
            setProfileModalMode(null);
            handleLogout();
          }}
          onClose={() => setProfileModalMode(null)}
          onUpdated={(updated, message) => {
            setStudents((prev) =>
              prev.map((s) => (s.id === currentStudent.id ? { ...s, ...updated } : s))
            );
            setProfileRefreshKey((k) => k + 1);
            setBoardRefreshKey((k) => k + 1);
            notify(message || 'プロフィールを更新しました');
          }}
        />
      )}

      {/* 画像トリミング・リサイズモーダル */}
      {cropTask && (
        <ImageCropModal
          file={cropTask.file}
          mode={cropTask.mode}
          onCancel={() => setCropTask(null)}
          onConfirm={(processedFile) => {
            const task = cropTask;
            setCropTask(null);
            void uploadEvidence(task.session, processedFile);
          }}
        />
      )}

      {/* 写真プレビューモーダル */}
      {previewImage && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm overscroll-contain touch-none"
          onClick={() => setPreviewImage(null)}
        >
          <div
            className="relative max-w-2xl max-h-[85vh] rounded-2xl bg-card-elevated border border-line p-2 shadow-2xl overflow-hidden overscroll-contain touch-auto flex flex-col items-center"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPreviewImage(null)}
              className="absolute top-4 right-4 grid size-9 place-items-center rounded-full bg-black/60 text-white hover:bg-black/80 active:scale-[0.96] transition-all cursor-pointer"
              aria-label="閉じる"
            >
              <X size={18} />
            </button>
            <img
              src={previewImage.src}
              alt={previewImage.label}
              decoding="async"
              className="max-h-[75vh] w-auto object-contain rounded-xl"
            />
            <p className="text-xs text-muted mt-2 font-medium">{previewImage.label}</p>
          </div>
        </div>
      )}

      {sessionUser && sessionUser.onboardingCompleted === false && (
        <OnboardingModal
          open
          initialDisplayName={sessionUser.displayName}
          initialColor={sessionUser.color}
          initialSchoolLevel={sessionUser.schoolLevel as SchoolLevel}
          onCompleted={async (result) => {
            if (result?.migrated) {
              resetAccountData();
            }
            await refreshSession();
            setProfileRefreshKey((k) => k + 1);
            setBoardRefreshKey((k) => k + 1);
            if (result?.migrated) {
              const daysText =
                typeof result.restoredDaysCount === 'number' && result.restoredDaysCount > 0
                  ? `（記録 ${result.restoredDaysCount}日分）`
                  : '';
              notify(`「${result.displayName || 'アカウント'}」${daysText}を完全に復元しました`);
            } else {
              notify('設定を保存しました');
            }
          }}
        />
      )}

      <GroupManageModal
        open={groupModalOpen}
        onOpenChange={setGroupModalOpen}
        onGroupChanged={async () => {
          await refreshSession();
          setProfileRefreshKey((k) => k + 1);
          setBoardRefreshKey((k) => k + 1);
        }}
      />

      {role !== '先生' && deskReward && (
        <DeskRewardModal
          reward={deskReward}
          token={token}
          onClose={() => setDeskReward(null)}
          onGoToStudyRoom={() => {
            setProfileRefreshKey((k) => k + 1);
            selectNonChatTab('ranking');
          }}
        />
      )}
    </div>
  );
}
