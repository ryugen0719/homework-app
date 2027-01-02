import crypto from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { NextResponse } from 'next/server';
import { verifySameOrigin } from '../../../../../lib/auth-session';
import { isFirestoreQuotaError, quotaExceededResponse } from '../../../../../lib/firestore-quota';
import { authenticateOrQuota, database } from '../../../../../lib/homework-server';
import { checkRateLimit } from '../../../../../lib/login-rate-limit';
import {
  getStudyQuestAuth,
  getStudyQuestFirestore,
  isStudyQuestAdminConfigured,
} from '../../../../../lib/studyquest-admin';
import {
  createSignedStudyQuestAvatarToken,
  getAllowedStudyQuestOrigins,
  getStudentStudyQuestLink,
  getStudyQuestWebUrl,
  HANDOFF_TICKET_TTL_MS,
  RelayHttpError,
  saveStudyQuestLinkPair,
  sha256Hex,
} from '../../../../../lib/studyquest-relay';

type HandoffIntent = 'create_account' | 'link_existing' | 'sso_login';
type Visibility = 'public' | 'followers_only' | 'private';

const VALID_AVATAR_PATH = /^avatars\/([a-zA-Z0-9_-]+)-\d+\.(jpg|png|webp|gif)$/;

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

function sanitizeOptionalString(raw: unknown, maxLen: number): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  return Array.from(trimmed).slice(0, maxLen).join('');
}

function getRequestOrigin(request: Request): string {
  const hostHeader = request.headers.get('x-forwarded-host') || request.headers.get('host');
  if (hostHeader) {
    const cleanHost = hostHeader.split(',')[0]?.trim();
    if (cleanHost) {
      const protoHeader = request.headers.get('x-forwarded-proto');
      const proto = protoHeader
        ? protoHeader.split(',')[0]?.trim()
        : process.env.NODE_ENV === 'production'
          ? 'https'
          : 'http';
      try {
        return new URL(`${proto}://${cleanHost}`).origin;
      } catch {
        // ignore invalid host/proto
      }
    }
  }
  return new URL(request.url).origin;
}

function resolveAvatarPublicUrl(
  request: Request,
  rawAvatarUrl: unknown
): string | null {
  if (typeof rawAvatarUrl !== 'string') return null;
  const trimmed = rawAvatarUrl.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('/api/avatar?')) {
    try {
      const parsed = new URL(trimmed, 'http://localhost');
      const pathname = parsed.searchParams.get('pathname') || '';
      if (!VALID_AVATAR_PATH.test(pathname)) return null;
      const sig = createSignedStudyQuestAvatarToken(pathname);
      const origin = getRequestOrigin(request);
      return `${origin}/api/avatar?pathname=${encodeURIComponent(pathname)}&sqSig=${sig}`;
    } catch {
      return null;
    }
  }

  if (trimmed.startsWith('https://')) {
    return trimmed;
  }

  return null;
}

function isFirebaseAuthErrorCode(err: unknown, code: string): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === code
  );
}

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return json({ error: '不正な送信元からのリクエストです' }, 403);
  }

  const rl = checkRateLimit(request, 'studyquest-handoff', 20, 10 * 60 * 1000);
  if (!rl.allowed) {
    return json(
      { error: 'リクエスト回数が上限に達しました。少し待ってからお試しください。' },
      429
    );
  }

  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth || auth.role !== 'student') return json({ error: '認証できません' }, 401);

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: 'リクエスト形式が不正です' }, 400);
  }

  const intentRaw = typeof body.intent === 'string' ? body.intent.trim() : '';
  if (
    intentRaw !== 'create_account' &&
    intentRaw !== 'link_existing' &&
    intentRaw !== 'sso_login'
  ) {
    return json({ error: 'intent が不正です' }, 400);
  }
  const intent: HandoffIntent = intentRaw;

  let sqOrigin = getStudyQuestWebUrl();
  if (typeof body.returnOrigin === 'string' && body.returnOrigin.trim()) {
    let parsedOrigin = '';
    try {
      parsedOrigin = new URL(body.returnOrigin.trim()).origin;
    } catch {
      return json({ error: 'returnOrigin の形式が不正です' }, 400);
    }
    const allowedOrigins = getAllowedStudyQuestOrigins();
    if (!allowedOrigins.has(parsedOrigin)) {
      return json({ error: '許可されていない returnOrigin です' }, 403);
    }
    sqOrigin = parsedOrigin;
  }

  const rawProfile =
    body.createProfile && typeof body.createProfile === 'object'
      ? (body.createProfile as Record<string, unknown>)
      : null;

  const createProfile =
    intent === 'create_account'
      ? {
          displayName: sanitizeOptionalString(rawProfile?.displayName, 40),
          grade: sanitizeOptionalString(rawProfile?.grade, 20),
          className: sanitizeOptionalString(rawProfile?.className, 20),
          school: sanitizeOptionalString(rawProfile?.school, 60),
          visibility:
            rawProfile?.visibility === 'public' ||
            rawProfile?.visibility === 'followers_only' ||
            rawProfile?.visibility === 'private'
              ? (rawProfile.visibility as Visibility)
              : 'public',
          useEmail: rawProfile?.useEmail !== false,
          inheritAvatar: rawProfile?.inheritAvatar !== false,
        }
      : undefined;

  try {
    const db = database();
    const studentRef = db.collection('students').doc(auth.studentId);
    const [studentSnap, existingLink] = await Promise.all([
      studentRef.get(),
      getStudentStudyQuestLink(db, auth.studentId),
    ]);

    if (!studentSnap.exists || studentSnap.get('status') === 'suspended') {
      return json({ error: '生徒アカウントが見つかりません' }, 404);
    }

    const studentData = (studentSnap.data() || {}) as Record<string, unknown>;
    const studentName =
      (typeof studentData.displayName === 'string' && studentData.displayName.trim()) ||
      (typeof studentData.name === 'string' && studentData.name.trim()) ||
      '生徒';

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + HANDOFF_TICKET_TTL_MS).toISOString();

    let tokenHash =
      typeof studentData.integrationTokenHash === 'string'
        ? studentData.integrationTokenHash.trim()
        : '';

    if (intent === 'link_existing') {
      if (existingLink) {
        return json(
          {
            error: 'すでに別の Study Quest アカウントとリンク済みです。先にリンクを解除してください。',
            code: 'student_already_linked',
          },
          409
        );
      }

      if (!tokenHash) {
        const token = `hwint_${crypto.randomBytes(32).toString('base64url')}`;
        tokenHash = sha256Hex(token);
        await studentRef.update({
          integrationTokenHash: tokenHash,
          integrationTokenCreatedAt: nowIso,
        });
      }

      const ticket = crypto.randomBytes(32).toString('base64url');
      await db.collection('studyquest_handoff_tickets').doc(sha256Hex(ticket)).set({
        direction: 'to_studyquest',
        intent: 'link_existing',
        studentId: auth.studentId,
        boundTokenHash: tokenHash,
        createdAt: nowIso,
        expiresAt,
      });

      const handoffUrl = `${sqOrigin}/auth/studynote?ticket=${encodeURIComponent(ticket)}&intent=link_existing`;
      return json({ ok: true, intent, handoffUrl, expiresAt });
    }

    if (intent === 'sso_login') {
      if (!isStudyQuestAdminConfigured()) {
        return json(
          {
            error:
              'Study Quest 側のサービスアカウント設定（STUDYQUEST_FIREBASE_CLIENT_EMAIL / STUDYQUEST_FIREBASE_PRIVATE_KEY）が未設定です。',
            code: 'studyquest_admin_unconfigured',
          },
          503
        );
      }

      if (!existingLink) {
        return json(
          {
            error: 'Study Quest アカウントがまだリンクされていません。',
            code: 'not_linked',
          },
          404
        );
      }

      const ticket = crypto.randomBytes(32).toString('base64url');
      await db.collection('studyquest_handoff_tickets').doc(sha256Hex(ticket)).set({
        direction: 'to_studyquest_token',
        intent: 'sso_login',
        studentId: auth.studentId,
        studyQuestUid: existingLink.uid,
        needsProfileCompletion: false,
        studentName,
        createdAt: nowIso,
        expiresAt,
      });

      const handoffUrl = `${sqOrigin}/auth/studynote?ticket=${encodeURIComponent(ticket)}&intent=sso_login`;
      return json({ ok: true, intent, handoffUrl, expiresAt });
    }

    // intent === 'create_account'
    if (existingLink) {
      return json(
        {
          error: 'すでに別の Study Quest アカウントとリンク済みです。先にリンクを解除してください。',
          code: 'student_already_linked',
        },
        409
      );
    }

    const sqAuth = getStudyQuestAuth();
    const sqDb = getStudyQuestFirestore();

    const useEmail = createProfile?.useEmail !== false;
    let resolvedEmail: string | null =
      typeof studentData.email === 'string' && studentData.email.trim()
        ? studentData.email.trim()
        : null;
    if (useEmail && !resolvedEmail) {
      const authUid =
        (typeof studentData.authUid === 'string' && studentData.authUid.trim()) ||
        auth.studentId;
      const authUserSnap = await db.collection('authUsers').doc(authUid).get();
      const authUserEmail = authUserSnap.exists ? authUserSnap.get('email') : null;
      if (typeof authUserEmail === 'string' && authUserEmail.trim()) {
        resolvedEmail = authUserEmail.trim();
      }
    }
    const emailToUse = useEmail && resolvedEmail ? resolvedEmail : null;

    if (emailToUse) {
      try {
        await sqAuth.getUserByEmail(emailToUse);
        return json(
          {
            error:
              'このメールアドレスの Study Quest アカウントは既に登録されています。「既存アカウントとリンク」から連携してください。',
            code: 'email_already_exists_in_studyquest',
          },
          409
        );
      } catch (err) {
        if (!isFirebaseAuthErrorCode(err, 'auth/user-not-found')) {
          throw err;
        }
      }
    }

    if (!tokenHash) {
      const token = `hwint_${crypto.randomBytes(32).toString('base64url')}`;
      tokenHash = sha256Hex(token);
      await studentRef.update({
        integrationTokenHash: tokenHash,
        integrationTokenCreatedAt: nowIso,
      });
    }

    const displayName = createProfile?.displayName || studentName;
    const school = createProfile?.school || '';
    const grade = createProfile?.grade || '';
    const className = createProfile?.className || '';
    const visibility: Visibility = createProfile?.visibility || 'public';
    const inheritAvatar = createProfile?.inheritAvatar !== false;
    const avatarPublicUrl = inheritAvatar
      ? resolveAvatarPublicUrl(request, studentData.avatarUrl)
      : null;

    const newUser = await sqAuth.createUser({
      displayName,
      ...(emailToUse ? { email: emailToUse, emailVerified: true } : {}),
      ...(avatarPublicUrl ? { photoURL: avatarPublicUrl } : {}),
    });

    try {
      await sqDb.collection('users').doc(newUser.uid).set({
        name: displayName,
        displayName,
        photoURL: avatarPublicUrl || null,
        email: emailToUse,
        school,
        grade,
        class: className,
        visibility,
        showInRanking: visibility === 'public',
        showStudyingPresence: visibility !== 'private',
        allowTimelineCompare: visibility !== 'private',
        isVerified: Boolean(className),
        totalStudyTime: 0,
        tutorial_completed: false,
        linkedStudyNoteStudentId: auth.studentId,
        linkedStudyNoteAt: FieldValue.serverTimestamp(),
        createdFromStudyNote: true,
        createdAt: FieldValue.serverTimestamp(),
      });

      await saveStudyQuestLinkPair(db, {
        studyQuestUid: newUser.uid,
        studentId: auth.studentId,
        boundTokenHash: tokenHash,
        signInProvider: 'studynote',
        studyQuestDisplayName: displayName,
        studyQuestEmail: emailToUse,
        createdFromStudyNote: true,
      });
    } catch (linkErr) {
      // Best-effort rollback of both Study Quest Firestore doc and Auth user
      await sqDb.collection('users').doc(newUser.uid).delete().catch(() => undefined);
      await sqAuth.deleteUser(newUser.uid).catch(() => undefined);
      throw linkErr;
    }

    const ticket = crypto.randomBytes(32).toString('base64url');
    await db.collection('studyquest_handoff_tickets').doc(sha256Hex(ticket)).set({
      direction: 'to_studyquest_token',
      intent: 'create_account',
      studentId: auth.studentId,
      studyQuestUid: newUser.uid,
      needsProfileCompletion: !className,
      studentName: displayName,
      createdAt: nowIso,
      expiresAt,
    });

    const handoffUrl = `${sqOrigin}/auth/studynote?ticket=${encodeURIComponent(ticket)}&intent=create_account`;
    return json({ ok: true, intent: 'create_account', handoffUrl, expiresAt });
  } catch (error) {
    if (error instanceof RelayHttpError) {
      return json({ error: error.message, code: error.code }, error.status);
    }
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    if (isFirebaseAuthErrorCode(error, 'auth/email-already-exists')) {
      return json(
        {
          error:
            'このメールアドレスの Study Quest アカウントは既に登録されています。「既存アカウントとリンク」から連携してください。',
          code: 'email_already_exists_in_studyquest',
        },
        409
      );
    }
    return json({ error: 'Study Quest 連携の処理に失敗しました' }, 503);
  }
}
