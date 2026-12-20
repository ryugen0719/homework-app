import { NextRequest, NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { isFirestoreQuotaError, quotaExceededResponse } from '../../../lib/firestore-quota';
import {
  authenticateOrQuota,
  database,
  DEFAULT_STUDENT_COLORS,
  DEFAULT_STUDENT_ICONS,
  getStudentsForTeacher,
  getTeacherCredentials,
  resolveTeacherGroupId,
  type AuthIdentity,
} from '../../../lib/homework-server';
import {
  appendMessageWithRotation,
  CHAT_BUCKET_LIMIT,
  CHAT_MAX_TEXT_LENGTH,
  isAllowedReaction,
  toggleReactionOnMessages,
  type ChatBucketDoc,
  type ChatMessage,
  type ChatRoomSummary,
  type ChatRoomType,
} from '../../../lib/chat-types';
import {
  getCachedChatRooms,
  invalidateChatCache,
  setCachedChatRooms,
} from '../../../lib/server-cache';
import { getTimelineNotifications, resolveBoardId } from '../../../lib/board-server';

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

function respondError(message: string, status = 400) {
  return json({ error: message }, status);
}

type ChatActor = {
  userId: string;
  role: 'teacher' | 'student';
  teacherId: string;
  studentId?: string;
  name: string;
  color: string;
  icon: string;
  avatarUrl: string;
};

function parseRoomId(roomId: string): { type: ChatRoomType; targetId: string } | null {
  const dmMatch = /^dm_([a-zA-Z0-9_-]{1,64})$/.exec(roomId);
  if (dmMatch) return { type: 'dm', targetId: dmMatch[1] };
  const groupMatch = /^group_([a-zA-Z0-9_-]{1,64})$/.exec(roomId);
  if (groupMatch) return { type: 'group', targetId: groupMatch[1] };
  return null;
}

function isValidBucketId(bucketId: string): boolean {
  return bucketId === 'latest' || /^archive_\d{6}$/.test(bucketId);
}

async function resolveActor(
  db: FirebaseFirestore.Firestore,
  auth: AuthIdentity
): Promise<ChatActor> {
  if (auth.role === 'teacher') {
    const teacher = getTeacherCredentials();
    return {
      userId: `teacher:${auth.teacherId}`,
      role: 'teacher',
      teacherId: auth.teacherId,
      name: teacher.name,
      color: DEFAULT_STUDENT_COLORS[0],
      icon: 'crown',
      avatarUrl: '',
    };
  }

  const sDoc = await db.collection('students').doc(auth.studentId).get();
  const sData = sDoc.exists ? sDoc.data() || {} : {};
  return {
    userId: `student:${auth.studentId}`,
    role: 'student',
    teacherId: (sData.teacherId as string) || auth.teacherId || 'default-teacher',
    studentId: auth.studentId,
    name: (sData.displayName as string) || (sData.name as string) || '生徒',
    color: (sData.color as string) || DEFAULT_STUDENT_COLORS[0],
    icon: (sData.icon as string) || DEFAULT_STUDENT_ICONS[0],
    avatarUrl: (sData.avatarUrl as string) || '',
  };
}

async function authorizeRoom(
  db: FirebaseFirestore.Firestore,
  auth: AuthIdentity,
  teacherId: string,
  roomId: string
): Promise<{ type: ChatRoomType; targetId: string; peerUserId?: string } | null> {
  const parsed = parseRoomId(roomId);
  if (!parsed) return null;

  if (parsed.type === 'dm') {
    if (auth.role === 'student') {
      if (parsed.targetId !== auth.studentId) return null;
      return { ...parsed, peerUserId: `teacher:${teacherId}` };
    }
    const sDoc = await db.collection('students').doc(parsed.targetId).get();
    if (!sDoc.exists && parsed.targetId !== 'default-student') return null;
    const sTeacher = (sDoc.data()?.teacherId as string) || 'default-teacher';
    if (sTeacher !== auth.teacherId) return null;
    return { ...parsed, peerUserId: `student:${parsed.targetId}` };
  }

  // group room
  const expectedGroupId = await resolveTeacherGroupId(db, teacherId);
  const defaultFallbackId = `default_${teacherId}`;
  if (parsed.targetId === expectedGroupId || (!expectedGroupId && parsed.targetId === defaultFallbackId)) {
    return parsed;
  }
  if (auth.role === 'student') {
    const memberSnap = await db
      .collection('groups')
      .doc(parsed.targetId)
      .collection('members')
      .doc(auth.studentId)
      .get();
    if (memberSnap.exists && memberSnap.data()?.status !== 'suspended') {
      return parsed;
    }
  }
  return null;
}

export async function GET(request: NextRequest) {
  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth) return respondError('認証が必要です', 401);

  try {
    const db = database();
    const url = new URL(request.url);
    const mode = url.searchParams.get('mode');
    const roomId = url.searchParams.get('roomId') || '';
    const bucketId = url.searchParams.get('bucket') || 'latest';

    const actor = await resolveActor(db, auth);

    // 1. ルーム一覧取得（15秒キャッシュ付き）
    if (mode === 'rooms' || !roomId) {
      const cacheKey = `${actor.userId}:${actor.teacherId}`;
      const cached = getCachedChatRooms<{
        rooms: ChatRoomSummary[];
        myUserId: string;
        unreadNotificationCount: number;
        hasUnreadNotifications: boolean;
      }>(cacheKey);
      if (cached) {
        return json(cached);
      }

      const groupId = await resolveTeacherGroupId(db, actor.teacherId);
      const groupRoomId = groupId ? `group_${groupId}` : `group_default_${actor.teacherId}`;

      const roomDefs: Array<{
        roomId: string;
        type: ChatRoomType;
        title: string;
        subtitle: string;
        studentId?: string;
        avatarUrl?: string;
        color?: string;
        icon?: string;
        peerUserId?: string;
      }> = [
        {
          roomId: groupRoomId,
          type: 'group',
          title: 'クラスチャット',
          subtitle: 'メンバー全員の共有トーク',
          color: '#0057FF',
          icon: 'users',
        },
      ];

      if (auth.role === 'teacher') {
        const students = await getStudentsForTeacher(auth.teacherId);
        for (const s of students) {
          if (s.status === 'suspended') continue;
          roomDefs.push({
            roomId: `dm_${s.id}`,
            type: 'dm',
            title: s.displayName || s.name,
            subtitle: `${s.name}との1対1チャット`,
            studentId: s.id,
            avatarUrl: s.avatarUrl || '',
            color: s.color || DEFAULT_STUDENT_COLORS[0],
            icon: s.icon || DEFAULT_STUDENT_ICONS[0],
            peerUserId: `student:${s.id}`,
          });
        }
      }

      const roomDocs = await Promise.all(
        roomDefs.map((def) => db.collection('chatRooms').doc(def.roomId).get())
      );

      const rooms: ChatRoomSummary[] = roomDefs.map((def, index) => {
        const snap = roomDocs[index];
        const data = snap.exists ? snap.data() || {} : {};
        const lastMessageAt = typeof data.lastMessageAt === 'string' ? data.lastMessageAt : undefined;
        const lastMessageSenderId = typeof data.lastMessageSenderId === 'string' ? data.lastMessageSenderId : '';
        const lastReadMap =
          data.lastReadAtByUser && typeof data.lastReadAtByUser === 'object'
            ? (data.lastReadAtByUser as Record<string, string>)
            : {};
        const myLastReadAt = lastReadMap[actor.userId] || null;
        const peerLastReadAt = def.peerUserId ? lastReadMap[def.peerUserId] || null : null;

        const unread = Boolean(
          lastMessageAt &&
            lastMessageSenderId !== actor.userId &&
            (!myLastReadAt || lastMessageAt > myLastReadAt)
        );

        return {
          roomId: def.roomId,
          type: def.type,
          title: def.title,
          subtitle: def.subtitle,
          ...(def.studentId ? { studentId: def.studentId } : {}),
          ...(def.avatarUrl ? { avatarUrl: def.avatarUrl } : {}),
          color: def.color,
          icon: def.icon,
          lastMessageText: typeof data.lastMessageText === 'string' ? data.lastMessageText : undefined,
          lastMessageSender: typeof data.lastMessageSenderName === 'string' ? data.lastMessageSenderName : undefined,
          lastMessageAt,
          unread,
          peerLastReadAt,
          myLastReadAt,
        };
      });

      let unreadNotificationCount = 0;
      if (auth.role === 'student') {
        try {
          const boardId = await resolveBoardId(db, actor.teacherId);
          const notif = await getTimelineNotifications(db, boardId, auth.studentId);
          unreadNotificationCount = notif.unreadCount;
        } catch {
          // ignore notification read error
        }
      }

      const payload = {
        rooms,
        myUserId: actor.userId,
        unreadNotificationCount,
        hasUnreadNotifications: unreadNotificationCount > 0,
      };
      setCachedChatRooms(cacheKey, payload);
      return json(payload);
    }

    // 2. 指定ルームのバケット読込（1〜2 reads）
    if (!isValidBucketId(bucketId)) {
      return respondError('バケット指定を確認してください', 400);
    }

    const authorized = await authorizeRoom(db, auth, actor.teacherId, roomId);
    if (!authorized) return respondError('このチャットにはアクセスできません', 403);

    const roomRef = db.collection('chatRooms').doc(roomId);
    const bucketRef = roomRef.collection('buckets').doc(bucketId);
    const [roomSnap, bucketSnap] = await Promise.all([roomRef.get(), bucketRef.get()]);

    const roomData = roomSnap.exists ? roomSnap.data() || {} : {};
    const lastReadMap =
      roomData.lastReadAtByUser && typeof roomData.lastReadAtByUser === 'object'
        ? (roomData.lastReadAtByUser as Record<string, string>)
        : {};
    const peerLastReadAt = authorized.peerUserId ? lastReadMap[authorized.peerUserId] || null : null;

    const bucketData = bucketSnap.exists ? (bucketSnap.data() as Partial<ChatBucketDoc>) || {} : {};
    const messages = Array.isArray(bucketData.messages) ? bucketData.messages : [];
    const prevBucketId = typeof bucketData.prevBucketId === 'string' ? bucketData.prevBucketId : null;

    return json({
      roomId,
      bucketId,
      messages,
      prevBucketId,
      peerLastReadAt,
      myUserId: actor.userId,
    });
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return respondError('チャットを読み込めませんでした', 503);
  }
}

export async function POST(request: NextRequest) {
  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth) return respondError('認証が必要です', 401);

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return respondError('リクエスト形式を確認してください', 400);
  }

  const action = typeof body.action === 'string' ? body.action : '';
  const roomId = typeof body.roomId === 'string' ? body.roomId : '';
  const bucketId = typeof body.bucketId === 'string' && isValidBucketId(body.bucketId) ? body.bucketId : 'latest';

  if (!roomId) return respondError('チャットルームを指定してください', 400);

  try {
    const db = database();
    const actor = await resolveActor(db, auth);
    const authorized = await authorizeRoom(db, auth, actor.teacherId, roomId);
    if (!authorized) return respondError('このチャットを操作する権限がありません', 403);

    const roomRef = db.collection('chatRooms').doc(roomId);
    const nowIso = new Date().toISOString();

    if (action === 'send') {
      const rawText = typeof body.text === 'string' ? body.text.trim() : '';
      if (!rawText || rawText.length > CHAT_MAX_TEXT_LENGTH) {
        return respondError(`メッセージは1〜${CHAT_MAX_TEXT_LENGTH}文字で入力してください`, 400);
      }

      const latestRef = roomRef.collection('buckets').doc('latest');
      const archiveId = `archive_${nowIso.slice(0, 7).replace('-', '')}`;
      const archiveRef = roomRef.collection('buckets').doc(archiveId);

      const newMessage: ChatMessage = {
        id: crypto.randomUUID(),
        senderId: actor.userId,
        senderRole: actor.role,
        senderName: actor.name,
        senderColor: actor.color,
        senderIcon: actor.icon,
        ...(actor.avatarUrl ? { senderAvatarUrl: actor.avatarUrl } : {}),
        text: rawText,
        createdAt: nowIso,
        reactions: {},
      };

      const result = await db.runTransaction(async (tx) => {
        const [roomSnap, latestSnap] = await Promise.all([tx.get(roomRef), tx.get(latestRef)]);
        const latestData = latestSnap.exists ? (latestSnap.data() as Partial<ChatBucketDoc>) || {} : {};
        const currentMessages = Array.isArray(latestData.messages) ? latestData.messages : [];
        const currentPrevBucketId =
          typeof latestData.prevBucketId === 'string' ? latestData.prevBucketId : null;

        const { latestMessages, overflowMessages } = appendMessageWithRotation(
          currentMessages,
          newMessage,
          CHAT_BUCKET_LIMIT
        );

        let nextPrevBucketId = currentPrevBucketId;
        if (overflowMessages.length > 0) {
          const archiveSnap = await tx.get(archiveRef);
          const archiveData = archiveSnap.exists ? (archiveSnap.data() as Partial<ChatBucketDoc>) || {} : {};
          const existingArchive = Array.isArray(archiveData.messages) ? archiveData.messages : [];
          tx.set(archiveRef, {
            roomId,
            bucketId: archiveId,
            messages: [...existingArchive, ...overflowMessages],
            prevBucketId: archiveData.prevBucketId ?? currentPrevBucketId,
            updatedAt: nowIso,
          } satisfies ChatBucketDoc);
          nextPrevBucketId = archiveId;
        }

        tx.set(latestRef, {
          roomId,
          bucketId: 'latest',
          messages: latestMessages,
          prevBucketId: nextPrevBucketId,
          updatedAt: nowIso,
        } satisfies ChatBucketDoc);

        const prevReadMap =
          roomSnap.exists && roomSnap.data()?.lastReadAtByUser && typeof roomSnap.data()?.lastReadAtByUser === 'object'
            ? (roomSnap.data()?.lastReadAtByUser as Record<string, string>)
            : {};

        tx.set(
          roomRef,
          {
            roomId,
            type: authorized.type,
            lastMessageText: rawText.slice(0, 80),
            lastMessageSenderName: actor.name,
            lastMessageSenderId: actor.userId,
            lastMessageAt: nowIso,
            updatedAt: nowIso,
            lastReadAtByUser: {
              ...prevReadMap,
              [actor.userId]: nowIso,
            },
          },
          { merge: true }
        );

        return { messages: latestMessages, prevBucketId: nextPrevBucketId };
      });

      invalidateChatCache();
      return json({ ok: true, message: newMessage, ...result });
    }

    if (action === 'react') {
      const messageId = typeof body.messageId === 'string' ? body.messageId : '';
      const emoji = body.emoji;
      if (!messageId || !isAllowedReaction(emoji)) {
        return respondError('リアクションの指定を確認してください', 400);
      }

      const targetRef = roomRef.collection('buckets').doc(bucketId);
      const updated = await db.runTransaction(async (tx) => {
        const snap = await tx.get(targetRef);
        if (!snap.exists) return null;
        const data = (snap.data() as Partial<ChatBucketDoc>) || {};
        const current = Array.isArray(data.messages) ? data.messages : [];
        const toggled = toggleReactionOnMessages(current, messageId, emoji, actor.userId);
        if (!toggled.changed) return current;
        tx.update(targetRef, { messages: toggled.messages, updatedAt: nowIso });
        return toggled.messages;
      });

      if (!updated) return respondError('メッセージが見つかりません', 404);
      return json({ ok: true, messages: updated });
    }

    if (action === 'read') {
      await roomRef.set(
        {
          roomId,
          type: authorized.type,
          lastReadAtByUser: {
            [actor.userId]: nowIso,
          },
        },
        { merge: true }
      );
      invalidateChatCache();
      return json({ ok: true });
    }

    if (action === 'delete') {
      const messageId = typeof body.messageId === 'string' ? body.messageId : '';
      if (!messageId) return respondError('削除するメッセージを指定してください', 400);

      const targetRef = roomRef.collection('buckets').doc(bucketId);
      const result = await db.runTransaction(async (tx) => {
        const snap = await tx.get(targetRef);
        if (!snap.exists) return { status: 404 as const, messages: [] as ChatMessage[] };
        const data = (snap.data() as Partial<ChatBucketDoc>) || {};
        const current = Array.isArray(data.messages) ? data.messages : [];
        const target = current.find((m) => m.id === messageId);
        if (!target) return { status: 404 as const, messages: current };
        if (target.senderId !== actor.userId && auth.role !== 'teacher') {
          return { status: 403 as const, messages: current };
        }
        const nextMessages = current.map((m) =>
          m.id === messageId ? { ...m, deleted: true, text: '', reactions: {} } : m
        );
        tx.update(targetRef, { messages: nextMessages, updatedAt: nowIso });
        return { status: 200 as const, messages: nextMessages };
      });

      if (result.status === 404) return respondError('メッセージが見つかりません', 404);
      if (result.status === 403) return respondError('他の人のメッセージは削除できません', 403);
      invalidateChatCache();
      return json({ ok: true, messages: result.messages });
    }

    return respondError('不明な操作です', 400);
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return respondError('チャットの更新に失敗しました', 503);
  }
}
