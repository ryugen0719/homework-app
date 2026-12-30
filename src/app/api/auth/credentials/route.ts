import { FieldValue } from 'firebase-admin/firestore';
import { NextResponse } from 'next/server';
import { verifySameOrigin } from '../../../../lib/auth-session';
import { isFirestoreQuotaError, quotaExceededResponse } from '../../../../lib/firestore-quota';
import { authenticateOrQuota, database, hashPassword } from '../../../../lib/homework-server';
import {
  isValidLoginId,
  normalizeLoginId,
  validateStrongPassword,
} from '../../../../lib/login-rate-limit';

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(request: Request) {
  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth) return json({ error: '認証が必要です' }, 401);

  try {
    const db = database();
    const snap = await db.collection('students').doc(auth.studentId).get();
    const data = snap.exists ? snap.data() || {} : {};
    return json({
      loginId: typeof data.loginId === 'string' && data.loginId ? data.loginId : null,
      hasPassword: Boolean(data.loginPasswordHash && data.loginPasswordSalt),
      updatedAt:
        typeof data.loginCredentialsUpdatedAt === 'string' ? data.loginCredentialsUpdatedAt : null,
    });
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return json({ error: '認証設定を読み込めませんでした' }, 503);
  }
}

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return json({ error: '不正な送信元からのリクエストです' }, 403);
  }

  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth) return json({ error: '認証が必要です' }, 401);

  let body: { action?: unknown; loginId?: unknown; password?: unknown };
  try {
    body = (await request.json()) as { action?: unknown; loginId?: unknown; password?: unknown };
  } catch {
    return json({ error: 'リクエスト形式を確認してください' }, 400);
  }

  const action = typeof body.action === 'string' ? body.action : 'set';

  try {
    const db = database();
    const studentRef = db.collection('students').doc(auth.studentId);
    const now = new Date().toISOString();

    if (action === 'disable') {
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(studentRef);
        if (!snap.exists) return;
        const data = snap.data() || {};
        const oldId = typeof data.loginId === 'string' ? data.loginId : '';
        if (oldId) {
          tx.delete(db.collection('loginIds').doc(oldId));
        }
        tx.update(studentRef, {
          loginId: FieldValue.delete(),
          loginPasswordHash: FieldValue.delete(),
          loginPasswordSalt: FieldValue.delete(),
          loginCredentialsUpdatedAt: FieldValue.delete(),
          updatedAt: now,
        });
      });
      return json({ ok: true, loginId: null, hasPassword: false });
    }

    if (action !== 'set') {
      return json({ error: '不明な操作です' }, 400);
    }

    const nextId = normalizeLoginId(body.loginId);
    if (!isValidLoginId(nextId)) {
      return json(
        { error: 'ユーザーIDは半角英数字とアンダースコアで3〜20文字にしてください（先頭は英数字）' },
        400
      );
    }

    const passwordRaw = typeof body.password === 'string' ? body.password : '';
    const hasNewPassword = passwordRaw.length > 0;
    if (hasNewPassword) {
      const check = validateStrongPassword(passwordRaw);
      if (!check.ok) {
        return json({ error: check.error }, 400);
      }
    }

    const result = await db.runTransaction(async (tx) => {
      const studentSnap = await tx.get(studentRef);
      if (!studentSnap.exists) {
        return { ok: false as const, status: 404, error: 'アカウントが見つかりません' };
      }
      const sData = studentSnap.data() || {};
      const oldId = typeof sData.loginId === 'string' ? sData.loginId : '';
      const alreadyHasPassword = Boolean(sData.loginPasswordHash && sData.loginPasswordSalt);

      if (!hasNewPassword && !alreadyHasPassword) {
        return {
          ok: false as const,
          status: 400,
          error: 'パスワード（8文字以上・英数混在）を入力してください',
        };
      }

      const targetIdRef = db.collection('loginIds').doc(nextId);
      const targetIdSnap = await tx.get(targetIdRef);
      if (targetIdSnap.exists) {
        const owner = targetIdSnap.data()?.accountId;
        if (owner && owner !== auth.studentId) {
          return {
            ok: false as const,
            status: 409,
            error: 'このユーザーIDはすでに使用されています',
          };
        }
      }

      if (oldId && oldId !== nextId) {
        tx.delete(db.collection('loginIds').doc(oldId));
      }

      tx.set(
        targetIdRef,
        {
          accountId: auth.studentId,
          uid: auth.uid,
          email: auth.email,
          failedAttempts: 0,
          lockedUntil: null,
          updatedAt: now,
        },
        { merge: true }
      );

      const studentPatch: Record<string, unknown> = {
        loginId: nextId,
        loginCredentialsUpdatedAt: now,
        updatedAt: now,
      };
      if (hasNewPassword) {
        const { hash, salt } = hashPassword(passwordRaw);
        studentPatch.loginPasswordHash = hash;
        studentPatch.loginPasswordSalt = salt;
      }

      tx.set(studentRef, studentPatch, { merge: true });
      return { ok: true as const };
    });

    if (!result.ok) {
      return json({ error: result.error }, result.status);
    }

    return json({ ok: true, loginId: nextId, hasPassword: true, updatedAt: now });
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return json({ error: 'ID・パスワード設定を保存できませんでした' }, 503);
  }
}
