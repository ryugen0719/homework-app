import { database } from '../../../../../lib/homework-server';
import { getLiveStateForStudent, setStudyQuestPresence } from '../../../../../lib/live-service';
import { checkRateLimit } from '../../../../../lib/login-rate-limit';
import {
  corsJson,
  getCorsCheck,
  handleCorsOptions,
  RelayHttpError,
  resolveActiveStudyQuestLink,
  verifyStudyQuestBearerToken,
} from '../../../../../lib/studyquest-relay';

const ALLOW_METHODS = 'GET, POST, OPTIONS';

export async function OPTIONS(request: Request) {
  return handleCorsOptions(request, ALLOW_METHODS);
}

async function resolveLinkOrError(request: Request) {
  const verified = await verifyStudyQuestBearerToken(request);
  const db = database();
  const link = await resolveActiveStudyQuestLink(db, verified.uid);
  if (!link.linked) {
    if (link.reason === 'token_revoked') {
      return {
        ok: false as const,
        errorResponse: corsJson(
          request,
          ALLOW_METHODS,
          {
            error:
              '宿題ノート側の連携キーが無効化または再発行されました。再接続してください。',
            code: 'token_revoked',
          },
          401
        ),
      };
    }
    if (link.reason === 'student_unavailable') {
      return {
        ok: false as const,
        errorResponse: corsJson(
          request,
          ALLOW_METHODS,
          {
            error: '接続先の宿題ノートアカウントが利用停止中のため利用できません。',
            code: 'student_unavailable',
          },
          403
        ),
      };
    }
    return {
      ok: false as const,
      errorResponse: corsJson(
        request,
        ALLOW_METHODS,
        {
          error: '宿題ノートと連携されていません。',
          code: 'not_linked',
        },
        401
      ),
    };
  }
  return { ok: true as const, db, verified, link };
}

export async function GET(request: Request) {
  const cors = getCorsCheck(request, ALLOW_METHODS);
  if (!cors.allowed) {
    return corsJson(request, ALLOW_METHODS, { error: '許可されていないオリジンです' }, 403);
  }

  try {
    const resolved = await resolveLinkOrError(request);
    if (!resolved.ok) return resolved.errorResponse;
    const { db, link } = resolved;

    const state = await getLiveStateForStudent(db, {
      studentId: link.studentId,
      teacherId: link.teacherId,
    });
    return corsJson(request, ALLOW_METHODS, { ok: true, ...state }, 200);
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
      { error: '宿題ノートの自習室状態を取得できませんでした。', code: 'live_fetch_failed' },
      503
    );
  }
}

export async function POST(request: Request) {
  const cors = getCorsCheck(request, ALLOW_METHODS);
  if (!cors.allowed) {
    return corsJson(request, ALLOW_METHODS, { error: '許可されていないオリジンです' }, 403);
  }

  const rlIp = checkRateLimit(request, 'studyquest-live-presence', 60, 10 * 60 * 1000);
  if (!rlIp.allowed) {
    return corsJson(
      request,
      ALLOW_METHODS,
      {
        error: `リクエスト回数が上限に達しました。${Math.ceil(rlIp.retryAfterSec / 60)}分ほど待ってからお試しください。`,
        code: 'rate_limited',
      },
      429
    );
  }

  try {
    const resolved = await resolveLinkOrError(request);
    if (!resolved.ok) return resolved.errorResponse;
    const { db, verified, link } = resolved;

    const rlUid = checkRateLimit(
      request,
      `studyquest-live-presence-uid:${verified.uid}`,
      60,
      10 * 60 * 1000
    );
    if (!rlUid.allowed) {
      return corsJson(
        request,
        ALLOW_METHODS,
        {
          error: `リクエスト回数が上限に達しました。${Math.ceil(rlUid.retryAfterSec / 60)}分ほど待ってからお試しください。`,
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

    if (typeof body.active !== 'boolean') {
      return corsJson(
        request,
        ALLOW_METHODS,
        { error: 'active は boolean で指定してください。', code: 'invalid_active' },
        400
      );
    }

    const active = body.active;
    const accumulatedSec =
      typeof body.accumulatedSec === 'number' && Number.isFinite(body.accumulatedSec)
        ? Math.max(0, Math.min(43200, Math.floor(body.accumulatedSec)))
        : 0;
    const startedAt = typeof body.startedAt === 'string' ? body.startedAt : null;
    const resumedAt = typeof body.resumedAt === 'string' ? body.resumedAt : null;
    const subject =
      typeof body.subject === 'string'
        ? Array.from(body.subject.replace(/[\u0000-\u001F\u007F]/g, '').trim())
            .slice(0, 40)
            .join('')
        : '';

    const serverNow = await setStudyQuestPresence(db, {
      studentId: link.studentId,
      teacherId: link.teacherId,
      displayName: link.studentDisplayName,
      color: link.studentColor,
      icon: link.studentIcon,
      avatarUrl: link.studentAvatarUrl,
      rankingOptOut: link.rankingOptOut,
      active,
      accumulatedSec,
      startedAt,
      resumedAt,
      subject,
    });

    return corsJson(
      request,
      ALLOW_METHODS,
      { ok: true, active, serverNow },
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
    return corsJson(
      request,
      ALLOW_METHODS,
      { error: 'Study Quest 在室状況の更新に失敗しました。', code: 'live_update_failed' },
      503
    );
  }
}
