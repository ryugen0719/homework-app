import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { verifySameOrigin } from '../../../../../lib/auth-session';
import { isFirestoreQuotaError, quotaExceededResponse } from '../../../../../lib/firestore-quota';
import { authenticateOrQuota, database } from '../../../../../lib/homework-server';
import { checkRateLimit } from '../../../../../lib/login-rate-limit';
import { PAIR_CODE_TTL_MS } from '../../../../../lib/studyquest-relay';

const STUDYQUEST_WEB_URL = 'https://kotedai-study-quest.web.app';

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

/**
 * 生徒本人が 5 分間有効な 6 桁ペアリングコードを発行する。
 * Study Quest 側でコードを入力するか、ワンタップリンクを開くと連携が完了する。
 */
export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return json({ error: '不正な送信元からのリクエストです' }, 403);
  }

  const rl = checkRateLimit(request, 'studyquest-pair-create', 20, 10 * 60 * 1000);
  if (!rl.allowed) {
    return json(
      { error: 'ペアリングコードの発行回数が上限に達しました。少し待ってからお試しください。' },
      429
    );
  }

  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth || auth.role !== 'student') return json({ error: '認証できません' }, 401);

  try {
    const db = database();
    const studentRef = db.collection('students').doc(auth.studentId);
    const studentSnap = await studentRef.get();
    if (!studentSnap.exists || studentSnap.get('status') === 'suspended') {
      return json({ error: '生徒アカウントが見つかりません' }, 404);
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + PAIR_CODE_TTL_MS).toISOString();

    let tokenHash =
      typeof studentSnap.get('integrationTokenHash') === 'string'
        ? (studentSnap.get('integrationTokenHash') as string).trim()
        : '';

    if (!tokenHash) {
      const token = `hwint_${crypto.randomBytes(32).toString('base64url')}`;
      tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      await studentRef.update({
        integrationTokenHash: tokenHash,
        integrationTokenCreatedAt: nowIso,
      });
    }

    let code = '';
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = String(crypto.randomInt(100000, 1000000));
      const codeRef = db.collection('studyquest_pair_codes').doc(candidate);
      const created = await db.runTransaction(async (tx) => {
        const snap = await tx.get(codeRef);
        if (snap.exists) {
          const existingExp = Date.parse(String(snap.get('expiresAt') || ''));
          if (!Number.isNaN(existingExp) && existingExp > nowMs) {
            return false;
          }
        }
        tx.set(codeRef, {
          code: candidate,
          studentId: auth.studentId,
          tokenHash,
          createdAt: nowIso,
          expiresAt,
        });
        return true;
      });
      if (created) {
        code = candidate;
        break;
      }
    }

    if (!code) {
      return json({ error: 'ペアリングコードの生成に失敗しました。もう一度お試しください。' }, 503);
    }

    return json({
      ok: true,
      code,
      expiresAt,
      integrationEnabled: true,
      studyQuestPairUrl: `${STUDYQUEST_WEB_URL}/settings#hwPair=${code}`,
    });
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return json({ error: 'ペアリングコードを発行できませんでした' }, 503);
  }
}
