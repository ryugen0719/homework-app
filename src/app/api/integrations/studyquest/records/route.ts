import crypto from 'node:crypto';
import { FieldPath } from 'firebase-admin/firestore';
import { isFirestoreQuotaError } from '../../../../../lib/firestore-quota';
import {
  database,
  offsetDateJst,
  recordSyncTombstone,
  removeGroupLiveEntry,
  resolveUserGroupId,
  sanitizeExternalRecordId,
  sanitizeIsoTimestamp,
  sessionsFromDay,
  type StudySession,
  validDate,
} from '../../../../../lib/homework-server';
import { syncBoardPostDelete, syncBoardPostUpsert } from '../../../../../lib/board-server';
import { applyDeskSessionChange } from '../../../../../lib/desk-server';
import { invalidateRankingCache } from '../../../../../lib/server-cache';
import { normalizeSubjectName } from '../../../../../lib/subject-classifier';
import {
  corsJson,
  getCorsCheck,
  handleCorsOptions,
  RelayHttpError,
  resolveActiveStudyQuestLink,
  verifyStudyQuestBearerToken,
} from '../../../../../lib/studyquest-relay';

const ALLOW_METHODS = 'GET, POST, PATCH, DELETE, OPTIONS';
const RECORD_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const UUID_PATTERN = /^[a-f0-9-]{36}$/i;
const MAX_SYNC_WINDOW_DAYS = 30;
const DEFAULT_SYNC_WINDOW_DAYS = 14;

const todayJst = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date());

function parseWindowDays(raw: string | null): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_SYNC_WINDOW_DAYS;
  return Math.max(1, Math.min(MAX_SYNC_WINDOW_DAYS, Math.floor(n)));
}

function isAllowedWriteDate(date: string, today: string): boolean {
  if (!validDate(date) || date > today) return false;
  const earliest = offsetDateJst(today, -(DEFAULT_SYNC_WINDOW_DAYS - 1));
  return date >= earliest;
}

function parseMinutes(raw: unknown): { ok: true; value: number | undefined } | { ok: false } {
  if (raw === undefined || raw === null) return { ok: true, value: undefined };
  if (!Number.isInteger(raw) || (raw as number) < 0 || (raw as number) > 1440) {
    return { ok: false };
  }
  const n = raw as number;
  return { ok: true, value: n === 0 ? undefined : n };
}

type ResolvedLinkResult =
  | {
      ok: true;
      db: FirebaseFirestore.Firestore;
      uid: string;
      studentId: string;
      teacherId: string;
    }
  | {
      ok: false;
      errorResponse: Response;
    };

async function authenticateLinkedStudent(request: Request): Promise<ResolvedLinkResult> {
  const verified = await verifyStudyQuestBearerToken(request);
  const db = database();
  const link = await resolveActiveStudyQuestLink(db, verified.uid);

  if (!link.linked) {
    if (link.reason === 'token_revoked') {
      return {
        ok: false,
        errorResponse: corsJson(
          request,
          ALLOW_METHODS,
          {
            error:
              '宿題ノート側の連携キーが無効化または再発行されました。設定または記録画面から新しい連携キーで再接続してください。',
            code: 'token_revoked',
          },
          401
        ),
      };
    }
    if (link.reason === 'student_unavailable') {
      return {
        ok: false,
        errorResponse: corsJson(
          request,
          ALLOW_METHODS,
          {
            error: '接続先の宿題ノートアカウントが利用停止中のため操作できません。',
            code: 'student_unavailable',
          },
          403
        ),
      };
    }
    return {
      ok: false,
      errorResponse: corsJson(
        request,
        ALLOW_METHODS,
        {
          error:
            '宿題ノートと連携されていません。先に宿題ノートと接続してください。',
          code: 'not_linked',
        },
        401
      ),
    };
  }

  return {
    ok: true,
    db,
    uid: verified.uid,
    studentId: link.studentId,
    teacherId: link.teacherId,
  };
}

async function findSessionInRecentDays(
  db: FirebaseFirestore.Firestore,
  studentId: string,
  sessionId: string,
  preferredDate?: string
): Promise<{ date: string; session: StudySession } | null> {
  const today = todayJst();
  const candidateDates: string[] = [];
  if (preferredDate && validDate(preferredDate)) {
    candidateDates.push(preferredDate);
  }
  const studentRef = db.collection('students').doc(studentId);

  for (const date of candidateDates) {
    const snap = await studentRef.collection('days').doc(date).get();
    const sessions = sessionsFromDay(snap.exists ? snap.data() || {} : {});
    const found = sessions.find((s) => s.id === sessionId);
    if (found) return { date, session: found };
  }

  const startDate = offsetDateJst(today, -(MAX_SYNC_WINDOW_DAYS - 1));
  const daysSnap = await studentRef
    .collection('days')
    .where(FieldPath.documentId(), '>=', startDate)
    .where(FieldPath.documentId(), '<=', today)
    .get();

  for (const doc of daysSnap.docs) {
    if (candidateDates.includes(doc.id)) continue;
    const found = sessionsFromDay(doc.data() || {}).find((s) => s.id === sessionId);
    if (found) return { date: doc.id, session: found };
  }

  if (studentId === 'default-student') {
    const legacySnap = await db
      .collection('days')
      .where(FieldPath.documentId(), '>=', startDate)
      .where(FieldPath.documentId(), '<=', today)
      .get();
    for (const doc of legacySnap.docs) {
      const found = sessionsFromDay(doc.data() || {}).find((s) => s.id === sessionId);
      if (found) return { date: doc.id, session: found };
    }
  }

  return null;
}

export async function OPTIONS(request: Request) {
  return handleCorsOptions(request, ALLOW_METHODS);
}

/**
 * 宿題ノート → Study Quest 差分取得
 * - ?init=1 : 過去記録を取り込まずに基準時刻 serverNow のみを返す（初回カーソル初期化）
 * - ?since=<ISO>&days=<1..30> : since より新しく更新された記録・削除トゥームストーンを返す
 */
export async function GET(request: Request) {
  const cors = getCorsCheck(request, ALLOW_METHODS);
  if (!cors.allowed) {
    return corsJson(request, ALLOW_METHODS, { error: '許可されていないオリジンです' }, 403);
  }

  try {
    const auth = await authenticateLinkedStudent(request);
    if (!auth.ok) return auth.errorResponse;
    const { db, uid, studentId } = auth;

    const url = new URL(request.url);
    const initFlag = url.searchParams.get('init');
    const serverNow = new Date().toISOString();

    if (initFlag === '1' || initFlag === 'true') {
      return corsJson(
        request,
        ALLOW_METHODS,
        { ok: true, serverNow, upserts: [], deletes: [] },
        200
      );
    }

    const sinceRaw = url.searchParams.get('since') || '';
    const sinceIso = sanitizeIsoTimestamp(sinceRaw);
    if (!sinceIso) {
      return corsJson(
        request,
        ALLOW_METHODS,
        { error: 'since パラメータ（ISO日時）を指定してください。', code: 'invalid_since' },
        400
      );
    }
    const sinceMs = Date.parse(sinceIso);
    const windowDays = parseWindowDays(url.searchParams.get('days'));
    const today = todayJst();
    const startDate = offsetDateJst(today, -(windowDays - 1));
    const studentRef = db.collection('students').doc(studentId);

    const [syncsSnap, daysSnap, tombstonesSnap] = await Promise.all([
      db
        .collection('studyquest_syncs')
        .where('studyQuestUid', '==', uid)
        .where('studentId', '==', studentId)
        .get(),
      studentRef
        .collection('days')
        .where(FieldPath.documentId(), '>=', startDate)
        .where(FieldPath.documentId(), '<=', today)
        .get(),
      studentRef
        .collection('syncTombstones')
        .where('deletedAt', '>', sinceIso)
        .get()
        .catch(() => null),
    ]);

    const syncBySessionId = new Map<
      string,
      { recordId: string; origin: 'homework' | 'studyquest'; updatedAt?: string; deletedAt?: string; date?: string }
    >();
    const deletesBySessionId = new Map<
      string,
      { sessionId: string; date: string | null; linkedStudyQuestRecordId: string | null; deletedAt: string }
    >();

    for (const doc of syncsSnap.docs) {
      const d = (doc.data() || {}) as Record<string, unknown>;
      if (typeof d.studentId === 'string' && d.studentId !== studentId) continue;
      const sessionId = typeof d.sessionId === 'string' ? d.sessionId : '';
      const recordId = typeof d.recordId === 'string' ? d.recordId : '';
      const deletedAt = typeof d.deletedAt === 'string' ? d.deletedAt : undefined;
      const updatedAt = typeof d.updatedAt === 'string' ? d.updatedAt : undefined;
      const date = typeof d.date === 'string' ? d.date : undefined;
      const origin: 'homework' | 'studyquest' =
        d.origin === 'homework' ? 'homework' : 'studyquest';

      if (sessionId) {
        syncBySessionId.set(sessionId, { recordId, origin, updatedAt, deletedAt, date });
        if (deletedAt && Date.parse(deletedAt) > sinceMs) {
          deletesBySessionId.set(sessionId, {
            sessionId,
            date: date || null,
            linkedStudyQuestRecordId: recordId || null,
            deletedAt,
          });
        }
      }
    }

    if (tombstonesSnap) {
      for (const doc of tombstonesSnap.docs) {
        const d = (doc.data() || {}) as Record<string, unknown>;
        const sessionId = typeof d.sessionId === 'string' ? d.sessionId : doc.id;
        const deletedAt = typeof d.deletedAt === 'string' ? d.deletedAt : '';
        if (!sessionId || !deletedAt || Date.parse(deletedAt) <= sinceMs) continue;
        const linkedFromSync = syncBySessionId.get(sessionId)?.recordId || null;
        const linkedId =
          typeof d.linkedStudyQuestRecordId === 'string' && d.linkedStudyQuestRecordId.trim()
            ? d.linkedStudyQuestRecordId.trim()
            : linkedFromSync;
        deletesBySessionId.set(sessionId, {
          sessionId,
          date: typeof d.date === 'string' ? d.date : null,
          linkedStudyQuestRecordId: linkedId,
          deletedAt,
        });
      }
    }

    const dayDataByDate = new Map<string, Record<string, unknown>>();
    for (const doc of daysSnap.docs) {
      dayDataByDate.set(doc.id, (doc.data() || {}) as Record<string, unknown>);
    }

    if (studentId === 'default-student') {
      const legacySnap = await db
        .collection('days')
        .where(FieldPath.documentId(), '>=', startDate)
        .where(FieldPath.documentId(), '<=', today)
        .get();
      for (const doc of legacySnap.docs) {
        if (!dayDataByDate.has(doc.id)) {
          dayDataByDate.set(doc.id, (doc.data() || {}) as Record<string, unknown>);
        }
      }
    }

    const upserts: Array<{
      sessionId: string;
      date: string;
      content: string;
      subject: string | null;
      minutes: number;
      source: 'manual' | 'live';
      startedAt: string | null;
      endedAt: string | null;
      createdAt: string;
      updatedAt: string;
      origin: 'homework' | 'studyquest';
      linkedStudyQuestRecordId: string | null;
    }> = [];

    for (const [date, data] of dayDataByDate.entries()) {
      const sessions = sessionsFromDay(data);
      for (const session of sessions) {
        const ts = session.updatedAt || session.createdAt || '';
        const tsMs = ts ? Date.parse(ts) : Number.NaN;
        if (Number.isNaN(tsMs) || tsMs <= sinceMs) continue;

        const syncMeta = syncBySessionId.get(session.id);
        const origin: 'homework' | 'studyquest' =
          syncMeta?.origin || session.syncOrigin || 'homework';
        const linkedStudyQuestRecordId =
          syncMeta?.recordId || session.externalRecordId || null;

        upserts.push({
          sessionId: session.id,
          date,
          content: session.content,
          subject: session.subject || null,
          minutes: typeof session.minutes === 'number' && session.minutes > 0 ? session.minutes : 0,
          source: session.source === 'live' ? 'live' : 'manual',
          startedAt: session.startedAt || null,
          endedAt: session.endedAt || null,
          createdAt: session.createdAt || ts,
          updatedAt: ts,
          origin,
          linkedStudyQuestRecordId,
        });
      }
    }

    upserts.sort((a, b) => Date.parse(a.updatedAt) - Date.parse(b.updatedAt));
    const deletes = Array.from(deletesBySessionId.values()).sort(
      (a, b) => Date.parse(a.deletedAt) - Date.parse(b.deletedAt)
    );

    return corsJson(
      request,
      ALLOW_METHODS,
      { ok: true, serverNow, upserts, deletes },
      200
    );
  } catch (err) {
    if (err instanceof RelayHttpError) {
      return corsJson(
        request,
        ALLOW_METHODS,
        { error: err.message, code: err.code },
        err.status
      );
    }
    if (isFirestoreQuotaError(err)) {
      return corsJson(
        request,
        ALLOW_METHODS,
        {
          error: '現在アクセスが集中しています。少し待ってからお試しください。',
          code: 'firestore_quota_exceeded',
        },
        503
      );
    }
    return corsJson(
      request,
      ALLOW_METHODS,
      { error: '宿題ノートの差分取得に失敗しました。', code: 'delta_fetch_failed' },
      503
    );
  }
}

/**
 * Study Quest → 宿題ノート 記録作成（冪等・0分メモ記録・clearLiveTimer対応）
 */
export async function POST(request: Request) {
  const cors = getCorsCheck(request, ALLOW_METHODS);
  if (!cors.allowed) {
    return corsJson(request, ALLOW_METHODS, { error: '許可されていないオリジンです' }, 403);
  }

  try {
    const auth = await authenticateLinkedStudent(request);
    if (!auth.ok) return auth.errorResponse;
    const { db, uid, studentId } = auth;

    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return corsJson(
        request,
        ALLOW_METHODS,
        { error: 'リクエスト形式が不正です。', code: 'invalid_json' },
        400
      );
    }

    const recordId = typeof body.recordId === 'string' ? body.recordId.trim() : '';
    if (!RECORD_ID_PATTERN.test(recordId)) {
      return corsJson(
        request,
        ALLOW_METHODS,
        { error: '記録ID（recordId）が不正です。', code: 'invalid_record_id' },
        400
      );
    }

    const today = todayJst();
    const date = body.date;
    if (typeof date !== 'string' || !isAllowedWriteDate(date, today)) {
      return corsJson(
        request,
        ALLOW_METHODS,
        {
          error: '宿題ノートへの記録日付は直近14日以内（日本時間・今日まで）にしてください。',
          code: 'invalid_date',
        },
        400
      );
    }

    const content = typeof body.content === 'string' ? body.content.trim() : '';
    if (!content || content.length > 1000) {
      return corsJson(
        request,
        ALLOW_METHODS,
        {
          error: '学習内容は 1〜1000 文字で入力してください。',
          code: 'invalid_content',
        },
        400
      );
    }

    const parsedMinutes = parseMinutes(body.minutes);
    if (!parsedMinutes.ok) {
      return corsJson(
        request,
        ALLOW_METHODS,
        {
          error: '学習時間（minutes）は 0〜1440 の整数で指定してください。',
          code: 'invalid_minutes',
        },
        400
      );
    }
    const validMinutes = parsedMinutes.value;
    const subject =
      typeof body.subject === 'string' ? normalizeSubjectName(body.subject) : '';
    const source: 'manual' | 'live' = body.source === 'live' ? 'live' : 'manual';
    const startedAt = sanitizeIsoTimestamp(body.startedAt);
    const endedAt = sanitizeIsoTimestamp(body.endedAt);
    const clearLiveTimer = Boolean(body.clearLiveTimer);

    const dedupRef = db.collection('studyquest_syncs').doc(`${uid}_${studentId}_${recordId}`);
    const studentRef = db.collection('students').doc(studentId);
    const dayRef = studentRef.collection('days').doc(date);
    const liveTimerRef = studentRef.collection('liveTimer').doc('current');

    const result = await db.runTransaction(async (tx) => {
      const dedupSnap = await tx.get(dedupRef);
      if (dedupSnap.exists) {
        const existing = (dedupSnap.data() || {}) as Record<string, unknown>;
        if (!existing.deletedAt && (!existing.studentId || existing.studentId === studentId)) {
          if (clearLiveTimer) {
            tx.delete(liveTimerRef);
          }
          return {
            alreadySynced: true,
            id: typeof existing.sessionId === 'string' ? existing.sessionId : null,
            date: typeof existing.date === 'string' ? existing.date : date,
            updatedAt:
              typeof existing.updatedAt === 'string'
                ? existing.updatedAt
                : typeof existing.createdAt === 'string'
                  ? existing.createdAt
                  : undefined,
          };
        }
      }

      const daySnap = await tx.get(dayRef);
      const sessions = sessionsFromDay(daySnap.data() || {});
      const sessionId = crypto.randomUUID();
      const nowIso = new Date().toISOString();

      const nextSession: StudySession = {
        id: sessionId,
        content,
        ...(subject ? { subject } : {}),
        ...(validMinutes === undefined ? {} : { minutes: validMinutes }),
        source,
        ...(startedAt ? { startedAt } : {}),
        ...(endedAt ? { endedAt } : {}),
        syncOrigin: 'studyquest',
        externalRecordId: recordId,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      sessions.push(nextSession);

      tx.set(dayRef, { date, sessions, updatedAt: nowIso }, { merge: true });
      tx.set(dedupRef, {
        studyQuestUid: uid,
        recordId,
        studentId,
        sessionId,
        date,
        origin: 'studyquest',
        createdAt: nowIso,
        updatedAt: nowIso,
        deletedAt: null,
      });
      if (clearLiveTimer) {
        tx.delete(liveTimerRef);
      }

      return {
        alreadySynced: false,
        id: sessionId,
        date,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    });

    if (clearLiveTimer) {
      const groupId = await resolveUserGroupId(db, studentId);
      await removeGroupLiveEntry(db, groupId, studentId, {
        recordLeaveEvent: true,
      });
      invalidateRankingCache();
    }

    if (!result.alreadySynced && result.id) {
      try {
        const groupId = await resolveUserGroupId(db, studentId);
        await syncBoardPostUpsert(db, groupId, studentId, {
          id: result.id,
          date: result.date,
          content,
          ...(subject ? { subject } : {}),
          ...(validMinutes === undefined ? {} : { minutes: validMinutes }),
          source: source === 'live' ? 'live' : 'integration',
          createdAt: result.createdAt || new Date().toISOString(),
          updatedAt: result.createdAt || new Date().toISOString(),
        });
      } catch {
        // ignore board sync failure
      }
      try {
        await applyDeskSessionChange(db, studentId, {
          sessionId: result.id,
          content,
          ...(subject ? { subject } : {}),
          ...(validMinutes === undefined ? {} : { minutes: validMinutes }),
        });
      } catch {
        // ignore desk sync failure
      }
      invalidateRankingCache();
    }

    return corsJson(
      request,
      ALLOW_METHODS,
      {
        ok: true,
        id: result.id,
        date: result.date,
        alreadySynced: result.alreadySynced,
        updatedAt: result.updatedAt || result.createdAt || new Date().toISOString(),
      },
      result.alreadySynced ? 200 : 201
    );
  } catch (err) {
    if (err instanceof RelayHttpError) {
      return corsJson(
        request,
        ALLOW_METHODS,
        { error: err.message, code: err.code },
        err.status
      );
    }
    if (isFirestoreQuotaError(err)) {
      return corsJson(
        request,
        ALLOW_METHODS,
        {
          error: '現在アクセスが集中しています。少し待ってからお試しください。',
          code: 'firestore_quota_exceeded',
        },
        503
      );
    }
    return corsJson(
      request,
      ALLOW_METHODS,
      { error: '宿題ノートへの記録保存に失敗しました。', code: 'save_failed' },
      503
    );
  }
}

/**
 * Study Quest → 宿題ノート 記録編集（日付変更移動も対応）
 */
export async function PATCH(request: Request) {
  const cors = getCorsCheck(request, ALLOW_METHODS);
  if (!cors.allowed) {
    return corsJson(request, ALLOW_METHODS, { error: '許可されていないオリジンです' }, 403);
  }

  try {
    const auth = await authenticateLinkedStudent(request);
    if (!auth.ok) return auth.errorResponse;
    const { db, uid, studentId } = auth;

    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return corsJson(
        request,
        ALLOW_METHODS,
        { error: 'リクエスト形式が不正です。', code: 'invalid_json' },
        400
      );
    }

    const recordId = sanitizeExternalRecordId(body.recordId);
    const bodySessionId =
      typeof body.sessionId === 'string' && UUID_PATTERN.test(body.sessionId.trim())
        ? body.sessionId.trim()
        : '';

    if (!recordId && !bodySessionId) {
      return corsJson(
        request,
        ALLOW_METHODS,
        { error: 'recordId または sessionId が必要です。', code: 'missing_identifier' },
        400
      );
    }

    const content = typeof body.content === 'string' ? body.content.trim() : '';
    if (!content || content.length > 1000) {
      return corsJson(
        request,
        ALLOW_METHODS,
        { error: '学習内容は 1〜1000 文字で入力してください。', code: 'invalid_content' },
        400
      );
    }

    const parsedMinutes = parseMinutes(body.minutes);
    if (!parsedMinutes.ok) {
      return corsJson(
        request,
        ALLOW_METHODS,
        { error: '学習時間（minutes）は 0〜1440 の整数で指定してください。', code: 'invalid_minutes' },
        400
      );
    }
    const validMinutes = parsedMinutes.value;
    const hasSubject = body.subject !== undefined;
    const subject =
      typeof body.subject === 'string' ? normalizeSubjectName(body.subject) : '';
    const today = todayJst();
    const requestedDate = typeof body.date === 'string' ? body.date.trim() : '';
    const previousDate = typeof body.previousDate === 'string' ? body.previousDate.trim() : '';

    if (requestedDate && !isAllowedWriteDate(requestedDate, today)) {
      return corsJson(
        request,
        ALLOW_METHODS,
        { error: '更新先の日付は直近14日以内（日本時間・今日まで）にしてください。', code: 'invalid_date' },
        400
      );
    }

    const scopedDedupRef = recordId
      ? db.collection('studyquest_syncs').doc(`${uid}_${studentId}_${recordId}`)
      : null;
    const scopedDedupSnap = scopedDedupRef ? await scopedDedupRef.get() : null;
    const dedupRef = scopedDedupRef;
    let dedupData: Record<string, unknown> | null = scopedDedupSnap?.exists
      ? ((scopedDedupSnap.data() || {}) as Record<string, unknown>)
      : null;

    if (recordId && !dedupData) {
      const legacyDedupSnap = await db.collection('studyquest_syncs').doc(`${uid}_${recordId}`).get();
      if (legacyDedupSnap.exists) {
        const legacyData = (legacyDedupSnap.data() || {}) as Record<string, unknown>;
        if (legacyData.studentId === studentId) {
          dedupData = legacyData;
        }
      }
    }

    const targetSessionId =
      bodySessionId ||
      (dedupData && typeof dedupData.sessionId === 'string' ? dedupData.sessionId : '');
    const hintOldDate =
      previousDate ||
      (dedupData && typeof dedupData.date === 'string' ? dedupData.date : '') ||
      requestedDate;

    if (!targetSessionId || !UUID_PATTERN.test(targetSessionId)) {
      return corsJson(
        request,
        ALLOW_METHODS,
        { error: '同期対象の記録が宿題ノートで見つかりませんでした。', code: 'not_found' },
        404
      );
    }

    const located = await findSessionInRecentDays(db, studentId, targetSessionId, hintOldDate);
    if (!located) {
      return corsJson(
        request,
        ALLOW_METHODS,
        { error: '更新対象の記録が宿題ノートで見つかりませんでした。', code: 'not_found' },
        404
      );
    }

    const oldDate = located.date;
    const newDate = requestedDate || oldDate;
    const nowIso = new Date().toISOString();
    const studentRef = db.collection('students').doc(studentId);
    const oldDayRef = studentRef.collection('days').doc(oldDate);
    const newDayRef = studentRef.collection('days').doc(newDate);

    const updatedSession = await db.runTransaction(async (tx) => {
      const oldSnap = await tx.get(oldDayRef);
      const oldSessions = sessionsFromDay(oldSnap.exists ? oldSnap.data() || {} : {});
      const existing = oldSessions.find((s) => s.id === targetSessionId);
      if (!existing) return null;

      const nextSession: StudySession = {
        id: existing.id,
        content,
        ...(hasSubject
          ? subject
            ? { subject }
            : {}
          : existing.subject
            ? { subject: existing.subject }
            : {}),
        ...(validMinutes === undefined ? {} : { minutes: validMinutes }),
        ...(existing.evidencePath ? { evidencePath: existing.evidencePath } : {}),
        ...(existing.source ? { source: existing.source } : {}),
        ...(existing.startedAt ? { startedAt: existing.startedAt } : {}),
        ...(existing.endedAt ? { endedAt: existing.endedAt } : {}),
        syncOrigin: 'studyquest',
        ...(recordId
          ? { externalRecordId: recordId }
          : existing.externalRecordId
            ? { externalRecordId: existing.externalRecordId }
            : {}),
        createdAt: existing.createdAt || nowIso,
        updatedAt: nowIso,
      };

      if (oldDate === newDate) {
        const nextSessions = oldSessions.map((s) => (s.id === targetSessionId ? nextSession : s));
        tx.set(oldDayRef, { date: oldDate, sessions: nextSessions, updatedAt: nowIso }, { merge: true });
      } else {
        const newSnap = await tx.get(newDayRef);
        const newSessions = sessionsFromDay(newSnap.exists ? newSnap.data() || {} : {});
        tx.set(
          oldDayRef,
          { date: oldDate, sessions: oldSessions.filter((s) => s.id !== targetSessionId), updatedAt: nowIso },
          { merge: true }
        );
        tx.set(
          newDayRef,
          { date: newDate, sessions: [...newSessions.filter((s) => s.id !== targetSessionId), nextSession], updatedAt: nowIso },
          { merge: true }
        );
      }

      if (dedupRef) {
        tx.set(
          dedupRef,
          {
            studyQuestUid: uid,
            recordId,
            studentId,
            sessionId: targetSessionId,
            date: newDate,
            origin: 'studyquest',
            updatedAt: nowIso,
            deletedAt: null,
          },
          { merge: true }
        );
      }
      return nextSession;
    });

    if (!updatedSession) {
      return corsJson(
        request,
        ALLOW_METHODS,
        { error: '更新対象の記録が見つかりませんでした。', code: 'not_found' },
        404
      );
    }

    try {
      const groupId = await resolveUserGroupId(db, studentId);
      await syncBoardPostUpsert(db, groupId, studentId, {
        id: updatedSession.id,
        date: newDate,
        content: updatedSession.content,
        ...(updatedSession.subject ? { subject: updatedSession.subject } : {}),
        ...(updatedSession.minutes === undefined ? {} : { minutes: updatedSession.minutes }),
        ...(updatedSession.evidencePath ? { evidencePath: updatedSession.evidencePath } : {}),
        source: updatedSession.source === 'live' ? 'live' : 'integration',
        createdAt: updatedSession.createdAt || nowIso,
        updatedAt: nowIso,
      });
    } catch {
      // ignore board sync failure
    }
    try {
      await applyDeskSessionChange(db, studentId, {
        sessionId: updatedSession.id,
        content: updatedSession.content,
        subject: updatedSession.subject,
        minutes: updatedSession.minutes,
        isExisting: true,
        oldCreatedAt: updatedSession.createdAt,
      });
    } catch {
      // ignore desk sync failure
    }
    invalidateRankingCache();

    return corsJson(
      request,
      ALLOW_METHODS,
      { ok: true, id: updatedSession.id, date: newDate, updatedAt: nowIso },
      200
    );
  } catch (err) {
    if (err instanceof RelayHttpError) {
      return corsJson(
        request,
        ALLOW_METHODS,
        { error: err.message, code: err.code },
        err.status
      );
    }
    if (isFirestoreQuotaError(err)) {
      return corsJson(
        request,
        ALLOW_METHODS,
        {
          error: '現在アクセスが集中しています。少し待ってからお試しください。',
          code: 'firestore_quota_exceeded',
        },
        503
      );
    }
    return corsJson(
      request,
      ALLOW_METHODS,
      { error: '宿題ノートの記録更新に失敗しました。', code: 'update_failed' },
      503
    );
  }
}

/**
 * Study Quest → 宿題ノート 記録削除（トゥームストーン記録＋掲示板削除）
 */
export async function DELETE(request: Request) {
  const cors = getCorsCheck(request, ALLOW_METHODS);
  if (!cors.allowed) {
    return corsJson(request, ALLOW_METHODS, { error: '許可されていないオリジンです' }, 403);
  }

  try {
    const auth = await authenticateLinkedStudent(request);
    if (!auth.ok) return auth.errorResponse;
    const { db, uid, studentId } = auth;

    const url = new URL(request.url);
    let recordId = sanitizeExternalRecordId(url.searchParams.get('recordId'));
    let bodySessionId =
      typeof url.searchParams.get('sessionId') === 'string' &&
      UUID_PATTERN.test((url.searchParams.get('sessionId') || '').trim())
        ? (url.searchParams.get('sessionId') || '').trim()
        : '';

    if (!recordId && !bodySessionId) {
      try {
        const body = (await request.json()) as Record<string, unknown>;
        recordId = sanitizeExternalRecordId(body.recordId);
        if (typeof body.sessionId === 'string' && UUID_PATTERN.test(body.sessionId.trim())) {
          bodySessionId = body.sessionId.trim();
        }
      } catch {
        // ignore missing body
      }
    }

    if (!recordId && !bodySessionId) {
      return corsJson(
        request,
        ALLOW_METHODS,
        { error: 'recordId または sessionId が必要です。', code: 'missing_identifier' },
        400
      );
    }

    const scopedDedupRef = recordId
      ? db.collection('studyquest_syncs').doc(`${uid}_${studentId}_${recordId}`)
      : null;
    const scopedDedupSnap = scopedDedupRef ? await scopedDedupRef.get() : null;
    let dedupRef = scopedDedupRef;
    let dedupSnap = scopedDedupSnap;
    let dedupData: Record<string, unknown> | null = scopedDedupSnap?.exists
      ? ((scopedDedupSnap.data() || {}) as Record<string, unknown>)
      : null;

    if (recordId && !dedupData) {
      const legacyDedupRef = db.collection('studyquest_syncs').doc(`${uid}_${recordId}`);
      const legacyDedupSnap = await legacyDedupRef.get();
      if (legacyDedupSnap.exists) {
        const legacyData = (legacyDedupSnap.data() || {}) as Record<string, unknown>;
        if (legacyData.studentId === studentId) {
          dedupRef = legacyDedupRef;
          dedupSnap = legacyDedupSnap;
          dedupData = legacyData;
        }
      }
    }

    const targetSessionId =
      bodySessionId ||
      (dedupData && typeof dedupData.sessionId === 'string' ? dedupData.sessionId : '');
    const hintDate = dedupData && typeof dedupData.date === 'string' ? dedupData.date : '';

    if (!targetSessionId || !UUID_PATTERN.test(targetSessionId)) {
      return corsJson(request, ALLOW_METHODS, { ok: true, deleted: false }, 200);
    }

    const located = await findSessionInRecentDays(db, studentId, targetSessionId, hintDate);
    const nowIso = new Date().toISOString();

    if (located) {
      const dayRef = db
        .collection('students')
        .doc(studentId)
        .collection('days')
        .doc(located.date);

      await db.runTransaction(async (tx) => {
        const snap = await tx.get(dayRef);
        const sessions = sessionsFromDay(snap.exists ? snap.data() || {} : {});
        tx.set(
          dayRef,
          {
            date: located.date,
            sessions: sessions.filter((s) => s.id !== targetSessionId),
            updatedAt: nowIso,
          },
          { merge: true }
        );
        if (dedupRef) {
          tx.set(
            dedupRef,
            {
              studyQuestUid: uid,
              recordId,
              studentId,
              sessionId: targetSessionId,
              date: located.date,
              updatedAt: nowIso,
              deletedAt: nowIso,
            },
            { merge: true }
          );
        }
      });

      await recordSyncTombstone(
        db,
        studentId,
        targetSessionId,
        located.date,
        recordId || located.session.externalRecordId
      );

      try {
        const groupId = await resolveUserGroupId(db, studentId);
        await syncBoardPostDelete(db, groupId, studentId, targetSessionId);
      } catch {
        // ignore board sync failure
      }
      try {
        await applyDeskSessionChange(db, studentId, {
          sessionId: targetSessionId,
          deleted: true,
          isExisting: true,
          oldCreatedAt: located.session.createdAt,
        });
      } catch {
        // ignore desk sync failure
      }
      invalidateRankingCache();
    } else if (dedupRef && dedupSnap?.exists) {
      await dedupRef.set({ deletedAt: nowIso, updatedAt: nowIso }, { merge: true });
    }

    return corsJson(
      request,
      ALLOW_METHODS,
      { ok: true, deleted: Boolean(located), id: targetSessionId },
      200
    );
  } catch (err) {
    if (err instanceof RelayHttpError) {
      return corsJson(
        request,
        ALLOW_METHODS,
        { error: err.message, code: err.code },
        err.status
      );
    }
    if (isFirestoreQuotaError(err)) {
      return corsJson(
        request,
        ALLOW_METHODS,
        {
          error: '現在アクセスが集中しています。少し待ってからお試しください。',
          code: 'firestore_quota_exceeded',
        },
        503
      );
    }
    return corsJson(
      request,
      ALLOW_METHODS,
      { error: '宿題ノートの記録削除に失敗しました。', code: 'delete_failed' },
      503
    );
  }
}
