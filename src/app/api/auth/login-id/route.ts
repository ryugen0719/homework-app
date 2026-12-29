import { NextResponse } from 'next/server';
import {
  buildClearLegacyGateCookie,
  buildSessionCookie,
  createSessionToken,
} from '../../../../lib/auth-session';
import { isFirestoreQuotaError, quotaExceededResponse } from '../../../../lib/firestore-quota';
import {
  database,
  DEFAULT_STUDENT_COLORS,
  DEFAULT_STUDENT_ICONS,
  MAX_MEMBERS_PER_GROUP,
  resolveUserGroupId,
  verifyPassword,
} from '../../../../lib/homework-server';
import {
  checkRateLimit,
  isValidLoginId,
  normalizeLoginId,
} from '../../../../lib/login-rate-limit';
import { isValidSchoolLevel } from '../../../../lib/subject-classifier';

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;
const GENERIC_AUTH_ERROR = 'IDまたはパスワードが正しくありません';

function jsonWithCookies(data: unknown, status = 200, cookies: string[] = []) {
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return NextResponse.json(data, { status, headers });
}

export async function POST(request: Request) {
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
    const idSnap = await idRef.get();
    if (!idSnap.exists) {
      return jsonWithCookies({ error: GENERIC_AUTH_ERROR }, 401);
    }

    const idData = idSnap.data() || {};
    const lockedUntilIso = typeof idData.lockedUntil === 'string' ? idData.lockedUntil : null;
    if (lockedUntilIso && Date.now() < Date.parse(lockedUntilIso)) {
      return jsonWithCookies(
        { error: '連続して失敗したため一時的にロックされています。15分ほど待ってからお試しください。' },
        429
      );
    }

    const accountId = typeof idData.accountId === 'string' ? idData.accountId : '';
    const uid = typeof idData.uid === 'string' && idData.uid ? idData.uid : accountId;
    if (!accountId) {
      return jsonWithCookies({ error: GENERIC_AUTH_ERROR }, 401);
    }

    const studentSnap = await db.collection('students').doc(accountId).get();
    if (!studentSnap.exists) {
      return jsonWithCookies({ error: GENERIC_AUTH_ERROR }, 401);
    }

    const student = studentSnap.data() || {};
    if (student.status === 'suspended') {
      return jsonWithCookies({ error: 'このアカウントは利用停止中です' }, 403);
    }

    const hash = typeof student.loginPasswordHash === 'string' ? student.loginPasswordHash : '';
    const salt = typeof student.loginPasswordSalt === 'string' ? student.loginPasswordSalt : '';
    const passwordOk = Boolean(hash && salt && verifyPassword(password, hash, salt));

    const now = new Date().toISOString();
    if (!passwordOk) {
      const nextAttempts = (Number(idData.failedAttempts) || 0) + 1;
      if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
        await idRef.set(
          {
            failedAttempts: 0,
            lockedUntil: new Date(Date.now() + LOCK_DURATION_MS).toISOString(),
            updatedAt: now,
          },
          { merge: true }
        );
        return jsonWithCookies(
          { error: '連続して5回失敗したため、安全のため15分間ロックしました。' },
          429
        );
      }
      await idRef.set(
        { failedAttempts: nextAttempts, updatedAt: now },
        { merge: true }
      );
      return jsonWithCookies({ error: GENERIC_AUTH_ERROR }, 401);
    }

    // Success: reset failure counters
    if ((Number(idData.failedAttempts) || 0) > 0 || lockedUntilIso) {
      await idRef.set(
        { failedAttempts: 0, lockedUntil: null, updatedAt: now },
        { merge: true }
      );
    }

    const groupId = await resolveUserGroupId(db, accountId);
    const [groupSnap, membersSnap, authUserSnap] = await Promise.all([
      db.collection('groups').doc(groupId).get(),
      db.collection('groups').doc(groupId).collection('members').get(),
      db.collection('authUsers').doc(uid).get(),
    ]);
    const group = groupSnap.exists ? groupSnap.data() || {} : {};
    const authUser = authUserSnap.exists ? authUserSnap.data() || {} : {};
    const email = (authUser.email as string) || (idData.email as string) || (student.email as string) || '';
    const activeMembersCount = membersSnap.docs.filter((d) => d.data()?.status !== 'suspended').length;

    const sessionToken = createSessionToken({
      uid,
      accountId,
      email,
      provider: 'login-id',
    });

    return jsonWithCookies(
      {
        authenticated: true,
        user: {
          uid,
          accountId,
          email,
          provider: 'login-id',
          loginId,
          hasLoginPassword: true,
          displayName: (student.displayName as string) || (student.name as string) || 'ユーザー',
          color: (student.color as string) || DEFAULT_STUDENT_COLORS[0],
          icon: (student.icon as string) || DEFAULT_STUDENT_ICONS[0],
          avatarUrl: (student.avatarUrl as string) || '',
          schoolLevel: isValidSchoolLevel(student.schoolLevel) ? student.schoolLevel : 'high_school',
          onboardingCompleted: student.onboardingCompleted !== false,
          linkedLegacy: Boolean(authUser.linkedLegacyStudentId),
          rankingOptOut: Boolean(student.rankingOptOut),
        },
        group: {
          id: groupId,
          name: (group.name as string) || '自習室',
          ownerId: (group.ownerId as string) || accountId,
          isOwner: (group.ownerId as string) === accountId,
          inviteCode: (group.inviteCode as string) || '',
          inviteExpiresAt: (group.inviteExpiresAt as string) || null,
          memberCount: activeMembersCount,
          maxMembers: MAX_MEMBERS_PER_GROUP,
        },
      },
      200,
      [buildSessionCookie(sessionToken), buildClearLegacyGateCookie()]
    );
  } catch (error) {
    console.error('[api/auth/login-id] POST failed:', error);
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return jsonWithCookies({ error: 'ログイン処理に失敗しました' }, 503);
  }
}
