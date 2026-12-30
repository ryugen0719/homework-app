import { NextResponse } from 'next/server';
import {
  buildAuthenticatedSessionPayload,
  hydrateSavedAccounts,
} from '../../../../lib/account-switcher-server';
import {
  buildAccountsVaultCookie,
  buildClearAccountsVaultCookie,
  buildClearLegacyGateCookie,
  buildClearSessionCookie,
  buildSessionCookie,
  createSessionToken,
  getStudentSessionVersion,
  isSessionVersionValid,
  readSavedAccountsFromRequest,
  readSessionFromRequest,
  removeSavedAccount,
  upsertSavedAccount,
  verifyFirebaseIdToken,
  verifySameOrigin,
} from '../../../../lib/auth-session';
import { isFirestoreQuotaError, quotaExceededResponse } from '../../../../lib/firestore-quota';
import {
  authenticateOrQuota,
  createPersonalGroup,
  database,
  DEFAULT_STUDENT_COLORS,
  DEFAULT_STUDENT_ICONS,
  MAX_MEMBERS_PER_GROUP,
  removeMemberFromGroup,
  resolveUserGroupId,
} from '../../../../lib/homework-server';
import {
  invalidateAuthCache,
  invalidateBoardCache,
  invalidateChatCache,
  invalidateRankingCache,
  invalidateUserGroupCache,
} from '../../../../lib/server-cache';

function jsonWithCookies(data: unknown, status = 200, cookies: string[] = []) {
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  for (const cookie of cookies) {
    headers.append('Set-Cookie', cookie);
  }
  return NextResponse.json(data, { status, headers });
}

function normalizeInviteCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
}

async function tryJoinByInviteCode(
  db: FirebaseFirestore.Firestore,
  params: {
    inviteCode: string;
    studentId: string;
    currentGroupId?: string;
    displayName: string;
    color: string;
    icon: string;
    avatarUrl: string;
    autoOnlyIfSolo: boolean;
  }
): Promise<{ status: 'joined'; groupId: string } | { status: 'needs_confirm' } | { status: 'skipped' }> {
  if (!params.inviteCode) return { status: 'skipped' };

  const groupQuery = await db
    .collection('groups')
    .where('inviteCode', '==', params.inviteCode)
    .limit(1)
    .get();
  if (groupQuery.empty) return { status: 'skipped' };

  const targetDoc = groupQuery.docs[0];
  const targetId = targetDoc.id;

  if (params.currentGroupId === targetId) {
    return { status: 'skipped' };
  }

  const now = new Date().toISOString();
  const txResult = await db.runTransaction(async (tx) => {
    const targetGroupSnap = await tx.get(targetDoc.ref);
    if (!targetGroupSnap.exists) {
      return { status: 'skipped' as const };
    }
    const targetData = targetGroupSnap.data() || {};
    if (targetData.inviteCode !== params.inviteCode) {
      return { status: 'skipped' as const };
    }

    const expiresAt =
      typeof targetData.inviteExpiresAt === 'string' ? Date.parse(targetData.inviteExpiresAt) : NaN;
    if (!Number.isNaN(expiresAt) && Date.now() > expiresAt) {
      return { status: 'skipped' as const };
    }

    const targetMembersSnap = await tx.get(targetDoc.ref.collection('members'));
    const activeTargetCount = targetMembersSnap.docs.filter(
      (d) => d.data()?.status !== 'suspended' && d.id !== params.studentId
    ).length;
    if (activeTargetCount >= MAX_MEMBERS_PER_GROUP) {
      return { status: 'skipped' as const };
    }

    if (params.currentGroupId && params.autoOnlyIfSolo) {
      const currentMembersSnap = await tx.get(
        db.collection('groups').doc(params.currentGroupId).collection('members')
      );
      const activeCurrentCount = currentMembersSnap.docs.filter(
        (d) => d.data()?.status !== 'suspended'
      ).length;
      if (activeCurrentCount > 1) {
        return { status: 'needs_confirm' as const };
      }
    }

    tx.set(targetDoc.ref.collection('members').doc(params.studentId), {
      studentId: params.studentId,
      role: 'member',
      displayName: params.displayName,
      color: params.color,
      icon: params.icon,
      ...(params.avatarUrl ? { avatarUrl: params.avatarUrl } : {}),
      status: 'active',
      joinedAt: now,
    });

    tx.set(
      db.collection('students').doc(params.studentId),
      { groupId: targetId, updatedAt: now },
      { merge: true }
    );

    return { status: 'joined' as const, groupId: targetId };
  });

  if (txResult.status !== 'joined') {
    return txResult;
  }

  if (params.currentGroupId && params.currentGroupId !== targetId) {
    await removeMemberFromGroup(db, params.currentGroupId, params.studentId);
  }

  invalidateUserGroupCache(params.studentId);
  invalidateAuthCache(params.studentId);
  invalidateRankingCache();
  invalidateBoardCache();
  invalidateChatCache();

  return { status: 'joined', groupId: targetId };
}

export async function GET(request: Request) {
  const savedEntries = readSavedAccountsFromRequest(request);
  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth) {
    if (savedEntries.length > 0) {
      try {
        const db = database();
        const accounts = await hydrateSavedAccounts(db, savedEntries, null, { maskSensitive: true });
        return jsonWithCookies({ authenticated: false, accounts }, 200);
      } catch (error) {
        if (isFirestoreQuotaError(error)) return quotaExceededResponse();
      }
    }
    return jsonWithCookies({ authenticated: false, accounts: [] }, 200);
  }

  try {
    const db = database();
    const session = readSessionFromRequest(request);
    const studentSnap = await db.collection('students').doc(auth.studentId).get();
    if (
      !studentSnap.exists ||
      studentSnap.data()?.status === 'suspended' ||
      (session && !isSessionVersionValid(session, studentSnap.data()))
    ) {
      invalidateAuthCache(auth.uid);
      const cleaned = removeSavedAccount(savedEntries, auth.studentId);
      const accounts = await hydrateSavedAccounts(db, cleaned, null, { maskSensitive: true });
      return jsonWithCookies({ authenticated: false, accounts }, 200, [
        buildClearSessionCookie(),
        buildAccountsVaultCookie(cleaned),
      ]);
    }

    const payload = await buildAuthenticatedSessionPayload(db, {
      uid: auth.uid,
      accountId: auth.studentId,
      email: auth.email,
      provider: session?.provider || 'unknown',
      groupId: auth.groupId,
      savedEntries,
      prefetchedStudentSnap: studentSnap,
    });
    return jsonWithCookies(payload, 200);
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return jsonWithCookies({ authenticated: false, accounts: [] }, 200);
  }
}

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return jsonWithCookies({ error: '不正な送信元からのリクエストです' }, 403);
  }

  let body: { idToken?: unknown; inviteCode?: unknown };
  try {
    body = (await request.json()) as { idToken?: unknown; inviteCode?: unknown };
  } catch {
    return jsonWithCookies({ error: 'リクエスト形式を確認してください' }, 400);
  }

  if (typeof body.idToken !== 'string' || !body.idToken.trim()) {
    return jsonWithCookies({ error: '認証トークンが見つかりません' }, 400);
  }

  const inviteCode = normalizeInviteCode(body.inviteCode);

  let verified;
  try {
    verified = await verifyFirebaseIdToken(body.idToken);
  } catch (err) {
    console.error('[api/auth/session] verifyFirebaseIdToken failed:', err);
    return jsonWithCookies({ error: '認証を確認できませんでした。もう一度お試しください' }, 401);
  }

  if (!verified.emailVerified) {
    return jsonWithCookies(
      {
        error: '確認メールのリンクをクリックしてからログインしてください',
        code: 'EMAIL_NOT_VERIFIED',
      },
      403
    );
  }

  try {
    const db = database();
    const now = new Date().toISOString();
    const authUserRef = db.collection('authUsers').doc(verified.uid);
    const authUserSnap = await authUserRef.get();

    let accountId = verified.uid;
    let groupId = '';
    let joinResult: 'joined' | 'needs_confirm' | 'skipped' | undefined;
    let sessionVersion = 0;

    if (authUserSnap.exists) {
      const authData = authUserSnap.data() || {};
      accountId =
        typeof authData.accountId === 'string' && authData.accountId
          ? authData.accountId
          : verified.uid;

      const studentSnap = await db.collection('students').doc(accountId).get();
      if (!studentSnap.exists) {
        return jsonWithCookies({ error: 'アカウント情報が見つかりません' }, 404);
      }
      const sData = studentSnap.data() || {};
      if (sData.status === 'suspended') {
        return jsonWithCookies({ error: 'このアカウントは利用停止中です' }, 403);
      }
      sessionVersion = getStudentSessionVersion(sData);

      groupId = await resolveUserGroupId(db, accountId);

      if (inviteCode) {
        const joined = await tryJoinByInviteCode(db, {
          inviteCode,
          studentId: accountId,
          currentGroupId: groupId,
          displayName: (sData.displayName as string) || (sData.name as string) || 'ユーザー',
          color: (sData.color as string) || DEFAULT_STUDENT_COLORS[0],
          icon: (sData.icon as string) || DEFAULT_STUDENT_ICONS[0],
          avatarUrl: (sData.avatarUrl as string) || '',
          autoOnlyIfSolo: true,
        });
        joinResult = joined.status;
        if (joined.status === 'joined') {
          groupId = joined.groupId;
        }
      }

      await authUserRef.set(
        {
          email: verified.email,
          provider: verified.provider,
          lastLoginAt: now,
        },
        { merge: true }
      );
    } else {
      // New user
      const fallbackName = verified.email ? verified.email.split('@')[0].slice(0, 16) : 'ユーザー';
      const initialName = (verified.displayName || fallbackName || 'ユーザー').slice(0, 20);
      const colorIndex = verified.uid.charCodeAt(0) % DEFAULT_STUDENT_COLORS.length;
      const color = DEFAULT_STUDENT_COLORS[colorIndex];
      const icon = DEFAULT_STUDENT_ICONS[0];
      const studentRef = db.collection('students').doc(accountId);

      const created = await db.runTransaction(async (tx) => {
        const existingAuth = await tx.get(authUserRef);
        if (existingAuth.exists) {
          const existingData = existingAuth.data() || {};
          const existingAccountId =
            typeof existingData.accountId === 'string' && existingData.accountId
              ? existingData.accountId
              : verified.uid;
          const existingStudentSnap = await tx.get(db.collection('students').doc(existingAccountId));
          return {
            alreadyExisted: true as const,
            accountId: existingAccountId,
            sv: existingStudentSnap.exists ? getStudentSessionVersion(existingStudentSnap.data()) : 0,
          };
        }

        tx.set(authUserRef, {
          uid: verified.uid,
          accountId,
          email: verified.email,
          provider: verified.provider,
          createdAt: now,
          lastLoginAt: now,
        });

        tx.set(studentRef, {
          id: accountId,
          authUid: verified.uid,
          email: verified.email,
          name: initialName,
          displayName: initialName,
          color,
          icon,
          avatarUrl: '',
          status: 'active',
          rankingOptOut: false,
          schoolLevel: 'high_school',
          onboardingCompleted: false,
          createdAt: now,
          updatedAt: now,
        });

        return { alreadyExisted: false as const, accountId, sv: 0 };
      });

      accountId = created.accountId;
      sessionVersion = created.sv;

      if (inviteCode) {
        const joined = await tryJoinByInviteCode(db, {
          inviteCode,
          studentId: accountId,
          displayName: initialName,
          color,
          icon,
          avatarUrl: '',
          autoOnlyIfSolo: false,
        });
        joinResult = joined.status;
        if (joined.status === 'joined') {
          groupId = joined.groupId;
        }
      }

      if (!groupId) {
        groupId = created.alreadyExisted
          ? await resolveUserGroupId(db, accountId)
          : await createPersonalGroup(db, {
              studentId: accountId,
              displayName: initialName,
              color,
              icon,
              avatarUrl: '',
            });
      }
    }

    invalidateAuthCache(verified.uid);
    const token = createSessionToken({
      uid: verified.uid,
      accountId,
      email: verified.email,
      provider: verified.provider,
      sv: sessionVersion,
    });
    const existingSaved = readSavedAccountsFromRequest(request);
    const nextSaved = upsertSavedAccount(existingSaved, {
      uid: verified.uid,
      accountId,
      email: verified.email,
      provider: verified.provider,
      sv: sessionVersion,
    });
    const payload = await buildAuthenticatedSessionPayload(db, {
      uid: verified.uid,
      accountId,
      email: verified.email,
      provider: verified.provider,
      groupId,
      savedEntries: nextSaved,
    });

    return jsonWithCookies(
      { ...payload, ...(joinResult ? { joinResult } : {}) },
      200,
      [
        buildSessionCookie(token),
        buildAccountsVaultCookie(nextSaved),
        buildClearLegacyGateCookie(),
      ]
    );
  } catch (error) {
    console.error('[api/auth/session] POST failed:', error);
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return jsonWithCookies({ error: 'ログイン処理に失敗しました' }, 503);
  }
}

export async function DELETE(request: Request) {
  if (!verifySameOrigin(request)) {
    return jsonWithCookies({ error: '不正な送信元からのリクエストです' }, 403);
  }

  const session = readSessionFromRequest(request);
  const clearAll = new URL(request.url).searchParams.get('all') === '1';
  if (session) {
    invalidateAuthCache(session.uid);
  }

  if (clearAll) {
    return jsonWithCookies({ ok: true, accounts: [] }, 200, [
      buildClearSessionCookie(),
      buildClearAccountsVaultCookie(),
      buildClearLegacyGateCookie(),
    ]);
  }

  const existingSaved = readSavedAccountsFromRequest(request);
  const nextSaved = session
    ? removeSavedAccount(existingSaved, session.accountId)
    : existingSaved;

  let accounts: Awaited<ReturnType<typeof hydrateSavedAccounts>> = [];
  if (nextSaved.length > 0) {
    try {
      const db = database();
      accounts = await hydrateSavedAccounts(db, nextSaved, null, { maskSensitive: true });
    } catch {
      accounts = [];
    }
  }

  return jsonWithCookies({ ok: true, accounts }, 200, [
    buildClearSessionCookie(),
    buildAccountsVaultCookie(nextSaved),
    buildClearLegacyGateCookie(),
  ]);
}
