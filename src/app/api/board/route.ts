import { NextRequest, NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { isFirestoreQuotaError, quotaExceededResponse } from '../../../lib/firestore-quota';
import {
  authenticateOrQuota,
  database,
  DEFAULT_STUDENT_COLORS,
  DEFAULT_STUDENT_ICONS,
  type AuthIdentity,
} from '../../../lib/homework-server';
import {
  addCommentOnBoardPosts,
  BOARD_BUCKET_LIMIT,
  BOARD_MAX_COMMENT_LENGTH,
  BOARD_MAX_NOTE_LENGTH,
  deleteCommentOnBoardPosts,
  isAllowedBoardReaction,
  toggleReactionOnBoardPosts,
  upsertPostWithRotation,
  type BoardBucketDoc,
  type BoardComment,
  type BoardMember,
  type BoardPost,
  type TimelineNotification,
} from '../../../lib/board-types';
import {
  ensureBoardSeeded,
  getBoardMembers,
  getTimelineNotifications,
  loadHistoricalBoardPosts,
  markTimelineNotificationsRead,
  pushTimelineCommentNotifications,
  removeTimelineCommentNotification,
  resolveBoardId,
} from '../../../lib/board-server';
import {
  getCachedBoard,
  invalidateBoardCache,
  setCachedBoard,
} from '../../../lib/server-cache';
import { isValidSchoolLevel } from '../../../lib/subject-classifier';

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

function respondError(message: string, status = 400) {
  return json({ error: message }, status);
}

function isValidBucketId(bucketId: string): boolean {
  return bucketId === 'latest' || /^archive_\d{6}$/.test(bucketId);
}

async function resolveBoardActor(db: FirebaseFirestore.Firestore, auth: AuthIdentity) {
  const sDoc = await db.collection('students').doc(auth.studentId).get();
  const sData = sDoc.exists ? sDoc.data() || {} : {};
  return {
    studentId: auth.studentId,
    groupId: auth.groupId,
    name: (sData.displayName as string) || (sData.name as string) || 'ユーザー',
    color: (sData.color as string) || DEFAULT_STUDENT_COLORS[0],
    icon: (sData.icon as string) || DEFAULT_STUDENT_ICONS[0],
    avatarUrl: (sData.avatarUrl as string) || '',
    schoolLevel: isValidSchoolLevel(sData.schoolLevel) ? sData.schoolLevel : ('high_school' as const),
  };
}

export async function GET(request: NextRequest) {
  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth) return respondError('認証が必要です', 401);

  const myStudentId = auth.studentId;
  const groupId = auth.groupId;

  try {
    const db = database();
    const url = new URL(request.url);
    const mode = url.searchParams.get('mode');
    const bucketId = url.searchParams.get('bucket') || 'latest';

    if (mode !== 'status' && mode !== 'history' && mode !== 'notifications' && !isValidBucketId(bucketId)) {
      return respondError('バケット指定を確認してください', 400);
    }

    const boardId = await resolveBoardId(groupId);

    // 1. 未読バッジ判定用の軽量ステータス
    if (mode === 'status') {
      const cacheKey = `status:${boardId}:${myStudentId}`;
      const cached = getCachedBoard<{ hasUnread: boolean; latestPostAt: string | null }>(cacheKey);
      if (cached) return json(cached);

      const boardSnap = await db.collection('studyBoards').doc(boardId).get();
      const boardData = boardSnap.exists ? boardSnap.data() || {} : {};
      const latestPostAt = typeof boardData.latestPostAt === 'string' ? boardData.latestPostAt : null;
      const latestPostAuthorId =
        typeof boardData.latestPostAuthorId === 'string' ? boardData.latestPostAuthorId : '';
      const lastSeenMap =
        boardData.lastSeenAtByUser && typeof boardData.lastSeenAtByUser === 'object'
          ? (boardData.lastSeenAtByUser as Record<string, string>)
          : {};
      const myLastSeenAt = myStudentId ? lastSeenMap[myStudentId] || null : null;

      const hasUnread = Boolean(
        latestPostAt &&
          myStudentId &&
          latestPostAuthorId !== myStudentId &&
          (!myLastSeenAt || latestPostAt > myLastSeenAt)
      );

      const payload = { hasUnread, latestPostAt };
      setCachedBoard(cacheKey, payload);
      return json(payload);
    }

    // 1.2. タイムラインコメント通知一覧（1ドキュメント読み取り・15秒キャッシュ）
    if (mode === 'notifications') {
      const cacheKey = `notifications:${boardId}:${myStudentId}`;
      const cached = getCachedBoard<{
        items: TimelineNotification[];
        unreadCount: number;
        lastReadAt: string | null;
      }>(cacheKey);
      if (cached) return json(cached);

      const result = await getTimelineNotifications(db, boardId, myStudentId);
      setCachedBoard(cacheKey, result);
      return json(result);
    }

    // 1.5. 過去の勉強記録をどこまでもさかのぼる履歴取得モード
    if (mode === 'history') {
      const beforeDate = url.searchParams.get('beforeDate');
      const beforeCreatedAt = url.searchParams.get('beforeCreatedAt');
      const limitParam = Number(url.searchParams.get('limit') || '30');
      const limit = Number.isFinite(limitParam) ? Math.min(Math.max(Math.floor(limitParam), 1), 60) : 30;
      const cacheKey = `history:${boardId}:${beforeDate || ''}:${beforeCreatedAt || ''}:${limit}`;

      const cached = getCachedBoard<{
        posts: BoardPost[];
        hasMore: boolean;
        nextBeforeDate: string | null;
        nextBeforeCreatedAt: string | null;
      }>(cacheKey);
      if (cached) return json(cached);

      const result = await loadHistoricalBoardPosts(db, groupId, {
        beforeDate,
        beforeCreatedAt,
        limit,
      });
      setCachedBoard(cacheKey, result);
      return json(result);
    }

    // 2. 初回のみ直近30日分の全メンバー記録から自動バックフィル
    if (bucketId === 'latest') {
      await ensureBoardSeeded(db, boardId, groupId);
    }

    const cacheKey = `bucket:${boardId}:${bucketId}`;
    let cachedPayload = getCachedBoard<{
      boardId: string;
      bucketId: string;
      posts: BoardPost[];
      prevBucketId: string | null;
      members: BoardMember[];
      latestPostAt: string | null;
      latestPostAuthorId: string;
      lastSeenAtByUser: Record<string, string>;
    }>(cacheKey);

    if (!cachedPayload) {
      const boardRef = db.collection('studyBoards').doc(boardId);
      const bucketRef = boardRef.collection('buckets').doc(bucketId);
      const [boardSnap, bucketSnap, members] = await Promise.all([
        boardRef.get(),
        bucketRef.get(),
        getBoardMembers(db, groupId),
      ]);

      const boardData = boardSnap.exists ? boardSnap.data() || {} : {};
      const bucketData = bucketSnap.exists
        ? ((bucketSnap.data() as Partial<BoardBucketDoc>) || {})
        : {};

      const posts = Array.isArray(bucketData.posts) ? bucketData.posts : [];
      const prevBucketId =
        typeof bucketData.prevBucketId === 'string' ? bucketData.prevBucketId : null;
      const latestPostAt =
        typeof boardData.latestPostAt === 'string' ? boardData.latestPostAt : null;
      const latestPostAuthorId =
        typeof boardData.latestPostAuthorId === 'string' ? boardData.latestPostAuthorId : '';
      const lastSeenAtByUser =
        boardData.lastSeenAtByUser && typeof boardData.lastSeenAtByUser === 'object'
          ? (boardData.lastSeenAtByUser as Record<string, string>)
          : {};

      cachedPayload = {
        boardId,
        bucketId,
        posts,
        prevBucketId,
        members,
        latestPostAt,
        latestPostAuthorId,
        lastSeenAtByUser,
      };
      setCachedBoard(cacheKey, cachedPayload);
    }

    const myLastSeenAt = myStudentId ? cachedPayload.lastSeenAtByUser[myStudentId] || null : null;
    const hasUnread = Boolean(
      cachedPayload.latestPostAt &&
        myStudentId &&
        cachedPayload.latestPostAuthorId !== myStudentId &&
        (!myLastSeenAt || cachedPayload.latestPostAt > myLastSeenAt)
    );

    return json({
      boardId: cachedPayload.boardId,
      bucketId: cachedPayload.bucketId,
      posts: cachedPayload.posts,
      prevBucketId: cachedPayload.prevBucketId,
      members: cachedPayload.members,
      latestPostAt: cachedPayload.latestPostAt,
      hasUnread,
      myStudentId,
    });
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return respondError('掲示板を読み込めませんでした', 503);
  }
}

export async function POST(request: NextRequest) {
  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth || auth.role !== 'student') return respondError('認証が必要です', 401);

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return respondError('リクエスト形式を確認してください', 400);
  }

  const action = typeof body.action === 'string' ? body.action : '';
  const bucketId =
    typeof body.bucketId === 'string' && isValidBucketId(body.bucketId)
      ? body.bucketId
      : 'latest';

  try {
    const db = database();
    const actor = await resolveBoardActor(db, auth);
    if (!actor) return respondError('生徒情報を確認できませんでした', 403);

    const boardId = await resolveBoardId(actor.groupId);
    const boardRef = db.collection('studyBoards').doc(boardId);
    const nowIso = new Date().toISOString();

    if (action === 'seen') {
      await boardRef.set(
        {
          boardId,
          lastSeenAtByUser: {
            [actor.studentId]: nowIso,
          },
          updatedAt: nowIso,
        },
        { merge: true }
      );
      invalidateBoardCache(boardId);
      return json({ ok: true });
    }

    if (action === 'read-notifications') {
      const lastReadAt = await markTimelineNotificationsRead(db, boardId, actor.studentId);
      return json({ ok: true, lastReadAt });
    }

    if (action === 'react') {
      const postId = typeof body.postId === 'string' ? body.postId : '';
      const emoji = body.emoji;
      if (!postId || !isAllowedBoardReaction(emoji)) {
        return respondError('リアクションの指定を確認してください', 400);
      }

      const bucketRef = boardRef.collection('buckets').doc(bucketId);
      const updated = await db.runTransaction(async (tx) => {
        const snap = await tx.get(bucketRef);
        if (!snap.exists) return null;
        const data = (snap.data() as Partial<BoardBucketDoc>) || {};
        const posts = Array.isArray(data.posts) ? data.posts : [];
        const toggled = toggleReactionOnBoardPosts(posts, postId, emoji, actor.studentId);
        if (!toggled.changed) return posts;
        tx.update(bucketRef, { posts: toggled.posts, updatedAt: nowIso });
        return toggled.posts;
      });

      if (!updated) return respondError('投稿が見つかりませんでした', 404);
      invalidateBoardCache(boardId);
      return json({ ok: true, posts: updated });
    }

    if (action === 'comment') {
      const postId = typeof body.postId === 'string' ? body.postId : '';
      const rawText = typeof body.text === 'string' ? body.text.trim() : '';
      if (!postId) return respondError('投稿を指定してください', 400);
      if (!rawText || rawText.length > BOARD_MAX_COMMENT_LENGTH) {
        return respondError(`コメントは1〜${BOARD_MAX_COMMENT_LENGTH}文字で入力してください`, 400);
      }

      const newComment: BoardComment = {
        id: crypto.randomUUID(),
        authorId: actor.studentId,
        authorName: actor.name,
        authorColor: actor.color,
        authorIcon: actor.icon,
        ...(actor.avatarUrl ? { authorAvatarUrl: actor.avatarUrl } : {}),
        text: rawText,
        createdAt: nowIso,
      };

      const bucketRef = boardRef.collection('buckets').doc(bucketId);
      const result = await db.runTransaction(async (tx) => {
        const snap = await tx.get(bucketRef);
        if (!snap.exists) return { status: 404 as const, posts: [] as BoardPost[] };
        const data = (snap.data() as Partial<BoardBucketDoc>) || {};
        const posts = Array.isArray(data.posts) ? data.posts : [];
        const added = addCommentOnBoardPosts(posts, postId, newComment);
        if (!added.found) return { status: 404 as const, posts };
        if (added.limitExceeded) return { status: 400 as const, posts };
        tx.update(bucketRef, { posts: added.posts, updatedAt: nowIso });
        return { status: 200 as const, posts: added.posts };
      });

      if (result.status === 404) return respondError('投稿が見つかりませんでした', 404);
      if (result.status === 400) return respondError('この投稿へのコメント数が上限に達しています', 400);
      const targetPost = result.posts.find((p) => p.id === postId);
      if (targetPost) {
        try {
          await pushTimelineCommentNotifications(db, boardId, actor.groupId, {
            post: targetPost,
            comment: newComment,
          });
        } catch {
          // 通知書き込みエラーはコメント保存を失敗させない
        }
      }
      invalidateBoardCache(boardId);
      return json({ ok: true, comment: newComment, posts: result.posts });
    }

    if (action === 'delete-comment') {
      const postId = typeof body.postId === 'string' ? body.postId : '';
      const commentId = typeof body.commentId === 'string' ? body.commentId : '';
      if (!postId || !commentId) {
        return respondError('削除するコメントを指定してください', 400);
      }

      const bucketRef = boardRef.collection('buckets').doc(bucketId);
      const result = await db.runTransaction(async (tx) => {
        const snap = await tx.get(bucketRef);
        if (!snap.exists) return { status: 404 as const, posts: [] as BoardPost[] };
        const data = (snap.data() as Partial<BoardBucketDoc>) || {};
        const posts = Array.isArray(data.posts) ? data.posts : [];
        const deleted = deleteCommentOnBoardPosts(posts, postId, commentId, actor.studentId);
        if (deleted.status === 200) {
          tx.update(bucketRef, { posts: deleted.posts, updatedAt: nowIso });
        }
        return deleted;
      });

      if (result.status === 404) return respondError('コメントが見つかりませんでした', 404);
      if (result.status === 403) return respondError('他の人のコメントは削除できません', 403);
      const deletedPostAuthorId = result.posts.find((p) => p.id === postId)?.studentId;
      try {
        await removeTimelineCommentNotification(
          db,
          boardId,
          actor.groupId,
          commentId,
          deletedPostAuthorId
        );
      } catch {
        // ignore notification cleanup failure
      }
      invalidateBoardCache(boardId);
      return json({ ok: true, posts: result.posts });
    }

    if (action === 'post-note') {
      const rawText = typeof body.text === 'string' ? body.text.trim() : '';
      if (!rawText || rawText.length > BOARD_MAX_NOTE_LENGTH) {
        return respondError(`ひとことは1〜${BOARD_MAX_NOTE_LENGTH}文字で入力してください`, 400);
      }

      const todayJst = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(
        new Date()
      );
      const latestRef = boardRef.collection('buckets').doc('latest');
      const archiveId = `archive_${nowIso.slice(0, 7).replace('-', '')}`;
      const archiveRef = boardRef.collection('buckets').doc(archiveId);

      const newPost: BoardPost = {
        id: crypto.randomUUID(),
        kind: 'note',
        studentId: actor.studentId,
        authorName: actor.name,
        authorColor: actor.color,
        authorIcon: actor.icon,
        ...(actor.avatarUrl ? { authorAvatarUrl: actor.avatarUrl } : {}),
        authorSchoolLevel: actor.schoolLevel,
        date: todayJst,
        content: rawText,
        createdAt: nowIso,
        updatedAt: nowIso,
        reactions: {},
        comments: [],
      };

      const result = await db.runTransaction(async (tx) => {
        const latestSnap = await tx.get(latestRef);
        const latestData = latestSnap.exists
          ? ((latestSnap.data() as Partial<BoardBucketDoc>) || {})
          : {};
        const currentPosts = Array.isArray(latestData.posts) ? latestData.posts : [];
        const currentPrevBucketId =
          typeof latestData.prevBucketId === 'string' ? latestData.prevBucketId : null;

        const { latestPosts, overflowPosts } = upsertPostWithRotation(
          currentPosts,
          newPost,
          BOARD_BUCKET_LIMIT
        );

        let nextPrevBucketId = currentPrevBucketId;
        if (overflowPosts.length > 0) {
          const archiveSnap = await tx.get(archiveRef);
          const archiveData = archiveSnap.exists
            ? ((archiveSnap.data() as Partial<BoardBucketDoc>) || {})
            : {};
          const existingArchive = Array.isArray(archiveData.posts) ? archiveData.posts : [];
          tx.set(archiveRef, {
            boardId,
            bucketId: archiveId,
            posts: [...overflowPosts, ...existingArchive],
            prevBucketId: archiveData.prevBucketId ?? currentPrevBucketId,
            updatedAt: nowIso,
          } satisfies BoardBucketDoc);
          nextPrevBucketId = archiveId;
        }

        tx.set(latestRef, {
          boardId,
          bucketId: 'latest',
          posts: latestPosts,
          prevBucketId: nextPrevBucketId,
          updatedAt: nowIso,
        } satisfies BoardBucketDoc);

        tx.set(
          boardRef,
          {
            boardId,
            latestPostAt: nowIso,
            latestPostAuthorId: actor.studentId,
            lastSeenAtByUser: {
              [actor.studentId]: nowIso,
            },
            updatedAt: nowIso,
          },
          { merge: true }
        );

        return { posts: latestPosts, prevBucketId: nextPrevBucketId };
      });

      invalidateBoardCache(boardId);
      return json({ ok: true, post: newPost, posts: result.posts, prevBucketId: result.prevBucketId });
    }

    if (action === 'delete-note') {
      const postId = typeof body.postId === 'string' ? body.postId : '';
      if (!postId) {
        return respondError('削除する投稿を指定してください', 400);
      }

      const bucketRef = boardRef.collection('buckets').doc(bucketId);
      const result = await db.runTransaction(async (tx) => {
        const snap = await tx.get(bucketRef);
        if (!snap.exists) return { status: 404 as const, posts: [] as BoardPost[] };
        const data = (snap.data() as Partial<BoardBucketDoc>) || {};
        const posts = Array.isArray(data.posts) ? data.posts : [];
        const target = posts.find((p) => p.id === postId);
        if (!target) return { status: 404 as const, posts };
        if (target.kind !== 'note' || target.studentId !== actor.studentId) {
          return { status: 403 as const, posts };
        }
        const filtered = posts.filter((p) => p.id !== postId);
        tx.update(bucketRef, { posts: filtered, updatedAt: nowIso });
        return { status: 200 as const, posts: filtered };
      });

      if (result.status === 404) return respondError('投稿が見つかりませんでした', 404);
      if (result.status === 403) return respondError('自分のつぶやきのみ削除できます', 403);
      invalidateBoardCache(boardId);
      return json({ ok: true, posts: result.posts });
    }

    return respondError('不明な操作です', 400);
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return respondError('掲示板の更新に失敗しました', 503);
  }
}
