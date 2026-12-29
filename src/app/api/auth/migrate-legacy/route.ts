import { NextResponse } from 'next/server';
import {
  buildSessionCookie,
  createSessionToken,
  readSessionFromRequest,
} from '../../../../lib/auth-session';
import { isFirestoreQuotaError, quotaExceededResponse } from '../../../../lib/firestore-quota';
import {
  authenticateOrQuota,
  database,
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

function respond(data: unknown, status = 200, cookies: string[] = []) {
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return NextResponse.json(data, { status, headers });
}

export async function POST(request: Request) {
  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth) return respond({ error: '認証が必要です' }, 401);

  let body: { legacyName?: unknown; legacyPassword?: unknown };
  try {
    body = (await request.json()) as { legacyName?: unknown; legacyPassword?: unknown };
  } catch {
    return respond({ error: 'リクエスト形式を確認してください' }, 400);
  }

  const legacyName = typeof body.legacyName === 'string' ? body.legacyName.trim() : '';
  const legacyPassword = typeof body.legacyPassword === 'string' ? body.legacyPassword.trim() : '';

  if (!legacyName || !legacyPassword) {
    return respond({ error: '以前の名前とパスワードを入力してください' }, 400);
  }

  try {
    const db = database();
    const targetLower = legacyName.toLowerCase();
    const studentsSnap = await db.collection('students').get();

    const matchedDoc = studentsSnap.docs.find((doc) => {
      if (doc.id === auth.studentId) return false;
      const data = doc.data() || {};
      if (data.authUid) return false; // Already linked to a Firebase account
      const name = typeof data.name === 'string' ? data.name.trim().toLowerCase() : '';
      const displayName = typeof data.displayName === 'string' ? data.displayName.trim().toLowerCase() : '';
      return name === targetLower || displayName === targetLower;
    });

    if (!matchedDoc) {
      return respond({ error: '一致する旧アカウントが見つからないか、すでに引き継ぎ済みです' }, 404);
    }

    const legacyData = matchedDoc.data() || {};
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
    const refreshedToken = createSessionToken({
      uid: auth.uid,
      accountId: legacyId,
      email: auth.email,
      provider: session?.provider || 'unknown',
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
      [buildSessionCookie(refreshedToken)]
    );
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return respond({ error: 'アカウント引き継ぎに失敗しました' }, 503);
  }
}
