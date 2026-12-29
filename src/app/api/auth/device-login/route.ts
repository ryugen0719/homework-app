import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  buildClearLegacyGateCookie,
  buildSessionCookie,
  createSessionToken,
} from '../../../../lib/auth-session';
import { isFirestoreQuotaError, quotaExceededResponse } from '../../../../lib/firestore-quota';
import {
  authenticateOrQuota,
  database,
  DEFAULT_STUDENT_COLORS,
  DEFAULT_STUDENT_ICONS,
  MAX_MEMBERS_PER_GROUP,
  resolveUserGroupId,
} from '../../../../lib/homework-server';
import {
  checkRateLimit,
  describeDeviceFromUserAgent,
} from '../../../../lib/login-rate-limit';
import { isValidSchoolLevel } from '../../../../lib/subject-classifier';

const DEVICE_CODE_TTL_MS = 3 * 60 * 1000; // 3 minutes

function jsonWithCookies(data: unknown, status = 200, cookies: string[] = []) {
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return NextResponse.json(data, { status, headers });
}

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function normalizeSixDigits(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\D+/g, '').slice(0, 6);
}

export async function GET(request: Request) {
  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth) return jsonWithCookies({ error: '認証が必要です' }, 401);

  const url = new URL(request.url);
  const code = normalizeSixDigits(url.searchParams.get('code'));
  if (code.length !== 6) {
    return jsonWithCookies({ valid: false });
  }

  try {
    const db = database();
    const snap = await db
      .collection('deviceLoginRequests')
      .where('code', '==', code)
      .where('status', '==', 'pending')
      .limit(1)
      .get();

    if (snap.empty) {
      return jsonWithCookies({ valid: false });
    }

    const doc = snap.docs[0].data() || {};
    const expiresAt = typeof doc.expiresAt === 'string' ? doc.expiresAt : '';
    if (!expiresAt || Date.now() > Date.parse(expiresAt)) {
      return jsonWithCookies({ valid: false, expired: true });
    }

    return jsonWithCookies({
      valid: true,
      deviceLabel: (doc.deviceLabel as string) || 'Web ブラウザ',
      expiresAt,
    });
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return jsonWithCookies({ valid: false }, 503);
  }
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonWithCookies({ error: 'リクエスト形式を確認してください' }, 400);
  }

  const action = typeof body.action === 'string' ? body.action : '';

  try {
    const db = database();
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    if (action === 'create') {
      const rl = checkRateLimit(request, 'device-create', 15, 10 * 60 * 1000);
      if (!rl.allowed) {
        return jsonWithCookies(
          { error: 'コード発行回数が上限に達しました。少し待ってからお試しください。' },
          429
        );
      }

      const requestId = `dev_${crypto.randomBytes(10).toString('hex')}`;
      const secret = crypto.randomBytes(24).toString('base64url');
      let code = '';
      for (let i = 0; i < 6; i++) {
        const candidate = String(crypto.randomInt(100000, 1000000));
        const dup = await db
          .collection('deviceLoginRequests')
          .where('code', '==', candidate)
          .where('status', '==', 'pending')
          .limit(1)
          .get();
        if (dup.empty) {
          code = candidate;
          break;
        }
      }
      if (!code) code = String(crypto.randomInt(100000, 1000000));

      const expiresAt = new Date(nowMs + DEVICE_CODE_TTL_MS).toISOString();
      const deviceLabel = describeDeviceFromUserAgent(request.headers.get('user-agent'));

      await db.collection('deviceLoginRequests').doc(requestId).set({
        requestId,
        code,
        secretHash: sha256(secret),
        status: 'pending',
        deviceLabel,
        createdAt: nowIso,
        expiresAt,
      });

      return jsonWithCookies({ requestId, code, secret, expiresAt, deviceLabel }, 200);
    }

    if (action === 'approve') {
      const { auth, quotaResponse } = await authenticateOrQuota(request);
      if (quotaResponse) return quotaResponse;
      if (!auth) return jsonWithCookies({ error: '先にこの端末でログインしてください' }, 401);

      const code = normalizeSixDigits(body.code);
      if (code.length !== 6) {
        return jsonWithCookies({ error: '6桁の数字コードを入力してください' }, 400);
      }

      const snap = await db
        .collection('deviceLoginRequests')
        .where('code', '==', code)
        .where('status', '==', 'pending')
        .limit(1)
        .get();

      if (snap.empty) {
        return jsonWithCookies(
          { error: '有効なログインコードが見つかりません。コードの期限切れを確認してください。' },
          404
        );
      }

      const docRef = snap.docs[0].ref;
      const docData = snap.docs[0].data() || {};
      const expiresAt = typeof docData.expiresAt === 'string' ? docData.expiresAt : '';
      if (!expiresAt || nowMs > Date.parse(expiresAt)) {
        await docRef.set({ status: 'expired', updatedAt: nowIso }, { merge: true }).catch(() => undefined);
        return jsonWithCookies({ error: 'コードの有効期限が切れています。再発行してください。' }, 410);
      }

      await docRef.set(
        {
          status: 'approved',
          approvedUid: auth.uid,
          approvedAccountId: auth.studentId,
          approvedEmail: auth.email,
          approvedAt: nowIso,
          updatedAt: nowIso,
        },
        { merge: true }
      );

      return jsonWithCookies({
        ok: true,
        deviceLabel: (docData.deviceLabel as string) || 'Web ブラウザ',
      });
    }

    if (action === 'poll') {
      const rl = checkRateLimit(request, 'device-poll', 180, 5 * 60 * 1000);
      if (!rl.allowed) {
        return jsonWithCookies({ status: 'pending' }, 429);
      }

      const requestId = typeof body.requestId === 'string' ? body.requestId.trim() : '';
      const secret = typeof body.secret === 'string' ? body.secret.trim() : '';
      if (!requestId || !secret) {
        return jsonWithCookies({ error: 'リクエスト情報が不足しています' }, 400);
      }

      const docRef = db.collection('deviceLoginRequests').doc(requestId);
      const outcome = await db.runTransaction(async (tx) => {
        const snap = await tx.get(docRef);
        if (!snap.exists) {
          return { state: 'not_found' as const };
        }
        const data = snap.data() || {};
        const storedHash = typeof data.secretHash === 'string' ? data.secretHash : '';
        const providedHash = sha256(secret);
        if (
          !storedHash ||
          storedHash.length !== providedHash.length ||
          !crypto.timingSafeEqual(Buffer.from(storedHash, 'utf8'), Buffer.from(providedHash, 'utf8'))
        ) {
          return { state: 'forbidden' as const };
        }

        const expiresAt = typeof data.expiresAt === 'string' ? data.expiresAt : '';
        if (!expiresAt || nowMs > Date.parse(expiresAt)) {
          return { state: 'expired' as const };
        }

        if (data.status === 'pending') {
          return { state: 'pending' as const };
        }
        if (data.status === 'approved') {
          tx.update(docRef, { status: 'consumed', consumedAt: nowIso });
          return {
            state: 'approved' as const,
            uid: String(data.approvedUid || ''),
            accountId: String(data.approvedAccountId || ''),
            email: String(data.approvedEmail || ''),
          };
        }
        return { state: 'expired' as const };
      });

      if (outcome.state === 'forbidden') return jsonWithCookies({ error: '不正なリクエストです' }, 403);
      if (outcome.state === 'not_found' || outcome.state === 'expired') {
        return jsonWithCookies({ status: 'expired' });
      }
      if (outcome.state === 'pending') {
        return jsonWithCookies({ status: 'pending' });
      }

      const groupId = await resolveUserGroupId(db, outcome.accountId);
      const [studentSnap, groupSnap, membersSnap, authUserSnap] = await Promise.all([
        db.collection('students').doc(outcome.accountId).get(),
        db.collection('groups').doc(groupId).get(),
        db.collection('groups').doc(groupId).collection('members').get(),
        db.collection('authUsers').doc(outcome.uid).get(),
      ]);
      const student = studentSnap.exists ? studentSnap.data() || {} : {};
      const group = groupSnap.exists ? groupSnap.data() || {} : {};
      const authUser = authUserSnap.exists ? authUserSnap.data() || {} : {};
      const activeMembersCount = membersSnap.docs.filter((d) => d.data()?.status !== 'suspended').length;

      const token = createSessionToken({
        uid: outcome.uid,
        accountId: outcome.accountId,
        email: outcome.email,
        provider: 'device-code',
      });

      return jsonWithCookies(
        {
          status: 'approved',
          session: {
            authenticated: true,
            user: {
              uid: outcome.uid,
              accountId: outcome.accountId,
              email: outcome.email,
              provider: 'device-code',
              loginId: typeof student.loginId === 'string' ? student.loginId : null,
              hasLoginPassword: Boolean(student.loginPasswordHash && student.loginPasswordSalt),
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
              ownerId: (group.ownerId as string) || outcome.accountId,
              isOwner: (group.ownerId as string) === outcome.accountId,
              inviteCode: (group.inviteCode as string) || '',
              inviteExpiresAt: (group.inviteExpiresAt as string) || null,
              memberCount: activeMembersCount,
              maxMembers: MAX_MEMBERS_PER_GROUP,
            },
          },
        },
        200,
        [buildSessionCookie(token), buildClearLegacyGateCookie()]
      );
    }

    return jsonWithCookies({ error: '不明な操作です' }, 400);
  } catch (error) {
    console.error('[api/auth/device-login] POST failed:', error);
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return jsonWithCookies({ error: '別端末ログインの処理に失敗しました' }, 503);
  }
}
