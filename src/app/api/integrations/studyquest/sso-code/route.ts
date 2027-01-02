import crypto from 'node:crypto';
import { isFirestoreQuotaError } from '../../../../../lib/firestore-quota';
import { database } from '../../../../../lib/homework-server';
import { checkRateLimit } from '../../../../../lib/login-rate-limit';
import {
  corsJson,
  getCorsCheck,
  handleCorsOptions,
  RelayHttpError,
  resolveActiveStudyQuestLink,
  sha256Hex,
  SSO_CODE_TTL_MS,
  verifyStudyQuestBearerToken,
} from '../../../../../lib/studyquest-relay';

const ALLOW_METHODS = 'POST, OPTIONS';

export async function OPTIONS(request: Request) {
  return handleCorsOptions(request, ALLOW_METHODS);
}

export async function POST(request: Request) {
  const cors = getCorsCheck(request, ALLOW_METHODS);
  if (!cors.allowed) {
    return corsJson(request, ALLOW_METHODS, { error: '許可されていないオリジンです' }, 403);
  }

  const rlIp = checkRateLimit(request, 'studyquest-sso-code', 20, 10 * 60 * 1000);
  if (!rlIp.allowed) {
    return corsJson(
      request,
      ALLOW_METHODS,
      {
        error: `試行回数が多すぎます。${Math.ceil(rlIp.retryAfterSec / 60)}分ほど待ってからお試しください。`,
        code: 'rate_limited',
      },
      429
    );
  }

  try {
    const verified = await verifyStudyQuestBearerToken(request);
    const rlUid = checkRateLimit(
      request,
      `studyquest-sso-code-uid:${verified.uid}`,
      20,
      10 * 60 * 1000
    );
    if (!rlUid.allowed) {
      return corsJson(
        request,
        ALLOW_METHODS,
        {
          error: `試行回数が多すぎます。${Math.ceil(rlUid.retryAfterSec / 60)}分ほど待ってからお試しください。`,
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

    const state = typeof body.state === 'string' ? body.state.trim() : '';
    if (!state || state.length > 128) {
      return corsJson(
        request,
        ALLOW_METHODS,
        { error: 'state パラメータが不正です。', code: 'invalid_state' },
        400
      );
    }

    const db = database();
    const link = await resolveActiveStudyQuestLink(db, verified.uid);
    if (!link.linked) {
      return corsJson(
        request,
        ALLOW_METHODS,
        { ok: true, linked: false, reason: link.reason },
        200
      );
    }

    const ssoCode = crypto.randomBytes(32).toString('base64url');
    const nowMs = Date.now();
    await db
      .collection('studyquest_handoff_tickets')
      .doc(sha256Hex(ssoCode))
      .set({
        direction: 'to_studynote',
        intent: 'sso_login',
        studyQuestUid: verified.uid,
        studentId: link.studentId,
        stateHash: sha256Hex(state),
        createdAt: new Date(nowMs).toISOString(),
        expiresAt: new Date(nowMs + SSO_CODE_TTL_MS).toISOString(),
      });

    return corsJson(
      request,
      ALLOW_METHODS,
      {
        ok: true,
        linked: true,
        ssoCode,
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
      { error: 'SSOコードの発行に失敗しました。', code: 'sso_code_failed' },
      503
    );
  }
}
