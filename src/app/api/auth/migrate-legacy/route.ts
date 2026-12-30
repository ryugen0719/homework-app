import { NextResponse } from 'next/server';
import {
  buildAccountsVaultCookie,
  buildSessionCookie,
  createSessionToken,
  readSavedAccountsFromRequest,
  readSessionFromRequest,
  removeSavedAccount,
  upsertSavedAccount,
} from '../../../../lib/auth-session';
import { isFirestoreQuotaError, quotaExceededResponse } from '../../../../lib/firestore-quota';
import {
  authenticateOrQuota,
  database,
  DEFAULT_STUDENT_COLORS,
  DEFAULT_STUDENT_ICONS,
  removeMemberFromGroup,
  resolveUserGroupId,
  sessionsFromDay,
  validDate,
  verifyPassword,
} from '../../../../lib/homework-server';
import {
  invalidateAuthCache,
  invalidateBoardCache,
  invalidateChatCache,
  invalidateRankingCache,
  invalidateUserGroupCache,
} from '../../../../lib/server-cache';
import { checkRateLimit } from '../../../../lib/login-rate-limit';

const MAX_RECOVERY_ATTEMPTS = 5;

function normalizeRecoveryCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[\s-]+/g, '');
}

function respond(data: unknown, status = 200, cookies: string[] = []) {
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return NextResponse.json(data, { status, headers });
}

export async function GET(request: Request) {
  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth) return respond({ error: '認証が必要です' }, 401);

  try {
    const db = database();
    const studentsSnap = await db.collection('students').get();

    const accounts = studentsSnap.docs
      .filter((doc) => {
        if (doc.id === auth.studentId) return false;
        const data = doc.data() || {};
        if (data.authUid) return false;
        if (data.status === 'suspended') return false;
        const displayName =
          (typeof data.displayName === 'string' && data.displayName.trim()) ||
          (typeof data.name === 'string' && data.name.trim()) ||
          '';
        return Boolean(displayName);
      })
      .map((doc) => {
        const data = doc.data() || {};
        const displayName =
          (typeof data.displayName === 'string' && data.displayName.trim()) ||
          (typeof data.name === 'string' && data.name.trim()) ||
          '';
        return {
          id: doc.id,
          displayName,
          color: (typeof data.color === 'string' && data.color) || DEFAULT_STUDENT_COLORS[0],
          icon: (typeof data.icon === 'string' && data.icon) || DEFAULT_STUDENT_ICONS[0],
          avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : '',
        };
      })
      .sort((a, b) => a.displayName.localeCompare(b.displayName, 'ja'));

    return respond({ accounts }, 200);
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return respond({ error: '以前のアカウント一覧を取得できませんでした' }, 503);
  }
}

export async function POST(request: Request) {
  const rl = checkRateLimit(request, 'migrate-legacy', 15, 15 * 60 * 1000);
  if (!rl.allowed) {
    return respond(
      {
        error: `試行回数が多すぎます。${Math.ceil(rl.retryAfterSec / 60)}分ほど待ってからお試しください。`,
      },
      429
    );
  }

  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth) return respond({ error: '認証が必要です' }, 401);

  let body: {
    legacyStudentId?: unknown;
    legacyName?: unknown;
    legacyPassword?: unknown;
    recoveryCode?: unknown;
  };
  try {
    body = (await request.json()) as {
      legacyStudentId?: unknown;
      legacyName?: unknown;
      legacyPassword?: unknown;
      recoveryCode?: unknown;
    };
  } catch {
    return respond({ error: 'リクエスト形式を確認してください' }, 400);
  }

  const legacyStudentId =
    typeof body.legacyStudentId === 'string' ? body.legacyStudentId.trim() : '';
  const legacyName = typeof body.legacyName === 'string' ? body.legacyName.trim() : '';
  const legacyPassword = typeof body.legacyPassword === 'string' ? body.legacyPassword.trim() : '';
  const normalizedRecoveryCode = normalizeRecoveryCode(body.recoveryCode);

  if ((!legacyStudentId && !legacyName) || (!legacyPassword && !normalizedRecoveryCode)) {
    return respond(
      { error: '引き継ぐアカウントを選択し、パスワードまたは引き継ぎコードを入力してください' },
      400
    );
  }

  try {
    const db = database();
    let matchedDoc: FirebaseFirestore.QueryDocumentSnapshot | FirebaseFirestore.DocumentSnapshot | undefined;

    if (legacyStudentId) {
      const snap = await db.collection('students').doc(legacyStudentId).get();
      if (snap.exists && snap.id !== auth.studentId) {
        const data = snap.data() || {};
        if (!data.authUid && data.status !== 'suspended') {
          matchedDoc = snap;
        }
      }
    } else {
      const targetLower = legacyName.toLowerCase();
      const studentsSnap = await db.collection('students').get();

      matchedDoc = studentsSnap.docs.find((doc) => {
        if (doc.id === auth.studentId) return false;
        const data = doc.data() || {};
        if (data.authUid) return false; // Already linked to a Firebase account
        if (data.status === 'suspended') return false;
        const name = typeof data.name === 'string' ? data.name.trim().toLowerCase() : '';
        const displayName = typeof data.displayName === 'string' ? data.displayName.trim().toLowerCase() : '';
        return name === targetLower || displayName === targetLower;
      });
    }

    if (!matchedDoc) {
      return respond({ error: '一致する旧アカウントが見つからないか、すでに引き継ぎ済みです' }, 404);
    }

    const legacyData = matchedDoc.data() || {};
    const recoveryRef = db.collection('legacyRecoveryCodes').doc(matchedDoc.id);

    if (normalizedRecoveryCode) {
      const codeSnap = await recoveryRef.get();
      if (!codeSnap.exists) {
        return respond({ error: '引き継ぎコードが正しくないか、有効期限が切れています' }, 401);
      }
      const codeData = codeSnap.data() || {};
      const expiresAt = typeof codeData.expiresAt === 'string' ? codeData.expiresAt : '';
      const expired = !expiresAt || !Number.isFinite(Date.parse(expiresAt)) || Date.now() > Date.parse(expiresAt);
      const prevAttempts = Number(codeData.failedAttempts) || 0;

      if (codeData.usedAt || expired || prevAttempts >= MAX_RECOVERY_ATTEMPTS) {
        await recoveryRef.delete().catch(() => undefined);
        return respond({ error: '引き継ぎコードが正しくないか、有効期限が切れています' }, 401);
      }

      const codeOk =
        typeof codeData.codeHash === 'string' &&
        typeof codeData.codeSalt === 'string' &&
        verifyPassword(normalizedRecoveryCode, codeData.codeHash, codeData.codeSalt);

      if (!codeOk) {
        const nextAttempts = prevAttempts + 1;
        if (nextAttempts >= MAX_RECOVERY_ATTEMPTS) {
          await recoveryRef.delete().catch(() => undefined);
        } else {
          await recoveryRef.set({ failedAttempts: nextAttempts }, { merge: true }).catch(() => undefined);
        }
        return respond({ error: '引き継ぎコードが正しくないか、有効期限が切れています' }, 401);
      }
    } else {
      let passwordOk = false;
      if (typeof legacyData.passwordHash === 'string' && typeof legacyData.passwordSalt === 'string') {
        passwordOk = verifyPassword(legacyPassword, legacyData.passwordHash, legacyData.passwordSalt);
      } else if (typeof legacyData.passwordPlain === 'string') {
        passwordOk = legacyPassword === legacyData.passwordPlain;
      } else {
        passwordOk = legacyPassword === '1234';
      }

      if (!passwordOk) {
        return respond({ error: 'パスワードが正しくありません' }, 401);
      }
    }

    const now = new Date().toISOString();
    const legacyId = matchedDoc.id;
    const oldTempStudentId = auth.studentId;
    const oldTempGroupId = auth.groupId;

    await db.collection('authUsers').doc(auth.uid).set(
      {
        accountId: legacyId,
        linkedLegacyStudentId: legacyId,
        updatedAt: now,
      },
      { merge: true }
    );

    await db.collection('students').doc(legacyId).set(
      {
        authUid: auth.uid,
        email: auth.email,
        onboardingCompleted: true,
        updatedAt: now,
      },
      { merge: true }
    );

    await recoveryRef.delete().catch(() => undefined);

    const legacyGroupId = await resolveUserGroupId(db, legacyId);

    // Merge any study records created on the temporary UID account into the legacy account
    if (oldTempStudentId !== legacyId && oldTempStudentId === auth.uid) {
      const tempDaysSnap = await db
        .collection('students')
        .doc(oldTempStudentId)
        .collection('days')
        .get();

      for (const tempDayDoc of tempDaysSnap.docs) {
        if (!validDate(tempDayDoc.id)) continue;
        const tempSessions = sessionsFromDay(tempDayDoc.data() || {});
        if (tempSessions.length > 0) {
          const targetDayRef = db
            .collection('students')
            .doc(legacyId)
            .collection('days')
            .doc(tempDayDoc.id);
          await db.runTransaction(async (tx) => {
            const targetSnap = await tx.get(targetDayRef);
            const existingSessions = sessionsFromDay(targetSnap.exists ? targetSnap.data() || {} : {});
            const existingIds = new Set(existingSessions.map((s) => s.id));
            const merged = [
              ...existingSessions,
              ...tempSessions.filter((s) => !existingIds.has(s.id)),
            ];
            tx.set(
              targetDayRef,
              { date: tempDayDoc.id, sessions: merged, updatedAt: now },
              { merge: true }
            );
          });
        }
        await tempDayDoc.ref.delete().catch(() => undefined);
      }

      if (oldTempGroupId && oldTempGroupId !== legacyGroupId) {
        await removeMemberFromGroup(db, oldTempGroupId, oldTempStudentId);
      }
      await db.collection('students').doc(oldTempStudentId).delete().catch(() => undefined);
    }

    // Count total restored days (including root days/ for default-student)
    const legacyDaysSnap = await db.collection('students').doc(legacyId).collection('days').get();
    const restoredDayIds = new Set<string>(
      legacyDaysSnap.docs.filter((d) => validDate(d.id)).map((d) => d.id)
    );
    if (legacyId === 'default-student') {
      const rootDaysSnap = await db.collection('days').get();
      for (const d of rootDaysSnap.docs) {
        if (validDate(d.id)) restoredDayIds.add(d.id);
      }
    }

    invalidateAuthCache(auth.uid);
    invalidateAuthCache(oldTempStudentId);
    invalidateAuthCache(legacyId);
    invalidateUserGroupCache(oldTempStudentId);
    invalidateUserGroupCache(legacyId);
    invalidateRankingCache();
    invalidateBoardCache();
    invalidateChatCache();

    const session = readSessionFromRequest(request);
    const provider = session?.provider || 'unknown';
    const refreshedToken = createSessionToken({
      uid: auth.uid,
      accountId: legacyId,
      email: auth.email,
      provider,
    });
    const existingSaved = readSavedAccountsFromRequest(request);
    const cleanedSaved =
      oldTempStudentId !== legacyId
        ? removeSavedAccount(existingSaved, oldTempStudentId)
        : existingSaved;
    const nextSaved = upsertSavedAccount(cleanedSaved, {
      uid: auth.uid,
      accountId: legacyId,
      email: auth.email,
      provider,
    });

    return respond(
      {
        ok: true,
        accountId: legacyId,
        groupId: legacyGroupId,
        displayName: (legacyData.displayName as string) || (legacyData.name as string) || 'ユーザー',
        restoredDaysCount: restoredDayIds.size,
      },
      200,
      [buildSessionCookie(refreshedToken), buildAccountsVaultCookie(nextSaved)]
    );
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return respond({ error: 'アカウント引き継ぎに失敗しました' }, 503);
  }
}
