import { isFirestoreQuotaError } from '../../../../../../lib/firestore-quota';
import { database } from '../../../../../../lib/homework-server';
import { checkRateLimit } from '../../../../../../lib/login-rate-limit';
import { getStudyQuestAuth } from '../../../../../../lib/studyquest-admin';
import {
  corsJson,
  getCorsCheck,
  handleCorsOptions,
  RelayHttpError,
  resolveActiveStudyQuestLink,
  sha256Hex,
} from '../../../../../../lib/studyquest-relay';

const ALLOW_METHODS = 'POST, OPTIONS';

export async function OPTIONS(request: Request) {
  return handleCorsOptions(request, ALLOW_METHODS);
}

export async function POST(request: Request) {
  const cors = getCorsCheck(request, ALLOW_METHODS);
  if (!cors.allowed) {
    return corsJson(request, ALLOW_METHODS, { error: '許可されていないオリジンです' }, 403);
  }

  const rl = checkRateLimit(request, 'studyquest-handoff-exchange', 20, 10 * 60 * 1000);
  if (!rl.allowed) {
    return corsJson(
      request,
      ALLOW_METHODS,
      {
        error: `試行回数が多すぎます。${Math.ceil(rl.retryAfterSec / 60)}分ほど待ってからお試しください。`,
        code: 'rate_limited',
      },
      429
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

  const ticket = typeof body.ticket === 'string' ? body.ticket.trim() : '';
  if (!ticket || ticket.length > 256) {
    return corsJson(
      request,
      ALLOW_METHODS,
      { error: 'チケットが不正です。', code: 'invalid_ticket' },
      400
    );
  }

  try {
    const db = database();
    const ticketRef = db.collection('studyquest_handoff_tickets').doc(sha256Hex(ticket));
    const ticketData = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ticketRef);
      if (!snap.exists) return null;
      const data = (snap.data() || {}) as Record<string, unknown>;
      tx.delete(ticketRef);
      return data;
    });

    if (!ticketData || ticketData.direction !== 'to_studyquest_token') {
      return corsJson(
        request,
        ALLOW_METHODS,
        {
          error: '引き継ぎチケットが見つからないか、既に使用されています。',
          code: 'invalid_ticket',
        },
        401
      );
    }

    const expiresAtMs = Date.parse(String(ticketData.expiresAt || ''));
    if (Number.isNaN(expiresAtMs) || expiresAtMs <= Date.now()) {
      return corsJson(
        request,
        ALLOW_METHODS,
        {
          error: '引き継ぎチケットの有効期限が切れました。宿題ノートからやり直してください。',
          code: 'ticket_expired',
        },
        410
      );
    }

    const studentId =
      typeof ticketData.studentId === 'string' ? ticketData.studentId.trim() : '';
    const studyQuestUid =
      typeof ticketData.studyQuestUid === 'string' ? ticketData.studyQuestUid.trim() : '';

    if (!studentId || !studyQuestUid) {
      return corsJson(
        request,
        ALLOW_METHODS,
        { error: 'チケットデータが不正です。', code: 'invalid_ticket' },
        401
      );
    }

    const link = await resolveActiveStudyQuestLink(db, studyQuestUid);
    if (!link.linked || link.studentId !== studentId) {
      return corsJson(
        request,
        ALLOW_METHODS,
        {
          error: 'Study Quest アカウントのリンクが有効ではありません。',
          code: 'not_linked',
        },
        401
      );
    }

    const sqAuth = getStudyQuestAuth();
    const userRecord = await sqAuth.getUser(studyQuestUid);
    if (userRecord.disabled) {
      return corsJson(
        request,
        ALLOW_METHODS,
        {
          error: 'このStudy Questアカウントは無効化されています。',
          code: 'auth_disabled',
        },
        403
      );
    }

    const customToken = await sqAuth.createCustomToken(studyQuestUid, {
      linkedFromStudyNote: true,
    });

    return corsJson(
      request,
      ALLOW_METHODS,
      {
        ok: true,
        intent: ticketData.intent,
        uid: studyQuestUid,
        customToken,
        needsProfileCompletion: Boolean(ticketData.needsProfileCompletion),
        studentName: link.studentDisplayName,
      },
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
      { error: '引き継ぎチケットの交換に失敗しました。', code: 'exchange_failed' },
      503
    );
  }
}
