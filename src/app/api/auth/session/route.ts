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
  readSavedAccountsFromRequest,
  readSessionFromRequest,
  removeSavedAccount,
  upsertSavedAccount,
  verifyFirebaseIdToken,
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
  const targetData = targetDoc.data() || {};

  if (params.currentGroupId === targetId) {
    return { status: 'skipped' };
  }

  const expiresAt = typeof targetData.inviteExpiresAt === 'string' ? Date.parse(targetData.inviteExpiresAt) : NaN;
  if (!Number.isNaN(expiresAt) && Date.now() > expiresAt) {
    return { status: 'skipped' };
  }

  const targetMembersSnap = await targetDoc.ref.collection('members').get();
  const activeTargetCount = targetMembersSnap.docs.filter((d) => d.data()?.status !== 'suspended').length;
  if (activeTargetCount >= MAX_MEMBERS_PER_GROUP) {
    return { status: 'skipped' };
  }

  if (params.currentGroupId && params.autoOnlyIfSolo) {
    const currentMembersSnap = await db
      .collection('groups')
      .doc(params.currentGroupId)
      .collection('members')
      .get();
    const activeCurrentCount = currentMembersSnap.docs.filter((d) => d.data()?.status !== 'suspended').length;
    if (activeCurrentCount > 1) {
      return { status: 'needs_confirm' };
    }
  }

  const now = new Date().toISOString();
  if (params.currentGroupId) {
    await removeMemberFromGroup(db, params.currentGroupId, params.studentId);
  }

  await targetDoc.ref.collection('members').doc(params.studentId).set({
    studentId: params.studentId,
    role: 'member',
    displayName: params.displayName,
    color: params.color,
    icon: params.icon,
    ...(params.avatarUrl ? { avatarUrl: params.avatarUrl } : {}),
    status: 'active',
    joinedAt: now,
  });

  await db.collection('students').doc(params.studentId).set(
    { groupId: targetId, updatedAt: now },
    { merge: true }
  );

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
        const accounts = await hydrateSavedAccounts(db, savedEntries, null);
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
    const payload = await buildAuthenticatedSessionPayload(db, {
      uid: auth.uid,
      accountId: auth.studentId,
      email: auth.email,
      provider: session?.provider || 'unknown',
      groupId: auth.groupId,
      savedEntries,
    });
    return jsonWithCookies(payload, 200);
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return jsonWithCookies({ authenticated: false, accounts: [] }, 200);
  }
}

export async function POST(request: Request) {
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

  if (verified.provider === 'password' && !verified.emailVerified) {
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

      await authUserRef.set({
        uid: verified.uid,
        accountId,
        email: verified.email,
        provider: verified.provider,
        createdAt: now,
        lastLoginAt: now,
      });

      await db.collection('students').doc(accountId).set({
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
        if (joined.status === 'joined') {
          groupId = joined.groupId;
          joinResult = 'joined';
        }
      }

      if (!groupId) {
        groupId = await createPersonalGroup(db, {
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
    });
    const existingSaved = readSavedAccountsFromRequest(request);
    const nextSaved = upsertSavedAccount(existingSaved, {
      uid: verified.uid,
      accountId,
      email: verified.email,
      provider: verified.provider,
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
      accounts = await hydrateSavedAccounts(db, nextSaved, null);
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
