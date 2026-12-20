import crypto from 'node:crypto';
import {
  database,
  isStudentDate,
  sessionsFromDay,
  validDate,
} from '../../../../../lib/homework-server';
import { syncBoardPostUpsert } from '../../../../../lib/board-server';
import {
  corsJson,
  getCorsCheck,
  handleCorsOptions,
  RelayHttpError,
  resolveActiveStudyQuestLink,
  verifyStudyQuestBearerToken,
} from '../../../../../lib/studyquest-relay';

const ALLOW_METHODS = 'POST, OPTIONS';
const RECORD_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

const todayJst = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date());

export async function OPTIONS(request: Request) {
  return handleCorsOptions(request, ALLOW_METHODS);
}

export async function POST(request: Request) {
  const cors = getCorsCheck(request, ALLOW_METHODS);
  if (!cors.allowed) {
    return corsJson(request, ALLOW_METHODS, { error: '許可されていないオリジンです' }, 403);
  }

  try {
    const verified = await verifyStudyQuestBearerToken(request);
    const db = database();
    const link = await resolveActiveStudyQuestLink(db, verified.uid);

    if (!link.linked) {
      if (link.reason === 'token_revoked') {
        return corsJson(
          request,
          ALLOW_METHODS,
          {
            error:
              '宿題ノート側の連携キーが無効化または再発行されました。設定または記録画面から新しい連携キーで再接続してください。',
            code: 'token_revoked',
          },
          401
        );
      }
      if (link.reason === 'student_unavailable') {
        return corsJson(
          request,
          ALLOW_METHODS,
          {
            error: '接続先の宿題ノートアカウントが利用停止中のため記録を送信できません。',
            code: 'student_unavailable',
          },
          403
        );
      }
      return corsJson(
        request,
        ALLOW_METHODS,
        {
          error:
            '宿題ノートと連携されていません。先に宿題ノートの連携キーを入力して接続してください。',
          code: 'not_linked',
        },
        401
      );
    }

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

    const date = body.date;
    if (
      typeof date !== 'string' ||
      !validDate(date) ||
      date > todayJst() ||
      !isStudentDate(date)
    ) {
      return corsJson(
        request,
        ALLOW_METHODS,
        {
          error: '宿題ノートへの記録日付は日本時間の今日または昨日にしてください。',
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

    let validMinutes: number | undefined;
    if (body.minutes !== undefined && body.minutes !== null) {
      if (
        !Number.isInteger(body.minutes) ||
        (body.minutes as number) < 1 ||
        (body.minutes as number) > 1440
      ) {
        return corsJson(
          request,
          ALLOW_METHODS,
          {
            error: '学習時間（minutes）は 1〜1440 の整数で指定してください。',
            code: 'invalid_minutes',
          },
          400
        );
      }
      validMinutes = body.minutes as number;
    }

    const dedupRef = db.collection('studyquest_syncs').doc(`${verified.uid}_${recordId}`);
    const dayRef = db
      .collection('students')
      .doc(link.studentId)
      .collection('days')
      .doc(date);

    const result = await db.runTransaction(async (tx) => {
      const dedupSnap = await tx.get(dedupRef);
      if (dedupSnap.exists) {
        const existing = (dedupSnap.data() || {}) as Record<string, unknown>;
        return {
          alreadySynced: true,
          id: typeof existing.sessionId === 'string' ? existing.sessionId : null,
          date: typeof existing.date === 'string' ? existing.date : date,
        };
      }

      const daySnap = await tx.get(dayRef);
      const sessions = sessionsFromDay(daySnap.data() || {});
      const sessionId = crypto.randomUUID();
      const nowIso = new Date().toISOString();

      sessions.push({
        id: sessionId,
        content,
        ...(validMinutes === undefined ? {} : { minutes: validMinutes }),
        source: 'manual',
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      tx.set(dayRef, { date, sessions, updatedAt: nowIso }, { merge: true });
      tx.set(dedupRef, {
        studyQuestUid: verified.uid,
        recordId,
        studentId: link.studentId,
        sessionId,
        date,
        createdAt: nowIso,
      });

      return {
        alreadySynced: false,
        id: sessionId,
        date,
        createdAt: nowIso,
      };
    });

    if (!result.alreadySynced && result.id) {
      try {
        await syncBoardPostUpsert(db, undefined, link.studentId, {
          id: result.id,
          date: result.date,
          content,
          ...(validMinutes === undefined ? {} : { minutes: validMinutes }),
          source: 'integration',
          createdAt: result.createdAt || new Date().toISOString(),
          updatedAt: result.createdAt || new Date().toISOString(),
        });
      } catch {
        // ignore board sync failure
      }
    }

    return corsJson(
      request,
      ALLOW_METHODS,
      {
        ok: true,
        id: result.id,
        date: result.date,
        alreadySynced: result.alreadySynced,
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
    return corsJson(
      request,
      ALLOW_METHODS,
      { error: '宿題ノートへの記録保存に失敗しました。', code: 'save_failed' },
      503
    );
  }
}
