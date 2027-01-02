import { NextResponse } from 'next/server';
import { verifySameOrigin } from '../../../../../lib/auth-session';
import { isFirestoreQuotaError, quotaExceededResponse } from '../../../../../lib/firestore-quota';
import { authenticateOrQuota, database } from '../../../../../lib/homework-server';
import {
  getStudentStudyQuestLink,
  unlinkStudyQuestByStudentId,
} from '../../../../../lib/studyquest-relay';

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(request: Request) {
  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth || auth.role !== 'student') return json({ error: '認証できません' }, 401);

  try {
    const db = database();
    const [studentSnap, link] = await Promise.all([
      db.collection('students').doc(auth.studentId).get(),
      getStudentStudyQuestLink(db, auth.studentId),
    ]);

    if (!studentSnap.exists || studentSnap.get('status') === 'suspended') {
      return json({ error: '生徒アカウントが見つかりません' }, 404);
    }

    const integrationEnabled = Boolean(
      typeof studentSnap.get('integrationTokenHash') === 'string' &&
        (studentSnap.get('integrationTokenHash') as string).trim()
    );

    if (!link) {
      return json({
        linked: false,
        studyQuestUid: null,
        studyQuestDisplayName: null,
        studyQuestEmail: null,
        signInProvider: null,
        createdFromStudyNote: false,
        linkedAt: null,
        integrationEnabled,
      });
    }

    return json({
      linked: true,
      studyQuestUid: link.uid,
      studyQuestDisplayName: link.displayName,
      studyQuestEmail: link.email,
      signInProvider: link.signInProvider,
      createdFromStudyNote: link.createdFromStudyNote,
      linkedAt: link.linkedAt || null,
      integrationEnabled,
    });
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return json({ error: 'Study Quest 連携状態を取得できませんでした' }, 503);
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
    const db = database();
    await unlinkStudyQuestByStudentId(db, auth.studentId);
    return json({ ok: true, linked: false });
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return json({ error: 'Study Quest とのリンク解除に失敗しました' }, 503);
  }
}
