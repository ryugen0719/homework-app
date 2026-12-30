import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  buildAccountsVaultCookie,
  buildSessionCookie,
  createSessionToken,
  getStudentSessionVersion,
  readSavedAccountsFromRequest,
  readSessionFromRequest,
  removeSavedAccount,
  upsertSavedAccount,
  verifySameOrigin,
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
const MAX_LEGACY_PASSWORD_ATTEMPTS = 5;
const LEGACY_LOCK_DURATION_MS = 15 * 60 * 1000;

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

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

  if (process.env.DISABLE_LEGACY_ACCOUNT_LIST === 'true') {
    return respond(
      { error: '旧アカウント一覧の取得は無効化されています', accounts: [] },
      403
    );
  }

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
  if (!verifySameOrigin(request)) {
    return respond({ error: '不正な送信元からのリクエストです' }, 403);
  }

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
    let targetLegacyId = '';

    if (legacyStudentId) {
      if (legacyStudentId.includes('/') || legacyStudentId === auth.studentId) {
        return respond({ error: '一致する旧アカウントが見つからないか、すでに引き継ぎ済みです' }, 404);
      }
      targetLegacyId = legacyStudentId;
    } else {
      const targetLower = legacyName.toLowerCase();
      const studentsSnap = await db.collection('students').get();

      const matchedDoc = studentsSnap.docs.find((doc) => {
        if (doc.id === auth.studentId) return false;
        const data = doc.data() || {};
        if (data.authUid) return false; // Already linked to a Firebase account
        if (data.status === 'suspended') return false;
        const name = typeof data.name === 'string' ? data.name.trim().toLowerCase() : '';
        const displayName = typeof data.displayName === 'string' ? data.displayName.trim().toLowerCase() : '';
        return name === targetLower || displayName === targetLower;
      });
      if (matchedDoc) {
        targetLegacyId = matchedDoc.id;
      }
    }

    if (!targetLegacyId) {
      return respond({ error: '一致する旧アカウントが見つからないか、すでに引き継ぎ済みです' }, 404);
    }

    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const legacyRef = db.collection('students').doc(targetLegacyId);
    const recoveryRef = db.collection('legacyRecoveryCodes').doc(targetLegacyId);
    const authUserRef = db.collection('authUsers').doc(auth.uid);

    const txOutcome = await db.runTransaction(async (tx) => {
      const legacySnap = await tx.get(legacyRef);
      const codeSnap = normalizedRecoveryCode ? await tx.get(recoveryRef) : null;

      if (!legacySnap.exists || legacySnap.id === auth.studentId) {
        return {
          ok: false as const,
          status: 404,
          error: '一致する旧アカウントが見つからないか、すでに引き継ぎ済みです',
        };
      }

      const legacyData = legacySnap.data() || {};
      if (legacyData.authUid || legacyData.status === 'suspended') {
        return {
          ok: false as const,
          status: 404,
          error: '一致する旧アカウントが見つからないか、すでに引き継ぎ済みです',
        };
      }

      if (normalizedRecoveryCode) {
        if (!codeSnap?.exists) {
          return {
            ok: false as const,
            status: 401,
            error: '引き継ぎコードが正しくないか、有効期限が切れています',
          };
        }
        const codeData = codeSnap.data() || {};
        const expiresAt = typeof codeData.expiresAt === 'string' ? codeData.expiresAt : '';
        const expired =
          !expiresAt || !Number.isFinite(Date.parse(expiresAt)) || nowMs > Date.parse(expiresAt);
        const prevAttempts = Number(codeData.failedAttempts) || 0;

        if (codeData.usedAt || expired || prevAttempts >= MAX_RECOVERY_ATTEMPTS) {
          tx.delete(recoveryRef);
          return {
            ok: false as const,
            status: 401,
            error: '引き継ぎコードが正しくないか、有効期限が切れています',
          };
        }

        const codeOk =
          typeof codeData.codeHash === 'string' &&
          typeof codeData.codeSalt === 'string' &&
          verifyPassword(normalizedRecoveryCode, codeData.codeHash, codeData.codeSalt);

        if (!codeOk) {
          const nextAttempts = prevAttempts + 1;
          if (nextAttempts >= MAX_RECOVERY_ATTEMPTS) {
            tx.delete(recoveryRef);
          } else {
            tx.set(recoveryRef, { failedAttempts: nextAttempts }, { merge: true });
          }
          return {
            ok: false as const,
            status: 401,
            error: '引き継ぎコードが正しくないか、有効期限が切れています',
          };
        }
      } else {
        const lockedUntilIso =
          typeof legacyData.legacyLockedUntil === 'string' ? legacyData.legacyLockedUntil : null;
        if (lockedUntilIso && nowMs < Date.parse(lockedUntilIso)) {
          return {
            ok: false as const,
            status: 429,
            error: '連続して失敗したため一時的にロックされています。15分ほど待ってからお試しください。',
          };
        }

        let passwordOk = false;
        if (
          typeof legacyData.passwordHash === 'string' &&
          typeof legacyData.passwordSalt === 'string' &&
          legacyData.passwordHash &&
          legacyData.passwordSalt
        ) {
          passwordOk = verifyPassword(legacyPassword, legacyData.passwordHash, legacyData.passwordSalt);
        } else if (typeof legacyData.passwordPlain === 'string' && legacyData.passwordPlain.length > 0) {
          passwordOk = timingSafeStringEqual(legacyPassword, legacyData.passwordPlain);
        } else {
          passwordOk = false;
        }

        if (!passwordOk) {
          const nextAttempts = (Number(legacyData.legacyFailedAttempts) || 0) + 1;
          if (nextAttempts >= MAX_LEGACY_PASSWORD_ATTEMPTS) {
            tx.set(
              legacyRef,
              {
                legacyFailedAttempts: 0,
                legacyLockedUntil: new Date(nowMs + LEGACY_LOCK_DURATION_MS).toISOString(),
                updatedAt: now,
              },
              { merge: true }
            );
            return {
              ok: false as const,
              status: 429,
              error: '連続して5回失敗したため、安全のため15分間ロックしました。',
            };
          }
          tx.set(
            legacyRef,
            {
              legacyFailedAttempts: nextAttempts,
              updatedAt: now,
            },
            { merge: true }
          );
          return {
            ok: false as const,
            status: 401,
            error: 'パスワードが正しくありません',
          };
        }
      }

      tx.set(
        authUserRef,
        {
          accountId: targetLegacyId,
          linkedLegacyStudentId: targetLegacyId,
          updatedAt: now,
        },
        { merge: true }
      );

      tx.set(
        legacyRef,
        {
          authUid: auth.uid,
          email: auth.email,
          onboardingCompleted: true,
          legacyFailedAttempts: 0,
          legacyLockedUntil: null,
          updatedAt: now,
        },
        { merge: true }
      );

      tx.delete(recoveryRef);

      return {
        ok: true as const,
        legacyId: targetLegacyId,
        displayName:
          (typeof legacyData.displayName === 'string' && legacyData.displayName) ||
          (typeof legacyData.name === 'string' && legacyData.name) ||
          'ユーザー',
        sv: getStudentSessionVersion(legacyData),
      };
    });

    if (!txOutcome.ok) {
      return respond({ error: txOutcome.error }, txOutcome.status);
    }

    const legacyId = txOutcome.legacyId;
    const oldTempStudentId = auth.studentId;
    const oldTempGroupId = auth.groupId;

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

    // Count total restored days via aggregation query (including root days/ for default-student)
    const legacyDaysCountSnap = await db
      .collection('students')
      .doc(legacyId)
      .collection('days')
      .count()
      .get();
    let restoredDaysCount = legacyDaysCountSnap.data().count;
    if (legacyId === 'default-student') {
      const rootDaysCountSnap = await db.collection('days').count().get();
      restoredDaysCount = Math.max(restoredDaysCount, rootDaysCountSnap.data().count);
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
      sv: txOutcome.sv,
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
      sv: txOutcome.sv,
    });

    return respond(
      {
        ok: true,
        accountId: legacyId,
        groupId: legacyGroupId,
        displayName: txOutcome.displayName,
        restoredDaysCount,
      },
      200,
      [buildSessionCookie(refreshedToken), buildAccountsVaultCookie(nextSaved)]
    );
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return respond({ error: 'アカウント引き継ぎに失敗しました' }, 503);
  }
}
