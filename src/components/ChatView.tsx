'use client';

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpCircle,
  Bell,
  CloudOff,
  LoaderCircle,
  MessageSquare,
  RefreshCw,
  Send,
  SmilePlus,
  Trash2,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import StudentAvatar from './StudentAvatar';
import { playAppSound } from './sounds';
import {
  CHAT_MAX_TEXT_LENGTH,
  CHAT_REACTIONS,
  type ChatMemberReadState,
  type ChatMessage,
  type ChatRoomSummary,
} from '../lib/chat-types';
import type { TimelineNotification } from '../lib/board-types';
import { hashTokenForStorage } from '../lib/offline-queue';
import {
  clearQuotaExceeded,
  inspectQuotaResponse,
  isQuotaExceededNow,
  useQuotaState,
} from '../lib/quota-state';

interface ChatViewProps {
  token: string;
  role: '生徒' | '先生';
  selectedStudentId?: string;
  onUnreadChange?: (hasUnread: boolean) => void;
  onOpenPost?: (postId: string) => void;
}

const CHAT_POLL_INTERVAL_MS = 30_000;
const CHAT_CACHE_PREFIX = 'homework_chat_cache_v1:';
const MAX_VISIBLE_READ_AVATARS = 5;

function loadCachedChatMessages(token: string, roomId: string): ChatMessage[] {
  if (typeof window === 'undefined' || !token || !roomId) return [];
  try {
    const raw = window.localStorage.getItem(
      `${CHAT_CACHE_PREFIX}${hashTokenForStorage(token)}:${roomId}`
    );
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as ChatMessage[]) : [];
  } catch {
    return [];
  }
}

function saveCachedChatMessages(token: string, roomId: string, messages: ChatMessage[]): void {
  if (typeof window === 'undefined' || !token || !roomId) return;
  try {
    window.localStorage.setItem(
      `${CHAT_CACHE_PREFIX}${hashTokenForStorage(token)}:${roomId}`,
      JSON.stringify(messages.slice(-60))
    );
  } catch {
    // ignore storage quota errors
  }
}

const CHAT_JST_TIME_FMT = new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'Asia/Tokyo',
  hour: '2-digit',
  minute: '2-digit',
});
const CHAT_JST_DAY_FMT = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' });
const CHAT_JST_WEEKDAY_FMT = new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'Asia/Tokyo',
  weekday: 'short',
});

function formatChatTime(iso: string): string {
  try {
    return CHAT_JST_TIME_FMT.format(new Date(iso));
  } catch {
    return '';
  }
}

function formatChatDayLabel(iso: string): string {
  try {
    const d = new Date(iso);
    const dayKey = CHAT_JST_DAY_FMT.format(d);
    const todayKey = CHAT_JST_DAY_FMT.format(new Date());
    if (dayKey === todayKey) return '今日';
    const y = new Date();
    y.setDate(y.getDate() - 1);
    const yesterdayKey = CHAT_JST_DAY_FMT.format(y);
    if (dayKey === yesterdayKey) return '昨日';
    const weekday = CHAT_JST_WEEKDAY_FMT.format(d);
    return `${Number(dayKey.slice(5, 7))}月${Number(dayKey.slice(8, 10))}日（${weekday}）`;
  } catch {
    return '';
  }
}

function jstDayKey(iso: string): string {
  try {
    return CHAT_JST_DAY_FMT.format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

function formatNotifTime(iso: string): string {
  try {
    const ts = Date.parse(iso);
    if (Number.isNaN(ts)) return '';
    const diffMin = Math.floor((Date.now() - ts) / 60_000);
    if (diffMin >= 0 && diffMin < 1) return 'たった今';
    if (diffMin >= 1 && diffMin < 60) return `${diffMin}分前`;
    const dayLabel = formatChatDayLabel(iso);
    const hm = formatChatTime(iso);
    return dayLabel === '今日' ? `今日 ${hm}` : `${dayLabel} ${hm}`;
  } catch {
    return '';
  }
}

function ChatView({
  token,
  role,
  selectedStudentId,
  onUnreadChange,
  onOpenPost,
}: ChatViewProps) {
  const { quotaExceeded } = useQuotaState();
  const [subTab, setSubTab] = useState<'chat' | 'notifications'>('chat');
  const [notifications, setNotifications] = useState<TimelineNotification[]>([]);
  const [notifLastReadAt, setNotifLastReadAt] = useState<string | null>(null);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [loadingNotifs, setLoadingNotifs] = useState(false);
  const autoSwitchedRef = useRef(false);

  const [rooms, setRooms] = useState<ChatRoomSummary[]>([]);
  const [myUserId, setMyUserId] = useState('');
  const [activeRoomId, setActiveRoomId] = useState('');
  const [loadingRooms, setLoadingRooms] = useState(true);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [archiveMessages, setArchiveMessages] = useState<ChatMessage[]>([]);
  const [prevBucketId, setPrevBucketId] = useState<string | null>(null);
  const [peerLastReadAt, setPeerLastReadAt] = useState<string | null>(null);
  const [myLastReadAt, setMyLastReadAt] = useState<string | null>(null);
  const [memberReadStates, setMemberReadStates] = useState<ChatMemberReadState[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const [draftText, setDraftText] = useState('');
  const [sending, setSending] = useState(false);
  const [openReactionForId, setOpenReactionForId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const listContainerRef = useRef<HTMLDivElement>(null);
  const roomsRef = useRef<ChatRoomSummary[]>([]);
  const myUserIdRef = useRef('');
  const myLastReadAtRef = useRef<string | null>(null);
  const unreadNotifCountRef = useRef(0);
  const lastRoomFetchAtRef = useRef(0);
  const roomSeqRef = useRef(0);
  const msgSeqRef = useRef(0);
  const shouldScrollBottomRef = useRef(false);

  useEffect(() => {
    roomsRef.current = rooms;
  }, [rooms]);

  useEffect(() => {
    myUserIdRef.current = myUserId;
  }, [myUserId]);

  useEffect(() => {
    myLastReadAtRef.current = myLastReadAt;
  }, [myLastReadAt]);

  useEffect(() => {
    unreadNotifCountRef.current = unreadNotifCount;
  }, [unreadNotifCount]);

  const scrollToBottom = useCallback(() => {
    const el = listContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, []);

  const emitUnreadSummary = useCallback(
    (nextRooms: ChatRoomSummary[], nextNotifUnread: number) => {
      onUnreadChange?.(nextRooms.some((r) => r.unread) || nextNotifUnread > 0);
    },
    [onUnreadChange]
  );

  const markNotificationsRead = useCallback(async () => {
    if (!token || isQuotaExceededNow()) return;
    try {
      const res = await fetch('/api/board', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'read-notifications' }),
      });
      const data = (await res.json().catch(() => null)) as { lastReadAt?: string } | null;
      if (res.ok && data?.lastReadAt) {
        setUnreadNotifCount(0);
        emitUnreadSummary(roomsRef.current, 0);
      }
    } catch {
      // ignore read failure
    }
  }, [token, emitUnreadSummary]);

  const fetchNotifications = useCallback(
    async (options: { markRead?: boolean } = {}) => {
      if (!token || isQuotaExceededNow()) return;
      setLoadingNotifs(true);
      try {
        const res = await fetch('/api/board?mode=notifications', {
          cache: 'no-store',
        });
        const data = (await res.json().catch(() => null)) as {
          items?: TimelineNotification[];
          unreadCount?: number;
          lastReadAt?: string | null;
          error?: string;
          code?: string;
          quotaExceeded?: boolean;
        } | null;

        if (!res.ok) {
          inspectQuotaResponse(res, data);
          return;
        }

        const nextItems = Array.isArray(data?.items) ? data.items : [];
        const nextUnread = typeof data?.unreadCount === 'number' ? data.unreadCount : 0;
        const nextLastReadAt = typeof data?.lastReadAt === 'string' ? data.lastReadAt : null;

        setNotifications(nextItems);
        setNotifLastReadAt(nextLastReadAt);
        setUnreadNotifCount(nextUnread);

        if (options.markRead && nextUnread > 0) {
          void markNotificationsRead();
        } else {
          emitUnreadSummary(roomsRef.current, nextUnread);
        }
      } catch {
        // ignore fetch error
      } finally {
        setLoadingNotifs(false);
      }
    },
    [token, markNotificationsRead, emitUnreadSummary]
  );

  const markRoomRead = useCallback(
    async (roomId: string) => {
      if (!token || !roomId || isQuotaExceededNow()) return;
      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'read', roomId }),
        });
        if (!res.ok) return;
        const data = (await res.json().catch(() => null)) as { lastReadAt?: string } | null;
        const readAt =
          typeof data?.lastReadAt === 'string' ? data.lastReadAt : new Date().toISOString();
        myLastReadAtRef.current = readAt;
        setMyLastReadAt(readAt);
        const actorId = myUserIdRef.current;
        if (actorId) {
          setMemberReadStates((prev) =>
            prev.map((member) =>
              member.userId === actorId ? { ...member, lastReadAt: readAt } : member
            )
          );
        }
        setRooms((prev) => {
          const next = prev.map((r) => (r.roomId === roomId ? { ...r, unread: false } : r));
          emitUnreadSummary(next, unreadNotifCountRef.current);
          return next;
        });
      } catch {
        // ignore read receipt failure
      }
    },
    [token, emitUnreadSummary]
  );

  const fetchRooms = useCallback(async () => {
    if (!token || isQuotaExceededNow()) {
      setLoadingRooms(false);
      return;
    }
    const seq = ++roomSeqRef.current;
    try {
      const res = await fetch('/api/chat?mode=rooms', {
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => null)) as {
        rooms?: ChatRoomSummary[];
        myUserId?: string;
        unreadNotificationCount?: number;
        hasUnreadNotifications?: boolean;
        error?: string;
        code?: string;
        quotaExceeded?: boolean;
      } | null;

      if (!res.ok) {
        if (inspectQuotaResponse(res, data)) {
          setError('データベースの利用上限に達しているため、チャット同期を一時停止しています。');
          return;
        }
        throw new Error(data?.error || 'チャット一覧を読み込めませんでした');
      }

      if (!data || seq !== roomSeqRef.current) return;
      clearQuotaExceeded();
      const nextRooms = Array.isArray(data.rooms) ? data.rooms : [];
      const nextNotifUnread =
        typeof data.unreadNotificationCount === 'number' ? data.unreadNotificationCount : 0;
      const hasRoomUnread = nextRooms.some((r) => r.unread);

      setRooms(nextRooms);
      setUnreadNotifCount(nextNotifUnread);
      if (data.myUserId) {
        myUserIdRef.current = data.myUserId;
        setMyUserId(data.myUserId);
      }
      emitUnreadSummary(nextRooms, nextNotifUnread);

      if (!autoSwitchedRef.current) {
        autoSwitchedRef.current = true;
        if (!hasRoomUnread && nextNotifUnread > 0) {
          setSubTab('notifications');
          void fetchNotifications({ markRead: true });
        }
      }

      setActiveRoomId((prev) => {
        if (prev && nextRooms.some((r) => r.roomId === prev)) return prev;
        if (role === '先生' && selectedStudentId) {
          const matchedDm = nextRooms.find((r) => r.roomId === `dm_${selectedStudentId}`);
          if (matchedDm) return matchedDm.roomId;
        }
        const firstUnread = nextRooms.find((r) => r.unread);
        return firstUnread?.roomId || nextRooms[0]?.roomId || '';
      });
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'チャット一覧を読み込めませんでした');
    } finally {
      setLoadingRooms(false);
    }
  }, [token, role, selectedStudentId, emitUnreadSummary, fetchNotifications]);

  const fetchLatestMessages = useCallback(
    async (roomId: string, options: { scrollOnLoad?: boolean; silent?: boolean } = {}) => {
      if (!token || !roomId) return;
      if (isQuotaExceededNow()) {
        const cached = loadCachedChatMessages(token, roomId);
        setMessages(cached);
        setLoadingMessages(false);
        return;
      }

      const seq = ++msgSeqRef.current;
      if (!options.silent) setLoadingMessages(true);
      try {
        const res = await fetch(
          `/api/chat?roomId=${encodeURIComponent(roomId)}&bucket=latest`,
          {
            cache: 'no-store',
          }
        );
        const data = (await res.json().catch(() => null)) as {
          messages?: ChatMessage[];
          prevBucketId?: string | null;
          peerLastReadAt?: string | null;
          myUserId?: string;
          myLastReadAt?: string | null;
          memberReads?: ChatMemberReadState[];
          error?: string;
          code?: string;
          quotaExceeded?: boolean;
        } | null;

        if (!res.ok) {
          if (inspectQuotaResponse(res, data)) {
            setMessages(loadCachedChatMessages(token, roomId));
            return;
          }
          throw new Error(data?.error || 'メッセージを読み込めませんでした');
        }

        if (!data || seq !== msgSeqRef.current) return;
        clearQuotaExceeded();
        const nextMessages = Array.isArray(data.messages) ? data.messages : [];
        setMessages(nextMessages);
        saveCachedChatMessages(token, roomId, nextMessages);
        setPrevBucketId(typeof data.prevBucketId === 'string' ? data.prevBucketId : null);
        setPeerLastReadAt(typeof data.peerLastReadAt === 'string' ? data.peerLastReadAt : null);
        if (data.myUserId) {
          myUserIdRef.current = data.myUserId;
          setMyUserId(data.myUserId);
        }
        const nextMyLastReadAt = typeof data.myLastReadAt === 'string' ? data.myLastReadAt : null;
        myLastReadAtRef.current = nextMyLastReadAt;
        setMyLastReadAt(nextMyLastReadAt);
        setMemberReadStates(Array.isArray(data.memberReads) ? data.memberReads : []);
        lastRoomFetchAtRef.current = Date.now();
        setError('');

        if (options.scrollOnLoad) {
          shouldScrollBottomRef.current = true;
        }

        // 他の人の新着メッセージを表示したら既読時刻を更新する（ルーム一覧の未読フラグに依存しない）
        const roomMeta = roomsRef.current.find((r) => r.roomId === roomId);
        const latestMessage = nextMessages[nextMessages.length - 1];
        const hasUnreadIncoming = Boolean(
          latestMessage &&
            latestMessage.senderId !== data.myUserId &&
            (!nextMyLastReadAt || latestMessage.createdAt > nextMyLastReadAt)
        );
        if (roomMeta?.unread || hasUnreadIncoming) {
          void markRoomRead(roomId);
        }
      } catch (e) {
        if (!options.silent) {
          setError(e instanceof Error ? e.message : 'メッセージを読み込めませんでした');
        }
      } finally {
        if (!options.silent) setLoadingMessages(false);
      }
    },
    [token, markRoomRead]
  );

  // 初回ルーム取得
  useEffect(() => {
    const id = window.setTimeout(() => {
      void fetchRooms();
    }, 0);
    return () => window.clearTimeout(id);
  }, [fetchRooms]);

  // ルーム切替時の読込＆キャッシュ復元
  useEffect(() => {
    if (!activeRoomId) return;
    const id = window.setTimeout(() => {
      setArchiveMessages([]);
      setOpenReactionForId(null);
      setPeerLastReadAt(null);
      setMyLastReadAt(null);
      setMemberReadStates([]);
      const cached = loadCachedChatMessages(token, activeRoomId);
      if (cached.length > 0) {
        setMessages(cached);
        shouldScrollBottomRef.current = true;
      } else {
        setMessages([]);
      }
      void fetchLatestMessages(activeRoomId, { scrollOnLoad: true });
    }, 0);
    return () => window.clearTimeout(id);
  }, [activeRoomId, token, fetchLatestMessages]);

  // スクロール位置追従
  useEffect(() => {
    if (shouldScrollBottomRef.current) {
      shouldScrollBottomRef.current = false;
      window.requestAnimationFrame(scrollToBottom);
    }
  }, [messages, scrollToBottom]);

  // 表示中のみ 30秒ごとの省エネ同期（上限到達・非表示時は停止）
  useEffect(() => {
    if (!activeRoomId || !token || quotaExceeded) return;
    const pollId = window.setInterval(() => {
      if (isQuotaExceededNow()) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      void fetchLatestMessages(activeRoomId, { silent: true });
    }, CHAT_POLL_INTERVAL_MS);

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && !isQuotaExceededNow()) {
        if (Date.now() - lastRoomFetchAtRef.current >= 10_000) {
          void fetchLatestMessages(activeRoomId, { silent: true });
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(pollId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [activeRoomId, token, quotaExceeded, fetchLatestMessages]);

  const activeRoom = useMemo(
    () => rooms.find((r) => r.roomId === activeRoomId) || null,
    [rooms, activeRoomId]
  );

  const combinedMessages = useMemo(() => {
    const seen = new Set<string>();
    const all: ChatMessage[] = [];
    for (const m of [...archiveMessages, ...messages]) {
      if (seen.has(m.id)) continue;
      seen.add(m.id);
      all.push(m);
    }
    return all;
  }, [archiveMessages, messages]);

  const handleLoadOlder = async () => {
    if (!activeRoomId || !prevBucketId || loadingOlder || isQuotaExceededNow()) return;
    setLoadingOlder(true);
    try {
      const res = await fetch(
        `/api/chat?roomId=${encodeURIComponent(activeRoomId)}&bucket=${encodeURIComponent(prevBucketId)}`,
        {
          cache: 'no-store',
        }
      );
      const data = (await res.json().catch(() => null)) as {
        messages?: ChatMessage[];
        prevBucketId?: string | null;
        error?: string;
        quotaExceeded?: boolean;
        code?: string;
      } | null;
      if (!res.ok) {
        inspectQuotaResponse(res, data);
        return;
      }
      const older = Array.isArray(data?.messages) ? data.messages : [];
      setArchiveMessages((prev) => [...older, ...prev]);
      setPrevBucketId(typeof data?.prevBucketId === 'string' ? data.prevBucketId : null);
    } catch {
      toast.error('過去のメッセージを読み込めませんでした');
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleSend = async () => {
    const text = draftText.trim();
    if (!activeRoomId || !text || sending || isQuotaExceededNow()) return;
    if (text.length > CHAT_MAX_TEXT_LENGTH) {
      toast.error(`${CHAT_MAX_TEXT_LENGTH}文字以内で入力してください`);
      return;
    }

    setSending(true);
    setError('');
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send', roomId: activeRoomId, text }),
      });
      const data = (await res.json().catch(() => null)) as {
        messages?: ChatMessage[];
        prevBucketId?: string | null;
        error?: string;
        quotaExceeded?: boolean;
        code?: string;
      } | null;

      if (!res.ok) {
        if (inspectQuotaResponse(res, data)) {
          toast.error('利用上限のため現在チャットを送信できません');
          return;
        }
        setError(data?.error || 'メッセージを送信できませんでした');
        return;
      }

      clearQuotaExceeded();
      setDraftText('');
      playAppSound('clasp');
      if (Array.isArray(data?.messages)) {
        setMessages(data.messages);
        saveCachedChatMessages(token, activeRoomId, data.messages);
        const sentMessage = data.messages[data.messages.length - 1];
        if (sentMessage) {
          myLastReadAtRef.current = sentMessage.createdAt;
          setMyLastReadAt(sentMessage.createdAt);
          const actorId = myUserIdRef.current;
          if (actorId) {
            setMemberReadStates((prev) =>
              prev.map((member) =>
                member.userId === actorId
                  ? { ...member, lastReadAt: sentMessage.createdAt }
                  : member
              )
            );
          }
        }
      }
      if (data && 'prevBucketId' in data) {
        setPrevBucketId(typeof data.prevBucketId === 'string' ? data.prevBucketId : null);
      }
      shouldScrollBottomRef.current = true;
      setRooms((prev) =>
        prev.map((r) =>
          r.roomId === activeRoomId
            ? {
                ...r,
                lastMessageText: text.slice(0, 80),
                lastMessageAt: new Date().toISOString(),
                unread: false,
              }
            : r
        )
      );
    } catch {
      setError('通信エラーが発生しました');
    } finally {
      setSending(false);
    }
  };

  const handleToggleReaction = async (messageId: string, emoji: string) => {
    if (!activeRoomId || isQuotaExceededNow()) return;
    setOpenReactionForId(null);
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'react',
          roomId: activeRoomId,
          bucketId: 'latest',
          messageId,
          emoji,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        messages?: ChatMessage[];
        quotaExceeded?: boolean;
        code?: string;
      } | null;
      if (!res.ok) {
        inspectQuotaResponse(res, data);
        return;
      }
      if (Array.isArray(data?.messages)) {
        setMessages(data.messages);
        saveCachedChatMessages(token, activeRoomId, data.messages);
      }
    } catch {
      // ignore transient error
    }
  };

  const handleDeleteMessage = async (messageId: string) => {
    if (!activeRoomId || isQuotaExceededNow()) return;
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'delete',
          roomId: activeRoomId,
          bucketId: 'latest',
          messageId,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        messages?: ChatMessage[];
        error?: string;
        quotaExceeded?: boolean;
        code?: string;
      } | null;
      if (!res.ok) {
        inspectQuotaResponse(res, data);
        toast.error(data?.error || '削除できませんでした');
        return;
      }
      playAppSound('erase');
      if (Array.isArray(data?.messages)) {
        setMessages(data.messages);
        saveCachedChatMessages(token, activeRoomId, data.messages);
      }
    } catch {
      toast.error('通信エラーが発生しました');
    }
  };

  if (loadingRooms && rooms.length === 0) {
    return (
      <div className="rounded-2xl bg-card p-10 shadow-card flex items-center justify-center gap-2 text-sm text-muted">
        <LoaderCircle size={18} className="animate-spin text-primary" />
        <span>チャットを読み込んでいます…</span>
      </div>
    );
  }

  const showSidebar = rooms.length > 1;
  const hasChatUnread = rooms.some((r) => r.unread);

  return (
    <div className="max-w-3xl mx-auto w-full space-y-4">
      {/* クラスチャット / 通知 切替（枠線なし） */}
      <div className="flex items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-full bg-card p-1 shadow-subtle">
          <button
            type="button"
            onClick={() => setSubTab('chat')}
            className={`inline-flex h-9 items-center gap-1.5 px-4 rounded-full text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
              subTab === 'chat'
                ? 'bg-card-subtle text-ink'
                : 'text-muted hover:text-ink'
            }`}
          >
            <MessageSquare size={14} />
            <span>クラスチャット</span>
            {hasChatUnread && subTab !== 'chat' && (
              <span className="size-2 rounded-full bg-danger shrink-0" aria-label="未読あり" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('notifications');
              void fetchNotifications({ markRead: true });
            }}
            className={`inline-flex h-9 items-center gap-1.5 px-4 rounded-full text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
              subTab === 'notifications'
                ? 'bg-card-subtle text-ink'
                : 'text-muted hover:text-ink'
            }`}
          >
            <Bell size={14} />
            <span>通知</span>
            {unreadNotifCount > 0 && (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1.5 text-[11px] font-bold font-numbers text-white">
                {unreadNotifCount}
              </span>
            )}
          </button>
        </div>

        {subTab === 'notifications' && (
          <button
            type="button"
            onClick={() => void fetchNotifications({ markRead: true })}
            disabled={loadingNotifs || quotaExceeded}
            className="grid size-9 place-items-center rounded-full text-muted hover:text-ink hover:bg-card transition-colors cursor-pointer disabled:opacity-40"
            title="通知を更新"
            aria-label="通知を更新"
          >
            <RefreshCw size={15} className={loadingNotifs ? 'animate-spin' : ''} />
          </button>
        )}
      </div>

      {subTab === 'notifications' ? (
        <section className="rounded-2xl bg-card p-4 sm:p-5 shadow-card">
          {loadingNotifs && notifications.length === 0 ? (
            <div className="py-12 flex items-center justify-center gap-2 text-sm text-muted">
              <LoaderCircle size={18} className="animate-spin text-primary" />
              <span>通知を読み込んでいます…</span>
            </div>
          ) : notifications.length === 0 ? (
            <div className="py-14 text-center space-y-2">
              <Bell size={28} className="mx-auto text-muted/40" />
              <p className="m-0 text-sm font-bold text-ink">通知はまだありません</p>
              <p className="m-0 text-xs text-muted">
                タイムラインの投稿にコメントやメンションが届くとここに表示されます。
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {notifications.map((item) => {
                const isUnread = !notifLastReadAt || item.createdAt > notifLastReadAt;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenPost?.(item.postId)}
                    className="w-full text-left flex items-start gap-3 rounded-xl p-3 sm:p-3.5 transition-colors hover:bg-card-subtle cursor-pointer"
                  >
                    <StudentAvatar
                      avatarUrl={item.actorAvatarUrl}
                      icon={item.actorIcon}
                      color={item.actorColor}
                      name={item.actorName}
                      size="sm"
                      shape="circle"
                      className="mt-0.5"
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="m-0 text-xs sm:text-sm text-ink truncate">
                          <span className="font-bold">{item.actorName}</span>
                          <span className="text-muted">
                            {item.type === 'mention'
                              ? ' があなたにメンションしました'
                              : ' があなたの投稿にコメントしました'}
                          </span>
                        </p>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-xs text-muted font-numbers">
                            {formatNotifTime(item.createdAt)}
                          </span>
                          {isUnread && (
                            <span
                              className="size-2 rounded-full bg-primary shrink-0"
                              aria-label="未読"
                            />
                          )}
                        </div>
                      </div>
                      <p className="m-0 text-xs sm:text-sm text-ink leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
                        {item.commentText}
                      </p>
                      {item.postSnippet && (
                        <p className="m-0 mt-1 rounded-xl bg-card-subtle px-3 py-1.5 text-xs text-muted truncate">
                          {item.postSnippet}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      ) : (
      <div className={showSidebar ? 'grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] gap-4 items-start' : 'w-full'}>
      {/* 左側：ルーム一覧（複数ルームがある場合のみ表示） */}
      {showSidebar && (
      <aside className="rounded-2xl bg-card p-3 shadow-card space-y-2">
        <div className="flex items-center justify-between px-1 pb-1">
          <h2 className="m-0 text-xs font-extrabold text-muted uppercase tracking-wider flex items-center gap-1.5">
            <MessageSquare size={13} className="text-primary" />
            <span>トークルーム</span>
          </h2>
          <button
            type="button"
            onClick={() => {
              void fetchRooms();
              if (activeRoomId) void fetchLatestMessages(activeRoomId);
            }}
            disabled={quotaExceeded}
            className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-card-subtle transition-colors cursor-pointer disabled:opacity-40"
            title="最新の状態に更新"
            aria-label="チャットを更新"
          >
            <RefreshCw size={13} />
          </button>
        </div>

        <div className="flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-x-visible pb-1 lg:pb-0">
          {rooms.map((room) => {
            const active = room.roomId === activeRoomId;
            return (
              <button
                key={room.roomId}
                type="button"
                onClick={() => setActiveRoomId(room.roomId)}
                className={`relative flex items-center gap-2.5 p-2.5 rounded-xl text-left transition-all cursor-pointer shrink-0 lg:shrink lg:w-full min-w-[180px] lg:min-w-0 ${
                  active
                    ? 'bg-primary text-white shadow-subtle'
                    : 'bg-card-subtle/60 hover:bg-card-subtle text-ink'
                }`}
              >
                {room.type === 'group' ? (
                  <span
                    className={`grid size-8 shrink-0 place-items-center rounded-full ${
                      active ? 'bg-white/20 text-white' : 'bg-primary-soft text-primary'
                    }`}
                  >
                    <Users size={15} />
                  </span>
                ) : (
                  <StudentAvatar
                    avatarUrl={room.avatarUrl}
                    icon={room.icon}
                    color={room.color}
                    name={room.title}
                    size="sm"
                    shape="circle"
                    className={active ? '!ring-white/60' : ''}
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-bold truncate">{room.title}</span>
                    {room.unread && !active && (
                      <span
                        className="size-2 rounded-full bg-danger shrink-0"
                        aria-label="未読あり"
                      />
                    )}
                  </div>
                  <p
                    className={`m-0 text-[11px] truncate ${
                      active ? 'text-white/80' : 'text-muted'
                    }`}
                  >
                    {room.lastMessageText || room.subtitle || 'メッセージはまだありません'}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </aside>
      )}

      {/* 右側：メッセージスレッド＋入力フォーム */}
      <section className="rounded-2xl bg-card shadow-card flex flex-col h-[68vh] min-h-[440px] max-h-[720px] overflow-hidden">
        {/* ルームヘッダー */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-line/70 flex items-center justify-between gap-3 bg-card-subtle/30">
          <div className="min-w-0">
            <h3 className="m-0 text-sm sm:text-base font-extrabold text-ink truncate">
              {activeRoom?.title || 'クラスチャット'}
            </h3>
            <p className="m-0 text-[11px] text-muted truncate">
              {activeRoom?.subtitle || ''}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {quotaExceeded && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[11px] font-bold shrink-0">
                <CloudOff size={12} />
                送信停止中
              </span>
            )}
            {!showSidebar && (
              <button
                type="button"
                onClick={() => {
                  void fetchRooms();
                  if (activeRoomId) void fetchLatestMessages(activeRoomId);
                }}
                disabled={quotaExceeded}
                className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-card-subtle transition-colors cursor-pointer disabled:opacity-40"
                title="最新の状態に更新"
                aria-label="チャットを更新"
              >
                <RefreshCw size={14} />
              </button>
            )}
          </div>
        </div>

        {/* メッセージ表示エリア */}
        <div
          ref={listContainerRef}
          className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-3"
        >
          {prevBucketId && (
            <div className="flex justify-center pb-2">
              <button
                type="button"
                onClick={() => void handleLoadOlder()}
                disabled={loadingOlder || quotaExceeded}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-card-subtle hover:bg-line/50 text-xs font-bold text-primary-ink transition-colors cursor-pointer disabled:opacity-50"
              >
                {loadingOlder ? (
                  <LoaderCircle size={13} className="animate-spin" />
                ) : (
                  <ArrowUpCircle size={13} />
                )}
                <span>{loadingOlder ? '読み込み中…' : '過去のメッセージを読み込む'}</span>
              </button>
            </div>
          )}

          {loadingMessages && combinedMessages.length === 0 ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-muted">
              <LoaderCircle size={16} className="animate-spin text-primary" />
              <span>メッセージを読み込み中…</span>
            </div>
          ) : combinedMessages.length === 0 ? (
            <div className="py-14 text-center space-y-2">
              <MessageSquare size={28} className="mx-auto text-muted/40" />
              <p className="m-0 text-sm font-bold text-ink">まだメッセージがありません</p>
              <p className="m-0 text-xs text-muted">
                今日の目標や勉強報告をメンバーのみんなにシェアしてみよう！
              </p>
            </div>
          ) : (
            combinedMessages.map((msg, idx) => {
              const isMine = msg.senderId === myUserId;
              const prevMsg = idx > 0 ? combinedMessages[idx - 1] : null;
              const showDateDivider =
                !prevMsg || jstDayKey(prevMsg.createdAt) !== jstDayKey(msg.createdAt);
              const reactionEntries = Object.entries(msg.reactions || {}).filter(
                ([, users]) => Array.isArray(users) && users.length > 0
              );
              const isReadInDm =
                activeRoom?.type === 'dm' &&
                isMine &&
                !msg.deleted &&
                Boolean(peerLastReadAt && msg.createdAt <= peerLastReadAt);
              const readReceivers =
                activeRoom?.type === 'group' && isMine && !msg.deleted
                  ? memberReadStates
                      .filter(
                        (member) =>
                          member.userId !== myUserId &&
                          Boolean(member.lastReadAt && member.lastReadAt >= msg.createdAt)
                      )
                      .sort((a, b) => (a.lastReadAt || '').localeCompare(b.lastReadAt || ''))
                  : [];
              const visibleReadReceivers = readReceivers.slice(0, MAX_VISIBLE_READ_AVATARS);
              const hiddenReadReceiverCount = readReceivers.length - visibleReadReceivers.length;
              const readReceiverNames = readReceivers.map((member) => member.name).join('、');

              return (
                <div key={msg.id} className="space-y-2 cv-chat-item">
                  {showDateDivider && (
                    <div className="flex justify-center py-1">
                      <span className="px-3 py-0.5 rounded-full bg-card-subtle text-[11px] font-bold text-muted">
                        {formatChatDayLabel(msg.createdAt)}
                      </span>
                    </div>
                  )}

                  <div
                    className={`flex items-end gap-2 ${
                      isMine ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    {!isMine && (
                      <StudentAvatar
                        avatarUrl={msg.senderAvatarUrl}
                        icon={msg.senderIcon}
                        color={msg.senderColor}
                        name={msg.senderName}
                        size="sm"
                        shape="circle"
                        className="mb-1 shrink-0"
                      />
                    )}

                    <div
                      className={`max-w-[82%] sm:max-w-[70%] flex flex-col ${
                        isMine ? 'items-end' : 'items-start'
                      }`}
                    >
                      {!isMine && (
                        <div className="flex items-center gap-1.5 mb-0.5 px-1">
                          <span className="text-[11px] font-bold text-ink">{msg.senderName}</span>
                          {msg.senderRole === 'teacher' && (
                            <span className="px-1.5 py-0.5 rounded bg-primary-soft text-primary-ink text-[11px] font-extrabold">
                              先生
                            </span>
                          )}
                        </div>
                      )}

                      <div className={`group flex items-end gap-1.5 ${isMine ? 'flex-row-reverse' : 'flex-row'}`}>
                        {msg.deleted ? (
                          <div className="px-3.5 py-2 rounded-2xl border border-line/70 bg-card-subtle/40 text-xs italic text-muted">
                            メッセージは取り消されました
                          </div>
                        ) : (
                          <div
                            className={`px-3.5 py-2.5 rounded-2xl text-xs sm:text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere] select-text shadow-subtle ${
                              isMine
                                ? 'bg-primary-fill text-white rounded-br-sm'
                                : 'bg-card-subtle text-ink rounded-bl-sm'
                            }`}
                          >
                            {msg.text}
                          </div>
                        )}

                        <div className="flex flex-col items-end shrink-0 gap-0.5 pb-0.5">
                          {isReadInDm && (
                            <span className="text-[11px] font-bold text-primary-ink">既読</span>
                          )}
                          <span className="text-[11px] font-numbers text-muted tabular-nums">
                            {formatChatTime(msg.createdAt)}
                          </span>
                        </div>
                      </div>

                      {readReceivers.length > 0 && (
                        <div
                          className="mt-1 flex items-center justify-end gap-1 pl-1"
                          title={`既読: ${readReceiverNames}`}
                          aria-label={`既読: ${readReceiverNames}`}
                        >
                          <span className="text-[10px] font-bold text-primary-ink leading-none">
                            既読
                          </span>
                          <span className="flex items-center -space-x-1">
                            {visibleReadReceivers.map((member) => (
                              <StudentAvatar
                                key={member.userId}
                                avatarUrl={member.avatarUrl}
                                icon={member.icon}
                                color={member.color}
                                name={member.name}
                                size="xs"
                                shape="circle"
                                className="!size-[18px] !text-[9px] !ring-1"
                              />
                            ))}
                          </span>
                          {hiddenReadReceiverCount > 0 && (
                            <span className="text-[10px] font-bold text-muted font-numbers leading-none">
                              +{hiddenReadReceiverCount}
                            </span>
                          )}
                        </div>
                      )}

                      {/* リアクション＆操作行 */}
                      {!msg.deleted && (
                        <div className="mt-1 flex flex-wrap items-center gap-1 px-0.5">
                          {reactionEntries.map(([emoji, users]) => {
                            const reacted = users.includes(myUserId);
                            return (
                              <button
                                key={emoji}
                                type="button"
                                disabled={quotaExceeded}
                                onClick={() => void handleToggleReaction(msg.id, emoji)}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-numbers font-bold border transition-all cursor-pointer disabled:opacity-50 ${
                                  reacted
                                    ? 'border-primary/40 bg-primary-soft text-primary-ink'
                                    : 'border-line/70 bg-card text-muted hover:text-ink'
                                }`}
                              >
                                <span>{emoji}</span>
                                <span>{users.length}</span>
                              </button>
                            );
                          })}

                          <button
                            type="button"
                            disabled={quotaExceeded}
                            onClick={() =>
                              setOpenReactionForId((cur) => (cur === msg.id ? null : msg.id))
                            }
                            className="grid size-8 sm:size-7 place-items-center rounded-full text-muted hover:text-ink hover:bg-card-subtle active:scale-95 transition-all cursor-pointer disabled:opacity-40"
                            title="リアクションを追加"
                            aria-label="リアクションを追加"
                          >
                            <SmilePlus size={14} />
                          </button>

                          {(isMine || role === '先生') && (
                            <button
                              type="button"
                              disabled={quotaExceeded}
                              onClick={() => void handleDeleteMessage(msg.id)}
                              className="grid size-8 sm:size-7 place-items-center rounded-full text-muted hover:text-danger hover:bg-error-soft active:scale-95 transition-all cursor-pointer disabled:opacity-40"
                              title="メッセージを取り消す"
                              aria-label="メッセージを取り消す"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      )}

                      {openReactionForId === msg.id && !msg.deleted && (
                        <div className="mt-1 inline-flex items-center gap-1 rounded-full border border-line bg-card-elevated px-2 py-1 shadow-card">
                          {CHAT_REACTIONS.map((emoji) => (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => void handleToggleReaction(msg.id, emoji)}
                              className="size-9 grid place-items-center rounded-full hover:bg-card-subtle text-base transition-transform hover:scale-115 active:scale-95 cursor-pointer"
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* エラー表示 */}
        {error && (
          <div className="px-4 py-2 bg-danger/10 border-t border-danger/25 text-xs font-semibold text-danger">
            {error}
          </div>
        )}

        {/* メッセージ入力バー */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="p-3 sm:p-4 border-t border-line/70 bg-card-subtle/30 flex items-end gap-2"
        >
          <textarea
            rows={1}
            maxLength={CHAT_MAX_TEXT_LENGTH}
            value={draftText}
            disabled={sending || quotaExceeded || !activeRoomId}
            onChange={(e) => setDraftText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder={
              quotaExceeded
                ? 'データベース利用上限のため送信を一時停止しています'
                : 'メッセージを入力（Ctrl+Enterで送信）'
            }
            className="flex-1 resize-none rounded-2xl border border-line bg-card px-3.5 py-2.5 text-xs sm:text-sm text-ink placeholder:text-muted-soft focus:outline-none focus:border-primary shadow-subtle min-h-[42px] max-h-28 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={sending || quotaExceeded || !draftText.trim() || !activeRoomId}
            className="inline-flex items-center justify-center gap-1.5 h-[42px] px-4 rounded-2xl bg-primary text-white text-xs sm:text-sm font-bold shadow-subtle hover:bg-primary-hover active:scale-95 transition-all cursor-pointer disabled:opacity-45 shrink-0"
          >
            {sending ? <LoaderCircle size={15} className="animate-spin" /> : <Send size={15} />}
            <span className="hidden sm:inline">送信</span>
          </button>
        </form>
      </section>
    </div>
      )}
    </div>
  );
}

export default memo(ChatView);
