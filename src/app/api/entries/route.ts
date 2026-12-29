import { del, head } from '@vercel/blob';
import { FieldPath } from 'firebase-admin/firestore';
import { NextResponse } from 'next/server';
import { isFirestoreQuotaError, quotaExceededResponse } from '../../../lib/firestore-quota';
import {
  authenticateOrQuota,
  calculateSavePointsPreview,
  database,
  isStudentDate,
  parseEvidencePath,
  recordSyncTombstone,
  removeGroupLiveEntry,
  sessionsFromDay,
  validDate,
  weekStartFor,
} from '../../../lib/homework-server';
import { invalidateRankingCache } from '../../../lib/server-cache';
import {
  syncBoardPostDelete,
  syncBoardPostPhoto,
  syncBoardPostUpsert,
} from '../../../lib/board-server';
import { applyDeskSessionChange } from '../../../lib/desk-server';
import { normalizeSubjectName } from '../../../lib/subject-classifier';

type Payload = Record<string, unknown>;
const todayJst = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date());
const validSessionId = (id: unknown): id is string => typeof id === 'string' && /^[a-f0-9-]{36}$/i.test(id);
function validMonth(month: unknown): month is string {
  if (typeof month !== 'string') return false;
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return false;
  const year = Number(match[1]);
  const m = Number(match[2]);
  return year >= 2000 && year <= 2100 && m >= 1 && m <= 12;
}

function respond(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(request: Request) {
  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth) return respond('ページを表示できません', 404);

  try {
    const db = database();
    const url = new URL(request.url);
    const month = url.searchParams.get('month');
    const weekStart = url.searchParams.get('weekStart');
    const oldestUnreviewed = url.searchParams.get('oldestUnreviewed');
    const all = url.searchParams.get('all');
    const reqStudentId = url.searchParams.get('studentId');
    const previewMinutes = url.searchParams.get('previewMinutes');

    // 対象生徒IDの特定と認可検証
    let targetStudentId = '';
    if (auth.role === 'student') {
      if (reqStudentId && reqStudentId !== auth.studentId) {
        return respond('他の生徒の記録にはアクセスできません', 403);
      }
      targetStudentId = auth.studentId;
    } else {
      // 先生の場合
      targetStudentId = reqStudentId || 'default-student';
    }

    const studentDaysRef = db.collection('students').doc(targetStudentId).collection('days');

    // ポイント獲得予告の計算
    if (previewMinutes !== null) {
      const minutesNum = Number(previewMinutes);
      const date = url.searchParams.get('date') || todayJst();
      if (!Number.isInteger(minutesNum) || minutesNum < 1 || minutesNum > 1440 || !validDate(date)) {
        return respond('分数を正しく指定してください', 400);
      }

      // 過去の履歴を取得して計算
      const snapshots = await studentDaysRef.get();
      const history: Record<string, ReturnType<typeof sessionsFromDay>> = {};
      snapshots.docs.forEach((doc) => {
        history[doc.id] = sessionsFromDay(doc.data() || {});
      });

      // default-student かつ空の場合は旧コレクションも参照
      if (targetStudentId === 'default-student' && Object.keys(history).length === 0) {
        const oldSnapshots = await db.collection('days').get();
        oldSnapshots.docs.forEach((doc) => {
          history[doc.id] = sessionsFromDay(doc.data() || {});
        });
      }

      const preview = calculateSavePointsPreview(history, date, minutesNum);
      return NextResponse.json({ preview }, { headers: { 'Cache-Control': 'no-store' } });
    }

    // 全件取得
    if (all === 'true') {
      let snapshots = await studentDaysRef.get();
      if (snapshots.empty && targetStudentId === 'default-student') {
        snapshots = await db.collection('days').get();
      }

      const entries = Object.fromEntries(snapshots.docs.flatMap((snapshot) => {
        if (!validDate(snapshot.id)) return [];
        const data = snapshot.data() || {};
        const sessions = sessionsFromDay(data);
        const rawReview = data.review && typeof data.review === 'object' ? data.review as Payload : {};
        const review = typeof rawReview.comment === 'string'
          && typeof rawReview.reviewedAt === 'string'
          ? { comment: rawReview.comment, reviewedAt: rawReview.reviewedAt }
          : undefined;
        return [[snapshot.id, {
          date: snapshot.id,
          sessions,
          ...(sessions.length && review ? { review } : {}),
        }]];
      }));
      return NextResponse.json({ entries }, { headers: { 'Cache-Control': 'no-store' } });
    }

    // 未確認の最古の日
    if (oldestUnreviewed !== null) {
      if (auth.role !== 'teacher') return respond('この操作はできません', 403);
      if (oldestUnreviewed !== 'true') return respond('検索内容を確認してください', 400);

      let snapshots = await studentDaysRef.select('sessions', 'review').get();
      if (snapshots.empty && targetStudentId === 'default-student') {
        snapshots = await db.collection('days').select('sessions', 'review').get();
      }

      const earliest = snapshots.docs
        .filter((snapshot) => validDate(snapshot.id) && snapshot.id <= todayJst())
        .sort((left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : 0)
        .find((snapshot) => {
          const data = snapshot.data();
          const rawReview = data.review && typeof data.review === 'object' ? data.review as Payload : {};
          const reviewed = typeof rawReview.comment === 'string' && typeof rawReview.reviewedAt === 'string';
          return sessionsFromDay(data).length > 0 && !reviewed;
        });
      return NextResponse.json({ date: earliest?.id ?? null }, { headers: { 'Cache-Control': 'no-store' } });
    }

    // 日付範囲の作成
    let dates: string[] = [];
    if (month) {
      if (!validMonth(month)) return respond('月の指定を確認してください', 400);
      const [yearStr, monthStr] = month.split('-');
      const year = Number(yearStr);
      const m = Number(monthStr);
      const lastDay = new Date(year, m, 0).getDate();
      dates = Array.from({ length: lastDay }, (_, index) => {
        const dayStr = String(index + 1).padStart(2, '0');
        return `${month}-${dayStr}`;
      });
    } else if (weekStart) {
      if (!validDate(weekStart) || weekStartFor(weekStart) !== weekStart) return respond('週の指定を確認してください', 400);
      const start = new Date(`${weekStart}T12:00:00+09:00`);
      dates = Array.from({ length: 7 }, (_, index) => {
        const date = new Date(start);
        date.setDate(date.getDate() + index);
        return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(date);
      });
    } else {
      return respond('月または週を指定してください', 400);
    }

    // 指定日付範囲のドキュメント取得（1回の範囲クエリで一括取得）
    const startDate = dates[0];
    const endDate = dates[dates.length - 1];
    const docDataByDate = new Map<string, FirebaseFirestore.DocumentData>();

    const primarySnapshots = await studentDaysRef
      .where(FieldPath.documentId(), '>=', startDate)
      .where(FieldPath.documentId(), '<=', endDate)
      .get();

    for (const doc of primarySnapshots.docs) {
      docDataByDate.set(doc.id, doc.data() || {});
    }

    if (targetStudentId === 'default-student') {
      const legacySnapshots = await db
        .collection('days')
        .where(FieldPath.documentId(), '>=', startDate)
        .where(FieldPath.documentId(), '<=', endDate)
        .get();
      for (const doc of legacySnapshots.docs) {
        if (!docDataByDate.has(doc.id)) {
          docDataByDate.set(doc.id, doc.data() || {});
        }
      }
    }

    const entries = Object.fromEntries(dates.flatMap((date) => {
      const data = docDataByDate.get(date);
      if (!data) return [];
      const sessions = sessionsFromDay(data);
      const rawReview = data.review && typeof data.review === 'object' ? data.review as Payload : {};
      const review = typeof rawReview.comment === 'string'
        && typeof rawReview.reviewedAt === 'string'
        ? { comment: rawReview.comment, reviewedAt: rawReview.reviewedAt }
        : undefined;
      return [[date, {
        date,
        sessions,
        ...(sessions.length && review ? { review } : {}),
      }]];
    }));
    return NextResponse.json({ entries }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return respond('データを読み込めませんでした', 503);
  }
}

export async function PUT(request: Request) {
  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth) return respond('ページを表示できません', 404);

  try {
    const { action, ...value } = await request.json() as Payload;
    const db = database();

    // 生徒特定
    let targetStudentId = '';
    if (auth.role === 'student') {
      if (value.studentId && value.studentId !== auth.studentId) {
        return respond('他の生徒の記録は変更できません', 403);
      }
      targetStudentId = auth.studentId;
    } else {
      targetStudentId = typeof value.studentId === 'string' ? value.studentId : 'default-student';
    }

    const studentRef = db.collection('students').doc(targetStudentId);
    const dayRef = studentRef.collection('days').doc(String(value.date || ''));

    if (action === 'session-save') {
      if (auth.role !== 'student' || !validDate(value.date) || value.date > todayJst()) return respond('今日までの日付を選んでください', 403);
      if (!validSessionId(value.id) || typeof value.content !== 'string' || !value.content.trim() || value.content.length > 1000) return respond('勉強した内容を入力してください', 400);
      if (value.minutes !== undefined && (!Number.isInteger(value.minutes) || (value.minutes as number) < 1 || (value.minutes as number) > 1440)) return respond('学習時間は1〜1440分で入力してください', 400);
      if (value.subject !== undefined && typeof value.subject !== 'string') return respond('科目の形式を確認してください', 400);

      const id = value.id;
      const content = value.content.trim();
      const hasSubjectField = value.subject !== undefined;
      const normalizedSubject = typeof value.subject === 'string' ? normalizeSubjectName(value.subject) : '';
      const date = value.date as string;
      const minutes = value.minutes as number | undefined;
      const source = value.source === 'live' || value.source === 'manual' ? value.source : undefined;
      const startedAt = typeof value.startedAt === 'string' ? value.startedAt : undefined;
      const endedAt = typeof value.endedAt === 'string' ? value.endedAt : undefined;
      const clearLiveTimer = Boolean(value.clearLiveTimer);
      const now = new Date().toISOString();

      const savedMeta = await db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(dayRef);
        let previous = snapshot.data() || {};
        if (!snapshot.exists && targetStudentId === 'default-student') {
          const oldSnap = await transaction.get(db.collection('days').doc(date));
          if (oldSnap.exists) previous = oldSnap.data() || {};
        }

        const sessions = sessionsFromDay(previous);
        const old = sessions.find((session) => session.id === id);
        const subjectField = hasSubjectField
          ? (normalizedSubject ? { subject: normalizedSubject } : {})
          : (old?.subject ? { subject: old.subject } : {});
        const next = {
          id,
          content,
          ...subjectField,
          ...(minutes === undefined ? {} : { minutes }),
          ...(old?.evidencePath ? { evidencePath: old.evidencePath } : {}),
          ...(source ? { source } : old?.source ? { source: old.source } : {}),
          ...(startedAt ? { startedAt } : old?.startedAt ? { startedAt: old.startedAt } : {}),
          ...(endedAt ? { endedAt } : old?.endedAt ? { endedAt: old.endedAt } : {}),
          ...(old?.syncOrigin ? { syncOrigin: old.syncOrigin } : {}),
          ...(old?.externalRecordId ? { externalRecordId: old.externalRecordId } : {}),
          createdAt: old?.createdAt || now,
          updatedAt: now,
        };
        const updated = old ? sessions.map((session) => session.id === next.id ? next : session) : [...sessions, next];
        transaction.set(dayRef, { date, sessions: updated, updatedAt: now }, { merge: true });
        if (clearLiveTimer) {
          transaction.delete(studentRef.collection('liveTimer').doc('current'));
        }
        return { next, isExisting: Boolean(old), oldCreatedAt: old?.createdAt };
      });
      if (clearLiveTimer) {
        await removeGroupLiveEntry(db, auth.teacherId || 'default-teacher', targetStudentId, {
          recordLeaveEvent: true,
        });
      }
      try {
        await syncBoardPostUpsert(db, auth.teacherId || 'default-teacher', targetStudentId, {
          id: savedMeta.next.id,
          date,
          content: savedMeta.next.content,
          subject: 'subject' in savedMeta.next && typeof savedMeta.next.subject === 'string' ? savedMeta.next.subject : undefined,
          minutes: savedMeta.next.minutes,
          evidencePath: savedMeta.next.evidencePath,
          source: savedMeta.next.source === 'live' || savedMeta.next.source === 'manual' ? savedMeta.next.source : undefined,
          createdAt: savedMeta.next.createdAt,
          updatedAt: savedMeta.next.updatedAt,
        });
      } catch {
        // 掲示板同期エラーは元の記録保存を失敗させない
      }
      let deskReward = null;
      try {
        deskReward = await applyDeskSessionChange(db, targetStudentId, {
          sessionId: savedMeta.next.id,
          content: savedMeta.next.content,
          subject: 'subject' in savedMeta.next && typeof savedMeta.next.subject === 'string' ? savedMeta.next.subject : undefined,
          minutes: savedMeta.next.minutes,
          isExisting: savedMeta.isExisting,
          oldCreatedAt: savedMeta.oldCreatedAt,
        });
      } catch {
        // デスク育成の集計失敗は元の記録保存を失敗させない
      }
      invalidateRankingCache();
      return NextResponse.json(
        { ok: true, ...(deskReward ? { deskReward } : {}) },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (action === 'session-delete') {
      if (auth.role !== 'student' || !validDate(value.date) || value.date > todayJst() || !validSessionId(value.sessionId)) return respond('この記録は削除できません', 403);
      const date = value.date as string;
      const removedInfo = await db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(dayRef);
        let previous = snapshot.data() || {};
        if (!snapshot.exists && targetStudentId === 'default-student') {
          const oldSnap = await transaction.get(db.collection('days').doc(date));
          if (oldSnap.exists) previous = oldSnap.data() || {};
        }

        const sessions = sessionsFromDay(previous);
        const removed = sessions.find((session) => session.id === value.sessionId);
        if (!removed) return null;
        transaction.set(dayRef, { date, sessions: sessions.filter((session) => session.id !== value.sessionId), updatedAt: new Date().toISOString() }, { merge: true });
        return {
          evidencePath: removed.evidencePath,
          externalRecordId: removed.externalRecordId,
          createdAt: removed.createdAt,
        };
      });

      if (removedInfo) {
        if (removedInfo.evidencePath) await del(removedInfo.evidencePath).catch(() => undefined);
        await recordSyncTombstone(
          db,
          targetStudentId,
          value.sessionId,
          date,
          removedInfo.externalRecordId
        );
        try {
          await applyDeskSessionChange(db, targetStudentId, {
            sessionId: value.sessionId,
            deleted: true,
            isExisting: true,
            oldCreatedAt: removedInfo.createdAt,
          });
        } catch {
          // ignore desk sync failure
        }
      }
      try {
        await syncBoardPostDelete(db, auth.teacherId || 'default-teacher', targetStudentId, value.sessionId);
      } catch {
        // ignore board sync failure
      }
      invalidateRankingCache();
      return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
    }

    if (action === 'session-photo') {
      if (auth.role !== 'student' || !validDate(value.date) || !isStudentDate(value.date) || !validSessionId(value.sessionId) || typeof value.evidencePath !== 'string') return respond('写真を確認できません', 403);
      const parsed = parseEvidencePath(value.evidencePath);
      if (!parsed || parsed.studentId !== auth.studentId || parsed.date !== value.date || parsed.sessionId !== value.sessionId) return respond('写真を確認できません', 400);

      const blob = await head(value.evidencePath);
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(blob.contentType) || blob.size > 5 * 1024 * 1024) return respond('画像は5MB以下のJPEG、PNG、WebPにしてください', 400);

      const date = value.date as string;
      const previousPath = await db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(dayRef);
        let previous = snapshot.data() || {};
        if (!snapshot.exists && targetStudentId === 'default-student') {
          const oldSnap = await transaction.get(db.collection('days').doc(date));
          if (oldSnap.exists) previous = oldSnap.data() || {};
        }

        const sessions = sessionsFromDay(previous);
        const old = sessions.find((session) => session.id === value.sessionId);
        if (!old) return null;
        transaction.set(dayRef, {
          date,
          sessions: sessions.map((session) => session.id === value.sessionId ? { ...session, evidencePath: value.evidencePath as string, updatedAt: new Date().toISOString() } : session),
          updatedAt: new Date().toISOString(),
        }, { merge: true });
        return old.evidencePath || '';
      });

      if (previousPath === null) return respond('記録が見つかりません', 404);
      if (previousPath) await del(previousPath).catch(() => undefined);
      try {
        await syncBoardPostPhoto(db, auth.teacherId || 'default-teacher', targetStudentId, value.sessionId, value.evidencePath);
      } catch {
        // ignore board sync failure
      }
      invalidateRankingCache();
      return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
    }

    if (action === 'review' || action === 'review-save') {
      if (auth.role !== 'teacher' || !validDate(value.date) || value.date > todayJst()) return respond('この操作はできません', 403);
      if (typeof value.comment !== 'string' || value.comment.length > 1000) return respond('返信コメントを確認してください', 400);
      const comment = value.comment.trim();
      const date = value.date as string;

      const found = await db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(dayRef);
        let previous = snapshot.data() || {};
        if (!snapshot.exists && targetStudentId === 'default-student') {
          const oldSnap = await transaction.get(db.collection('days').doc(date));
          if (oldSnap.exists) previous = oldSnap.data() || {};
        }

        if (!sessionsFromDay(previous).length) return false;
        transaction.set(dayRef, { date, review: { comment, reviewedAt: new Date().toISOString() } }, { merge: true });
        return true;
      });

      if (!found) return respond('学習記録がありません', 404);
      return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
    }

    return respond('更新内容を確認してください', 400);
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return respond('データを保存できませんでした', 503);
  }
}
