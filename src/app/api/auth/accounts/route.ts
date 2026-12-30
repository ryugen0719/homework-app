import { NextResponse } from 'next/server';
import {
  buildAuthenticatedSessionPayload,
  hydrateSavedAccounts,
} from '../../../../lib/account-switcher-server';
import {
  buildAccountsVaultCookie,
  buildClearLegacyGateCookie,
  buildClearSessionCookie,
  buildSessionCookie,
  createSessionToken,
  getStudentSessionVersion,
  isSessionVersionValid,
  readSavedAccountsFromRequest,
  readSessionFromRequest,
  removeSavedAccount,
  SESSION_TTL_MS,
  upsertSavedAccount,
  VAULT_MAX_LIFETIME_MS,
  verifySameOrigin,
} from '../../../../lib/auth-session';
import { isFirestoreQuotaError, quotaExceededResponse } from '../../../../lib/firestore-quota';
import { database, resolveUserGroupId } from '../../../../lib/homework-server';
import { invalidateAuthCache } from '../../../../lib/server-cache';

function jsonWithCookies(data: unknown, status = 200, cookies: string[] = []) {
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  for (const cookie of cookies) {
    headers.append('Set-Cookie', cookie);
  }
  return NextResponse.json(data, { status, headers });
}

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return jsonWithCookies({ error: '不正な送信元からのリクエストです' }, 403);
  }

  let body: { action?: unknown; accountId?: unknown };
  try {
    body = (await request.json()) as { action?: unknown; accountId?: unknown };
  } catch {
    return jsonWithCookies({ error: 'リクエスト形式を確認してください' }, 400);
  }

  const action = typeof body.action === 'string' ? body.action : '';
  const accountId = typeof body.accountId === 'string' ? body.accountId.trim() : '';
  if (!accountId) {
    return jsonWithCookies({ error: 'アカウントIDを確認してください' }, 400);
  }

  const savedEntries = readSavedAccountsFromRequest(request);
  const currentSession = readSessionFromRequest(request);

  try {
    const db = database();

    if (action === 'switch') {
      const target = savedEntries.find((e) => e.accountId === accountId);
      if (!target) {
        return jsonWithCookies(
          { error: 'このアカウントのログイン情報が見つかりません。再度ログインしてください。' },
          401
        );
      }

      const now = Date.now();
      const preservedMaxExp =
        typeof target.maxExp === 'number' && Number.isFinite(target.maxExp)
          ? target.maxExp
          : Math.min(target.exp + (VAULT_MAX_LIFETIME_MS - SESSION_TTL_MS), now + VAULT_MAX_LIFETIME_MS);
      if (now >= preservedMaxExp) {
        const cleaned = removeSavedAccount(savedEntries, target.accountId);
        return jsonWithCookies(
          { error: 'セッションの有効期限が切れました。再度ログインしてください。' },
          401,
          [buildAccountsVaultCookie(cleaned)]
        );
      }

      const [authUserSnap, studentSnap] = await Promise.all([
        db.collection('authUsers').doc(target.uid).get(),
        db.collection('students').doc(target.accountId).get(),
      ]);

      if (!authUserSnap.exists) {
        const cleaned = removeSavedAccount(savedEntries, target.accountId);
        return jsonWithCookies(
          { error: '認証情報が見つかりません。再度ログインしてください。' },
          401,
          [buildAccountsVaultCookie(cleaned)]
        );
      }

      const authUserData = authUserSnap.data() || {};
      const boundAccountId =
        typeof authUserData.accountId === 'string' ? authUserData.accountId.trim() : '';
      if (!boundAccountId || boundAccountId !== target.accountId) {
        const cleaned = removeSavedAccount(savedEntries, target.accountId);
        return jsonWithCookies(
          { error: 'アカウントの紐付けが変更されました。再度ログインしてください。' },
          401,
          [buildAccountsVaultCookie(cleaned)]
        );
      }

      if (!studentSnap.exists) {
        const cleaned = removeSavedAccount(savedEntries, target.accountId);
        return jsonWithCookies(
          { error: 'アカウント情報が見つかりません' },
          404,
          [buildAccountsVaultCookie(cleaned)]
        );
      }

      const studentData = studentSnap.data() || {};
      if (studentData.status === 'suspended') {
        const cleaned = removeSavedAccount(savedEntries, target.accountId);
        return jsonWithCookies(
          { error: 'このアカウントは利用停止中です' },
          403,
          [buildAccountsVaultCookie(cleaned)]
        );
      }

      if (!isSessionVersionValid(target, studentData)) {
        const cleaned = removeSavedAccount(savedEntries, target.accountId);
        return jsonWithCookies(
          { error: 'セッションが無効化されました。再度ログインしてください。' },
          401,
          [buildAccountsVaultCookie(cleaned)]
        );
      }

      const dbEmail =
        (typeof authUserData.email === 'string' && authUserData.email.trim()) ||
        (typeof studentData.email === 'string' && studentData.email.trim()) ||
        '';
      const dbProvider =
        (typeof authUserData.provider === 'string' && authUserData.provider.trim()) ||
        target.provider;
      const sv = getStudentSessionVersion(studentData);

      const groupId = await resolveUserGroupId(db, target.accountId);
      const nextSaved = upsertSavedAccount(savedEntries, {
        uid: target.uid,
        accountId: target.accountId,
        email: dbEmail,
        provider: dbProvider,
        sv,
        maxExp: preservedMaxExp,
      });
      const sessionToken = createSessionToken({
        uid: target.uid,
        accountId: target.accountId,
        email: dbEmail,
        provider: dbProvider,
        sv,
        maxExp: preservedMaxExp,
      });

      if (currentSession?.uid) {
        invalidateAuthCache(currentSession.uid);
      }
      invalidateAuthCache(target.uid);

      const payload = await buildAuthenticatedSessionPayload(db, {
        uid: target.uid,
        accountId: target.accountId,
        email: dbEmail,
        provider: dbProvider,
        groupId,
        savedEntries: nextSaved,
        prefetchedStudentSnap: studentSnap,
      });

      return jsonWithCookies(
        { ok: true, ...payload },
        200,
        [
          buildSessionCookie(sessionToken),
          buildAccountsVaultCookie(nextSaved),
          buildClearLegacyGateCookie(),
        ]
      );
    }

    if (action === 'remove') {
      const nextSaved = removeSavedAccount(savedEntries, accountId);
      const removingActive = Boolean(currentSession && currentSession.accountId === accountId);

      if (removingActive && currentSession) {
        invalidateAuthCache(currentSession.uid);
        const accounts = await hydrateSavedAccounts(db, nextSaved, null, { maskSensitive: true });
        return jsonWithCookies(
          { ok: true, authenticated: false, accounts },
          200,
          [
            buildClearSessionCookie(),
            buildAccountsVaultCookie(nextSaved),
            buildClearLegacyGateCookie(),
          ]
        );
      }

      const accounts = await hydrateSavedAccounts(db, nextSaved, currentSession?.accountId ?? null, {
        maskSensitive: !currentSession,
      });
      return jsonWithCookies(
        { ok: true, authenticated: Boolean(currentSession), accounts },
        200,
        [buildAccountsVaultCookie(nextSaved)]
      );
    }

    return jsonWithCookies({ error: '不明な操作です' }, 400);
  } catch (error) {
    console.error('[api/auth/accounts] POST failed:', error);
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return jsonWithCookies({ error: 'アカウント操作に失敗しました' }, 503);
  }
}
