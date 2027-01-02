import crypto from 'node:crypto';
import { isFirestoreQuotaError } from '../../../../lib/firestore-quota';
import { database } from '../../../../lib/homework-server';
import { checkRateLimit } from '../../../../lib/login-rate-limit';
import {
  corsJson,
  getCorsCheck,
  handleCorsOptions,
  PAIR_CODE_PATTERN,
  RelayHttpError,
  resolveActiveStudyQuestLink,
  saveStudyQuestLinkPair,
  sha256Hex,
  timingSafeEqualHex,
  unlinkStudyQuestByUid,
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
    if (isFirestoreQuotaError(err)) {
      return corsJson(
        request,
        ALLOW_METHODS,
        {
          error: '現在アクセスが集中しています。少し待ってからお試しください。',
          code: 'firestore_quota_exceeded',
        },
        503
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

  const rlIp = checkRateLimit(request, 'studyquest-pair', 10, 15 * 60 * 1000);
  if (!rlIp.allowed) {
    return corsJson(
      request,
      ALLOW_METHODS,
      {
        error: `試行回数が多すぎます。${Math.ceil(rlIp.retryAfterSec / 60)}分ほど待ってからお試しください。`,
        code: 'rate_limited',
      },
      429
    );
  }

  try {
    const verified = await verifyStudyQuestBearerToken(request);
    const rlUid = checkRateLimit(
      request,
      `studyquest-pair-uid:${verified.uid}`,
      10,
      15 * 60 * 1000
    );
    if (!rlUid.allowed) {
      return corsJson(
        request,
        ALLOW_METHODS,
        {
          error: `試行回数が多すぎます。${Math.ceil(rlUid.retryAfterSec / 60)}分ほど待ってからお試しください。`,
          code: 'rate_limited',
        },
        429
      );
    }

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

    const handoffTicket =
      typeof body.handoffTicket === 'string' ? body.handoffTicket.trim() : '';
    const pairingCode =
      typeof body.pairingCode === 'string' ? body.pairingCode.trim() : '';
    const integrationKey =
      typeof body.integrationKey === 'string' ? body.integrationKey.trim() : '';
    const studyQuestDisplayName =
      (typeof body.studyQuestDisplayName === 'string' &&
        body.studyQuestDisplayName.trim()) ||
      verified.name ||
      'Study Quest';
    const studyQuestEmail =
      (typeof body.studyQuestEmail === 'string' && body.studyQuestEmail.trim()) ||
      verified.email ||
      null;

    const db = database();
    let studentId = '';
    let tokenHash = '';
    let studentData: Record<string, unknown> = {};

    if (handoffTicket) {
      if (handoffTicket.length < 20 || handoffTicket.length > 256) {
        return corsJson(
          request,
          ALLOW_METHODS,
          {
            error: '引き継ぎチケットの形式が不正です。',
            code: 'invalid_handoff_ticket_format',
          },
          400
        );
      }

      const ticketHash = sha256Hex(handoffTicket);
      const ticketRef = db.collection('studyquest_handoff_tickets').doc(ticketHash);
      const consumed = await db.runTransaction(async (tx) => {
        const snap = await tx.get(ticketRef);
        if (!snap.exists) return null;
        const data = (snap.data() || {}) as Record<string, unknown>;
        tx.delete(ticketRef);
        return data;
      });

      if (
        !consumed ||
        consumed.direction !== 'to_studyquest' ||
        consumed.intent !== 'link_existing'
      ) {
        return corsJson(
          request,
          ALLOW_METHODS,
          {
            error: '引き継ぎチケットが見つからないか、既に使用されています。',
            code: 'invalid_handoff_ticket',
          },
          401
        );
      }

      const expiresAtMs = Date.parse(String(consumed.expiresAt || ''));
      if (Number.isNaN(expiresAtMs) || expiresAtMs <= Date.now()) {
        return corsJson(
          request,
          ALLOW_METHODS,
          {
            error: '引き継ぎチケットの有効期限が切れました。宿題ノートからやり直してください。',
            code: 'handoff_ticket_expired',
          },
          401
        );
      }

      const targetStudentId =
        typeof consumed.studentId === 'string' ? consumed.studentId.trim() : '';
      const targetTokenHash =
        typeof consumed.boundTokenHash === 'string'
          ? consumed.boundTokenHash.trim()
          : '';
      const studentSnap = targetStudentId
        ? await db.collection('students').doc(targetStudentId).get()
        : null;
      const currentHash =
        studentSnap && typeof studentSnap.get('integrationTokenHash') === 'string'
          ? (studentSnap.get('integrationTokenHash') as string).trim()
          : '';

      if (
        !studentSnap?.exists ||
        studentSnap.get('status') === 'suspended' ||
        !targetTokenHash ||
        !currentHash ||
        !timingSafeEqualHex(currentHash, targetTokenHash)
      ) {
        return corsJson(
          request,
          ALLOW_METHODS,
          {
            error: '引き継ぎチケットが無効になりました。宿題ノートからやり直してください。',
            code: 'handoff_ticket_revoked',
          },
          401
        );
      }

      studentId = studentSnap.id;
      tokenHash = targetTokenHash;
      studentData = (studentSnap.data() || {}) as Record<string, unknown>;
    } else if (pairingCode) {
      if (!PAIR_CODE_PATTERN.test(pairingCode)) {
        return corsJson(
          request,
          ALLOW_METHODS,
          {
            error: 'ペアリングコードは 6 桁の数字で入力してください。',
            code: 'invalid_pairing_code_format',
          },
          400
        );
      }

      const codeRef = db.collection('studyquest_pair_codes').doc(pairingCode);
      const consumed = await db.runTransaction(async (tx) => {
        const snap = await tx.get(codeRef);
        if (!snap.exists) return null;
        const data = (snap.data() || {}) as Record<string, unknown>;
        tx.delete(codeRef);
        return data;
      });

      if (!consumed) {
        return corsJson(
          request,
          ALLOW_METHODS,
          {
            error: 'ペアリングコードが見つからないか、既に使用されています。',
            code: 'invalid_pairing_code',
          },
          401
        );
      }

      const expiresAtMs = Date.parse(String(consumed.expiresAt || ''));
      if (Number.isNaN(expiresAtMs) || expiresAtMs <= Date.now()) {
        return corsJson(
          request,
          ALLOW_METHODS,
          {
            error: 'ペアリングコードの有効期限が切れました。宿題ノートで再発行してください。',
            code: 'pairing_code_expired',
          },
          401
        );
      }

      const targetStudentId =
        typeof consumed.studentId === 'string' ? consumed.studentId.trim() : '';
      const targetTokenHash =
        typeof consumed.tokenHash === 'string' ? consumed.tokenHash.trim() : '';
      const studentSnap = targetStudentId
        ? await db.collection('students').doc(targetStudentId).get()
        : null;

      if (
        !studentSnap?.exists ||
        studentSnap.get('status') === 'suspended' ||
        !targetTokenHash ||
        studentSnap.get('integrationTokenHash') !== targetTokenHash
      ) {
        return corsJson(
          request,
          ALLOW_METHODS,
          {
            error: 'ペアリングコードが無効になりました。宿題ノートで再発行してください。',
            code: 'pairing_code_revoked',
          },
          401
        );
      }

      studentId = studentSnap.id;
      tokenHash = targetTokenHash;
      studentData = (studentSnap.data() || {}) as Record<string, unknown>;
    } else {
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

      tokenHash = crypto.createHash('sha256').update(integrationKey).digest('hex');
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
      studentId = studentDoc.id;
      studentData = (studentDoc.data() || {}) as Record<string, unknown>;
    }

    const studentName =
      (typeof studentData.displayName === 'string' && studentData.displayName.trim()) ||
      (typeof studentData.name === 'string' && studentData.name.trim()) ||
      '生徒';

    const { linkedAt } = await saveStudyQuestLinkPair(db, {
      studyQuestUid: verified.uid,
      studentId,
      boundTokenHash: tokenHash,
      signInProvider: verified.signInProvider,
      studyQuestDisplayName,
      studyQuestEmail,
      createdFromStudyNote: false,
    });

    return corsJson(
      request,
      ALLOW_METHODS,
      {
        ok: true,
        connected: true,
        studentName,
        linkedAt,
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
    if (isFirestoreQuotaError(err)) {
      return corsJson(
        request,
        ALLOW_METHODS,
        {
          error: '現在アクセスが集中しています。少し待ってからお試しください。',
          code: 'firestore_quota_exceeded',
        },
        503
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
    await unlinkStudyQuestByUid(db, verified.uid);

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
    if (isFirestoreQuotaError(err)) {
      return corsJson(
        request,
        ALLOW_METHODS,
        {
          error: '現在アクセスが集中しています。少し待ってからお試しください。',
          code: 'firestore_quota_exceeded',
        },
        503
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
