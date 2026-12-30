import { FieldPath } from 'firebase-admin/firestore';
import {
  DEFAULT_STUDENT_COLORS,
  DEFAULT_STUDENT_ICONS,
  offsetDateJst,
  sessionsFromDay,
} from './homework-server';
import {
  BOARD_BUCKET_LIMIT,
  BOARD_NOTIFICATION_LIMIT,
  upsertPostWithRotation,
  type BoardBucketDoc,
  type BoardComment,
  type BoardMember,
  type BoardPost,
  type NotificationBoxDoc,
  type TimelineNotification,
} from './board-types';
import { invalidateBoardCache, invalidateChatCache } from './server-cache';
import { isValidSchoolLevel, type SchoolLevel } from './subject-classifier';

const todayJst = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date());

export async function resolveBoardId(groupId: string): Promise<string> {
  return `group_${groupId}`;
}

export async function getBoardMembers(
  db: FirebaseFirestore.Firestore,
  groupId: string
): Promise<BoardMember[]> {
  if (!groupId) return [];
  const membersSnap = await db
    .collection('groups')
    .doc(groupId)
    .collection('members')
    .get();

  const activeDocs = membersSnap.docs.filter((doc) => doc.data()?.status !== 'suspended');
  const members = await Promise.all(
    activeDocs.map(async (mDoc) => {
      const m = mDoc.data() || {};
      const sid = (m.studentId as string) || mDoc.id;
      const sSnap = await db.collection('students').doc(sid).get();
      const d = sSnap.exists ? sSnap.data() || {} : {};
      if (d.status === 'suspended') return null;
      return {
        id: sid,
        displayName: (d.displayName as string) || (d.name as string) || (m.displayName as string) || 'ユーザー',
        color: (d.color as string) || (m.color as string) || DEFAULT_STUDENT_COLORS[0],
        icon: (d.icon as string) || (m.icon as string) || DEFAULT_STUDENT_ICONS[0],
        ...(typeof d.avatarUrl === 'string' && d.avatarUrl ? { avatarUrl: d.avatarUrl } : {}),
      } satisfies BoardMember;
    })
  );
  return members.filter((m): m is BoardMember => m !== null);
}

/**
 * 掲示板がまだ空（buckets/latest が存在しない）場合、
 * 直近30日分のグループメンバーの公開勉強記録（最大30件）を初回バックフィルする。
 */
export async function ensureBoardSeeded(
  db: FirebaseFirestore.Firestore,
  boardId: string,
  groupId: string
): Promise<void> {
  const boardRef = db.collection('studyBoards').doc(boardId);
  const latestRef = boardRef.collection('buckets').doc('latest');
  const latestSnap = await latestRef.get();
  if (latestSnap.exists) return;

  const membersSnap = groupId
    ? await db.collection('groups').doc(groupId).collection('members').get()
    : null;
  const studentIds = membersSnap
    ? membersSnap.docs
        .filter((d) => d.data()?.status !== 'suspended')
        .map((d) => String(d.data()?.studentId || d.id))
    : [];

  const endDate = todayJst();
  const startDate = offsetDateJst(endDate, -29);
  const seededPosts: BoardPost[] = [];

  for (const studentId of studentIds) {
    const sDoc = await db.collection('students').doc(studentId).get();
    if (!sDoc.exists) continue;
    const sData = sDoc.data() || {};
    if (sData.status === 'suspended') continue;

    const authorName = (sData.displayName as string) || (sData.name as string) || 'ユーザー';
    const authorColor = (sData.color as string) || DEFAULT_STUDENT_COLORS[0];
    const authorIcon = (sData.icon as string) || DEFAULT_STUDENT_ICONS[0];
    const authorAvatarUrl = typeof sData.avatarUrl === 'string' && sData.avatarUrl ? sData.avatarUrl : undefined;
    const authorSchoolLevel: SchoolLevel = isValidSchoolLevel(sData.schoolLevel)
      ? sData.schoolLevel
      : 'high_school';

    const daysSnap = await db
      .collection('students')
      .doc(studentId)
      .collection('days')
      .where(FieldPath.documentId(), '>=', startDate)
      .where(FieldPath.documentId(), '<=', endDate)
      .get();

    const dayDocs = new Map<string, FirebaseFirestore.DocumentData>();
    for (const d of daysSnap.docs) {
      dayDocs.set(d.id, d.data() || {});
    }

    if (studentId === 'default-student') {
      const legacySnap = await db
        .collection('days')
        .where(FieldPath.documentId(), '>=', startDate)
        .where(FieldPath.documentId(), '<=', endDate)
        .get();
      for (const d of legacySnap.docs) {
        if (!dayDocs.has(d.id)) {
          dayDocs.set(d.id, d.data() || {});
        }
      }
    }

    for (const [date, data] of dayDocs.entries()) {
      const sessions = sessionsFromDay(data);
      for (const session of sessions) {
        if (session.shareToBoard === false) continue;
        const createdAt = session.createdAt || `${date}T12:00:00+09:00`;
        seededPosts.push({
          id: session.id,
          studentId,
          authorName,
          authorColor,
          authorIcon,
          ...(authorAvatarUrl ? { authorAvatarUrl } : {}),
          authorSchoolLevel,
          date,
          content: session.content,
          ...(session.subject ? { subject: session.subject } : {}),
          ...(session.minutes !== undefined ? { minutes: session.minutes } : {}),
          ...(session.evidencePath ? { evidencePath: session.evidencePath } : {}),
          ...(session.source ? { source: session.source } : {}),
          createdAt,
          updatedAt: session.updatedAt || createdAt,
          reactions: {},
          comments: [],
        });
      }
    }
  }

  seededPosts.sort((a, b) => {
    const tA = Date.parse(a.createdAt) || 0;
    const tB = Date.parse(b.createdAt) || 0;
    if (tB !== tA) return tB - tA;
    return b.date.localeCompare(a.date);
  });

  const topPosts = seededPosts.slice(0, 30);
  const nowIso = new Date().toISOString();
  const latestPost = topPosts[0];

  await db.runTransaction(async (tx) => {
    const check = await tx.get(latestRef);
    if (check.exists) return;

    tx.set(latestRef, {
      boardId,
      bucketId: 'latest',
      posts: topPosts,
      prevBucketId: null,
      updatedAt: nowIso,
    } satisfies BoardBucketDoc);

    tx.set(
      boardRef,
      {
        boardId,
        latestPostAt: latestPost?.createdAt || null,
        latestPostAuthorId: latestPost?.studentId || null,
        updatedAt: nowIso,
      },
      { merge: true }
    );
  });

  invalidateBoardCache(boardId);
}

export async function syncBoardPostUpsert(
  db: FirebaseFirestore.Firestore,
  groupId: string,
  studentId: string,
  session: {
    id: string;
    date: string;
    content: string;
    subject?: string;
    minutes?: number;
    evidencePath?: string;
    source?: 'manual' | 'live' | 'integration';
    createdAt: string;
    updatedAt: string;
  }
): Promise<void> {
  if (!groupId) return;
  const sDoc = await db.collection('students').doc(studentId).get();
  const sData = sDoc.exists ? sDoc.data() || {} : {};
  const boardId = await resolveBoardId(groupId);

  const authorName = (sData.displayName as string) || (sData.name as string) || 'ユーザー';
  const authorColor = (sData.color as string) || DEFAULT_STUDENT_COLORS[0];
  const authorIcon = (sData.icon as string) || DEFAULT_STUDENT_ICONS[0];
  const authorAvatarUrl =
    typeof sData.avatarUrl === 'string' && sData.avatarUrl ? sData.avatarUrl : undefined;
  const authorSchoolLevel: SchoolLevel = isValidSchoolLevel(sData.schoolLevel)
    ? sData.schoolLevel
    : 'high_school';

  const boardRef = db.collection('studyBoards').doc(boardId);
  const latestRef = boardRef.collection('buckets').doc('latest');
  const nowIso = new Date().toISOString();
  const archiveId = `archive_${nowIso.slice(0, 7).replace('-', '')}`;
  const archiveRef = boardRef.collection('buckets').doc(archiveId);

  const incoming: Omit<BoardPost, 'reactions' | 'comments'> = {
    id: session.id,
    studentId,
    authorName,
    authorColor,
    authorIcon,
    ...(authorAvatarUrl ? { authorAvatarUrl } : {}),
    authorSchoolLevel,
    date: session.date,
    content: session.content,
    ...(session.subject ? { subject: session.subject } : {}),
    ...(session.minutes !== undefined ? { minutes: session.minutes } : {}),
    ...(session.evidencePath !== undefined ? { evidencePath: session.evidencePath } : {}),
    ...(session.source ? { source: session.source } : {}),
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
  };

  await db.runTransaction(async (tx) => {
    const latestSnap = await tx.get(latestRef);
    const latestData = latestSnap.exists ? ((latestSnap.data() as Partial<BoardBucketDoc>) || {}) : {};
    const currentPosts = Array.isArray(latestData.posts) ? latestData.posts : [];
    const currentPrevBucketId =
      typeof latestData.prevBucketId === 'string' ? latestData.prevBucketId : null;

    // すでに latest に存在しない場合はアーカイブバケットを確認し、重複作成を防ぐ
    const existsInLatest = currentPosts.some((p) => p.id === incoming.id && p.studentId === studentId);
    if (!existsInLatest) {
      const candidateArchiveIds = Array.from(
        new Set(
          [
            /^\d{4}-\d{2}/.test(session.createdAt)
              ? `archive_${session.createdAt.slice(0, 7).replace('-', '')}`
              : null,
            currentPrevBucketId,
          ].filter((id): id is string => Boolean(id && /^archive_\d{6}$/.test(id)))
        )
      );
      for (const candidateId of candidateArchiveIds) {
        const candidateRef = boardRef.collection('buckets').doc(candidateId);
        const candidateSnap = await tx.get(candidateRef);
        if (!candidateSnap.exists) continue;
        const candidateData = (candidateSnap.data() as Partial<BoardBucketDoc>) || {};
        const candidatePosts = Array.isArray(candidateData.posts) ? candidateData.posts : [];
        const idx = candidatePosts.findIndex((p) => p.id === incoming.id && p.studentId === studentId);
        if (idx >= 0) {
          const nextArchive = [...candidatePosts];
          nextArchive[idx] = {
            ...candidatePosts[idx],
            ...incoming,
            reactions: candidatePosts[idx].reactions || {},
            comments: candidatePosts[idx].comments || [],
          };
          tx.update(candidateRef, { posts: nextArchive, updatedAt: nowIso });
          tx.set(boardRef, { boardId, updatedAt: nowIso }, { merge: true });
          return;
        }
      }
    }

    const { latestPosts, overflowPosts, updatedExisting } = upsertPostWithRotation(
      currentPosts,
      incoming,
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

    if (!updatedExisting) {
      tx.set(
        boardRef,
        {
          boardId,
          latestPostAt: session.createdAt,
          latestPostAuthorId: studentId,
          updatedAt: nowIso,
        },
        { merge: true }
      );
    } else {
      tx.set(boardRef, { boardId, updatedAt: nowIso }, { merge: true });
    }
  });

  invalidateBoardCache(boardId);
}

export async function syncBoardPostPhoto(
  db: FirebaseFirestore.Firestore,
  groupId: string,
  studentId: string,
  sessionId: string,
  evidencePath: string
): Promise<void> {
  if (!groupId) return;
  const boardId = await resolveBoardId(groupId);
  const boardRef = db.collection('studyBoards').doc(boardId);
  const latestRef = boardRef.collection('buckets').doc('latest');
  const nowIso = new Date().toISOString();

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(latestRef);
    if (!snap.exists) return;
    const data = (snap.data() as Partial<BoardBucketDoc>) || {};
    const posts = Array.isArray(data.posts) ? data.posts : [];
    const idx = posts.findIndex((p) => p.id === sessionId && p.studentId === studentId);
    if (idx >= 0) {
      const next = [...posts];
      next[idx] = { ...next[idx], evidencePath, updatedAt: nowIso };
      tx.update(latestRef, { posts: next, updatedAt: nowIso });
      return;
    }

    const prevBucketId = typeof data.prevBucketId === 'string' ? data.prevBucketId : null;
    if (prevBucketId && /^archive_\d{6}$/.test(prevBucketId)) {
      const archiveRef = boardRef.collection('buckets').doc(prevBucketId);
      const archiveSnap = await tx.get(archiveRef);
      if (!archiveSnap.exists) return;
      const archiveData = (archiveSnap.data() as Partial<BoardBucketDoc>) || {};
      const archivePosts = Array.isArray(archiveData.posts) ? archiveData.posts : [];
      const aIdx = archivePosts.findIndex((p) => p.id === sessionId && p.studentId === studentId);
      if (aIdx >= 0) {
        const nextArchive = [...archivePosts];
        nextArchive[aIdx] = { ...nextArchive[aIdx], evidencePath, updatedAt: nowIso };
        tx.update(archiveRef, { posts: nextArchive, updatedAt: nowIso });
      }
    }
  });

  invalidateBoardCache(boardId);
}

export async function syncBoardPostDelete(
  db: FirebaseFirestore.Firestore,
  groupId: string,
  studentId: string,
  sessionId: string
): Promise<void> {
  if (!groupId) return;
  const boardId = await resolveBoardId(groupId);
  const boardRef = db.collection('studyBoards').doc(boardId);
  const latestRef = boardRef.collection('buckets').doc('latest');
  const nowIso = new Date().toISOString();

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(latestRef);
    if (!snap.exists) return;
    const data = (snap.data() as Partial<BoardBucketDoc>) || {};
    const posts = Array.isArray(data.posts) ? data.posts : [];
    const filtered = posts.filter((p) => !(p.id === sessionId && p.studentId === studentId));
    if (filtered.length !== posts.length) {
      tx.update(latestRef, { posts: filtered, updatedAt: nowIso });
      return;
    }

    const prevBucketId = typeof data.prevBucketId === 'string' ? data.prevBucketId : null;
    if (prevBucketId && /^archive_\d{6}$/.test(prevBucketId)) {
      const archiveRef = boardRef.collection('buckets').doc(prevBucketId);
      const archiveSnap = await tx.get(archiveRef);
      if (!archiveSnap.exists) return;
      const archiveData = (archiveSnap.data() as Partial<BoardBucketDoc>) || {};
      const archivePosts = Array.isArray(archiveData.posts) ? archiveData.posts : [];
      const nextArchive = archivePosts.filter(
        (p) => !(p.id === sessionId && p.studentId === studentId)
      );
      if (nextArchive.length !== archivePosts.length) {
        tx.update(archiveRef, { posts: nextArchive, updatedAt: nowIso });
      }
    }
  });

  invalidateBoardCache(boardId);
}

export async function syncBoardStudentMeta(
  db: FirebaseFirestore.Firestore,
  groupId: string,
  studentId: string,
  patch: Partial<{
    displayName: string;
    color: string;
    icon: string;
    avatarUrl: string;
    schoolLevel: SchoolLevel;
  }>
): Promise<void> {
  if (!groupId) return;
  const boardId = await resolveBoardId(groupId);
  const latestRef = db.collection('studyBoards').doc(boardId).collection('buckets').doc('latest');
  const nowIso = new Date().toISOString();

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(latestRef);
    if (!snap.exists) return;
    const data = (snap.data() as Partial<BoardBucketDoc>) || {};
    const posts = Array.isArray(data.posts) ? data.posts : [];
    let changed = false;

    const next = posts.map((post) => {
      let updatedPost = post;
      if (post.studentId === studentId) {
        changed = true;
        updatedPost = {
          ...updatedPost,
          ...(patch.displayName !== undefined ? { authorName: patch.displayName } : {}),
          ...(patch.color !== undefined ? { authorColor: patch.color } : {}),
          ...(patch.icon !== undefined ? { authorIcon: patch.icon } : {}),
          ...(patch.avatarUrl !== undefined ? { authorAvatarUrl: patch.avatarUrl || undefined } : {}),
          ...(patch.schoolLevel !== undefined ? { authorSchoolLevel: patch.schoolLevel } : {}),
        };
      }
      if (Array.isArray(updatedPost.comments) && updatedPost.comments.some((c) => c.authorId === studentId)) {
        changed = true;
        updatedPost = {
          ...updatedPost,
          comments: updatedPost.comments.map((c) =>
            c.authorId === studentId
              ? {
                  ...c,
                  ...(patch.displayName !== undefined ? { authorName: patch.displayName } : {}),
                  ...(patch.color !== undefined ? { authorColor: patch.color } : {}),
                  ...(patch.icon !== undefined ? { authorIcon: patch.icon } : {}),
                  ...(patch.avatarUrl !== undefined ? { authorAvatarUrl: patch.avatarUrl || undefined } : {}),
                }
              : c
          ),
        };
      }
      return updatedPost;
    });

    if (changed) {
      tx.update(latestRef, { posts: next, updatedAt: nowIso });
    }
  });

  invalidateBoardCache(boardId);
}

/**
 * 指定カーソル以前の過去の勉強記録を Firestore からさかのぼって取得する。
 * 各アクティブ生徒の days コレクションから documentId (YYYY-MM-DD) 降順で必要分だけ読み取るため、
 * 空白期間があっても最初の記録日まで確実にさかのぼれる。
 */
export async function loadHistoricalBoardPosts(
  db: FirebaseFirestore.Firestore,
  groupId: string,
  options: {
    beforeDate?: string | null;
    beforeCreatedAt?: string | null;
    limit?: number;
  } = {}
): Promise<{
  posts: BoardPost[];
  hasMore: boolean;
  nextBeforeDate: string | null;
  nextBeforeCreatedAt: string | null;
}> {
  const limit = Math.min(Math.max(Math.floor(options.limit || 30), 1), 60);
  const beforeDate =
    options.beforeDate && /^\d{4}-\d{2}-\d{2}$/.test(options.beforeDate)
      ? options.beforeDate
      : todayJst();
  const beforeCreatedMs = options.beforeCreatedAt ? Date.parse(options.beforeCreatedAt) : Number.NaN;

  const membersSnap = groupId
    ? await db.collection('groups').doc(groupId).collection('members').get()
    : null;
  const studentIds = membersSnap
    ? membersSnap.docs
        .filter((d) => d.data()?.status !== 'suspended')
        .map((d) => String(d.data()?.studentId || d.id))
    : [];

  const perStudentResults = await Promise.all(
    studentIds.map(async (studentId) => {
      const sDoc = await db.collection('students').doc(studentId).get();
      if (!sDoc.exists) return [] as BoardPost[];
      const sData = sDoc.data() || {};
      if (sData.status === 'suspended') return [] as BoardPost[];

      const authorName = (sData.displayName as string) || (sData.name as string) || 'ユーザー';
      const authorColor = (sData.color as string) || DEFAULT_STUDENT_COLORS[0];
      const authorIcon = (sData.icon as string) || DEFAULT_STUDENT_ICONS[0];
      const authorAvatarUrl =
        typeof sData.avatarUrl === 'string' && sData.avatarUrl ? sData.avatarUrl : undefined;
      const authorSchoolLevel: SchoolLevel = isValidSchoolLevel(sData.schoolLevel)
        ? sData.schoolLevel
        : 'high_school';

      const [daysSnap, legacySnap] = await Promise.all([
        db
          .collection('students')
          .doc(studentId)
          .collection('days')
          .where(FieldPath.documentId(), '<=', beforeDate)
          .orderBy(FieldPath.documentId(), 'desc')
          .limit(90)
          .get(),
        studentId === 'default-student'
          ? db
              .collection('days')
              .where(FieldPath.documentId(), '<=', beforeDate)
              .orderBy(FieldPath.documentId(), 'desc')
              .limit(90)
              .get()
          : Promise.resolve(null),
      ]);

      const dayDocs = new Map<string, FirebaseFirestore.DocumentData>();
      for (const d of daysSnap.docs) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(d.id)) {
          dayDocs.set(d.id, d.data() || {});
        }
      }
      if (legacySnap) {
        for (const d of legacySnap.docs) {
          if (/^\d{4}-\d{2}-\d{2}$/.test(d.id) && !dayDocs.has(d.id)) {
            dayDocs.set(d.id, d.data() || {});
          }
        }
      }

      const posts: BoardPost[] = [];
      for (const [date, data] of dayDocs.entries()) {
        const sessions = sessionsFromDay(data);
        for (const session of sessions) {
          if (session.shareToBoard === false) continue;
          const createdAt = session.createdAt || `${date}T12:00:00+09:00`;
          const createdMs = Date.parse(createdAt) || 0;

          if (!Number.isNaN(beforeCreatedMs)) {
            if (createdMs >= beforeCreatedMs) continue;
          } else if (date >= beforeDate) {
            continue;
          }

          posts.push({
            id: session.id,
            studentId,
            authorName,
            authorColor,
            authorIcon,
            ...(authorAvatarUrl ? { authorAvatarUrl } : {}),
            authorSchoolLevel,
            date,
            content: session.content,
            ...(session.subject ? { subject: session.subject } : {}),
            ...(session.minutes !== undefined ? { minutes: session.minutes } : {}),
            ...(session.evidencePath ? { evidencePath: session.evidencePath } : {}),
            ...(session.source ? { source: session.source } : {}),
            createdAt,
            updatedAt: session.updatedAt || createdAt,
            reactions: {},
            comments: [],
          });
        }
      }
      return posts;
    })
  );

  const collected = perStudentResults.flat();

  collected.sort((a, b) => {
    const tA = Date.parse(a.createdAt) || 0;
    const tB = Date.parse(b.createdAt) || 0;
    if (tB !== tA) return tB - tA;
    return b.date.localeCompare(a.date);
  });

  const page = collected.slice(0, limit);
  const last = page[page.length - 1];
  const hasMore = collected.length > limit;

  return {
    posts: page,
    hasMore,
    nextBeforeDate: last ? last.date : null,
    nextBeforeCreatedAt: last ? last.createdAt : null,
  };
}

/**
 * タイムラインコメント投稿時、投稿主および @メンションされたメンバーへ通知を追加する。
 * 生徒ごとに1ドキュメント集約（最新40件）のため読み取り・書き込み負荷を最小に抑える。
 */
export async function pushTimelineCommentNotifications(
  db: FirebaseFirestore.Firestore,
  boardId: string,
  groupId: string,
  params: {
    post: BoardPost;
    comment: BoardComment;
  }
): Promise<void> {
  const { post, comment } = params;
  const members = await getBoardMembers(db, groupId);
  const recipients = new Map<string, 'comment' | 'mention'>();

  // 1. 投稿主（自分自身のコメントは除く）
  if (post.studentId && post.studentId !== comment.authorId) {
    recipients.set(post.studentId, 'comment');
  }

  // 2. 本文内の @表示名 メンションを検出
  for (const m of members) {
    if (m.id === comment.authorId) continue;
    const targetName = (m.displayName || '').trim();
    if (!targetName) continue;
    if (comment.text.includes(`@${targetName}`)) {
      recipients.set(m.id, 'mention');
    }
  }

  if (recipients.size === 0) return;

  const nowIso = comment.createdAt || new Date().toISOString();
  const postSnippet = post.content.replace(/\s+/g, ' ').trim().slice(0, 60);
  const notifCol = db.collection('studyBoards').doc(boardId).collection('notifications');

  await Promise.all(
    Array.from(recipients.entries()).map(async ([recipientId, type]) => {
      const ref = notifCol.doc(recipientId);
      const item: TimelineNotification = {
        id: `${comment.id}_${recipientId}`,
        type,
        postId: post.id,
        postDate: post.date,
        postSnippet,
        actorId: comment.authorId,
        actorName: comment.authorName,
        actorColor: comment.authorColor,
        actorIcon: comment.authorIcon,
        ...(comment.authorAvatarUrl ? { actorAvatarUrl: comment.authorAvatarUrl } : {}),
        commentId: comment.id,
        commentText: comment.text.slice(0, 120),
        createdAt: nowIso,
      };

      await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const data = snap.exists ? ((snap.data() as Partial<NotificationBoxDoc>) || {}) : {};
        const current = Array.isArray(data.items) ? data.items : [];
        const nextItems = [item, ...current.filter((x) => x.id !== item.id)].slice(
          0,
          BOARD_NOTIFICATION_LIMIT
        );
        tx.set(
          ref,
          {
            studentId: recipientId,
            items: nextItems,
            latestAt: nowIso,
            ...(typeof data.lastReadAt === 'string' ? { lastReadAt: data.lastReadAt } : {}),
            updatedAt: nowIso,
          } satisfies NotificationBoxDoc,
          { merge: true }
        );
      });
    })
  );

  invalidateBoardCache(boardId);
  invalidateChatCache();
}

/**
 * コメント削除時に通知からもベストエフォートで該当項目を取り除く。
 */
export async function removeTimelineCommentNotification(
  db: FirebaseFirestore.Firestore,
  boardId: string,
  groupId: string,
  commentId: string,
  postAuthorId?: string
): Promise<void> {
  const targetIds = new Set<string>();
  if (postAuthorId) targetIds.add(postAuthorId);
  const members = await getBoardMembers(db, groupId);
  for (const m of members) targetIds.add(m.id);

  const notifCol = db.collection('studyBoards').doc(boardId).collection('notifications');
  const nowIso = new Date().toISOString();

  await Promise.all(
    Array.from(targetIds).map(async (studentId) => {
      const ref = notifCol.doc(studentId);
      await db
        .runTransaction(async (tx) => {
          const snap = await tx.get(ref);
          if (!snap.exists) return;
          const data = (snap.data() as Partial<NotificationBoxDoc>) || {};
          const current = Array.isArray(data.items) ? data.items : [];
          const filtered = current.filter((x) => x.commentId !== commentId);
          if (filtered.length === current.length) return;
          tx.update(ref, {
            items: filtered,
            latestAt: filtered[0]?.createdAt || null,
            updatedAt: nowIso,
          });
        })
        .catch(() => undefined);
    })
  );

  invalidateBoardCache(boardId);
  invalidateChatCache();
}

/**
 * 生徒宛てのタイムライン通知一覧と未読件数を1ドキュメント読み取りで取得する。
 */
export async function getTimelineNotifications(
  db: FirebaseFirestore.Firestore,
  boardId: string,
  studentId: string
): Promise<{
  items: TimelineNotification[];
  unreadCount: number;
  lastReadAt: string | null;
}> {
  if (!studentId) {
    return { items: [], unreadCount: 0, lastReadAt: null };
  }
  const snap = await db
    .collection('studyBoards')
    .doc(boardId)
    .collection('notifications')
    .doc(studentId)
    .get();

  if (!snap.exists) {
    return { items: [], unreadCount: 0, lastReadAt: null };
  }

  const data = (snap.data() as Partial<NotificationBoxDoc>) || {};
  const items = Array.isArray(data.items) ? data.items : [];
  const lastReadAt = typeof data.lastReadAt === 'string' ? data.lastReadAt : null;
  const unreadCount = items.filter((item) => !lastReadAt || item.createdAt > lastReadAt).length;

  return { items, unreadCount, lastReadAt };
}

export async function markTimelineNotificationsRead(
  db: FirebaseFirestore.Firestore,
  boardId: string,
  studentId: string
): Promise<string> {
  const nowIso = new Date().toISOString();
  await db
    .collection('studyBoards')
    .doc(boardId)
    .collection('notifications')
    .doc(studentId)
    .set(
      {
        studentId,
        lastReadAt: nowIso,
        updatedAt: nowIso,
      },
      { merge: true }
    );
  invalidateBoardCache(boardId);
  invalidateChatCache();
  return nowIso;
}
