import { database } from '../../../../../lib/homework-server';
import {
  getLiveStateForStudent,
  mutateLiveTimerForStudent,
} from '../../../../../lib/live-service';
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

  try {
    const resolved = await resolveLinkOrError(request);
    if (!resolved.ok) return resolved.errorResponse;
    const { db, link } = resolved;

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

    const result = await mutateLiveTimerForStudent(db, {
      studentId: link.studentId,
      teacherId: link.teacherId,
      body,
      defaultSourceApp: 'studyquest',
    });

    if (!result.ok) {
      return corsJson(
        request,
        ALLOW_METHODS,
        { error: result.error, code: 'invalid_action' },
        result.status
      );
    }

    return corsJson(request, ALLOW_METHODS, { ok: true, ...result.payload }, result.status);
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
      { error: '宿題ノートのライブタイマー更新に失敗しました。', code: 'live_update_failed' },
      503
    );
  }
}
