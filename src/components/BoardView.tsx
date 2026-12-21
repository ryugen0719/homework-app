'use client';
/* eslint-disable @next/next/no-img-element */

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownUp,
  ArrowUp,
  Calendar,
  ChevronDown,
  Heart,
  Image as ImageIcon,
  LayoutGrid,
  LayoutList,
  LoaderCircle,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Send,
  SmilePlus,
  Timer,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import StudentAvatar from './StudentAvatar';
import GlideSelect from './GlideSelect/GlideSelect';
import { playAppSound } from './sounds';
import {
  BOARD_MAX_COMMENT_LENGTH,
  BOARD_MAX_NOTE_LENGTH,
  BOARD_REACTIONS,
  type BoardComment,
  type BoardMember,
  type BoardPost,
} from '../lib/board-types';
import { formatDuration } from '../lib/format-duration';
import type { LiveMemberComputed } from '../hooks/useLiveTimer';
import { hashTokenForStorage } from '../lib/offline-queue';
import {
  clearQuotaExceeded,
  inspectQuotaResponse,
  isQuotaExceededNow,
  useQuotaState,
} from '../lib/quota-state';
import {
  resolveSessionSubject,
  type CustomSubject,
  type SchoolLevel,
} from '../lib/subject-classifier';

interface BoardViewProps {
  token: string;
  today: string;
  currentStudent?: {
    id: string;
    displayName: string;
    color: string;
    icon: string;
    avatarUrl?: string;
    schoolLevel?: SchoolLevel;
    customSubjects?: CustomSubject[];
  };
  liveMembers?: LiveMemberComputed[];
  refreshKey?: number;
  focusPostId?: string | null;
  onFocusHandled?: () => void;
  onOpenComposer: () => void;
  onOpenPreview: (src: string, label: string) => void;
  onSelectDate?: (date: string) => void;
  onUnreadChange?: (hasUnread: boolean) => void;
}

const BOARD_POLL_INTERVAL_MS = 60_000;
const BOARD_CACHE_PREFIX = 'homework_board_cache_v1:';
const EVIDENCE_CACHE_MAX_ENTRIES = 60;
const evidenceBlobUrlCache = new Map<string, string>();

function setEvidenceBlobCache(pathname: string, url: string): void {
  if (evidenceBlobUrlCache.has(pathname)) {
    evidenceBlobUrlCache.delete(pathname);
  }
  evidenceBlobUrlCache.set(pathname, url);
  if (evidenceBlobUrlCache.size > EVIDENCE_CACHE_MAX_ENTRIES) {
    const oldestKey = evidenceBlobUrlCache.keys().next().value;
    if (oldestKey) {
      const oldestUrl = evidenceBlobUrlCache.get(oldestKey);
      evidenceBlobUrlCache.delete(oldestKey);
      if (oldestUrl) URL.revokeObjectURL(oldestUrl);
    }
  }
}

const BOARD_JST_DAY_FMT = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' });
const BOARD_JST_TIME_FMT = new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'Asia/Tokyo',
  hour: '2-digit',
  minute: '2-digit',
});
const BOARD_JST_WEEKDAY_FMT = new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'Asia/Tokyo',
  weekday: 'short',
});

function loadCachedBoardPosts(token: string): { posts: BoardPost[]; members: BoardMember[] } {
  if (typeof window === 'undefined' || !token) return { posts: [], members: [] };
  try {
    const raw = window.localStorage.getItem(`${BOARD_CACHE_PREFIX}${hashTokenForStorage(token)}`);
    if (!raw) return { posts: [], members: [] };
    const parsed = JSON.parse(raw) as { posts?: unknown; members?: unknown };
    return {
      posts: Array.isArray(parsed.posts) ? (parsed.posts as BoardPost[]) : [],
      members: Array.isArray(parsed.members) ? (parsed.members as BoardMember[]) : [],
    };
  } catch {
    return { posts: [], members: [] };
  }
}

function saveCachedBoardPosts(token: string, posts: BoardPost[], members: BoardMember[]): void {
  if (typeof window === 'undefined' || !token) return;
  try {
    window.localStorage.setItem(
      `${BOARD_CACHE_PREFIX}${hashTokenForStorage(token)}`,
      JSON.stringify({ posts: posts.slice(0, 40), members })
    );
  } catch {
    // ignore storage quota errors
  }
}

function formatRelativeTime(iso: string, today: string): string {
  try {
    const ts = Date.parse(iso);
    if (Number.isNaN(ts)) return '';
    const diffMs = Date.now() - ts;
    const diffMin = Math.floor(diffMs / 60_000);
    if (diffMin >= 0 && diffMin < 1) return 'たった今';
    if (diffMin >= 1 && diffMin < 60) return `${diffMin}分前`;

    const d = new Date(ts);
    const dayKey = BOARD_JST_DAY_FMT.format(d);
    const timeStr = BOARD_JST_TIME_FMT.format(d);

    if (dayKey === today) return `今日 ${timeStr}`;

    const y = new Date(`${today}T12:00:00+09:00`);
    y.setDate(y.getDate() - 1);
    const yesterdayKey = BOARD_JST_DAY_FMT.format(y);
    if (dayKey === yesterdayKey) return `昨日 ${timeStr}`;

    return `${Number(dayKey.slice(5, 7))}月${Number(dayKey.slice(8, 10))}日`;
  } catch {
    return '';
  }
}

function formatShortDate(dateStr: string): string {
  try {
    const d = new Date(`${dateStr}T12:00:00+09:00`);
    const weekday = BOARD_JST_WEEKDAY_FMT.format(d);
    return `${Number(dateStr.slice(5, 7))}/${Number(dateStr.slice(8, 10))}（${weekday}）`;
  } catch {
    return dateStr;
  }
}

function BoardInlinePhoto({
  pathname,
  token,
  label,
  onOpenPreview,
  compact = false,
}: {
  pathname: string;
  token: string;
  label: string;
  onOpenPreview: (src: string, label: string) => void;
  compact?: boolean;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState<boolean>(() => evidenceBlobUrlCache.has(pathname));
  const [fetched, setFetched] = useState<{ pathname: string; src: string; failed: boolean } | null>(
    null
  );
  const cachedSrc = evidenceBlobUrlCache.get(pathname) || '';
  const src = cachedSrc || (fetched?.pathname === pathname ? fetched.src : '');
  const failed = !cachedSrc && fetched?.pathname === pathname && fetched.failed;

  useEffect(() => {
    if (inView || evidenceBlobUrlCache.has(pathname)) return;
    const node = wrapperRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      const id = window.setTimeout(() => setInView(true), 0);
      return () => window.clearTimeout(id);
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '240px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [inView, pathname]);

  useEffect(() => {
    if (!inView || evidenceBlobUrlCache.has(pathname)) return;

    let active = true;
    fetch(`/api/evidence?pathname=${encodeURIComponent(pathname)}`, {
      headers: { 'x-app-token': token },
    })
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.blob();
      })
      .then((blob) => {
        const objectUrl = URL.createObjectURL(blob);
        setEvidenceBlobCache(pathname, objectUrl);
        if (active) {
          setFetched({ pathname, src: objectUrl, failed: false });
        }
      })
      .catch(() => {
        if (active) {
          setFetched({ pathname, src: '', failed: true });
        }
      });

    return () => {
      active = false;
    };
  }, [inView, pathname, token]);

  if (failed) {
    return (
      <div
        className={`${
          compact ? 'aspect-[4/3]' : 'px-4 py-3'
        } rounded-xl bg-card-subtle text-xs text-muted flex items-center justify-center gap-2`}
      >
        <ImageIcon size={15} className="opacity-60" />
        {!compact && <span>写真を読み込めませんでした</span>}
      </div>
    );
  }

  if (!src) {
    return (
      <div
        ref={wrapperRef}
        className={`w-full ${compact ? 'aspect-[4/3]' : 'h-48'} rounded-xl bg-card-subtle ${inView ? 'animate-pulse' : ''}`}
        role="status"
        aria-label="写真を読み込み中"
      />
    );
  }

  return (
    <button
      type="button"
      onClick={() => onOpenPreview(src, label)}
      aria-label={`${label}の写真を拡大`}
      className={`group block w-full overflow-hidden ${
        compact ? 'rounded-none aspect-[4/3]' : 'rounded-xl'
      } bg-card-subtle cursor-pointer p-0 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary`}
    >
      <img
        src={src}
        alt={label}
        loading="lazy"
        decoding="async"
        className={`block w-full ${
          compact ? 'h-full' : 'max-h-96'
        } object-cover object-center transition-transform duration-300 group-hover:scale-[1.02]`}
      />
    </button>
  );
}

function BoardSkeleton() {
  return (
    <div className="flex flex-col gap-4 sm:gap-5" aria-busy="true" aria-label="タイムラインを読み込み中">
      {[0, 1].map((i) => (
        <div key={i} className="rounded-2xl bg-card p-5 sm:p-6 shadow-card space-y-4">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-full bg-card-subtle animate-pulse shrink-0" />
            <div className="space-y-2 flex-1">
              <div className="h-3.5 w-28 rounded-full bg-card-subtle animate-pulse" />
              <div className="h-3 w-16 rounded-full bg-card-subtle animate-pulse" />
            </div>
          </div>
          <div className="space-y-2">
            <div className="h-4 w-full rounded-full bg-card-subtle animate-pulse" />
            <div className="h-4 w-3/4 rounded-full bg-card-subtle animate-pulse" />
          </div>
        </div>
      ))}
    </div>
  );
}

function BoardView({
  token,
  today,
  currentStudent,
  liveMembers = [],
  refreshKey = 0,
  focusPostId = null,
  onFocusHandled,
  onOpenComposer,
  onOpenPreview,
  onSelectDate,
  onUnreadChange,
}: BoardViewProps) {
  const { quotaExceeded } = useQuotaState();
  const [posts, setPosts] = useState<BoardPost[]>([]);
  const [archivePosts, setArchivePosts] = useState<BoardPost[]>([]);
  const [archiveBucketMap, setArchiveBucketMap] = useState<Record<string, string>>({});
  const [prevBucketId, setPrevBucketId] = useState<string | null>(null);
  const [historyHasMore, setHistoryHasMore] = useState(true);
  const [historyPosts, setHistoryPosts] = useState<BoardPost[]>([]);
  const [historyCursor, setHistoryCursor] = useState<{ date: string; createdAt: string } | null>(
    null
  );
  const [members, setMembers] = useState<BoardMember[]>([]);
  const [myStudentId, setMyStudentId] = useState(currentStudent?.id || '');
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  // Floating "new posts available" state
  const [pendingNewUpdate, setPendingNewUpdate] = useState<{
    posts: BoardPost[];
    members: BoardMember[];
    prevBucketId: string | null;
  } | null>(null);

  // Quick note composer
  const [noteDraft, setNoteDraft] = useState('');
  const [postingNote, setPostingNote] = useState(false);
  const [confirmDeleteNoteId, setConfirmDeleteNoteId] = useState<string | null>(null);

  // Display mode & filters (progressive disclosure)
  const [displayMode, setDisplayMode] = useState<'stream' | 'gallery'>('stream');
  const [filterOpen, setFilterOpen] = useState(false);
  const [memberFilter, setMemberFilter] = useState<string>('all');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [onlyWithPhoto, setOnlyWithPhoto] = useState(false);
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [searchQuery, setSearchQuery] = useState('');

  // Post interactions
  const [openReactionForId, setOpenReactionForId] = useState<string | null>(null);
  const [openComposerForPost, setOpenComposerForPost] = useState<Record<string, boolean>>({});
  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [sendingCommentFor, setSendingCommentFor] = useState<string | null>(null);
  const [confirmDeleteCommentId, setConfirmDeleteCommentId] = useState<string | null>(null);
  const [popHeartPostId, setPopHeartPostId] = useState<string | null>(null);
  const [highlightedPostId, setHighlightedPostId] = useState<string | null>(null);

  const fetchSeqRef = useRef(0);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const commentInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const postsRef = useRef<BoardPost[]>([]);

  useEffect(() => {
    postsRef.current = posts;
  }, [posts]);

  const currentStudentId = currentStudent?.id || '';
  const effectiveMyId = myStudentId || currentStudentId;

  const memberMap = useMemo(() => {
    const map = new Map<string, BoardMember>();
    for (const m of members) map.set(m.id, m);
    if (currentStudent && !map.has(currentStudent.id)) {
      map.set(currentStudent.id, {
        id: currentStudent.id,
        displayName: currentStudent.displayName,
        color: currentStudent.color,
        icon: currentStudent.icon,
        avatarUrl: currentStudent.avatarUrl,
      });
    }
    return map;
  }, [members, currentStudent]);

  const liveMap = useMemo(() => {
    const map = new Map<string, LiveMemberComputed>();
    for (const m of liveMembers) {
      if (m.status === 'running') {
        map.set(m.studentId, m);
      }
    }
    return map;
  }, [liveMembers]);

  const storyClassmates = useMemo(() => {
    return members.filter((m) => m.id !== effectiveMyId);
  }, [members, effectiveMyId]);

  const markBoardSeen = useCallback(async () => {
    if (!token || isQuotaExceededNow()) return;
    try {
      await fetch('/api/board', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-app-token': token },
        body: JSON.stringify({ action: 'seen' }),
      });
      onUnreadChange?.(false);
    } catch {
      // ignore seen update error
    }
  }, [token, onUnreadChange]);

  const fetchLatestBoard = useCallback(
    async (options: { silent?: boolean; backgroundPoll?: boolean } = {}) => {
      if (!token) return;
      if (isQuotaExceededNow()) {
        const cached = loadCachedBoardPosts(token);
        if (cached.posts.length > 0) setPosts(cached.posts);
        if (cached.members.length > 0) setMembers(cached.members);
        setLoading(false);
        return;
      }

      const seq = ++fetchSeqRef.current;
      if (!options.silent) setRefreshing(true);

      try {
        const res = await fetch('/api/board?bucket=latest', {
          headers: { 'x-app-token': token },
          cache: 'no-store',
        });
        const data = (await res.json().catch(() => null)) as {
          posts?: BoardPost[];
          prevBucketId?: string | null;
          members?: BoardMember[];
          hasUnread?: boolean;
          myStudentId?: string;
          error?: string;
          code?: string;
          quotaExceeded?: boolean;
        } | null;

        if (!res.ok) {
          if (inspectQuotaResponse(res, data)) {
            const cached = loadCachedBoardPosts(token);
            if (cached.posts.length > 0) setPosts(cached.posts);
            if (cached.members.length > 0) setMembers(cached.members);
            return;
          }
          throw new Error(data?.error || 'タイムラインを読み込めませんでした');
        }

        if (!data || seq !== fetchSeqRef.current) return;
        clearQuotaExceeded();
        const nextPosts = Array.isArray(data.posts) ? data.posts : [];
        const nextMembers = Array.isArray(data.members) ? data.members : [];
        const nextPrevBucketId = typeof data.prevBucketId === 'string' ? data.prevBucketId : null;
        if (data.myStudentId) setMyStudentId(data.myStudentId);

        const currentTop = postsRef.current[0];
        const nextTop = nextPosts[0];
        const myId = data.myStudentId || currentStudentId;
        const shouldDeferBanner =
          options.backgroundPoll &&
          typeof window !== 'undefined' &&
          window.scrollY > 220 &&
          currentTop &&
          nextTop &&
          nextTop.id !== currentTop.id &&
          nextTop.studentId !== myId;

        if (shouldDeferBanner) {
          setPendingNewUpdate({
            posts: nextPosts,
            members: nextMembers,
            prevBucketId: nextPrevBucketId,
          });
          setMembers(nextMembers);
        } else {
          setPosts(nextPosts);
          setMembers(nextMembers);
          setPrevBucketId(nextPrevBucketId);
          setPendingNewUpdate(null);
          saveCachedBoardPosts(token, nextPosts, nextMembers);
        }

        setError('');

        if (data.hasUnread && !shouldDeferBanner) {
          void markBoardSeen();
        } else if (!data.hasUnread) {
          onUnreadChange?.(false);
        }
      } catch (e) {
        if (!options.silent) {
          setError(e instanceof Error ? e.message : 'タイムラインを読み込めませんでした');
        }
      } finally {
        if (!options.silent) setRefreshing(false);
        setLoading(false);
      }
    },
    [token, currentStudentId, markBoardSeen, onUnreadChange]
  );

  // Initial hydrate + fetch
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const cached = loadCachedBoardPosts(token);
      if (cached.posts.length > 0) {
        setPosts(cached.posts);
        setMembers(cached.members);
        setLoading(false);
      }
      void fetchLatestBoard({ silent: cached.posts.length > 0 });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [token, refreshKey, fetchLatestBoard]);

  // Light polling while visible
  useEffect(() => {
    if (!token || quotaExceeded) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !isQuotaExceededNow()) {
        void fetchLatestBoard({ silent: true, backgroundPoll: true });
      }
    }, BOARD_POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [token, quotaExceeded, fetchLatestBoard]);

  // Close transient inline trays with Escape
  useEffect(() => {
    if (!openReactionForId && !confirmDeleteCommentId && !confirmDeleteNoteId) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenReactionForId(null);
        setConfirmDeleteCommentId(null);
        setConfirmDeleteNoteId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [openReactionForId, confirmDeleteCommentId, confirmDeleteNoteId]);

  // 通知からの該当投稿ジャンプ・コメント展開・ハイライト
  useEffect(() => {
    if (!focusPostId || loading) return;
    const startTimer = window.setTimeout(() => {
      setDisplayMode('stream');
      setMemberFilter('all');
      setMonthFilter('all');
      setSubjectFilter('all');
      setOnlyWithPhoto(false);
      setSearchQuery('');
      setExpandedComments((prev) => ({ ...prev, [focusPostId]: true }));
      setOpenComposerForPost((prev) => ({ ...prev, [focusPostId]: true }));
      setHighlightedPostId(focusPostId);
      onFocusHandled?.();

      window.setTimeout(() => {
        const el = document.getElementById(`post-${focusPostId}`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 120);
    }, 0);

    const clearTimer = window.setTimeout(() => {
      setHighlightedPostId((prev) => (prev === focusPostId ? null : prev));
    }, 2200);

    return () => {
      window.clearTimeout(startTimer);
      window.clearTimeout(clearTimer);
    };
  }, [focusPostId, loading, onFocusHandled]);

  const allPosts = useMemo(() => {
    const seen = new Set<string>();
    const combined: BoardPost[] = [];
    for (const p of [...posts, ...archivePosts, ...historyPosts]) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      combined.push(p);
    }
    return combined;
  }, [posts, archivePosts, historyPosts]);

  const historyPostIds = useMemo(() => new Set(historyPosts.map((p) => p.id)), [historyPosts]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const p of allPosts) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(p.date)) {
        set.add(p.date.slice(0, 7));
      }
    }
    if (today && /^\d{4}-\d{2}-\d{2}$/.test(today)) {
      set.add(today.slice(0, 7));
    }
    return Array.from(set).sort().reverse();
  }, [allPosts, today]);

  const availableSubjects = useMemo(() => {
    const map = new Map<string, { name: string; count: number }>();
    for (const p of allPosts) {
      if (p.kind === 'note') continue;
      const isMine = p.studentId === effectiveMyId;
      const resolved = resolveSessionSubject(
        { subject: p.subject, content: p.content },
        isMine ? currentStudent?.customSubjects || [] : [],
        p.authorSchoolLevel || currentStudent?.schoolLevel || 'high_school'
      );
      const cur = map.get(resolved.name) || { name: resolved.name, count: 0 };
      cur.count += 1;
      map.set(resolved.name, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [allPosts, effectiveMyId, currentStudent]);

  const filteredPosts = useMemo(() => {
    let list = allPosts;

    if (memberFilter !== 'all') {
      list = list.filter((p) => p.studentId === memberFilter);
    }

    if (monthFilter !== 'all') {
      list = list.filter((p) => p.date.startsWith(monthFilter));
    }

    if (onlyWithPhoto) {
      list = list.filter((p) => Boolean(p.evidencePath));
    }

    if (subjectFilter !== 'all') {
      list = list.filter((p) => {
        if (p.kind === 'note') return false;
        const isMine = p.studentId === effectiveMyId;
        const resolved = resolveSessionSubject(
          { subject: p.subject, content: p.content },
          isMine ? currentStudent?.customSubjects || [] : [],
          p.authorSchoolLevel || currentStudent?.schoolLevel || 'high_school'
        );
        return resolved.name === subjectFilter;
      });
    }

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter((p) => {
        const isMine = p.studentId === effectiveMyId;
        const subjectName =
          p.kind === 'note'
            ? ''
            : resolveSessionSubject(
                { subject: p.subject, content: p.content },
                isMine ? currentStudent?.customSubjects || [] : [],
                p.authorSchoolLevel || currentStudent?.schoolLevel || 'high_school'
              ).name.toLowerCase();
        const commentMatch = (p.comments || []).some(
          (c) => !c.deleted && c.text.toLowerCase().includes(q)
        );
        return (
          p.content.toLowerCase().includes(q) ||
          p.authorName.toLowerCase().includes(q) ||
          (subjectName && subjectName.includes(q)) ||
          commentMatch
        );
      });
    }

    const sorted = [...list].sort((a, b) => {
      const tA = Date.parse(a.createdAt) || Date.parse(`${a.date}T12:00:00+09:00`) || 0;
      const tB = Date.parse(b.createdAt) || Date.parse(`${b.date}T12:00:00+09:00`) || 0;
      if (tA !== tB) return sortOrder === 'desc' ? tB - tA : tA - tB;
      return sortOrder === 'desc' ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date);
    });

    return sorted;
  }, [
    allPosts,
    memberFilter,
    monthFilter,
    onlyWithPhoto,
    subjectFilter,
    searchQuery,
    sortOrder,
    effectiveMyId,
    currentStudent,
  ]);

  const galleryPhotos = useMemo(() => {
    return filteredPosts.filter((p) => Boolean(p.evidencePath));
  }, [filteredPosts]);

  const filteredSummary = useMemo(() => {
    const totalMinutes = filteredPosts.reduce(
      (sum, p) => sum + (p.kind === 'note' ? 0 : p.minutes || 0),
      0
    );
    return {
      count: filteredPosts.length,
      totalMinutes,
    };
  }, [filteredPosts]);

  const handleApplyPendingUpdates = () => {
    if (!pendingNewUpdate) return;
    setPosts(pendingNewUpdate.posts);
    setMembers(pendingNewUpdate.members);
    setPrevBucketId(pendingNewUpdate.prevBucketId);
    saveCachedBoardPosts(token, pendingNewUpdate.posts, pendingNewUpdate.members);
    setPendingNewUpdate(null);
    void markBoardSeen();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLoadOlder = async () => {
    if (loadingOlder || isQuotaExceededNow()) return;
    if (!prevBucketId && !historyHasMore) return;

    setLoadingOlder(true);
    try {
      if (prevBucketId) {
        const targetBucket = prevBucketId;
        const res = await fetch(`/api/board?bucket=${encodeURIComponent(targetBucket)}`, {
          headers: { 'x-app-token': token },
          cache: 'no-store',
        });
        const data = (await res.json().catch(() => null)) as {
          posts?: BoardPost[];
          prevBucketId?: string | null;
          error?: string;
          code?: string;
          quotaExceeded?: boolean;
        } | null;

        if (!res.ok) {
          inspectQuotaResponse(res, data);
          toast.error(data?.error || '過去の投稿を読み込めませんでした');
          return;
        }

        const older = Array.isArray(data?.posts) ? data.posts : [];
        setArchivePosts((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...older.filter((p) => !seen.has(p.id))];
        });
        setArchiveBucketMap((prev) => {
          const next = { ...prev };
          for (const p of older) next[p.id] = targetBucket;
          return next;
        });
        setPrevBucketId(typeof data?.prevBucketId === 'string' ? data.prevBucketId : null);
        return;
      }

      const oldestLoaded = allPosts.reduce<BoardPost | undefined>((acc, cur) => {
        if (!acc) return cur;
        const tCur = Date.parse(cur.createdAt) || 0;
        const tAcc = Date.parse(acc.createdAt) || 0;
        return tCur < tAcc ? cur : acc;
      }, undefined);

      const beforeDate = historyCursor?.date || oldestLoaded?.date || today;
      const beforeCreatedAt = historyCursor?.createdAt || oldestLoaded?.createdAt || '';
      const query = new URLSearchParams({
        mode: 'history',
        limit: '30',
        ...(beforeDate ? { beforeDate } : {}),
        ...(beforeCreatedAt ? { beforeCreatedAt } : {}),
      });

      const res = await fetch(`/api/board?${query.toString()}`, {
        headers: { 'x-app-token': token },
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => null)) as {
        posts?: BoardPost[];
        hasMore?: boolean;
        nextBeforeDate?: string | null;
        nextBeforeCreatedAt?: string | null;
        error?: string;
        code?: string;
        quotaExceeded?: boolean;
      } | null;

      if (!res.ok) {
        inspectQuotaResponse(res, data);
        toast.error(data?.error || '過去の記録を読み込めませんでした');
        return;
      }

      const older = Array.isArray(data?.posts) ? data.posts : [];
      const existingIds = new Set(allPosts.map((p) => p.id));
      const freshOlder = older.filter((p) => !existingIds.has(p.id));

      if (freshOlder.length > 0) {
        setHistoryPosts((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...freshOlder.filter((p) => !seen.has(p.id))];
        });
      }

      const hasMore = Boolean(data?.hasMore && older.length > 0);
      setHistoryHasMore(hasMore);
      if (data?.nextBeforeDate && data?.nextBeforeCreatedAt) {
        setHistoryCursor({
          date: data.nextBeforeDate,
          createdAt: data.nextBeforeCreatedAt,
        });
      }
      if (freshOlder.length === 0 && !hasMore) {
        toast.info('これ以上古い記録はありません');
      }
    } catch {
      toast.error('通信エラーが発生しました');
    } finally {
      setLoadingOlder(false);
    }
  };

  const applyUpdatedBucketPosts = (bucketId: string, nextBucketPosts: BoardPost[]) => {
    if (bucketId === 'latest') {
      setPosts(nextBucketPosts);
      saveCachedBoardPosts(token, nextBucketPosts, members);
    } else {
      const map = new Map(nextBucketPosts.map((p) => [p.id, p]));
      setArchivePosts((prev) => prev.map((p) => map.get(p.id) || p));
    }
  };

  const handlePostNote = async () => {
    const text = noteDraft.trim();
    if (!text || postingNote) return;
    if (isQuotaExceededNow()) {
      toast.info('データベース復旧後に投稿できます');
      return;
    }

    setPostingNote(true);
    try {
      const res = await fetch('/api/board', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-app-token': token },
        body: JSON.stringify({ action: 'post-note', text }),
      });
      const data = (await res.json().catch(() => null)) as {
        posts?: BoardPost[];
        prevBucketId?: string | null;
        error?: string;
        code?: string;
        quotaExceeded?: boolean;
      } | null;

      if (!res.ok) {
        inspectQuotaResponse(res, data);
        toast.error(data?.error || '投稿できませんでした');
        return;
      }

      setNoteDraft('');
      setPendingNewUpdate(null);
      if (Array.isArray(data?.posts)) {
        setPosts(data.posts);
        saveCachedBoardPosts(token, data.posts, members);
      }
      if (data && 'prevBucketId' in data) {
        setPrevBucketId(typeof data.prevBucketId === 'string' ? data.prevBucketId : null);
      }
      playAppSound('clasp');
      toast.success('ひとことを投稿しました');
    } catch {
      toast.error('通信エラーが発生しました');
    } finally {
      setPostingNote(false);
    }
  };

  const handleDeleteNote = async (post: BoardPost) => {
    setConfirmDeleteNoteId(null);
    if (isQuotaExceededNow()) return;
    const bucketId = archiveBucketMap[post.id] || 'latest';

    try {
      const res = await fetch('/api/board', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-app-token': token },
        body: JSON.stringify({ action: 'delete-note', postId: post.id, bucketId }),
      });
      const data = (await res.json().catch(() => null)) as {
        posts?: BoardPost[];
        error?: string;
        code?: string;
        quotaExceeded?: boolean;
      } | null;

      if (!res.ok) {
        inspectQuotaResponse(res, data);
        toast.error(data?.error || '削除できませんでした');
        return;
      }

      playAppSound('erase');
      if (Array.isArray(data?.posts)) {
        applyUpdatedBucketPosts(bucketId, data.posts);
      }
      toast.success('ひとことを削除しました');
    } catch {
      toast.error('通信エラーが発生しました');
    }
  };

  const handleToggleReaction = async (post: BoardPost, emoji: string) => {
    setOpenReactionForId(null);
    if (isQuotaExceededNow()) {
      toast.info('データベース復旧後にリアクションを送信できます');
      return;
    }

    const bucketId = archiveBucketMap[post.id] || 'latest';

    if (emoji === '❤️') {
      setPopHeartPostId(post.id);
      window.setTimeout(() => {
        setPopHeartPostId((prev) => (prev === post.id ? null : prev));
      }, 320);
    }

    const toggleLocal = (list: BoardPost[]) =>
      list.map((p) => {
        if (p.id !== post.id) return p;
        const reactions: Record<string, string[]> = { ...(p.reactions || {}) };
        const users = Array.isArray(reactions[emoji]) ? [...reactions[emoji]] : [];
        const idx = users.indexOf(effectiveMyId);
        if (idx >= 0) users.splice(idx, 1);
        else users.push(effectiveMyId);
        if (users.length === 0) delete reactions[emoji];
        else reactions[emoji] = users;
        return { ...p, reactions };
      });

    if (bucketId === 'latest') setPosts(toggleLocal);
    else setArchivePosts(toggleLocal);
    playAppSound('heart');

    try {
      const res = await fetch('/api/board', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-app-token': token },
        body: JSON.stringify({ action: 'react', postId: post.id, bucketId, emoji }),
      });
      const data = (await res.json().catch(() => null)) as {
        posts?: BoardPost[];
        error?: string;
        code?: string;
        quotaExceeded?: boolean;
      } | null;

      if (!res.ok) {
        inspectQuotaResponse(res, data);
        void fetchLatestBoard({ silent: true });
        return;
      }

      if (Array.isArray(data?.posts)) {
        applyUpdatedBucketPosts(bucketId, data.posts);
      }
    } catch {
      void fetchLatestBoard({ silent: true });
    }
  };

  const handleSubmitComment = async (post: BoardPost) => {
    const text = (commentDrafts[post.id] || '').trim();
    if (!text || sendingCommentFor) return;
    if (isQuotaExceededNow()) {
      toast.info('データベース復旧後にコメントを送信できます');
      return;
    }

    const bucketId = archiveBucketMap[post.id] || 'latest';
    setSendingCommentFor(post.id);

    try {
      const res = await fetch('/api/board', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-app-token': token },
        body: JSON.stringify({ action: 'comment', postId: post.id, bucketId, text }),
      });
      const data = (await res.json().catch(() => null)) as {
        posts?: BoardPost[];
        error?: string;
        code?: string;
        quotaExceeded?: boolean;
      } | null;

      if (!res.ok) {
        inspectQuotaResponse(res, data);
        toast.error(data?.error || 'コメントを送信できませんでした');
        return;
      }

      setCommentDrafts((prev) => ({ ...prev, [post.id]: '' }));
      setExpandedComments((prev) => ({ ...prev, [post.id]: true }));
      setOpenComposerForPost((prev) => ({ ...prev, [post.id]: true }));
      playAppSound('clasp');

      if (Array.isArray(data?.posts)) {
        applyUpdatedBucketPosts(bucketId, data.posts);
      }
    } catch {
      toast.error('通信エラーが発生しました');
    } finally {
      setSendingCommentFor(null);
    }
  };

  const handleDeleteComment = async (post: BoardPost, comment: BoardComment) => {
    setConfirmDeleteCommentId(null);
    if (isQuotaExceededNow()) return;
    const bucketId = archiveBucketMap[post.id] || 'latest';

    try {
      const res = await fetch('/api/board', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-app-token': token },
        body: JSON.stringify({
          action: 'delete-comment',
          postId: post.id,
          commentId: comment.id,
          bucketId,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        posts?: BoardPost[];
        error?: string;
        code?: string;
        quotaExceeded?: boolean;
      } | null;

      if (!res.ok) {
        inspectQuotaResponse(res, data);
        toast.error(data?.error || 'コメントを削除できませんでした');
        return;
      }

      playAppSound('erase');
      if (Array.isArray(data?.posts)) {
        applyUpdatedBucketPosts(bucketId, data.posts);
      }
    } catch {
      toast.error('通信エラーが発生しました');
    }
  };

  const handleMentionCommentAuthor = (postId: string, authorName: string) => {
    const prefix = `@${authorName} `;
    setOpenComposerForPost((prev) => ({ ...prev, [postId]: true }));
    setCommentDrafts((prev) => {
      const cur = prev[postId] || '';
      if (cur.startsWith(prefix)) return prev;
      return { ...prev, [postId]: `${prefix}${cur}` };
    });
    window.setTimeout(() => {
      commentInputRefs.current[postId]?.focus();
    }, 40);
  };

  const hasSecondaryFilter =
    monthFilter !== 'all' ||
    subjectFilter !== 'all' ||
    onlyWithPhoto ||
    sortOrder !== 'desc' ||
    Boolean(searchQuery.trim());
  const hasActiveFilter = memberFilter !== 'all' || hasSecondaryFilter;
  const showFilterPanel = filterOpen || hasSecondaryFilter;

  const toggleFilterPanel = () => {
    const next = !filterOpen;
    setFilterOpen(next);
    if (next) {
      window.setTimeout(() => searchInputRef.current?.focus(), 60);
    }
  };

  const resetAllFilters = () => {
    setMemberFilter('all');
    setMonthFilter('all');
    setSubjectFilter('all');
    setOnlyWithPhoto(false);
    setSortOrder('desc');
    setSearchQuery('');
  };

  return (
    <div className="flex flex-col gap-4 sm:gap-5 max-w-[680px] mx-auto w-full">
      {/* 2wayコンポーザー: ひとことつぶやき入力 ＋ 勉強記録モーダル起動（枠線なし） */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handlePostNote();
        }}
        className="flex items-center gap-2.5 rounded-2xl bg-card px-3.5 py-2.5 shadow-card"
      >
        {currentStudent && (
          <StudentAvatar
            avatarUrl={currentStudent.avatarUrl}
            icon={currentStudent.icon}
            color={currentStudent.color}
            name={currentStudent.displayName}
            size="sm"
            shape="circle"
          />
        )}
        <input
          type="text"
          value={noteDraft}
          onChange={(e) => setNoteDraft(e.target.value)}
          maxLength={BOARD_MAX_NOTE_LENGTH}
          disabled={postingNote}
          placeholder="いま勉強してること・ひとこと…"
          aria-label="ひとことつぶやきを入力"
          className="flex-1 min-w-0 h-10 bg-transparent px-1 text-base sm:text-sm text-ink placeholder:text-muted-soft focus:outline-none"
        />
        {noteDraft.trim() ? (
          <button
            type="submit"
            disabled={postingNote}
            aria-label="ひとことを投稿"
            className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-fill text-white hover:bg-primary-hover active:scale-95 transition-all cursor-pointer disabled:opacity-45"
          >
            {postingNote ? (
              <LoaderCircle size={15} className="animate-spin" />
            ) : (
              <Send size={15} />
            )}
          </button>
        ) : null}
        <button
          type="button"
          onClick={onOpenComposer}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-primary-fill px-3.5 text-xs font-bold text-white hover:bg-primary-hover active:scale-95 transition-all cursor-pointer"
          aria-label="勉強を記録する"
        >
          <Plus size={15} strokeWidth={2.5} />
          <span>記録</span>
        </button>
      </form>

      {/* ストーリー風「今勉強中」ライブリング付きメンバーバー */}
      <div className="flex items-start gap-3 overflow-x-auto px-1 pt-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <button
          type="button"
          onClick={() => setMemberFilter('all')}
          className="group flex flex-col items-center gap-1.5 shrink-0 w-14 cursor-pointer"
          aria-pressed={memberFilter === 'all'}
        >
          <span
            className={`grid size-12 place-items-center rounded-full transition-all ${
              memberFilter === 'all'
                ? 'bg-ink text-card ring-2 ring-ink ring-offset-2 ring-offset-canvas'
                : 'bg-card text-muted group-hover:text-ink shadow-subtle'
            }`}
          >
            <Users size={19} />
          </span>
          <span
            className={`text-xs truncate w-full text-center ${
              memberFilter === 'all' ? 'font-bold text-ink' : 'font-medium text-muted'
            }`}
          >
            全員
          </span>
        </button>

        {currentStudent && (() => {
          const isSelected = memberFilter === effectiveMyId;
          const myLive = liveMap.get(effectiveMyId);
          return (
            <button
              type="button"
              onClick={() => setMemberFilter(isSelected ? 'all' : effectiveMyId)}
              className="group relative flex flex-col items-center gap-1.5 shrink-0 w-14 cursor-pointer"
              aria-pressed={isSelected}
              title={myLive ? '自分（勉強中）で絞り込み' : '自分の投稿だけ表示'}
            >
              <span
                className={`relative rounded-full p-0.5 transition-all ${
                  myLive
                    ? 'ring-2 ring-reward ring-offset-2 ring-offset-canvas'
                    : isSelected
                      ? 'ring-2 ring-primary ring-offset-2 ring-offset-canvas'
                      : ''
                }`}
              >
                <StudentAvatar
                  avatarUrl={currentStudent.avatarUrl}
                  icon={currentStudent.icon}
                  color={currentStudent.color}
                  name={currentStudent.displayName}
                  size="lg"
                  shape="circle"
                />
                {myLive && (
                  <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 rounded-full bg-reward px-1.5 py-0 text-[12px] leading-tight font-bold font-numbers text-on-reward whitespace-nowrap">
                    {Math.max(1, myLive.liveFlooredMinutes)}m
                  </span>
                )}
              </span>
              <span
                className={`text-xs truncate w-full text-center ${
                  isSelected ? 'font-bold text-ink' : 'font-medium text-muted'
                }`}
              >
                自分
              </span>
            </button>
          );
        })()}

        {storyClassmates.map((m) => {
          const isSelected = memberFilter === m.id;
          const live = liveMap.get(m.id);
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setMemberFilter(isSelected ? 'all' : m.id)}
              className="group relative flex flex-col items-center gap-1.5 shrink-0 w-14 cursor-pointer"
              aria-pressed={isSelected}
              title={
                live
                  ? `${m.displayName}（勉強中 ${Math.max(1, live.liveFlooredMinutes)}分）で絞り込み`
                  : `${m.displayName}で絞り込み`
              }
            >
              <span
                className={`relative rounded-full p-0.5 transition-all ${
                  live
                    ? 'ring-2 ring-reward ring-offset-2 ring-offset-canvas'
                    : isSelected
                      ? 'ring-2 ring-primary ring-offset-2 ring-offset-canvas'
                      : ''
                }`}
              >
                <StudentAvatar
                  avatarUrl={m.avatarUrl}
                  icon={m.icon}
                  color={m.color}
                  name={m.displayName}
                  size="lg"
                  shape="circle"
                />
                {live && (
                  <>
                    <span
                      className="live-ping absolute top-0 right-0 size-2.5 rounded-full bg-reward opacity-75"
                      aria-hidden="true"
                    />
                    <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 rounded-full bg-reward px-1.5 py-0 text-[12px] leading-tight font-bold font-numbers text-on-reward whitespace-nowrap">
                      {Math.max(1, live.liveFlooredMinutes)}m
                    </span>
                  </>
                )}
              </span>
              <span
                className={`text-xs truncate w-full text-center ${
                  isSelected ? 'font-bold text-ink' : 'font-medium text-muted'
                }`}
              >
                {m.displayName}
              </span>
            </button>
          );
        })}
      </div>

      {/* 表示切替（フィード / 写真） ＋ 検索・更新ボタン */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1 rounded-full bg-card p-1 shadow-subtle">
          <button
            type="button"
            onClick={() => setDisplayMode('stream')}
            className={`inline-flex h-8 items-center gap-1.5 px-3 rounded-full text-xs font-bold transition-colors cursor-pointer ${
              displayMode === 'stream'
                ? 'bg-card-subtle text-ink'
                : 'text-muted hover:text-ink'
            }`}
          >
            <LayoutList size={14} />
            <span>フィード</span>
          </button>
          <button
            type="button"
            onClick={() => setDisplayMode('gallery')}
            className={`inline-flex h-8 items-center gap-1.5 px-3 rounded-full text-xs font-bold transition-colors cursor-pointer ${
              displayMode === 'gallery'
                ? 'bg-card-subtle text-ink'
                : 'text-muted hover:text-ink'
            }`}
          >
            <LayoutGrid size={14} />
            <span className="font-numbers tabular-nums">
              写真{galleryPhotos.length > 0 ? ` ${galleryPhotos.length}` : ''}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={toggleFilterPanel}
            aria-expanded={showFilterPanel}
            aria-label="検索・絞り込み"
            title="検索・絞り込み"
            className={`grid size-9 place-items-center rounded-full transition-colors cursor-pointer ${
              showFilterPanel || hasSecondaryFilter
                ? 'bg-primary-soft text-primary-ink'
                : 'bg-transparent text-muted hover:bg-card hover:text-ink'
            }`}
          >
            <Search size={16} />
          </button>
          <button
            type="button"
            onClick={() => void fetchLatestBoard()}
            disabled={refreshing || quotaExceeded}
            aria-label="タイムラインを更新"
            title="更新"
            className="grid size-9 place-items-center rounded-full text-muted hover:bg-card hover:text-ink transition-colors cursor-pointer disabled:opacity-40"
          >
            <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* 折りたたみ式の検索・絞り込みパネル（旧タイムライン機能統合・枠線なし） */}
      {showFilterPanel && (
        <div className="space-y-2">
          <div className="relative">
            <Search
              size={15}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none"
            />
            <input
              ref={searchInputRef}
              type="text"
              placeholder="内容・名前・科目・コメントを検索"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-10 pl-10 pr-10 rounded-full bg-card text-base sm:text-sm text-ink placeholder:text-muted-soft focus:outline-none focus:ring-2 focus:ring-primary/25 transition-shadow"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-0.5 top-1/2 -translate-y-1/2 grid size-9 place-items-center rounded-full text-muted hover:text-ink hover:bg-card-subtle cursor-pointer"
                aria-label="検索をクリア"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {availableMonths.length > 0 && (
              <GlideSelect
                ariaLabel="月で絞り込み"
                value={monthFilter}
                onChange={(val) => setMonthFilter(val)}
                size="md"
                radius={999}
                menuWidth={172}
                surfaceColor="var(--card)"
                highlightColor="var(--card-subtle)"
                textColor="var(--text)"
                accentColor="var(--primary)"
                options={[
                  { value: 'all', label: 'すべての期間' },
                  ...availableMonths.map((m) => ({
                    value: m,
                    label: `${m.slice(0, 4)}年${Number(m.slice(5, 7))}月`,
                  })),
                ]}
              />
            )}

            {availableSubjects.length > 0 && (
              <GlideSelect
                ariaLabel="科目で絞り込み"
                value={subjectFilter}
                onChange={(val) => setSubjectFilter(val)}
                size="md"
                radius={999}
                menuWidth={184}
                surfaceColor="var(--card)"
                highlightColor="var(--card-subtle)"
                textColor="var(--text)"
                accentColor="var(--primary)"
                options={[
                  { value: 'all', label: 'すべての科目' },
                  ...availableSubjects.map((s) => ({
                    value: s.name,
                    label: s.name,
                    tag: `${s.count}`,
                  })),
                ]}
              />
            )}

            <button
              type="button"
              onClick={() => setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
              className="inline-flex h-10 items-center gap-1.5 px-3.5 rounded-full bg-card text-xs font-bold text-muted hover:text-ink hover:bg-card-subtle transition-colors cursor-pointer"
            >
              <ArrowDownUp size={14} />
              <span>{sortOrder === 'desc' ? '新しい順' : '古い順'}</span>
            </button>

            <button
              type="button"
              onClick={() => setOnlyWithPhoto((v) => !v)}
              className={`inline-flex h-10 items-center gap-1.5 px-3.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                onlyWithPhoto
                  ? 'bg-primary-soft text-primary-ink'
                  : 'bg-card text-muted hover:text-ink hover:bg-card-subtle'
              }`}
            >
              <ImageIcon size={14} />
              <span>写真あり</span>
            </button>

            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="h-10 px-3 rounded-full text-xs font-bold text-muted hover:text-ink cursor-pointer"
              >
                リセット
              </button>
            )}
          </div>
        </div>
      )}

      {/* 絞り込み・自分の記録表示時の控えめな1行サマリー */}
      {(hasActiveFilter || memberFilter !== 'all') && !loading && (
        <div className="flex items-center justify-between gap-2 px-1 text-xs text-muted">
          <span className="font-numbers tabular-nums">
            {memberFilter !== 'all'
              ? `${memberMap.get(memberFilter)?.displayName || 'メンバー'} · `
              : ''}
            {filteredSummary.count}件
            {filteredSummary.totalMinutes > 0
              ? ` · 合計 ${formatDuration(filteredSummary.totalMinutes)}`
              : ''}
          </span>
          <button
            type="button"
            onClick={resetAllFilters}
            className="text-xs font-bold text-primary hover:underline cursor-pointer"
          >
            クリア
          </button>
        </div>
      )}

      {/* スクロール中に新着が届いたときのフローティングピル（枠線なし） */}
      {pendingNewUpdate && (
        <button
          type="button"
          onClick={handleApplyPendingUpdates}
          className="sticky top-32 sm:top-36 z-20 mx-auto inline-flex h-10 items-center gap-1.5 rounded-full bg-primary-fill px-4 text-xs font-bold text-white shadow-card-hover hover:bg-primary-hover active:scale-95 transition-all cursor-pointer"
        >
          <ArrowUp size={14} strokeWidth={2.5} />
          <span>新しい投稿があります</span>
        </button>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-error-soft px-4 py-3 text-xs font-semibold text-error-ink"
        >
          {error}
        </div>
      )}

      {/* メインコンテンツ: ローディング / 空状態 / 写真ギャラリー / フィード */}
      {loading ? (
        <BoardSkeleton />
      ) : filteredPosts.length === 0 ? (
        <div className="rounded-2xl bg-card p-10 sm:p-14 text-center shadow-card">
          <h3 className="m-0 text-base font-bold text-ink mb-1.5">
            {allPosts.length === 0 ? 'まだ投稿がありません' : '見つかりませんでした'}
          </h3>
          <p className="m-0 text-xs sm:text-sm text-muted max-w-sm mx-auto mb-5 leading-relaxed">
            {allPosts.length === 0
              ? '勉強を記録するか、ひとことをつぶやいてスタートしましょう。'
              : '絞り込み条件や検索ワードを変更してみてください。'}
          </p>
          {allPosts.length === 0 ? (
            <button
              type="button"
              onClick={onOpenComposer}
              className="inline-flex h-11 items-center gap-2 px-5 rounded-full bg-primary-fill text-white text-sm font-bold hover:bg-primary-hover active:scale-95 transition-all cursor-pointer"
            >
              <Plus size={16} strokeWidth={2.5} />
              <span>最初の勉強を記録する</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={resetAllFilters}
              className="inline-flex h-10 items-center px-5 rounded-full bg-card-subtle text-xs font-bold text-ink hover:bg-line/40 cursor-pointer"
            >
              条件をリセット
            </button>
          )}
        </div>
      ) : displayMode === 'gallery' ? (
        /* 写真ギャラリー（旧タイムラインのアルバム機能統合） */
        galleryPhotos.length === 0 ? (
          <div className="rounded-2xl bg-card p-10 text-center shadow-card">
            <ImageIcon size={32} className="mx-auto mb-3 text-muted opacity-40" />
            <p className="m-0 text-sm font-bold text-ink mb-1">写真のある投稿がありません</p>
            <p className="m-0 text-xs text-muted">
              勉強記録にノートやワークの写真を添付するとここに並びます。
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {galleryPhotos.map((post) => {
              const isMine = post.studentId === effectiveMyId;
              const isStudy = post.kind !== 'note';
              return (
                <article
                  key={post.id}
                  className="rounded-2xl bg-card overflow-hidden shadow-card flex flex-col"
                >
                  {post.evidencePath && (
                    <BoardInlinePhoto
                      pathname={post.evidencePath}
                      token={token}
                      label={`${post.authorName}の学習写真`}
                      onOpenPreview={onOpenPreview}
                      compact
                    />
                  )}
                  <div className="p-3 flex flex-col gap-1.5 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <StudentAvatar
                        avatarUrl={post.authorAvatarUrl}
                        icon={post.authorIcon}
                        color={post.authorColor}
                        name={post.authorName}
                        size="xs"
                        shape="circle"
                      />
                      <span className="text-xs font-bold text-ink truncate">
                        {post.authorName}
                      </span>
                    </div>
                    <p className="m-0 text-xs leading-relaxed text-ink/90 line-clamp-2 flex-1">
                      {post.content}
                    </p>
                    <div className="flex items-center justify-between gap-2 text-xs text-muted font-numbers pt-0.5">
                      <span>{formatShortDate(post.date)}</span>
                      {isMine && isStudy && onSelectDate && (
                        <button
                          type="button"
                          onClick={() => onSelectDate(post.date)}
                          className="text-primary hover:underline font-bold cursor-pointer shrink-0"
                        >
                          カレンダー
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : (
        /* ストリーム表示 */
        <div className="flex flex-col gap-4 sm:gap-5">
          {filteredPosts.map((post) => {
            const isMine = post.studentId === effectiveMyId;
            const isNote = post.kind === 'note';
            const resolvedSubject = isNote
              ? null
              : resolveSessionSubject(
                  { subject: post.subject, content: post.content },
                  isMine ? currentStudent?.customSubjects || [] : [],
                  post.authorSchoolLevel || currentStudent?.schoolLevel || 'high_school'
                );

            const reactionsObj = post.reactions || {};
            const heartUsers = Array.isArray(reactionsObj['❤️']) ? reactionsObj['❤️'] : [];
            const heartReacted = heartUsers.includes(effectiveMyId);
            const heartNames = heartUsers
              .map((id) => memberMap.get(id)?.displayName || 'メンバー')
              .join('、');

            const otherReactionEntries = Object.entries(reactionsObj).filter(
              ([emoji, users]) => emoji !== '❤️' && Array.isArray(users) && users.length > 0
            );

            // Unique reactors for overlapping avatar preview
            const uniqueReactorIds: string[] = [];
            const allReactorNamesSet = new Set<string>();
            for (const users of Object.values(reactionsObj)) {
              if (!Array.isArray(users)) continue;
              for (const uid of users) {
                const displayName = memberMap.get(uid)?.displayName || 'メンバー';
                allReactorNamesSet.add(displayName);
                if (!uniqueReactorIds.includes(uid)) uniqueReactorIds.push(uid);
              }
            }
            const reactorSummaryLabel = Array.from(allReactorNamesSet).join('、');

            const activeComments = (post.comments || []).filter((c) => !c.deleted);
            const isExpanded = Boolean(expandedComments[post.id]);
            const visibleComments =
              isExpanded || activeComments.length <= 2
                ? activeComments
                : activeComments.slice(-2);
            const hiddenCommentCount = activeComments.length - visibleComments.length;
            const isHistoryOnly =
              historyPostIds.has(post.id) &&
              !posts.some((p) => p.id === post.id) &&
              !archivePosts.some((p) => p.id === post.id);
            const showDateBadge = post.date && post.date !== today;
            const isCommentAreaOpen =
              !isHistoryOnly &&
              (activeComments.length > 0 || Boolean(openComposerForPost[post.id]));
            const draftValue = commentDrafts[post.id] || '';
            const isTrayOpen = openReactionForId === post.id;
            const isConfirmingNoteDelete = confirmDeleteNoteId === post.id;

            return (
              <article
                id={`post-${post.id}`}
                key={post.id}
                className={`cv-feed-item rounded-2xl bg-card p-5 sm:p-6 shadow-card space-y-3.5 transition-shadow duration-500 ${
                  highlightedPostId === post.id ? 'ring-2 ring-primary/50' : ''
                }`}
              >
                {/* ヘッダー */}
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setMemberFilter((prev) =>
                        prev === post.studentId ? 'all' : post.studentId
                      )
                    }
                    className="flex items-center gap-3 min-w-0 text-left cursor-pointer group"
                    title={`${post.authorName}で絞り込み`}
                  >
                    <StudentAvatar
                      avatarUrl={post.authorAvatarUrl}
                      icon={post.authorIcon}
                      color={post.authorColor}
                      name={post.authorName}
                      size="md"
                      shape="circle"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-ink truncate group-hover:text-primary transition-colors">
                        {post.authorName}
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-muted font-numbers">
                        <span>{formatRelativeTime(post.createdAt, today)}</span>
                        {showDateBadge && <span>· {formatShortDate(post.date)}</span>}
                      </div>
                    </div>
                  </button>

                  {/* 右端: 勉強記録なら科目(タップ絞り込み)＋時間＋自分のカレンダーリンク / つぶやきなら削除 */}
                  <div className="flex items-center gap-2.5 text-xs font-semibold text-muted shrink-0">
                    {isNote ? (
                      isMine && !isHistoryOnly && (
                        isConfirmingNoteDelete ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleDeleteNote(post)}
                              className="h-8 px-2.5 rounded-full bg-error-soft text-error-ink text-xs font-bold cursor-pointer"
                            >
                              削除
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteNoteId(null)}
                              className="h-8 px-2 rounded-full text-muted hover:text-ink text-xs font-semibold cursor-pointer"
                            >
                              やめる
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteNoteId(post.id)}
                            className="grid size-8 place-items-center rounded-full text-muted/70 hover:text-error hover:bg-error-soft transition-colors cursor-pointer"
                            title="ひとことを削除"
                            aria-label="ひとことを削除"
                          >
                            <Trash2 size={14} />
                          </button>
                        )
                      )
                    ) : (
                      <>
                        {resolvedSubject && (
                          <button
                            type="button"
                            onClick={() =>
                              setSubjectFilter((prev) =>
                                prev === resolvedSubject.name ? 'all' : resolvedSubject.name
                              )
                            }
                            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 transition-colors cursor-pointer ${
                              subjectFilter === resolvedSubject.name
                                ? 'bg-primary-soft text-primary-ink'
                                : 'text-ink/85 hover:bg-card-subtle'
                            }`}
                            title={`${resolvedSubject.name}で絞り込み`}
                          >
                            <span
                              className="size-2 rounded-full shrink-0"
                              style={{ backgroundColor: resolvedSubject.color }}
                              aria-hidden="true"
                            />
                            <span className="max-w-[92px] truncate">{resolvedSubject.name}</span>
                          </button>
                        )}
                        {post.minutes ? (
                          <span className="inline-flex items-center gap-1 font-numbers tabular-nums">
                            {post.source === 'live' && (
                              <Timer size={12} className="text-reward" aria-label="タイマー計測" />
                            )}
                            {formatDuration(post.minutes)}
                          </span>
                        ) : null}
                        {isMine && onSelectDate && (
                          <button
                            type="button"
                            onClick={() => onSelectDate(post.date)}
                            className="grid size-8 place-items-center rounded-full text-muted/75 hover:text-primary hover:bg-card-subtle transition-colors cursor-pointer"
                            title="カレンダーで開く・編集"
                            aria-label="カレンダーで開く"
                          >
                            <Calendar size={14} />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* 本文（主役） */}
                <div className="space-y-3 sm:pl-[52px]">
                  <p className="m-0 text-[15px] sm:text-base leading-relaxed text-ink whitespace-pre-wrap [overflow-wrap:anywhere] select-text">
                    {post.content}
                  </p>

                  {/* 添付写真 */}
                  {post.evidencePath && (
                    <BoardInlinePhoto
                      pathname={post.evidencePath}
                      token={token}
                      label={`${post.authorName}の学習写真`}
                      onOpenPreview={onOpenPreview}
                    />
                  )}

                  {/* リアクション行（1タップ❤️ ＋ その他絵文字 ＋ リアクション者アバター ＋ コメント開閉） */}
                  {!isHistoryOnly && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => void handleToggleReaction(post, '❤️')}
                        title={heartNames || 'いいね'}
                        aria-pressed={heartReacted}
                        aria-label={
                          heartUsers.length > 0
                            ? `いいね ${heartUsers.length}件（${heartNames}）`
                            : 'いいね'
                        }
                        className={`inline-flex h-9 min-w-9 items-center justify-center gap-1.5 px-3 rounded-full text-xs font-bold transition-all cursor-pointer active:scale-95 ${
                          heartReacted
                            ? 'bg-error-soft text-error-ink'
                            : 'bg-card-subtle text-muted hover:text-ink'
                        } ${popHeartPostId === post.id ? 'scale-110' : ''}`}
                      >
                        <Heart
                          size={15}
                          className={heartReacted ? 'fill-current text-error' : ''}
                          aria-hidden="true"
                        />
                        {heartUsers.length > 0 && (
                          <span className="font-numbers tabular-nums">{heartUsers.length}</span>
                        )}
                      </button>

                      {otherReactionEntries.map(([emoji, users]) => {
                        const reacted = users.includes(effectiveMyId);
                        const names = users
                          .map((id) => memberMap.get(id)?.displayName || 'メンバー')
                          .join('、');
                        return (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => void handleToggleReaction(post, emoji)}
                            title={names}
                            aria-pressed={reacted}
                            aria-label={`${emoji} ${users.length}件（${names}）`}
                            className={`inline-flex h-9 items-center gap-1.5 px-3 rounded-full text-xs font-bold transition-colors cursor-pointer active:scale-95 ${
                              reacted
                                ? 'bg-primary-soft text-primary-ink'
                                : 'bg-card-subtle text-ink hover:bg-line/40'
                            }`}
                          >
                            <span className="text-sm leading-none">{emoji}</span>
                            <span className="font-numbers tabular-nums">{users.length}</span>
                          </button>
                        );
                      })}

                      <button
                        type="button"
                        onClick={() =>
                          setOpenReactionForId((prev) => (prev === post.id ? null : post.id))
                        }
                        aria-expanded={isTrayOpen}
                        aria-label="リアクションを追加"
                        className={`inline-flex h-9 min-w-9 items-center justify-center rounded-full px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                          isTrayOpen
                            ? 'bg-card-subtle text-ink'
                            : 'text-muted hover:bg-card-subtle hover:text-ink'
                        }`}
                      >
                        <SmilePlus size={16} />
                      </button>

                      {uniqueReactorIds.length > 0 && (
                        <div
                          className="hidden sm:flex items-center -space-x-1.5 pl-1"
                          title={reactorSummaryLabel}
                          aria-label={`リアクションした人: ${reactorSummaryLabel}`}
                        >
                          {uniqueReactorIds.slice(0, 3).map((uid) => {
                            const m = memberMap.get(uid);
                            return (
                              <StudentAvatar
                                key={uid}
                                avatarUrl={m?.avatarUrl}
                                icon={m?.icon || 'book'}
                                color={m?.color || '#0057FF'}
                                name={m?.displayName || 'メンバー'}
                                size="xs"
                                shape="circle"
                                className="!ring-2 !ring-card"
                              />
                            );
                          })}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setOpenComposerForPost((prev) => ({
                            ...prev,
                            [post.id]: !(prev[post.id] || false),
                          }))
                        }
                        aria-expanded={isCommentAreaOpen}
                        aria-label={
                          activeComments.length > 0
                            ? `コメント ${activeComments.length}件`
                            : 'コメントする'
                        }
                        className="ml-auto inline-flex h-9 items-center gap-1.5 px-3 rounded-full text-xs font-semibold text-muted hover:bg-card-subtle hover:text-ink transition-colors cursor-pointer"
                      >
                        <MessageCircle size={15} />
                        <span className="font-numbers tabular-nums">
                          {activeComments.length > 0 ? activeComments.length : 'コメント'}
                        </span>
                      </button>
                    </div>
                  )}

                  {/* インライン絵文字トレイ */}
                  {!isHistoryOnly && isTrayOpen && (
                    <div
                      role="group"
                      aria-label="リアクションを選択"
                      className="inline-flex flex-wrap items-center gap-1 rounded-2xl bg-card-subtle p-1.5"
                    >
                      {BOARD_REACTIONS.map((emoji) => {
                        const reacted = Boolean(
                          post.reactions?.[emoji]?.includes(effectiveMyId)
                        );
                        return (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => void handleToggleReaction(post, emoji)}
                            aria-label={`${emoji}でリアクション`}
                            aria-pressed={reacted}
                            className={`grid size-10 place-items-center rounded-xl text-lg transition-transform hover:scale-110 active:scale-95 cursor-pointer ${
                              reacted ? 'bg-primary-soft' : 'hover:bg-card'
                            }`}
                          >
                            {emoji}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* コメント領域 */}
                  {isCommentAreaOpen && (
                    <div className="pt-2 space-y-3">
                      {hiddenCommentCount > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedComments((prev) => ({ ...prev, [post.id]: true }))
                          }
                          className="inline-flex items-center gap-1 text-xs font-bold text-primary-ink hover:underline cursor-pointer"
                        >
                          <ChevronDown size={14} />
                          <span>他 {hiddenCommentCount}件のコメントを表示</span>
                        </button>
                      )}

                      {visibleComments.length > 0 && (
                        <div className="space-y-3">
                          {visibleComments.map((comment) => {
                            const isMyComment = comment.authorId === effectiveMyId;
                            const isConfirming = confirmDeleteCommentId === comment.id;
                            return (
                              <div key={comment.id} className="flex items-start gap-2.5">
                                <StudentAvatar
                                  avatarUrl={comment.authorAvatarUrl}
                                  icon={comment.authorIcon}
                                  color={comment.authorColor}
                                  name={comment.authorName}
                                  size="xs"
                                  shape="circle"
                                  className="mt-0.5"
                                />
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2 min-h-[28px]">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleMentionCommentAuthor(post.id, comment.authorName)
                                      }
                                      className="text-xs font-bold text-ink hover:text-primary truncate max-w-[140px] cursor-pointer"
                                      title={`@${comment.authorName} に返信`}
                                    >
                                      {comment.authorName}
                                    </button>
                                    <span className="text-xs text-muted font-numbers shrink-0">
                                      {formatRelativeTime(comment.createdAt, today)}
                                    </span>
                                    {isMyComment && (
                                      <div className="ml-auto flex items-center gap-1 shrink-0">
                                        {isConfirming ? (
                                          <>
                                            <button
                                              type="button"
                                              onClick={() => void handleDeleteComment(post, comment)}
                                              className="h-8 px-2.5 rounded-full bg-error-soft text-error-ink text-xs font-bold cursor-pointer"
                                            >
                                              削除
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setConfirmDeleteCommentId(null)}
                                              className="h-8 px-2 rounded-full text-muted hover:text-ink text-xs font-semibold cursor-pointer"
                                            >
                                              やめる
                                            </button>
                                          </>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => setConfirmDeleteCommentId(comment.id)}
                                            className="grid size-8 place-items-center rounded-full text-muted/70 hover:text-error hover:bg-error-soft transition-colors cursor-pointer"
                                            title="コメントを削除"
                                            aria-label="コメントを削除"
                                          >
                                            <Trash2 size={14} />
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                  <p className="m-0 text-[13px] sm:text-sm leading-relaxed text-ink whitespace-pre-wrap [overflow-wrap:anywhere] select-text">
                                    {comment.text}
                                  </p>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* コメント入力欄 */}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleSubmitComment(post);
                        }}
                        className="flex items-center gap-2 pt-0.5"
                      >
                        <input
                          ref={(el) => {
                            commentInputRefs.current[post.id] = el;
                          }}
                          type="text"
                          value={draftValue}
                          onChange={(e) =>
                            setCommentDrafts((prev) => ({
                              ...prev,
                              [post.id]: e.target.value,
                            }))
                          }
                          maxLength={BOARD_MAX_COMMENT_LENGTH}
                          placeholder="コメントを追加…"
                          disabled={sendingCommentFor === post.id}
                          className="flex-1 min-w-0 h-10 rounded-full bg-card-subtle px-4 text-base sm:text-sm text-ink placeholder:text-muted-soft focus:outline-none focus:ring-2 focus:ring-primary/25 transition-shadow"
                        />
                        {draftValue.trim() && (
                          <button
                            type="submit"
                            disabled={sendingCommentFor === post.id}
                            className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-fill text-white hover:bg-primary-hover active:scale-95 transition-all cursor-pointer disabled:opacity-45"
                            aria-label="コメントを送信"
                          >
                            {sendingCommentFor === post.id ? (
                              <LoaderCircle size={15} className="animate-spin" />
                            ) : (
                              <Send size={15} />
                            )}
                          </button>
                        )}
                      </form>
                    </div>
                  )}
                </div>
              </article>
            );
          })}

          {prevBucketId || historyHasMore ? (
            <button
              type="button"
              onClick={() => void handleLoadOlder()}
              disabled={loadingOlder || quotaExceeded}
              className="mx-auto inline-flex h-11 items-center gap-2 px-6 rounded-full bg-card text-xs sm:text-sm font-bold text-ink hover:bg-card-subtle active:scale-95 transition-all cursor-pointer shadow-card disabled:opacity-45"
            >
              {loadingOlder && <LoaderCircle size={15} className="animate-spin" />}
              <span>{loadingOlder ? '読み込み中…' : 'もっと読み込む'}</span>
            </button>
          ) : (
            allPosts.length > 0 && (
              <p className="m-0 py-2 text-center text-xs text-muted">
                すべての記録を表示しました
              </p>
            )
          )}
        </div>
      )}
    </div>
  );
}

export default memo(BoardView);
