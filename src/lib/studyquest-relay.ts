import crypto from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { NextResponse } from 'next/server';

const DEFAULT_STUDYQUEST_ORIGINS = [
  'https://kotedai-study-quest.web.app',
  'https://kotedai-study-quest.firebaseapp.com',
  'https://quest-study.web.app',
  'https://quest-study.firebaseapp.com',
];

const DEV_STUDYQUEST_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: { certs: Record<string, string>; expiresAtMs: number } | null = null;

export class RelayHttpError extends Error {
  status: number;
  code: string;

  constructor(status: number, message: string, code = 'relay_error') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function getAllowedStudyQuestOrigins(): Set<string> {
  const allowed = new Set<string>(DEFAULT_STUDYQUEST_ORIGINS);
  if (process.env.NODE_ENV !== 'production') {
    for (const devOrigin of DEV_STUDYQUEST_ORIGINS) {
      allowed.add(devOrigin);
    }
  }
  const rawExtra = process.env.STUDYQUEST_ALLOWED_ORIGINS || '';
  rawExtra
    .split(/[,\s\n]+/)
    .map((v) => v.trim())
    .filter((v) => Boolean(v) && v !== '*')
    .forEach((entry) => {
      try {
        const parsed = new URL(entry);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          allowed.add(parsed.origin);
        }
      } catch {
        // Ignore malformed entries
      }
    });
  return allowed;
}

export function getCorsCheck(
  request: Request,
  allowMethods: string
): { allowed: boolean; headers: Record<string, string> } {
  const origin = request.headers.get('origin');
  const baseHeaders: Record<string, string> = {
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };

  if (!origin) {
    return { allowed: true, headers: baseHeaders };
  }

  let normalizedOrigin = '';
  try {
    normalizedOrigin = new URL(origin).origin;
  } catch {
    return { allowed: false, headers: baseHeaders };
  }

  const allowedOrigins = getAllowedStudyQuestOrigins();
  if (!allowedOrigins.has(normalizedOrigin)) {
    return { allowed: false, headers: baseHeaders };
  }

  return {
    allowed: true,
    headers: {
      ...baseHeaders,
      'Access-Control-Allow-Origin': normalizedOrigin,
      'Access-Control-Allow-Methods': allowMethods,
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Max-Age': '600',
    },
  };
}

export function corsJson(
  request: Request,
  allowMethods: string,
  data: unknown,
  status = 200
) {
  const cors = getCorsCheck(request, allowMethods);
  if (!cors.allowed) {
    return NextResponse.json(
      { error: '許可されていないオリジンからのリクエストです', code: 'cors_forbidden' },
      { status: 403, headers: cors.headers }
    );
  }
  return NextResponse.json(data, { status, headers: cors.headers });
}

export function handleCorsOptions(request: Request, allowMethods: string) {
  const cors = getCorsCheck(request, allowMethods);
  if (!cors.allowed) {
    return NextResponse.json(
      { error: '許可されていないオリジンからのリクエストです', code: 'cors_forbidden' },
      { status: 403, headers: cors.headers }
    );
  }
  return new NextResponse(null, { status: 204, headers: cors.headers });
}

function parseMaxAgeSeconds(cacheControl: string | null): number {
  if (!cacheControl) return 300;
  const match = /max-age=(\d+)/i.exec(cacheControl);
  if (!match) return 300;
  const secs = Number(match[1]);
  return Number.isFinite(secs) && secs > 0 ? secs : 300;
}

async function fetchGoogleAuthCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && now < cachedCerts.expiresAtMs) {
    return cachedCerts.certs;
  }

  const res = await fetch(GOOGLE_CERTS_URL, { cache: 'no-store' });
  if (!res.ok) {
    throw new RelayHttpError(
      503,
      'Firebase認証証明書の取得に失敗しました。時間を置いて再試行してください。',
      'certs_unavailable'
    );
  }

  const certs = (await res.json()) as Record<string, string>;
  const maxAgeSec = parseMaxAgeSeconds(res.headers.get('cache-control'));
  cachedCerts = {
    certs,
    expiresAtMs: now + maxAgeSec * 1000,
  };
  return certs;
}

function decodeBase64UrlJson(segment: string): Record<string, unknown> | null {
  try {
    const raw = Buffer.from(segment, 'base64url').toString('utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export type VerifiedStudyQuestUser = {
  uid: string;
  signInProvider: string;
  isAnonymous: boolean;
};

export async function verifyStudyQuestBearerToken(
  request: Request
): Promise<VerifiedStudyQuestUser> {
  const projectId = (process.env.STUDYQUEST_FIREBASE_PROJECT_ID || '').trim();
  if (!projectId) {
    throw new RelayHttpError(
      503,
      'StudyQuest連携のサーバー設定（STUDYQUEST_FIREBASE_PROJECT_ID）が未設定です。',
      'server_misconfigured'
    );
  }

  const authHeader = request.headers.get('authorization') || '';
  const bearerMatch = /^Bearer\s+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(
    authHeader.trim()
  );
  if (!bearerMatch) {
    throw new RelayHttpError(
      401,
      'StudyQuestのログイン認証トークンが見つかりません。再ログインしてからお試しください。',
      'auth_missing'
    );
  }

  const idToken = bearerMatch[1];
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new RelayHttpError(401, '認証トークンの形式が不正です。', 'auth_invalid');
  }

  const [encodedHeader, encodedPayload, encodedSig] = parts;
  const header = decodeBase64UrlJson(encodedHeader);
  const payload = decodeBase64UrlJson(encodedPayload);
  if (!header || !payload) {
    throw new RelayHttpError(401, '認証トークンの解析に失敗しました。', 'auth_invalid');
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    throw new RelayHttpError(401, '認証トークンの署名方式が不正です。', 'auth_invalid');
  }

  let certs = await fetchGoogleAuthCerts(false);
  let certPem = certs[header.kid];
  if (!certPem) {
    certs = await fetchGoogleAuthCerts(true);
    certPem = certs[header.kid];
  }
  if (typeof certPem !== 'string' || !certPem.includes('BEGIN CERTIFICATE')) {
    throw new RelayHttpError(401, '認証トークンの署名鍵が見つかりません。', 'auth_invalid');
  }

  let signatureValid = false;
  try {
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${encodedHeader}.${encodedPayload}`);
    verifier.end();
    signatureValid = verifier.verify(certPem, Buffer.from(encodedSig, 'base64url'));
  } catch {
    signatureValid = false;
  }

  if (!signatureValid) {
    throw new RelayHttpError(401, 'StudyQuestの認証署名を検証できませんでした。', 'auth_invalid');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  const aud = payload.aud;
  const iss = payload.iss;
  const sub = payload.sub;
  const exp = payload.exp;
  const iat = payload.iat;
  const authTime = payload.auth_time;

  if (aud !== projectId || iss !== expectedIssuer) {
    throw new RelayHttpError(
      401,
      '認証トークンの発行元またはプロジェクトが一致しません。',
      'auth_project_mismatch'
    );
  }
  if (typeof sub !== 'string' || !sub || sub.length > 128) {
    throw new RelayHttpError(401, '認証トークンのユーザーIDが不正です。', 'auth_invalid');
  }
  if (typeof exp !== 'number' || exp <= nowSec) {
    throw new RelayHttpError(
      401,
      'StudyQuestの認証トークンが期限切れです。画面を再読み込みして再試行してください。',
      'auth_expired'
    );
  }
  if (typeof iat !== 'number' || iat > nowSec + 60) {
    throw new RelayHttpError(401, '認証トークンの発行時刻が不正です。', 'auth_invalid');
  }
  if (typeof authTime !== 'number' || authTime > nowSec + 60) {
    throw new RelayHttpError(401, '認証トークンの認証時刻が不正です。', 'auth_invalid');
  }

  // Optional disabled-account check when StudyQuest Web API Key is also configured on server
  const webApiKey = (process.env.STUDYQUEST_FIREBASE_WEB_API_KEY || '').trim();
  if (webApiKey) {
    try {
      const lookupRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(webApiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
          cache: 'no-store',
        }
      );
      if (!lookupRes.ok) {
        throw new RelayHttpError(401, 'アカウント状態の検証に失敗しました。', 'auth_revoked');
      }
      const lookupData = (await lookupRes.json()) as {
        users?: Array<{ disabled?: boolean }>;
      };
      const account = lookupData.users?.[0];
      if (!account || account.disabled) {
        throw new RelayHttpError(
          401,
          'このStudyQuestアカウントは無効化されています。',
          'auth_disabled'
        );
      }
    } catch (err) {
      if (err instanceof RelayHttpError) throw err;
      throw new RelayHttpError(
        503,
        'アカウント状態の確認中にエラーが発生しました。',
        'auth_lookup_failed'
      );
    }
  }

  const firebaseClaim =
    payload.firebase && typeof payload.firebase === 'object'
      ? (payload.firebase as Record<string, unknown>)
      : null;
  const signInProvider =
    firebaseClaim && typeof firebaseClaim.sign_in_provider === 'string'
      ? firebaseClaim.sign_in_provider
      : 'unknown';

  const isAnonymous = signInProvider === 'anonymous';
  if (isAnonymous) {
    throw new RelayHttpError(
      403,
      '匿名ログインでは宿題ノート連携を利用できません。Google またはメールでログインしてください。',
      'anonymous_not_allowed'
    );
  }

  return {
    uid: sub,
    signInProvider,
    isAnonymous: false,
  };
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(a) || !/^[a-f0-9]{64}$/i.test(b)) {
    return false;
  }
  try {
    return crypto.timingSafeEqual(
      Buffer.from(a.toLowerCase(), 'hex'),
      Buffer.from(b.toLowerCase(), 'hex')
    );
  } catch {
    return false;
  }
}

export const PAIR_CODE_TTL_MS = 5 * 60 * 1000;
export const PAIR_CODE_PATTERN = /^\d{6}$/;

export type ResolvedStudyQuestLink =
  | {
      linked: true;
      studentId: string;
      teacherId: string;
      studentDisplayName: string;
      studentColor: string;
      studentIcon: string;
      studentAvatarUrl: string;
      rankingOptOut: boolean;
      linkedAt: string | null;
    }
  | {
      linked: false;
      reason: 'not_linked' | 'token_revoked' | 'student_unavailable';
    };

export async function resolveActiveStudyQuestLink(
  db: Firestore,
  studyQuestUid: string
): Promise<ResolvedStudyQuestLink> {
  const linkSnap = await db.collection('studyquest_links').doc(studyQuestUid).get();
  if (!linkSnap.exists) {
    return { linked: false, reason: 'not_linked' };
  }

  const linkData = (linkSnap.data() || {}) as Record<string, unknown>;
  const studentId = typeof linkData.studentId === 'string' ? linkData.studentId.trim() : '';
  const boundTokenHash =
    typeof linkData.boundTokenHash === 'string' ? linkData.boundTokenHash.trim() : '';
  const linkedAt = typeof linkData.linkedAt === 'string' ? linkData.linkedAt : null;

  if (!studentId || !boundTokenHash) {
    return { linked: false, reason: 'not_linked' };
  }

  const studentSnap = await db.collection('students').doc(studentId).get();
  if (!studentSnap.exists) {
    return { linked: false, reason: 'student_unavailable' };
  }

  const studentData = (studentSnap.data() || {}) as Record<string, unknown>;
  if (studentData.status === 'suspended') {
    return { linked: false, reason: 'student_unavailable' };
  }

  const currentHash =
    typeof studentData.integrationTokenHash === 'string'
      ? studentData.integrationTokenHash.trim()
      : '';

  if (!currentHash || !timingSafeEqualHex(currentHash, boundTokenHash)) {
    return { linked: false, reason: 'token_revoked' };
  }

  const studentDisplayName =
    (typeof studentData.displayName === 'string' && studentData.displayName.trim()) ||
    (typeof studentData.name === 'string' && studentData.name.trim()) ||
    '生徒';
  const teacherId =
    (typeof studentData.teacherId === 'string' && studentData.teacherId.trim()) ||
    'default-teacher';
  const studentColor =
    (typeof studentData.color === 'string' && studentData.color.trim()) || '#0F6F65';
  const studentIcon =
    (typeof studentData.icon === 'string' && studentData.icon.trim()) || 'book';
  const studentAvatarUrl =
    typeof studentData.avatarUrl === 'string' ? studentData.avatarUrl : '';
  const rankingOptOut = Boolean(studentData.rankingOptOut);

  return {
    linked: true,
    studentId,
    teacherId,
    studentDisplayName,
    studentColor,
    studentIcon,
    studentAvatarUrl,
    rankingOptOut,
    linkedAt,
  };
}
