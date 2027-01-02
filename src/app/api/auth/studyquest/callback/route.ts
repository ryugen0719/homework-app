import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { buildAuthenticatedSessionPayload } from '../../../../../lib/account-switcher-server';
import {
  buildAccountsVaultCookie,
  buildClearLegacyGateCookie,
  buildSessionCookie,
  createSessionToken,
  getStudentSessionVersion,
  readSavedAccountsFromRequest,
  upsertSavedAccount,
  verifySameOrigin,
} from '../../../../../lib/auth-session';
import { isFirestoreQuotaError, quotaExceededResponse } from '../../../../../lib/firestore-quota';
import { database, resolveUserGroupId } from '../../../../../lib/homework-server';
import { checkRateLimit } from '../../../../../lib/login-rate-limit';
import {
  resolveActiveStudyQuestLink,
  sha256Hex,
} from '../../../../../lib/studyquest-relay';

const SSO_STATE_COOKIE_NAME = 'hw_sq_sso_state';

type SsoStatePayload = {
  state: string;
  inviteCode?: string;
  addAccountMode?: boolean;
  next?: string;
  exp: number;
};

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

function getSessionSecret(): string {
  const dedicated = process.env.SESSION_SECRET || process.env.GATE_SESSION_SECRET;
  if (dedicated) return dedicated;
  const fallbackSource = process.env.TEACHER_TOKEN || process.env.FIREBASE_PRIVATE_KEY;
  if (!fallbackSource) {
    throw new Error('Session secret is not configured');
  }
  return crypto
    .createHmac('sha256', fallbackSource)
    .update('studynote-session-v1')
    .digest('hex');
}

function signStatePayload(encodedPayload: string): string {
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(`studynote-sq-sso-state-v1:${encodedPayload}`)
    .digest('base64url');
}

function parseCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    if (key === name) {
      try {
        return decodeURIComponent(pair.slice(idx + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

function buildClearSsoStateCookie(): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${SSO_STATE_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

function verifySsoStateCookie(token: string): SsoStatePayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    if (!encoded || !sig) return null;

    const expectedSig = signStatePayload(encoded);
    const sigBuf = Buffer.from(sig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }

    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as Partial<SsoStatePayload>;
    if (typeof parsed.state !== 'string' || !parsed.state || typeof parsed.exp !== 'number') {
      return null;
    }
    if (Date.now() > parsed.exp) {
      return null;
    }
    return {
      state: parsed.state,
      ...(typeof parsed.inviteCode === 'string' ? { inviteCode: parsed.inviteCode } : {}),
      addAccountMode: Boolean(parsed.addAccountMode),
      next:
        typeof parsed.next === 'string' &&
        parsed.next.startsWith('/') &&
        !parsed.next.startsWith('//') &&
        !parsed.next.includes('\\')
          ? parsed.next
          : '/',
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return json({ error: '不正な送信元からのリクエストです' }, 403);
  }

  const rl = checkRateLimit(request, 'studyquest-sso-callback', 20, 10 * 60 * 1000);
  if (!rl.allowed) {
    return json(
      { error: 'ログイン試行が多すぎます。少し待ってからお試しください。' },
      429
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: 'リクエスト形式が不正です' }, 400);
  }

  const code = typeof body.code === 'string' ? body.code.trim() : '';
  const state = typeof body.state === 'string' ? body.state.trim() : '';
  if (!code || !state || code.length > 256 || state.length > 128) {
    return json({ error: '認証パラメータが不正です' }, 400);
  }

  const stateCookieVal = parseCookieValue(
    request.headers.get('cookie'),
    SSO_STATE_COOKIE_NAME
  );
  if (!stateCookieVal) {
    return json({ error: '認証セッションが見つかりません。最初からやり直してください。' }, 401);
  }

  const cookiePayload = verifySsoStateCookie(stateCookieVal);
  if (!cookiePayload) {
    const res = json(
      { error: '認証セッションの有効期限が切れました。最初からやり直してください。' },
      401
    );
    res.headers.append('Set-Cookie', buildClearSsoStateCookie());
    return res;
  }

  const stateBuf = Buffer.from(state, 'utf8');
  const expectedStateBuf = Buffer.from(cookiePayload.state, 'utf8');
  if (
    stateBuf.length !== expectedStateBuf.length ||
    !crypto.timingSafeEqual(stateBuf, expectedStateBuf)
  ) {
    const res = json({ error: '認証状態の検証に失敗しました。' }, 401);
    res.headers.append('Set-Cookie', buildClearSsoStateCookie());
    return res;
  }

  try {
    const db = database();
    const ticketRef = db.collection('studyquest_handoff_tickets').doc(sha256Hex(code));
    const ticket = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ticketRef);
      if (!snap.exists) return null;
      const data = (snap.data() || {}) as Record<string, unknown>;
      tx.delete(ticketRef);
      return data;
    });

    if (!ticket || ticket.direction !== 'to_studynote') {
      const res = json(
        { error: '認証コードが見つからないか、既に使用されています。' },
        401
      );
      res.headers.append('Set-Cookie', buildClearSsoStateCookie());
      return res;
    }

    const expiresAtMs = Date.parse(String(ticket.expiresAt || ''));
    if (Number.isNaN(expiresAtMs) || expiresAtMs <= Date.now()) {
      const res = json({ error: '認証コードの有効期限が切れました。' }, 401);
      res.headers.append('Set-Cookie', buildClearSsoStateCookie());
      return res;
    }

    const expectedStateHash =
      typeof ticket.stateHash === 'string' ? ticket.stateHash.trim() : '';
    const actualStateHash = sha256Hex(state);
    if (
      !/^[a-f0-9]{64}$/i.test(expectedStateHash) ||
      !crypto.timingSafeEqual(
        Buffer.from(expectedStateHash.toLowerCase(), 'hex'),
        Buffer.from(actualStateHash.toLowerCase(), 'hex')
      )
    ) {
      const res = json({ error: '認証コードの検証に失敗しました。' }, 401);
      res.headers.append('Set-Cookie', buildClearSsoStateCookie());
      return res;
    }

    const studyQuestUid =
      typeof ticket.studyQuestUid === 'string' ? ticket.studyQuestUid.trim() : '';
    const studentId =
      typeof ticket.studentId === 'string' ? ticket.studentId.trim() : '';

    if (!studyQuestUid || !studentId) {
      const res = json({ error: '認証コードの情報が不足しています。' }, 401);
      res.headers.append('Set-Cookie', buildClearSsoStateCookie());
      return res;
    }

    const activeLink = await resolveActiveStudyQuestLink(db, studyQuestUid);
    if (!activeLink.linked || activeLink.studentId !== studentId) {
      const res = json(
        { error: 'Study Quest アカウントのリンクが有効ではありません。' },
        401
      );
      res.headers.append('Set-Cookie', buildClearSsoStateCookie());
      return res;
    }

    const studentSnap = await db.collection('students').doc(studentId).get();
    if (!studentSnap.exists || studentSnap.get('status') === 'suspended') {
      const res = json({ error: 'このアカウントは現在利用できません。' }, 403);
      res.headers.append('Set-Cookie', buildClearSsoStateCookie());
      return res;
    }

    const studentData = (studentSnap.data() || {}) as Record<string, unknown>;
    const uid =
      (typeof studentData.authUid === 'string' && studentData.authUid.trim()) ||
      studentId;
    const authUserSnap = await db.collection('authUsers').doc(uid).get();
    const authUserData = authUserSnap.exists
      ? ((authUserSnap.data() || {}) as Record<string, unknown>)
      : {};
    const email = (
      (typeof authUserData.email === 'string' && authUserData.email.trim()) ||
      (typeof studentData.email === 'string' && studentData.email.trim()) ||
      ''
    ).toLowerCase();

    const sv = getStudentSessionVersion(studentData);
    const groupId = await resolveUserGroupId(db, studentId);

    const sessionToken = createSessionToken({
      uid,
      accountId: studentId,
      email,
      provider: 'studyquest',
      sv,
    });

    const existingAccounts = readSavedAccountsFromRequest(request);
    const nextAccounts = upsertSavedAccount(existingAccounts, {
      uid,
      accountId: studentId,
      email,
      provider: 'studyquest',
      sv,
    });

    const payload = await buildAuthenticatedSessionPayload(db, {
      uid,
      accountId: studentId,
      email,
      provider: 'studyquest',
      groupId,
      savedEntries: nextAccounts,
      prefetchedStudentSnap: studentSnap,
    });

    const res = NextResponse.json(
      { ...payload, next: cookiePayload.next || '/' },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
    res.headers.append('Set-Cookie', buildClearSsoStateCookie());
    res.headers.append('Set-Cookie', buildSessionCookie(sessionToken));
    res.headers.append('Set-Cookie', buildAccountsVaultCookie(nextAccounts));
    res.headers.append('Set-Cookie', buildClearLegacyGateCookie());
    return res;
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return json({ error: 'Study Quest でのログイン処理に失敗しました。' }, 503);
  }
}
