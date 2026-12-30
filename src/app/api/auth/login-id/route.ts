import { NextResponse } from 'next/server';
import { buildAuthenticatedSessionPayload } from '../../../../lib/account-switcher-server';
import {
  buildAccountsVaultCookie,
  buildClearLegacyGateCookie,
  buildSessionCookie,
  createSessionToken,
  getStudentSessionVersion,
  readSavedAccountsFromRequest,
  upsertSavedAccount,
  verifySameOrigin,
} from '../../../../lib/auth-session';
import { isFirestoreQuotaError, quotaExceededResponse } from '../../../../lib/firestore-quota';
import {
  database,
  resolveUserGroupId,
  verifyPassword,
} from '../../../../lib/homework-server';
import {
  checkRateLimit,
  isValidLoginId,
  normalizeLoginId,
} from '../../../../lib/login-rate-limit';

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;
const GENERIC_AUTH_ERROR = 'IDまたはパスワードが正しくありません';

function jsonWithCookies(data: unknown, status = 200, cookies: string[] = []) {
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return NextResponse.json(data, { status, headers });
}

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return jsonWithCookies({ error: '不正な送信元からのリクエストです' }, 403);
  }

  const rl = checkRateLimit(request, 'login-id', 15, 15 * 60 * 1000);
  if (!rl.allowed) {
    return jsonWithCookies(
      { error: `試行回数が多すぎます。${Math.ceil(rl.retryAfterSec / 60)}分ほど待ってからお試しください。` },
      429
    );
  }

  let body: { loginId?: unknown; password?: unknown };
  try {
    body = (await request.json()) as { loginId?: unknown; password?: unknown };
  } catch {
    return jsonWithCookies({ error: 'リクエスト形式を確認してください' }, 400);
  }

  const loginId = normalizeLoginId(body.loginId);
  const password = typeof body.password === 'string' ? body.password : '';

  if (!isValidLoginId(loginId) || !password) {
    return jsonWithCookies({ error: GENERIC_AUTH_ERROR }, 401);
  }

  try {
    const db = database();
    const idRef = db.collection('loginIds').doc(loginId);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const authOutcome = await db.runTransaction(async (tx) => {
      const idSnap = await tx.get(idRef);
      if (!idSnap.exists) {
        return { ok: false as const, status: 401, error: GENERIC_AUTH_ERROR };
      }

      const idData = idSnap.data() || {};
      const lockedUntilIso = typeof idData.lockedUntil === 'string' ? idData.lockedUntil : null;
      if (lockedUntilIso && nowMs < Date.parse(lockedUntilIso)) {
        return {
          ok: false as const,
          status: 429,
          error: '連続して失敗したため一時的にロックされています。15分ほど待ってからお試しください。',
        };
      }

      const accountId = typeof idData.accountId === 'string' ? idData.accountId : '';
      const uid = typeof idData.uid === 'string' && idData.uid ? idData.uid : accountId;
      if (!accountId) {
        return { ok: false as const, status: 401, error: GENERIC_AUTH_ERROR };
      }

      const studentSnap = await tx.get(db.collection('students').doc(accountId));
      if (!studentSnap.exists) {
        return { ok: false as const, status: 401, error: GENERIC_AUTH_ERROR };
      }

      const student = studentSnap.data() || {};
      if (student.status === 'suspended') {
        return { ok: false as const, status: 403, error: 'このアカウントは利用停止中です' };
      }

      const hash = typeof student.loginPasswordHash === 'string' ? student.loginPasswordHash : '';
      const salt = typeof student.loginPasswordSalt === 'string' ? student.loginPasswordSalt : '';
      const passwordOk = Boolean(hash && salt && verifyPassword(password, hash, salt));

      if (!passwordOk) {
        const nextAttempts = (Number(idData.failedAttempts) || 0) + 1;
        if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
          tx.set(
            idRef,
            {
              failedAttempts: 0,
              lockedUntil: new Date(nowMs + LOCK_DURATION_MS).toISOString(),
              updatedAt: nowIso,
            },
            { merge: true }
          );
          return {
            ok: false as const,
            status: 429,
            error: '連続して5回失敗したため、安全のため15分間ロックしました。',
          };
        }
        tx.set(idRef, { failedAttempts: nextAttempts, updatedAt: nowIso }, { merge: true });
        return { ok: false as const, status: 401, error: GENERIC_AUTH_ERROR };
      }

      if ((Number(idData.failedAttempts) || 0) > 0 || lockedUntilIso) {
        tx.set(
          idRef,
          { failedAttempts: 0, lockedUntil: null, updatedAt: nowIso },
          { merge: true }
        );
      }

      return {
        ok: true as const,
        accountId,
        uid,
        idEmail: typeof idData.email === 'string' ? idData.email : '',
        studentEmail: typeof student.email === 'string' ? student.email : '',
        sv: getStudentSessionVersion(student),
      };
    });

    if (!authOutcome.ok) {
      return jsonWithCookies({ error: authOutcome.error }, authOutcome.status);
    }

    const { accountId, uid, idEmail, studentEmail, sv } = authOutcome;
    const groupId = await resolveUserGroupId(db, accountId);
    const authUserSnap = await db.collection('authUsers').doc(uid).get();
    const authUser = authUserSnap.exists ? authUserSnap.data() || {} : {};
    const email = (authUser.email as string) || idEmail || studentEmail || '';

    const sessionToken = createSessionToken({
      uid,
      accountId,
      email,
      provider: 'login-id',
      sv,
    });
    const existingSaved = readSavedAccountsFromRequest(request);
    const nextSaved = upsertSavedAccount(existingSaved, {
      uid,
      accountId,
      email,
      provider: 'login-id',
      sv,
    });
    const payload = await buildAuthenticatedSessionPayload(db, {
      uid,
      accountId,
      email,
      provider: 'login-id',
      groupId,
      savedEntries: nextSaved,
    });

    return jsonWithCookies(
      payload,
      200,
      [
        buildSessionCookie(sessionToken),
        buildAccountsVaultCookie(nextSaved),
        buildClearLegacyGateCookie(),
      ]
    );
  } catch (error) {
    console.error('[api/auth/login-id] POST failed:', error);
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return jsonWithCookies({ error: 'ログイン処理に失敗しました' }, 503);
  }
}
