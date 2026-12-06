import crypto from 'node:crypto';
import { database } from '../../../../lib/homework-server';
import {
  corsJson,
  getCorsCheck,
  handleCorsOptions,
  RelayHttpError,
  resolveActiveStudyQuestLink,
  verifyStudyQuestBearerToken,
} from '../../../../lib/studyquest-relay';

const ALLOW_METHODS = 'GET, POST, DELETE, OPTIONS';
const INTEGRATION_KEY_PATTERN = /^hwint_[A-Za-z0-9_-]{40,}$/;

export async function OPTIONS(request: Request) {
  return handleCorsOptions(request, ALLOW_METHODS);
}

export async function GET(request: Request) {
  const cors = getCorsCheck(request, ALLOW_METHODS);
  if (!cors.allowed) {
    return corsJson(request, ALLOW_METHODS, { error: '許可されていないオリジンです' }, 403);
  }

  try {
    const verified = await verifyStudyQuestBearerToken(request);
    const db = database();
    const link = await resolveActiveStudyQuestLink(db, verified.uid);

    if (!link.linked) {
      return corsJson(
        request,
        ALLOW_METHODS,
        {
          connected: false,
          studentName: null,
          linkedAt: null,
          reason: link.reason,
          isAnonymous: verified.isAnonymous,
        },
        200
      );
    }

    return corsJson(
      request,
      ALLOW_METHODS,
      {
        connected: true,
        studentName: link.studentDisplayName,
        linkedAt: link.linkedAt,
        reason: null,
        isAnonymous: verified.isAnonymous,
      },
      200
    );
  } catch (err) {
    if (err instanceof RelayHttpError) {
      return corsJson(
        request,
        ALLOW_METHODS,
        { error: err.message, code: err.code },
        err.status
      );
    }
    return corsJson(
      request,
      ALLOW_METHODS,
      { error: '連携状態の確認に失敗しました。', code: 'status_failed' },
      503
    );
  }
}

export async function POST(request: Request) {
  const cors = getCorsCheck(request, ALLOW_METHODS);
  if (!cors.allowed) {
    return corsJson(request, ALLOW_METHODS, { error: '許可されていないオリジンです' }, 403);
  }

  try {
    const verified = await verifyStudyQuestBearerToken(request);

    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return corsJson(
        request,
        ALLOW_METHODS,
        { error: 'リクエスト形式が不正です。', code: 'invalid_json' },
        400
      );
    }

    const integrationKey =
      typeof body.integrationKey === 'string' ? body.integrationKey.trim() : '';
    if (!INTEGRATION_KEY_PATTERN.test(integrationKey)) {
      return corsJson(
        request,
        ALLOW_METHODS,
        {
          error: '宿題ノートの連携キーの形式が正しくありません（hwint_ で始まるキーを入力してください）。',
          code: 'invalid_key_format',
        },
        400
      );
    }

    const tokenHash = crypto.createHash('sha256').update(integrationKey).digest('hex');
    const db = database();
    const students = await db
      .collection('students')
      .where('integrationTokenHash', '==', tokenHash)
      .limit(1)
      .get();

    if (students.empty || students.docs[0].get('status') === 'suspended') {
      return corsJson(
        request,
        ALLOW_METHODS,
        {
          error: '連携キーが見つからないか無効です。宿題ノートのプロフィール画面で最新のキーを確認してください。',
          code: 'invalid_integration_key',
        },
        401
      );
    }

    const studentDoc = students.docs[0];
    const studentData = (studentDoc.data() || {}) as Record<string, unknown>;
    const studentName =
      (typeof studentData.displayName === 'string' && studentData.displayName.trim()) ||
      (typeof studentData.name === 'string' && studentData.name.trim()) ||
      '生徒';

    const nowIso = new Date().toISOString();
    await db.collection('studyquest_links').doc(verified.uid).set({
      studyQuestUid: verified.uid,
      studentId: studentDoc.id,
      boundTokenHash: tokenHash,
      signInProvider: verified.signInProvider,
      linkedAt: nowIso,
      updatedAt: nowIso,
    });

    return corsJson(
      request,
      ALLOW_METHODS,
      {
        ok: true,
        connected: true,
        studentName,
        linkedAt: nowIso,
        reason: null,
        isAnonymous: verified.isAnonymous,
      },
      200
    );
  } catch (err) {
    if (err instanceof RelayHttpError) {
      return corsJson(
        request,
        ALLOW_METHODS,
        { error: err.message, code: err.code },
        err.status
      );
    }
    return corsJson(
      request,
      ALLOW_METHODS,
      { error: '宿題ノートとの接続を保存できませんでした。', code: 'connect_failed' },
      503
    );
  }
}

export async function DELETE(request: Request) {
  const cors = getCorsCheck(request, ALLOW_METHODS);
  if (!cors.allowed) {
    return corsJson(request, ALLOW_METHODS, { error: '許可されていないオリジンです' }, 403);
  }

  try {
    const verified = await verifyStudyQuestBearerToken(request);
    const db = database();
    await db.collection('studyquest_links').doc(verified.uid).delete();

    return corsJson(
      request,
      ALLOW_METHODS,
      {
        ok: true,
        connected: false,
        studentName: null,
        linkedAt: null,
        reason: 'not_linked',
        isAnonymous: verified.isAnonymous,
      },
      200
    );
  } catch (err) {
    if (err instanceof RelayHttpError) {
      return corsJson(
        request,
        ALLOW_METHODS,
        { error: err.message, code: err.code },
        err.status
      );
    }
    return corsJson(
      request,
      ALLOW_METHODS,
      { error: '宿題ノートの連携解除に失敗しました。', code: 'disconnect_failed' },
      503
    );
  }
}
