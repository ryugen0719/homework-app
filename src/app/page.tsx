'use client';
/* eslint-disable @next/next/no-img-element */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { upload } from '@vercel/blob/client';
import { toast } from 'sonner';
import {
  BadgeCheck,
  BarChart3,
  Calendar,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  ImagePlus,
  KeyRound,
  LoaderCircle,
  LogOut,
  MessageCircle,
  Moon,
  PencilLine,
  Play,
  Plus,
  RotateCcw,
  Sun,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { ui } from './ui';
import TimelineView from './TimelineView';
import StatsView from './StatsView';
import RankingView from './RankingView';
import LoginView from './LoginView';
import RubberSegment from '../components/RubberSegment/RubberSegment';
import StudentAvatar, {
  STUDENT_COLOR_OPTIONS,
} from '../components/StudentAvatar';
import ProfileModal from '../components/ProfileModal';
import ImageCropModal from '../components/ImageCropModal';
import StudyComposerModal from '../components/StudyComposerModal';
import ConfirmDialog, { ConfirmDialogOptions } from '../components/ConfirmDialog';
import LivePresencePill from '../components/LivePresencePill';
import LiveStudyBar from '../components/LiveStudyBar';
import SubjectBadge from '../components/SubjectBadge';
import AppTitle from '../components/AppTitle';
import GoogleGateView from '../components/GoogleGateView';
import { signOutGoogleGate } from '../lib/firebase-client';
import { useLiveTimer } from '../hooks/useLiveTimer';
import TeacherReviewModal from '../components/TeacherReviewModal';
import TeacherPasswordModal from '../components/TeacherPasswordModal';
import QuotaBanner from '../components/QuotaBanner';
import ChatView from '../components/ChatView';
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
  PendingReviewPayload,
  PendingSessionDeletePayload,
  PendingSessionSavePayload,
  saveEntriesCache,
  savePendingOps,
  saveStudentsCache,
} from '../lib/offline-queue';
import { formatDuration, formatDurationCompact } from '../lib/format-duration';
import { calculateSavePointsBreakdown, PHOTO_DAILY_BONUS } from '../lib/points';
import {
  normalizeSubjectName,
  resolveSessionSubject,
  type CustomSubject,
  type SchoolLevel,
} from '../lib/subject-classifier';
import confetti from 'canvas-confetti';
import {
  getSoundMuted,
  playAppSound,
  preloadAppSounds,
  setAppSoundMuted,
  setAppSoundRole,
} from '../components/sounds';

type StudySession = { id: string; content: string; subject?: string; minutes?: number; evidencePath?: string; source?: 'manual' | 'live'; createdAt?: string; updatedAt?: string };
type Review = { comment?: string; reviewedAt?: string };
type DayEntry = { date: string; sessions: StudySession[]; review?: Review };
type Draft = { id: string; content: string; minutes: string; subject: string };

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
  passwordPlain?: string;
  createdAt?: string;
};

const DEFAULT_STUDENT_COLORS = STUDENT_COLOR_OPTIONS;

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
const getAuthSnapshot = () => {
  if (typeof window === 'undefined') return '';
  return localStorage.getItem('homework_auth') || '';
};
const subscribeAuth = (callback: () => void) => {
  window.addEventListener('storage', callback);
  return () => window.removeEventListener('storage', callback);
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
const todayJst = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date());
const dateAtJst = (date: string) => new Date(`${date}T12:00:00+09:00`);
function offsetDate(date: string, offset: number) {
  const value = dateAtJst(date);
  value.setDate(value.getDate() + offset);
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(value);
}
function formatDate(date: string) {
  const weekday = new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', weekday: 'short' }).format(dateAtJst(date));
  return `${Number(date.slice(5, 7))}月${Number(date.slice(8, 10))}日（${weekday}）`;
}
function formatRecordedTime(isoString?: string) {
  if (!isoString) return '';
  try {
    return new Intl.DateTimeFormat('ja-JP', {
      timeZone: 'Asia/Tokyo',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(isoString));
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
 * 先生の確認済みチェックバッジ（lucide-react の BadgeCheck を使用）
 */
function TeacherCheckIcon({ size = 22, className = '' }: { size?: number; className?: string }) {
  return (
    <span
      style={{ width: size, height: size }}
      className={`inline-grid place-items-center text-reward transition-transform ${className}`}
      aria-label="先生の確認チェック"
    >
      <BadgeCheck size={size} strokeWidth={2.2} className="fill-reward/15 text-reward stroke-reward" />
    </span>
  );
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
    fetch(`/api/evidence?pathname=${encodeURIComponent(pathname)}`, { headers: { 'x-app-token': token }, cache: 'no-store' })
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
      <img src={src} alt={`${label}の写真`} />
      <span><ImagePlus size={16} />写真を見る</span>
    </button>
  );
}

export default function Home() {
  const storedAuth = useSyncExternalStore(subscribeAuth, getAuthSnapshot, () => '');
  const [authOverride, setAuthOverride] = useState<{ token: string; role: '生徒' | '先生' } | null>(null);

  const { token, role } = useMemo(() => {
    if (authOverride) return authOverride;
    if (storedAuth) {
      try {
        const parsed = JSON.parse(storedAuth);
        if (parsed.token) {
          return {
            token: parsed.token as string,
            role: (parsed.role as '生徒' | '先生') || '生徒',
          };
        }
      } catch { }
    }
    return { token: '', role: '生徒' as const };
  }, [authOverride, storedAuth]);

  // クライアントマウント判定
  const authChecked = useSyncExternalStore(emptySubscribe, () => true, () => false);

  // Google認証ゲート状態（未ログイン時のみ確認）
  const [gateState, setGateState] = useState<'checking' | 'locked' | 'open'>('checking');
  const [gateEmail, setGateEmail] = useState<string | null>(null);

  useEffect(() => {
    if (!authChecked || token) return;
    let active = true;
    fetch('/api/auth/gate', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : { enabled: false, authenticated: true }))
      .then((data: { enabled?: boolean; authenticated?: boolean; email?: string | null }) => {
        if (!active) return;
        if (data.enabled && !data.authenticated) {
          setGateState('locked');
          setGateEmail(null);
        } else {
          setGateState('open');
          setGateEmail(data.email || null);
        }
      })
      .catch(() => {
        if (active) setGateState('open');
      });
    return () => {
      active = false;
    };
  }, [authChecked, token]);

  const handleResetGoogleGate = async () => {
    await fetch('/api/auth/gate', { method: 'DELETE' }).catch(() => undefined);
    await signOutGoogleGate();
    setGateEmail(null);
    setGateState('locked');
  };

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
    preloadAppSounds();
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

  // 生徒一覧と選択中の生徒
  const [students, setStudents] = useState<StudentInfo[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<string>('default-student');
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [teacherPasswordModalOpen, setTeacherPasswordModalOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profileRefreshKey, setProfileRefreshKey] = useState(0);
  const [newStudentName, setNewStudentName] = useState('');
  const [newStudentDisplayName, setNewStudentDisplayName] = useState('');
  const [newStudentColor, setNewStudentColor] = useState<string>(DEFAULT_STUDENT_COLORS[0]);
  const [newStudentIcon] = useState('book');
  const [newStudentSchoolLevel, setNewStudentSchoolLevel] = useState<SchoolLevel>('high_school');
  const [newStudentPassword, setNewStudentPassword] = useState('1234');
  const [studentModalError, setStudentModalError] = useState('');
  const [creatingStudent, setCreatingStudent] = useState(false);

  // 既存生徒の編集ステート
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editColor, setEditColor] = useState<string>(DEFAULT_STUDENT_COLORS[0]);
  const [editIcon, setEditIcon] = useState('book');
  const [editAvatarUrl, setEditAvatarUrl] = useState('');
  const [uploadingTeacherAvatar, setUploadingTeacherAvatar] = useState(false);
  const [editPassword, setEditPassword] = useState('');
  const [editSchoolLevel, setEditSchoolLevel] = useState<SchoolLevel>('high_school');
  const [updatingStudent, setUpdatingStudent] = useState(false);
  const [showPlainPasswordMap, setShowPlainPasswordMap] = useState<Record<string, boolean>>({});

  // 表示中の月（YYYY-MM）
  const [selectedMonth, setSelectedMonth] = useState('');
  const currentMonth = selectedMonth || (today ? today.slice(0, 7) : '');

  // 選択中の日付（YYYY-MM-DD）
  const [selectedDate, setSelectedDate] = useState('');
  const teacherManuallyNavigated = useRef(false);
  const isDesktop = useSyncExternalStore(subscribeDesktop, getDesktopSnapshot, () => true);
  const [calendarViewOverride, setCalendarView] = useState<'week' | 'month' | null>(null);
  const calendarView = calendarViewOverride ?? (isDesktop ? 'month' : 'week');
  const [activeTab, setActiveTab] = useState<'calendar' | 'timeline' | 'ranking' | 'stats' | 'chat'>('calendar');
  const currentTab = role === '先生' && activeTab === 'ranking' ? 'calendar' : activeTab;
  const lastNonChatTabRef = useRef<'calendar' | 'timeline' | 'ranking' | 'stats'>('calendar');
  const selectNonChatTab = useCallback(
    (next: 'calendar' | 'timeline' | 'ranking' | 'stats') => {
      lastNonChatTabRef.current = next;
      setActiveTab(next);
    },
    []
  );
  const toggleChatTab = useCallback(() => {
    if (currentTab === 'chat') {
      const fallback =
        role === '先生' && lastNonChatTabRef.current === 'ranking'
          ? 'calendar'
          : lastNonChatTabRef.current;
      setActiveTab(fallback);
    } else {
      lastNonChatTabRef.current = currentTab;
      setActiveTab('chat');
    }
  }, [currentTab, role]);
  const [hasUnreadChat, setHasUnreadChat] = useState(false);
  const lastUnreadCheckAtRef = useRef(0);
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

  const { entries, pendingSessionIds, pendingReviewDates } = useMemo(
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
  const [reviewDrafts, setReviewDrafts] = useState<Record<string, { comment: string }>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [teacherSearchError, setTeacherSearchError] = useState('');
  const [uploading, setUploading] = useState('');
  const [uploadPercent, setUploadPercent] = useState(0);
  const [showPastComposer, setShowPastComposer] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogOptions | null>(null);
  const [pendingLiveMeta, setPendingLiveMeta] = useState<{ startedAt: string; endedAt: string } | null>(null);
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const live = useLiveTimer(token, role === '生徒' && Boolean(token));
  const [cropTask, setCropTask] = useState<
    | { mode: 'evidence'; file: File; session: StudySession }
    | { mode: 'avatar'; file: File }
    | null
  >(null);

  useEffect(() => {
    if (!previewImage && !studentModalOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (previewImage) {
        setPreviewImage(null);
        return;
      }
      if (studentModalOpen && !confirmDialog && !cropTask) {
        setStudentModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewImage, studentModalOpen, confirmDialog, cropTask]);

  // 生徒一覧の取得
  const fetchStudents = async () => {
    if (!token) return;
    try {
      const res = await fetch('/api/students', {
        headers: { 'x-app-token': token },
        cache: 'no-store',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        inspectQuotaResponse(res, data);
        return;
      }
      if (data) {
        clearQuotaExceeded();
        if (data.students && Array.isArray(data.students)) {
          setStudents(data.students);
          saveStudentsCache(token, data.students);
          if (data.students.length > 0 && (!selectedStudentId || !data.students.some((s: StudentInfo) => s.id === selectedStudentId))) {
            setSelectedStudentId(data.students[0].id);
          }
        } else if (data.student) {
          setStudents([data.student]);
          saveStudentsCache(token, [data.student]);
          setSelectedStudentId(data.student.id);
        }
      }
    } catch {
      // ignore
    }
  };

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
        headers: { 'x-app-token': token },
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
        headers: { 'x-app-token': token },
        cache: 'no-store',
      })
        .then(async (res) => {
          const data = await res.json().catch(() => null);
          if (!res.ok) {
            inspectQuotaResponse(res, data);
            return null;
          }
          return data as { rooms?: Array<{ unread?: boolean }> } | null;
        })
        .then((data) => {
          if (data?.rooms) {
            setHasUnreadChat(data.rooms.some((r) => Boolean(r.unread)));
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

  // 生徒切り替え時にキャッシュクリア
  const handleSelectStudent = (newId: string) => {
    if (newId === selectedStudentId) return;
    setSelectedStudentId(newId);
    setBaseEntries({});
    setPendingOps([]);
    setLoadedMonths({});
    setDrafts({});
    setReviewDrafts({});
    setHasLoadedAll(false);
  };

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
  const savedReview = entry.review || {};
  const reviewDraft = reviewDrafts[day] || { comment: savedReview.comment || '' };
  const reviewHasChanges = reviewDraft.comment.trim() !== (savedReview.comment || '').trim();
  const reviewCanSave = reviewHasChanges || !savedReview.reviewedAt;

  const dayMinutes = sessions.reduce((sum, session) => sum + (session.minutes || 0), 0);
  const canLog = Boolean(today && day <= today);
  const canAddPhoto = Boolean(today && [today, offsetDate(today, -1)].includes(day));

  // 月全体の学習集計
  const monthEntries = useMemo(() => {
    return Object.values(entries).filter((item) => item.date.startsWith(currentMonth));
  }, [entries, currentMonth]);
  const monthRecordedDays = monthEntries.filter((item) => item.sessions.length > 0).length;
  const monthReviewedCount = monthEntries.filter((item) => item.review?.reviewedAt).length;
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
  }) || Object.entries(reviewDrafts).some(([date, item]) => {
    const saved = entries[date]?.review || {};
    return item.comment !== (saved.comment || '');
  });

  // 先生用: 未確認の提出日一覧（古い順で順次確認しやすい）
  const unreviewedDates = useMemo(() => {
    if (role !== '先生' || !dataReady) return [];
    return Object.values(entries)
      .filter((d) => (d?.sessions?.length || 0) > 0 && !d?.review?.reviewedAt)
      .map((d) => ({
        date: d.date,
        count: d.sessions.length,
        minutes: d.sessions.reduce((sum, s) => sum + (s.minutes || 0), 0),
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [entries, role, dataReady]);

  const nextUnreviewedDate = useMemo(() => {
    return unreviewedDates.find((item) => item.date !== day)?.date || null;
  }, [unreviewedDates, day]);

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
      headers: { 'x-app-token': token },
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
    if (role !== '先生' || !token || !today || quotaExceeded) return;
    const controller = new AbortController();
    const query = new URLSearchParams({
      oldestUnreviewed: 'true',
      ...(selectedStudentId ? { studentId: selectedStudentId } : {}),
    });

    fetch(`/api/entries?${query.toString()}`, {
      headers: { 'x-app-token': token },
      signal: controller.signal,
      cache: 'no-store',
    })
      .then(async (response) => {
        const data = (await response.json().catch(() => null)) as
          | { date?: string | null; error?: string; code?: string; quotaExceeded?: boolean }
          | null;
        if (!response.ok) {
          if (inspectQuotaResponse(response, data)) {
            setTeacherSearchError('');
            return null;
          }
          throw new Error();
        }
        return data;
      })
      .then((data) => {
        if (!data) return;
        const { date } = data;
        if (typeof date === 'string' && !teacherManuallyNavigated.current) {
          setSelectedMonth(date.slice(0, 7));
          setSelectedDate(date);
          setShowPastComposer(false);
        }
        setTeacherSearchError('');
      })
      .catch(() => {
        if (!controller.signal.aborted && !isQuotaExceededNow()) {
          setTeacherSearchError('未確認の学習記録を確認できませんでした。通信状況を確認してください。');
        }
      });
    return () => controller.abort();
  }, [role, token, today, selectedStudentId, quotaExceeded]);

  useEffect(() => {
    if (!hasUnsavedChanges && !saving && !uploading) return;
    const warnBeforeLeave = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warnBeforeLeave);
    return () => window.removeEventListener('beforeunload', warnBeforeLeave);
  }, [hasUnsavedChanges, saving, uploading]);

  function changeCalendarRange(offset: number) {
    if (!currentMonth) return;
    teacherManuallyNavigated.current = true;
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
    teacherManuallyNavigated.current = true;
    setSelectedMonth(today.slice(0, 7));
    setSelectedDate(today);
    setShowPastComposer(false);
    setError('');
  }

  function updateDay(date: string, patch: Partial<DayEntry>) {
    setBaseEntries((current) => {
      const next = { ...current, [date]: { ...blankEntry(date), ...current[date], ...patch } };
      if (storageScopeRef.current) saveEntriesCache(storageScopeRef.current, next);
      return next;
    });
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

  const removePendingReviewOp = useCallback((targetDate: string) => {
    const scope = storageScopeRef.current;
    const nextOps = pendingOpsRef.current.filter(
      (op) => !(op.payload.action === 'review' && op.payload.date === targetDate)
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
        headers: { 'x-app-token': token },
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
    teacherManuallyNavigated.current = true;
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
          headers: { 'Content-Type': 'application/json', 'x-app-token': token },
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
    }> => {
      try {
        const res = await fetch('/api/entries', {
          method: 'PUT',
          headers: { 'content-type': 'application/json', 'x-app-token': token },
          body: JSON.stringify({
            ...payload,
            ...(role === '先生' && selectedStudentId ? { studentId: selectedStudentId } : {}),
          }),
        });
        const data = (await res.json().catch(() => null)) as {
          error?: string;
          code?: string;
          quotaExceeded?: boolean;
        } | null;
        if (!res.ok) {
          const isQuota = inspectQuotaResponse(res, data);
          return {
            ok: false,
            fallbackEligible: isQuota || res.status >= 500,
            errorMessage: typeof data?.error === 'string' ? data.error : undefined,
          };
        }
        return { ok: true, fallbackEligible: false };
      } catch {
        return { ok: false, fallbackEligible: true };
      }
    },
    [token, role, selectedStudentId]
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
                headers: { 'x-app-token': token },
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
              headers: { 'content-type': 'application/json', 'x-app-token': token },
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
              headers: { 'x-app-token': token },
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

  async function handleStartLiveStudy() {
    if (live.busy) return;
    const ok = await live.start();
    if (ok) {
      playAppSound('uplink');
      notify('勉強タイマーを開始しました');
    } else {
      setError('タイマーを開始できませんでした。通信状況を確認してください。');
    }
  }

  function handleCancelLiveStudy() {
    if (live.busy) return;
    setConfirmDialog({
      title: '計測をキャンセルしますか？',
      description: 'これまでの計測時間は記録されずにリセットされます。',
      confirmLabel: '計測をやめる',
      cancelLabel: '続ける',
      tone: 'danger',
      icon: 'timer',
      onConfirm: async () => {
        const ok = await live.cancel();
        if (ok) {
          setPendingLiveMeta(null);
          playAppSound('erase');
          notify('計測をキャンセルしました');
        }
      },
    });
  }

  async function handleFinishLiveStudy() {
    if (live.busy) return;
    const result = await live.prepareFinish();
    if (!result) {
      setError('タイマーを終了できませんでした。もう一度お試しください。');
      return;
    }

    if (result.flooredMinutes < 1) {
      setConfirmDialog({
        title: '1分未満のため記録されません',
        description: 'このままタイマーを終了しますか？\n「続ける」を選ぶと一時停止のまま再開できます。',
        confirmLabel: '記録せず終了',
        cancelLabel: '続ける',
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
    setDrafts((current) => ({
      ...current,
      [targetDay]: {
        id: '',
        content: current[targetDay]?.id ? '' : current[targetDay]?.content || '',
        minutes: String(result.flooredMinutes),
        subject: current[targetDay]?.id ? '' : current[targetDay]?.subject || '',
      },
    }));
    setPendingLiveMeta({ startedAt: result.startedAt, endedAt: result.endedAt });
    setError('');
    setShowPastComposer(true);
  }

  async function saveSession(): Promise<boolean> {
    const content = draft.content.trim();
    const subjectTrimmed = draft.subject ? normalizeSubjectName(draft.subject) : '';
    const minutes = draft.minutes.trim() ? Number(draft.minutes) : undefined;
    if ((!dataReady && !quotaExceeded) || !canLog || !content) { setError('勉強した内容を入力してください。'); return false; }
    if (minutes !== undefined && (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440)) { setError('学習時間は1〜1440分で入力してください。'); return false; }
    const id = draft.id || crypto.randomUUID();
    const existing = sessions.find((session) => session.id === id);
    const now = new Date().toISOString();
    const isLiveFinish = Boolean(pendingLiveMeta && !existing);
    const next: StudySession = {
      id,
      content,
      ...(subjectTrimmed ? { subject: subjectTrimmed } : {}),
      ...(minutes ? { minutes } : {}),
      ...(existing?.evidencePath ? { evidencePath: existing.evidencePath } : {}),
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    const payload: PendingSessionSavePayload = {
      action: 'session-save',
      date: day,
      id,
      content,
      subject: subjectTrimmed,
      ...(minutes !== undefined ? { minutes } : {}),
      ...(isLiveFinish && pendingLiveMeta
        ? {
          source: 'live',
          startedAt: pendingLiveMeta.startedAt,
          endedAt: pendingLiveMeta.endedAt,
          clearLiveTimer: true,
        }
        : {}),
      ...(role === '先生' && selectedStudentId ? { studentId: selectedStudentId } : {}),
    };

    const finishOfflineSave = () => {
      enqueueLocalOp(payload, { createdOffline: !existing });
      setDrafts((current) => { const nextDrafts = { ...current }; delete nextDrafts[day]; return nextDrafts; });
      if (isLiveFinish) {
        setPendingLiveMeta(null);
        live.clearLocalTimer();
      }
      setSaving(false);
      toast.info('端末に一時保存しました（データベース復旧後に自動同期されます）');
      return true;
    };

    setSaving(true); setError('');
    if (isQuotaExceededNow()) {
      return finishOfflineSave();
    }

    const result = await sendPut(payload);
    if (!result.ok) {
      if (result.fallbackEligible) {
        return finishOfflineSave();
      }
      setError(result.errorMessage || '記録を保存できませんでした。入力は残っています。もう一度お試しください。');
      setSaving(false);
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
    setSaving(false);
    if (existing) {
      notify('記録を更新しました');
    }
    return true;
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
        if (draft.id === session.id) setDrafts((current) => { const next = { ...current }; delete next[day]; return next; });
        setSaving(false);
        playAppSound('erase');
        notify('記録を削除しました');
      },
    });
  }

  async function saveReview(jumpToNext = false): Promise<boolean> {
    const comment = reviewDraft.comment.trim();
    if ((!dataReady && !quotaExceeded) || !day || sessions.length === 0) return false;

    const payload: PendingReviewPayload = {
      action: 'review',
      date: day,
      comment,
      ...(role === '先生' && selectedStudentId ? { studentId: selectedStudentId } : {}),
    };

    const finishOfflineReview = () => {
      enqueueLocalOp(payload);
      setSaving(false);
      playAppSound('heart');
      if (jumpToNext && nextUnreviewedDate) {
        teacherManuallyNavigated.current = true;
        setSelectedMonth(nextUnreviewedDate.slice(0, 7));
        setSelectedDate(nextUnreviewedDate);
      }
      toast.info('確認を端末に一時保存しました（復旧後に自動同期されます）');
      return true;
    };

    setSaving(true); setError('');
    if (isQuotaExceededNow()) {
      return finishOfflineReview();
    }

    const result = await sendPut(payload);
    if (!result.ok) {
      if (result.fallbackEligible) {
        return finishOfflineReview();
      }
      setError(result.errorMessage || 'コメントを保存できませんでした。入力は残っています。もう一度お試しください。');
      setSaving(false);
      return false;
    }

    clearQuotaExceeded();
    updateDay(day, { review: { comment, reviewedAt: new Date().toISOString() } });
    removePendingReviewOp(day);
    setSaving(false);
    playAppSound('heart');
    if (jumpToNext && nextUnreviewedDate) {
      teacherManuallyNavigated.current = true;
      setSelectedMonth(nextUnreviewedDate.slice(0, 7));
      setSelectedDate(nextUnreviewedDate);
      notify('確認を保存し、次の未確認へ移動しました');
    } else {
      notify('確認完了として保存しました');
    }
    return true;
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
        headers: { 'x-app-token': token },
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
          void confetti({
            particleCount: 28,
            spread: 52,
            startVelocity: 24,
            scalar: 0.85,
            ticks: 130,
            origin: { y: 0.2 },
            colors: ['#00A86B', '#34D399', '#0057FF', '#F59E0B'],
            disableForReducedMotion: true,
          });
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

  // 新規生徒の追加（先生のみ）
  const handleCreateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStudentName.trim()) return;
    setCreatingStudent(true);
    setStudentModalError('');
    try {
      const res = await fetch('/api/students', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-app-token': token,
        },
        body: JSON.stringify({
          name: newStudentName.trim(),
          displayName: newStudentDisplayName.trim() || newStudentName.trim(),
          color: newStudentColor,
          icon: newStudentIcon,
          schoolLevel: newStudentSchoolLevel,
          password: newStudentPassword.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setStudentModalError(json.error || '生徒の作成に失敗しました');
        return;
      }
      setNewStudentName('');
      setNewStudentDisplayName('');
      setNewStudentSchoolLevel('high_school');
      setNewStudentPassword('1234');
      await fetchStudents();
      setSelectedStudentId(json.student.id);
      notify('新しい生徒を追加しました');
    } catch {
      setStudentModalError('通信エラーが発生しました');
    } finally {
      setCreatingStudent(false);
    }
  };

  // 既存生徒の編集開始
  const startEditStudent = (student: StudentInfo) => {
    setEditingStudentId(student.id);
    setEditName(student.name);
    setEditDisplayName(student.displayName);
    setEditColor(student.color || DEFAULT_STUDENT_COLORS[0]);
    setEditIcon(student.icon || 'book');
    setEditAvatarUrl(student.avatarUrl || '');
    setEditSchoolLevel(student.schoolLevel === 'junior_high' ? 'junior_high' : 'high_school');
    setEditPassword(student.passwordPlain || '');
    setStudentModalError('');
  };

  // 先生による生徒アバター画像アップロード
  const handleTeacherAvatarUpload = async (file: File) => {
    if (!editingStudentId) return;
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
      setStudentModalError('JPG・PNG・WebP・GIF形式の画像を選択してください');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setStudentModalError('画像サイズは5MB以下にしてください');
      return;
    }
    setUploadingTeacherAvatar(true);
    setStudentModalError('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('studentId', editingStudentId);
      const res = await fetch('/api/avatar/upload', {
        method: 'POST',
        headers: { 'x-app-token': token },
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) {
        setStudentModalError(json.error || '画像のアップロードに失敗しました');
        return;
      }
      setEditAvatarUrl(json.avatarUrl);
      await fetchStudents();
      setProfileRefreshKey((k) => k + 1);
      notify('アイコン画像を更新しました');
    } catch {
      setStudentModalError('通信エラーが発生しました');
    } finally {
      setUploadingTeacherAvatar(false);
    }
  };

  // 既存生徒の更新
  const handleUpdateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudentId || !editName.trim()) return;
    setUpdatingStudent(true);
    setStudentModalError('');
    try {
      const res = await fetch('/api/students', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-app-token': token,
        },
        body: JSON.stringify({
          studentId: editingStudentId,
          name: editName.trim(),
          displayName: editDisplayName.trim() || editName.trim(),
          color: editColor,
          icon: editIcon,
          avatarUrl: editAvatarUrl,
          schoolLevel: editSchoolLevel,
          password: editPassword.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setStudentModalError(json.error || '生徒の更新に失敗しました');
        return;
      }
      setEditingStudentId(null);
      await fetchStudents();
      setProfileRefreshKey((k) => k + 1);
      notify('生徒情報を更新しました');
    } catch {
      setStudentModalError('通信エラーが発生しました');
    } finally {
      setUpdatingStudent(false);
    }
  };

  // ログアウト処理
  const handleLogout = () => {
    if (role === '生徒' && live.myTimer) {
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
      onConfirm: () => {
        try {
          localStorage.removeItem('homework_auth');
        } catch { }
        setAuthOverride({ token: '', role: '生徒' });
        // キャッシュとステートを完全にリセット
        setBaseEntries({});
        setPendingOps([]);
        setLoadedMonths({});
        setDrafts({});
        setReviewDrafts({});
        setHasLoadedAll(false);
        setStudents([]);
        setHasUnreadChat(false);
        lastUnreadCheckAtRef.current = 0;
        setActiveTab('calendar');
        notify('ログアウトしました');
      },
    });
  };

  // ログイン成功時の処理
  const handleLoginSuccess = (data: {
    role: 'teacher' | 'student';
    token: string;
    student?: {
      id: string;
      name: string;
      displayName: string;
      color: string;
      icon: string;
      avatarUrl?: string;
    };
  }) => {
    const roleLabel = data.role === 'teacher' ? '先生' : '生徒';
    try {
      localStorage.setItem(
        'homework_auth',
        JSON.stringify({ token: data.token, role: roleLabel })
      );
    } catch { }
    // キャッシュをクリアして新アカウントのデータを確実に再取得
    setBaseEntries({});
    setPendingOps([]);
    setLoadedMonths({});
    setDrafts({});
    setReviewDrafts({});
    setHasLoadedAll(false);
    setHasUnreadChat(false);
    lastUnreadCheckAtRef.current = 0;

    setAuthOverride({ token: data.token, role: roleLabel });
    setActiveTab('calendar');
    if (data.student) {
      setSelectedStudentId(data.student.id);
      setStudents([{
        id: data.student.id,
        teacherId: 'default-teacher',
        name: data.student.name,
        displayName: data.student.displayName,
        color: data.student.color,
        icon: data.student.icon,
        avatarUrl: data.student.avatarUrl || '',
        token: data.token,
        status: 'active',
      }]);
    }
    setAppSoundRole(data.role);
    playAppSound('heart');
    notify(
      data.role === 'teacher'
        ? '先生としてログインしました'
        : `${data.student?.displayName || data.student?.name || '生徒'}としてログインしました`
    );
  };

  // 未ログイン状態の場合、Google認証ゲート → 従来のログイン画面の順で表示
  if (authChecked && !token) {
    return (
      <div className={ui.shell}>
        <header className={ui.header}>
          <AppTitle variant="header" badge={gateState === 'locked' ? 'メンバー確認' : 'ログイン'} />
          <button
            type="button"
            className={ui.themeToggle}
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'ライトモードに切り替え' : 'ダークモードに切り替え'}
            title={theme === 'dark' ? 'ライトモードに切り替え' : 'ダークモードに切り替え'}
          >
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </header>

        <main className="py-6 sm:py-10">
          {gateState === 'checking' ? (
            <div className="min-h-[60vh] grid place-items-center">
              <LoaderCircle size={26} className="animate-spin text-primary" aria-label="読み込み中" />
            </div>
          ) : gateState === 'locked' ? (
            <GoogleGateView
              onVerified={(email) => {
                setGateEmail(email);
                setGateState('open');
              }}
            />
          ) : (
            <div className="space-y-4">
              <LoginView
                onLoginSuccess={handleLoginSuccess}
                onGateRequired={() => {
                  setGateEmail(null);
                  setGateState('locked');
                }}
              />
              {gateEmail && (
                <p className="m-0 text-center text-xs text-muted">
                  Google認証済み: <span className="font-mono">{gateEmail}</span>
                  {' · '}
                  <button
                    type="button"
                    onClick={() => void handleResetGoogleGate()}
                    className="text-primary hover:underline font-semibold cursor-pointer"
                  >
                    アカウント切り替え
                  </button>
                </p>
              )}
            </div>
          )}
        </main>
      </div>
    );
  }

  return (
    <div className={`${ui.shell} ${role === '生徒' && live.myTimer ? 'pb-24' : ''}`}>
      {/* ヘッダー */}
      <header className={ui.header}>
        <AppTitle variant="header" badge={`${role}用`} />

        {/* 先生・生徒別のアカウント表示/切り替えUI */}
        <div className="flex items-center gap-1.5 sm:gap-2 ml-auto">
          {role === '先生' ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setTeacherPasswordModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-xl text-muted hover:text-ink hover:bg-card-subtle transition-all cursor-pointer"
                title="先生パスワードを変更"
                aria-label="先生パスワードを変更"
              >
                <KeyRound size={14} />
                <span className="hidden sm:inline">PW変更</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-xl text-muted hover:text-ink hover:bg-card-subtle transition-all cursor-pointer"
                title="ログアウト"
                aria-label="ログアウト"
              >
                <LogOut size={14} />
                <span className="hidden sm:inline">ログアウト</span>
              </button>
            </div>
          ) : (
            /* 生徒用: アイコンタップでプロフィールカード（切り替え・アイコン変更・各種設定）を表示 */
            <div className="flex items-center gap-1.5 sm:gap-2">
              {currentStudent && (
                <button
                  type="button"
                  onClick={() => {
                    setProfileModalOpen(true);
                  }}
                  className="inline-flex items-center gap-2 p-1 sm:pr-3 rounded-full bg-card hover:bg-card-subtle text-xs font-bold text-ink shadow-subtle transition-all cursor-pointer active:scale-95 max-w-[160px] sm:max-w-[200px]"
                  title="プロフィール・設定・切り替えを開く"
                  aria-label="プロフィールを開く"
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
            </div>
          )}

          <button
            type="button"
            className={`${ui.themeToggle} relative ${
              currentTab === 'chat'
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

      <QuotaBanner
        quotaExceeded={quotaExceeded}
        quotaMessage={quotaMessage}
        pendingCount={pendingOps.length}
        syncing={syncingQueue}
        onRetrySync={() => void flushPendingOps({ probeIfEmpty: true, manual: true })}
      />

      {/* 先生用: 1タップ生徒切り替え＋表示モード統合バー */}
      {role === '先生' ? (
        <section className="mb-5 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* ワンタップ生徒切り替えピル一覧 */}
            <div className="flex flex-wrap items-center gap-1.5">
              {students.map((s) => {
                const active = s.id === selectedStudentId;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleSelectStudent(s.id)}
                    className={`inline-flex items-center gap-2 pl-1.5 pr-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${active
                        ? 'bg-primary text-white shadow-subtle'
                        : 'bg-card-subtle/75 hover:bg-card-subtle text-ink'
                      }`}
                  >
                    <StudentAvatar
                      avatarUrl={s.avatarUrl}
                      icon={s.icon}
                      color={s.color}
                      name={s.name}
                      size="xs"
                      shape="circle"
                      className={active ? '!ring-white/60' : ''}
                    />
                    <span className="max-w-[120px] truncate">{s.name}</span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  setStudentModalOpen(true);
                  void fetchStudents();
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold bg-transparent hover:bg-card-subtle text-muted hover:text-primary transition-all cursor-pointer"
                title="生徒の追加・編集・パスワード確認"
              >
                <Users size={13} />
                <span>生徒管理 ({students.length}/5)</span>
              </button>
            </div>

            {/* 先生用タブ切り替え（カレンダー / タイムライン / 統計） */}
            <div className="flex items-center gap-2.5 ml-auto max-w-full overflow-x-auto">
              {dataReady && unreviewedDates.length === 0 && currentTab !== 'chat' && (
                <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-reward-soft text-reward-ink text-xs font-bold shrink-0">
                  <Check size={12} strokeWidth={2.8} />
                  <span>すべて確認済み</span>
                </span>
              )}
              {currentTab === 'chat' ? (
                <button
                  type="button"
                  onClick={toggleChatTab}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-card px-3.5 py-2 text-xs font-bold text-ink shadow-card hover:bg-card-subtle transition-colors cursor-pointer"
                >
                  <ChevronLeft size={15} />
                  <span>ノートに戻る</span>
                </button>
              ) : (
                <RubberSegment
                  aria-label="表示モードの切り替え"
                  value={currentTab}
                  onChange={(val) => {
                    const next = val as 'calendar' | 'timeline' | 'stats';
                    selectNonChatTab(next);
                    if ((next === 'timeline' || next === 'stats') && !hasLoadedAll) {
                      void loadAllData();
                    }
                  }}
                  items={[
                    { value: 'calendar', label: 'カレンダー', icon: <Calendar size={14} /> },
                    { value: 'timeline', label: 'タイムライン', icon: <Clock size={14} /> },
                    { value: 'stats', label: '統計', icon: <BarChart3 size={14} /> },
                  ]}
                  trackColor="var(--card)"
                  thumbColor="var(--primary-fill)"
                  textColor="var(--text-sub)"
                  activeTextColor="#ffffff"
                  size="md"
                  radius={12}
                  inset={3}
                  equalSlots={true}
                  className="shadow-card"
                />
              )}
            </div>
          </div>

          {/* 未確認がある場合のみコンパクトなワンタップバーを表示 */}
          {currentTab === 'calendar' && dataReady && unreviewedDates.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-amber-500/10">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-800 dark:text-amber-300 shrink-0 mr-1">
                <Clock size={13} />
                <span>未確認 {unreviewedDates.length}件</span>
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {unreviewedDates.map((item) => (
                  <button
                    key={item.date}
                    type="button"
                    onClick={() => {
                      teacherManuallyNavigated.current = true;
                      setSelectedMonth(item.date.slice(0, 7));
                      setSelectedDate(item.date);
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${day === item.date
                        ? 'bg-primary text-white shadow-subtle'
                        : 'bg-card hover:bg-card-subtle text-ink shadow-subtle'
                      }`}
                  >
                    <span>{formatDate(item.date)}</span>
                    <span className={`text-[11px] font-numbers ${day === item.date ? 'text-white/85' : 'text-muted'}`}>
                      {item.count}件{item.minutes > 0 ? `·${formatDuration(item.minutes)}` : ''}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      ) : (
        /* 生徒用: 4タブ切り替え（React Bits RubberSegment）＋ 勉強中プレゼンス */
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          {currentTab === 'chat' ? (
            <button
              type="button"
              onClick={toggleChatTab}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-card px-4 py-2 text-xs sm:text-sm font-bold text-ink shadow-card hover:bg-card-subtle transition-colors cursor-pointer"
            >
              <ChevronLeft size={16} />
              <span>ノートに戻る</span>
            </button>
          ) : (
            <div className="max-w-full overflow-x-auto pb-0.5">
              <RubberSegment
                aria-label="表示モードの切り替え"
                value={currentTab}
                onChange={(val) => {
                  const next = val as 'calendar' | 'timeline' | 'ranking' | 'stats';
                  selectNonChatTab(next);
                  if ((next === 'timeline' || next === 'stats') && !hasLoadedAll) {
                    void loadAllData();
                  }
                }}
                items={[
                  { value: 'calendar', label: 'カレンダー', icon: <Calendar size={14} /> },
                  { value: 'timeline', label: 'タイムライン', icon: <Clock size={14} /> },
                  { value: 'ranking', label: 'レース', icon: <Trophy size={14} /> },
                  { value: 'stats', label: '統計', icon: <BarChart3 size={14} /> },
                ]}
                trackColor="var(--card)"
                thumbColor="var(--primary-fill)"
                textColor="var(--text-sub)"
                activeTextColor="#ffffff"
                size="lg"
                radius={14}
                inset={4}
                equalSlots={true}
                className="shadow-card"
              />
            </div>
          )}

          {currentTab !== 'ranking' && live.otherRunningMembers.length > 0 && (
            <LivePresencePill
              members={live.otherRunningMembers}
              onClick={() => {
                setActiveTab('ranking');
              }}
            />
          )}
        </div>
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
                    const isReviewed = Boolean(cellEntry?.review?.reviewedAt);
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
                          teacherManuallyNavigated.current = true;
                          if (cell.date.slice(0, 7) !== currentMonth) setSelectedMonth(cell.date.slice(0, 7));
                          setSelectedDate(cell.date);
                          setShowPastComposer(false);
                        }}
                        aria-pressed={isSelected}
                        aria-label={`${formatDate(cell.date)}${hasRecord ? `、記録${sessionCount}件` : ''}${isReviewed ? '、先生の確認あり' : ''}`}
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
                          {isReviewed ? (
                            <TeacherCheckIcon size={calendarView === 'week' ? 16 : 22} className={isSelected ? '!text-white [&_svg]:!fill-white/25 [&_svg]:!stroke-white' : ''} />
                          ) : hasRecord ? (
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
                    <TeacherCheckIcon size={16} />
                    <span>確認済 {monthReviewedCount}日</span>
                  </div>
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
              {teacherSearchError && <div className="mb-4 rounded-xl border border-danger/30 bg-danger/10 p-4 text-xs font-semibold text-danger" role="alert">{teacherSearchError}</div>}

              {/* 先生用ビュー */}
              {role === '先生' ? (
                <section className={ui.panel}>
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <h2 className="m-0 text-lg sm:text-xl font-extrabold tracking-tight text-ink">
                        {day ? formatDate(day) : ''}
                      </h2>
                      {sessions.length > 0 && (
                        savedReview.reviewedAt ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-reward-soft text-reward-ink text-[11px] font-bold shrink-0">
                            <Check size={11} strokeWidth={3} />
                            確認済み
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[11px] font-bold shrink-0">
                            未確認
                          </span>
                        )
                      )}
                    </div>
                    {sessions.length > 0 && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-card-subtle text-xs font-bold text-muted font-numbers shrink-0">
                        <Clock size={12} className="text-primary" />
                        {dayMinutes > 0 ? `${formatDuration(dayMinutes)} · ` : ''}
                        {sessions.length}件
                      </span>
                    )}
                  </div>

                  {/* 先生確認コメント（一番上にコンパクト表示 ＋ ボタンでモーダル起動） */}
                  {sessions.length > 0 && (
                    <div className="mb-4 rounded-2xl bg-card-subtle/60 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        {savedReview.reviewedAt ? (
                          <>
                            <div className="flex items-center gap-2 text-xs font-bold text-reward-ink">
                              <Check size={13} strokeWidth={3} />
                              <span>確認コメント</span>
                              {pendingReviewDates.has(day) && (
                                <span className="inline-flex items-center rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                                  未同期（端末保存）
                                </span>
                              )}
                              <span className="text-[11px] font-normal text-muted font-numbers">
                                {new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(savedReview.reviewedAt))}
                              </span>
                            </div>
                            <p className="m-0 mt-1 text-xs sm:text-sm text-ink whitespace-pre-wrap [overflow-wrap:anywhere]">
                              {savedReview.comment || '（コメントなしで確認済み）'}
                            </p>
                          </>
                        ) : (
                          <p className="m-0 text-xs font-semibold text-muted">
                            学習記録を確認したら、コメントを残して確認完了にできます。
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={!dataReady || saving}
                        onClick={() => {
                          setError('');
                          setReviewModalOpen(true);
                        }}
                        className={
                          savedReview.reviewedAt
                            ? 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-card hover:bg-card-subtle text-xs font-bold text-ink shadow-subtle transition-all cursor-pointer shrink-0'
                            : 'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary !text-white text-xs font-bold hover:bg-primary-hover active:scale-95 transition-all shadow-subtle cursor-pointer shrink-0'
                        }
                      >
                        <PencilLine size={13} />
                        <span>{savedReview.reviewedAt ? '編集' : '確認・コメントする'}</span>
                      </button>
                    </div>
                  )}

                  {displayedSessions.length > 0 ? (
                    <div className="divide-y divide-line/70 -mx-1">
                      {displayedSessions.map((session) => (
                        <article
                          className="py-3.5 first:pt-1 last:pb-1 px-1 transition-colors"
                          key={session.id}
                        >
                          <div className="flex flex-wrap items-center gap-2 mb-1.5">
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
                            {pendingSessionIds.has(session.id) && (
                              <span className="inline-flex items-center rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                                未同期（端末保存）
                              </span>
                            )}
                          </div>
                          <p className="m-0 text-sm sm:text-[15px] leading-relaxed text-ink whitespace-pre-wrap [overflow-wrap:anywhere] select-text">
                            {session.content}
                          </p>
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
                  ) : (
                    <p className={ui.empty}>この日の勉強記録はまだありません。</p>
                  )}
                </section>
              ) : (
                /* 生徒用ビュー */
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

                  {/* 先生からの確認コメント（届いていれば上部に表示） */}
                  {entry.review?.comment && (
                    <div className={ui.reviewReceived}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 font-bold text-xs text-primary">
                          <TeacherCheckIcon size={18} />
                          先生からのメッセージ
                        </span>
                        <span className="text-[11px] text-muted">
                          {entry.review.reviewedAt ? new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(entry.review.reviewedAt)) : ''}
                        </span>
                      </div>
                      <p className="mt-2 leading-relaxed text-sm text-ink select-text">{entry.review.comment}</p>
                    </div>
                  )}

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
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. タイムラインタブ */}
      {currentTab === 'timeline' && (
        <TimelineView
          entries={entries}
          token={token}
          role={role}
          today={today}
          customSubjects={customSubjects}
          schoolLevel={schoolLevel}
          onSelectDate={handleTimelineSelectDate}
          onRequestAllData={loadAllData}
          hasLoadedAll={hasLoadedAll}
          loadingAll={loadingAll}
          onOpenPreview={(src, label) => setPreviewImage({ src, label })}
        />
      )}

      {/* 3. レース（ランキング）タブ（生徒のみ） */}
      {role !== '先生' && currentTab === 'ranking' && (
        <RankingView
          token={token}
          role={role}
          currentStudentId={selectedStudentId}
          refreshKey={profileRefreshKey}
          liveSignature={live.liveSignature}
          myTimer={live.myTimer}
          myElapsedSec={live.myElapsedSec}
          liveBusy={live.busy}
          theme={theme}
          onToggleTheme={toggleTheme}
          onStartLive={() => void handleStartLiveStudy()}
          onPauseLive={() => {
            playAppSound('unclasp');
            void live.pause();
          }}
          onResumeLive={() => {
            playAppSound('clasp');
            void live.resume();
          }}
          onFinishLive={() => void handleFinishLiveStudy()}
        />
      )}

      {/* 4. 統計タブ（生徒・先生共通） */}
      {currentTab === 'stats' && (
        <StatsView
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

      {/* 5. チャットタブ（クラスチャット ＋ 1対1個別チャット） */}
      {currentTab === 'chat' && (
        <ChatView
          token={token}
          role={role}
          selectedStudentId={selectedStudentId}
          onUnreadChange={setHasUnreadChat}
        />
      )}

      {/* 先生用: 生徒管理モーダル */}
      {studentModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          onClick={() => setStudentModalOpen(false)}
        >
          <div
            className="relative w-full max-w-xl rounded-3xl bg-card-elevated border border-line p-6 sm:p-7 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setStudentModalOpen(false)}
              className="absolute top-5 right-5 p-2 rounded-xl text-muted hover:text-ink hover:bg-card-subtle transition-colors cursor-pointer"
              aria-label="閉じる"
            >
              <X size={18} />
            </button>

            <div>
              <div className="flex items-center gap-2 mb-1">
                <Users size={18} className="text-primary" />
                <h3 className="text-lg font-bold text-ink">担当生徒の管理</h3>
              </div>
              <p className="text-xs text-muted">
                先生1人につき最大5人までの生徒アカウントを管理できます（現在: {students.length}/5人）。
              </p>
            </div>

            {/* 生徒一覧 */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold text-muted">登録中の生徒</h4>
              {students.map((student) => {
                const isEditing = editingStudentId === student.id;

                if (isEditing) {
                  return (
                    <form
                      key={student.id}
                      onSubmit={handleUpdateStudent}
                      className="p-4 rounded-2xl border-2 border-primary/40 bg-card shadow-sm space-y-3.5 animate-in fade-in duration-200"
                    >
                      <div className="flex items-center justify-between pb-1 border-b border-line/60">
                        <span className="text-xs font-bold text-primary flex items-center gap-1.5">
                          <PencilLine size={14} />
                          生徒情報の編集
                        </span>
                        <button
                          type="button"
                          onClick={() => setEditingStudentId(null)}
                          className="grid size-8 place-items-center rounded-lg text-muted hover:text-ink hover:bg-card-subtle active:scale-95 transition-all cursor-pointer"
                          aria-label="編集をやめる"
                        >
                          <X size={15} />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-muted mb-1">管理用の名前</label>
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="w-full px-3 py-1.5 text-sm rounded-xl border border-line bg-card text-ink focus:outline-none focus:border-primary"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-muted mb-1">レース表示名（任意）</label>
                          <input
                            type="text"
                            value={editDisplayName}
                            onChange={(e) => setEditDisplayName(e.target.value)}
                            className="w-full px-3 py-1.5 text-sm rounded-xl border border-line bg-card text-ink focus:outline-none focus:border-primary"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-muted mb-1">
                          ログインパスワード / PIN（変更する場合のみ入力）
                        </label>
                        <input
                          type="text"
                          placeholder="例: 1234（空欄なら変更なし）"
                          value={editPassword}
                          onChange={(e) => setEditPassword(e.target.value)}
                          className="w-full px-3 py-1.5 text-sm rounded-xl border border-line bg-card text-ink focus:outline-none focus:border-primary font-mono"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-muted mb-1">学校区分（科目数）</label>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setEditSchoolLevel('junior_high')}
                            className={`h-8 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                              editSchoolLevel === 'junior_high'
                                ? 'border-primary bg-primary-soft text-primary'
                                : 'border-line bg-card text-muted hover:text-ink'
                            }`}
                          >
                            中学（8科目）
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditSchoolLevel('high_school')}
                            className={`h-8 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                              editSchoolLevel === 'high_school'
                                ? 'border-primary bg-primary-soft text-primary'
                                : 'border-line bg-card text-muted hover:text-ink'
                            }`}
                          >
                            高校（22科目）
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-muted mb-1">テーマカラー</label>
                        <div className="flex flex-wrap gap-2.5">
                          {DEFAULT_STUDENT_COLORS.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setEditColor(c)}
                              style={{ backgroundColor: c }}
                              className={`size-8 rounded-xl transition-transform cursor-pointer ${editColor === c ? 'ring-2 ring-primary ring-offset-2 scale-110' : 'opacity-75 hover:opacity-100'}`}
                              aria-label={`色 ${c}`}
                            />
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-muted mb-1.5">アイコン画像</label>
                        <div className="flex items-center gap-3 p-2.5 rounded-xl bg-card border border-line/70">
                          <StudentAvatar
                            avatarUrl={editAvatarUrl}
                            icon={editIcon}
                            color={editColor}
                            name={editDisplayName || editName}
                            size="md"
                            shape="circle"
                          />
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-card-subtle hover:bg-card border border-line hover:border-primary/40 text-ink cursor-pointer transition-all">
                              {uploadingTeacherAvatar ? (
                                <LoaderCircle size={13} className="animate-spin text-primary" />
                              ) : (
                                <Camera size={13} className="text-primary" />
                              )}
                              <span>{uploadingTeacherAvatar ? 'アップロード中…' : editAvatarUrl ? '画像を変更' : '画像をアップロード'}</span>
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp,image/gif"
                                className="hidden"
                                disabled={uploadingTeacherAvatar}
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  e.target.value = '';
                                  if (!f) return;
                                  if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(f.type)) {
                                    setStudentModalError('JPG・PNG・WebP・GIF形式の画像を選択してください');
                                    return;
                                  }
                                  if (f.size > 15 * 1024 * 1024) {
                                    setStudentModalError('画像サイズは15MB以下にしてください');
                                    return;
                                  }
                                  setStudentModalError('');
                                  setCropTask({ mode: 'avatar', file: f });
                                }}
                              />
                            </label>
                            {editAvatarUrl && (
                              <button
                                type="button"
                                onClick={() => setEditAvatarUrl('')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-xl border border-line text-muted hover:text-danger hover:border-danger/40 cursor-pointer"
                              >
                                <Trash2 size={12} />
                                <span>画像を消す</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex justify-end gap-2 pt-1 border-t border-line/60">
                        <button
                          type="button"
                          onClick={() => setEditingStudentId(null)}
                          disabled={updatingStudent}
                          className="px-3 py-1.5 text-xs rounded-xl border border-line text-muted hover:text-ink cursor-pointer"
                        >
                          キャンセル
                        </button>
                        <button
                          type="submit"
                          disabled={updatingStudent || !editName.trim()}
                          className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold rounded-xl bg-primary text-white hover:bg-primary-hover active:scale-95 transition-all shadow-subtle cursor-pointer disabled:opacity-50"
                        >
                          <Check size={14} />
                          <span>{updatingStudent ? '保存中…' : '変更を保存'}</span>
                        </button>
                      </div>
                    </form>
                  );
                }

                return (
                  <div
                    key={student.id}
                    className="p-3.5 rounded-2xl border border-line/70 bg-card-subtle/50 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3">
                      <StudentAvatar
                        avatarUrl={student.avatarUrl}
                        icon={student.icon}
                        color={student.color}
                        name={student.displayName || student.name}
                        size="sm"
                        shape="circle"
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-ink">{student.name}</span>
                          <span className="text-xs text-muted">（表示名: {student.displayName}）</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2.5 mt-1">
                          <span className="text-[11px] text-muted font-mono select-text">ID: {student.id}</span>
                          <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-card border border-line/80 text-xs">
                            <KeyRound size={11} className="text-muted shrink-0" aria-hidden="true" />
                            <span className="text-muted text-[11px] font-semibold">PW:</span>
                            <span className="font-mono font-bold text-ink select-text">
                              {showPlainPasswordMap[student.id] ? (student.passwordPlain || '1234') : '••••'}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setShowPlainPasswordMap((prev) => ({
                                  ...prev,
                                  [student.id]: !prev[student.id],
                                }))
                              }
                              className="text-[11px] font-bold text-primary hover:underline cursor-pointer ml-0.5"
                            >
                              {showPlainPasswordMap[student.id] ? '隠す' : '確認'}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => startEditStudent(student)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-xl bg-card border border-line hover:border-primary/40 text-ink hover:text-primary shadow-subtle transition-all cursor-pointer"
                        title="名前・表示名・色・パスワードを編集"
                      >
                        <PencilLine size={13} className="text-primary" />
                        <span>編集</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* 新規生徒の追加（上限5人未満時） */}
            {students.length < 5 ? (
              <form onSubmit={handleCreateStudent} className="pt-3 border-t border-line space-y-4">
                <h4 className="text-xs font-bold text-ink flex items-center gap-1.5">
                  <UserPlus size={15} className="text-primary" />
                  <span>新しい生徒を追加</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-muted mb-1">管理用の名前</label>
                    <input
                      type="text"
                      placeholder="例: 山田 太郎"
                      value={newStudentName}
                      onChange={(e) => setNewStudentName(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-xl border border-line bg-card text-ink focus:outline-none focus:border-primary"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-muted mb-1">レース表示名（任意）</label>
                    <input
                      type="text"
                      placeholder="例: たろう"
                      value={newStudentDisplayName}
                      onChange={(e) => setNewStudentDisplayName(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-xl border border-line bg-card text-ink focus:outline-none focus:border-primary"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-muted mb-1">
                    ログインパスワード / PIN（数字4桁など）
                  </label>
                  <input
                    type="text"
                    placeholder="例: 1234（空欄時は1234に設定）"
                    value={newStudentPassword}
                    onChange={(e) => setNewStudentPassword(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-line bg-card text-ink focus:outline-none focus:border-primary font-mono"
                  />
                  <p className="text-[11px] text-muted mt-1">
                    生徒が名前と一緒にログインするために入力する合言葉です（初期値: 1234）
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-muted mb-1.5">学校区分（科目数）</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setNewStudentSchoolLevel('junior_high')}
                      className={`h-9 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                        newStudentSchoolLevel === 'junior_high'
                          ? 'border-primary bg-primary-soft text-primary'
                          : 'border-line bg-card text-muted hover:text-ink'
                      }`}
                    >
                      中学（8科目）
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewStudentSchoolLevel('high_school')}
                      className={`h-9 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                        newStudentSchoolLevel === 'high_school'
                          ? 'border-primary bg-primary-soft text-primary'
                          : 'border-line bg-card text-muted hover:text-ink'
                      }`}
                    >
                      高校（22科目）
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-muted mb-1.5">テーマカラー</label>
                  <div className="flex flex-wrap gap-2.5">
                    {DEFAULT_STUDENT_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setNewStudentColor(c)}
                        style={{ backgroundColor: c }}
                        className={`size-8 rounded-xl transition-transform cursor-pointer ${newStudentColor === c ? 'ring-2 ring-primary ring-offset-2 scale-110' : 'opacity-75 hover:opacity-100'}`}
                        aria-label={`色 ${c}`}
                      />
                    ))}
                  </div>
                </div>

                {studentModalError && (
                  <p className="text-xs text-danger">{studentModalError}</p>
                )}

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={creatingStudent || !newStudentName.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl bg-primary text-white hover:bg-primary-hover active:scale-95 transition-all shadow-subtle disabled:opacity-50"
                  >
                    <UserPlus size={14} />
                    <span>{creatingStudent ? '作成中…' : '生徒を追加する'}</span>
                  </button>
                </div>
              </form>
            ) : (
              <p className="text-xs text-muted text-center py-2 bg-card-subtle/50 rounded-xl">
                生徒数の上限（5人）に達しています。
              </p>
            )}
          </div>
        </div>
      )}

      {/* 先生用: 確認コメント入力モーダル（PC: Radix Dialog / スマホ: Vaul ドロワー） */}
      {role === '先生' && sessions.length > 0 && (
        <TeacherReviewModal
          open={reviewModalOpen}
          onOpenChange={setReviewModalOpen}
          dateLabel={day ? formatDate(day) : ''}
          studentName={currentStudent?.name}
          comment={reviewDraft.comment}
          reviewedAt={savedReview.reviewedAt}
          hasNextUnreviewed={Boolean(nextUnreviewedDate)}
          saving={saving}
          disabled={!dataReady && !quotaExceeded}
          canSave={reviewCanSave}
          error={error}
          onChangeComment={(nextComment) =>
            setReviewDrafts((c) => ({ ...c, [day]: { comment: nextComment } }))
          }
          onSave={saveReview}
        />
      )}

      {/* 勉強記録の追加・編集モーダル（PC: Radix Dialog / スマホ: Vaul ドロワー） */}
      {role === '生徒' && canLog && (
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

      {/* 生徒用: リアルタイム勉強タイマーミニバー */}
      {role === '生徒' && live.myTimer && (
        <LiveStudyBar
          timer={live.myTimer}
          elapsedSec={live.myElapsedSec}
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
      <ConfirmDialog
        options={confirmDialog}
        busy={saving || live.busy}
        onClose={() => setConfirmDialog(null)}
      />

      {/* 先生用: パスワード変更モーダル */}
      {role === '先生' && teacherPasswordModalOpen && (
        <TeacherPasswordModal
          token={token}
          onClose={() => setTeacherPasswordModalOpen(false)}
          onSaved={() => {
            setTeacherPasswordModalOpen(false);
            notify('先生パスワードを変更しました');
          }}
        />
      )}

      {/* 生徒用: プロフィール・設定・アカウント切り替えモーダル */}
      {profileModalOpen && currentStudent && (
        <ProfileModal
          student={currentStudent}
          token={token}
          theme={theme}
          soundMuted={soundMuted}
          monthRecordedDays={monthRecordedDays}
          monthTotalMinutes={monthTotalMinutes}
          isLiveActive={Boolean(live.myTimer)}
          onToggleTheme={toggleTheme}
          onToggleSound={toggleSound}
          onSwitchAccount={() => {
            setProfileModalOpen(false);
            handleLogout();
          }}
          onClose={() => setProfileModalOpen(false)}
          onUpdated={(updated, message) => {
            setStudents((prev) =>
              prev.map((s) => (s.id === currentStudent.id ? { ...s, ...updated } : s))
            );
            setProfileRefreshKey((k) => k + 1);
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
            if (task.mode === 'evidence') {
              void uploadEvidence(task.session, processedFile);
            } else {
              void handleTeacherAvatarUpload(processedFile);
            }
          }}
        />
      )}

      {/* 写真プレビューモーダル */}
      {previewImage && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          onClick={() => setPreviewImage(null)}
        >
          <div
            className="relative max-w-2xl max-h-[85vh] rounded-2xl bg-card-elevated border border-line p-2 shadow-2xl overflow-hidden flex flex-col items-center"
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
              className="max-h-[75vh] w-auto object-contain rounded-xl"
            />
            <p className="text-xs text-muted mt-2 font-medium">{previewImage.label}</p>
          </div>
        </div>
      )}
    </div>
  );
}
