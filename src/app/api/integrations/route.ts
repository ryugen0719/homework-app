import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { verifySameOrigin } from '../../../lib/auth-session';
import { isFirestoreQuotaError, quotaExceededResponse } from '../../../lib/firestore-quota';
import { authenticateOrQuota, database } from '../../../lib/homework-server';

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(request: Request) {
  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth || auth.role !== 'student') return json({ error: '認証できません' }, 401);
  try {
    const snapshot = await database().collection('students').doc(auth.studentId).get();
    return json({ enabled: Boolean(snapshot.get('integrationTokenHash')) });
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return json({ error: '連携状態を確認できませんでした' }, 503);
  }
}

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return json({ error: '不正な送信元からのリクエストです' }, 403);
  }
  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth || auth.role !== 'student') return json({ error: '認証できません' }, 401);
  try {
    const token = `hwint_${crypto.randomBytes(32).toString('base64url')}`;
    const hash = crypto.createHash('sha256').update(token).digest('hex');
    await database().collection('students').doc(auth.studentId).update({ integrationTokenHash: hash });
    return json({ token });
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return json({ error: '連携キーを発行できませんでした' }, 503);
  }
}

export async function DELETE(request: Request) {
  if (!verifySameOrigin(request)) {
    return json({ error: '不正な送信元からのリクエストです' }, 403);
  }
  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth || auth.role !== 'student') return json({ error: '認証できません' }, 401);
  try {
    await database().collection('students').doc(auth.studentId).update({ integrationTokenHash: null });
    return json({ ok: true });
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return json({ error: '連携キーを無効化できませんでした' }, 503);
  }
}
