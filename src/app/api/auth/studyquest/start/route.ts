import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { verifySameOrigin } from '../../../../../lib/auth-session';
import { checkRateLimit } from '../../../../../lib/login-rate-limit';
import { getStudyQuestWebUrl } from '../../../../../lib/studyquest-relay';

const SSO_STATE_COOKIE_NAME = 'hw_sq_sso_state';
const SSO_STATE_TTL_MS = 5 * 60 * 1000;
const SSO_STATE_TTL_SEC = 300;

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

function getSessionSecret(): string {
  const dedicated = process.env.SESSION_SECRET || process.env.GATE_SESSION_SECRET;
  if (dedicated) return dedicated;
  const fallbackSource = process.env.TEACHER_TOKEN || process.env.FIREBASE_PRIVATE_KEY;
  if (!fallbackSource) {
    throw new Error('Session secret is not configured');
  }
  return crypto
    .createHmac('sha256', fallbackSource)
    .update('studynote-session-v1')
    .digest('hex');
}

function signStatePayload(encodedPayload: string): string {
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(`studynote-sq-sso-state-v1:${encodedPayload}`)
    .digest('base64url');
}

function getCurrentOrigin(request: Request): string {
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

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return json({ error: '不正な送信元からのリクエストです' }, 403);
  }

  const rl = checkRateLimit(request, 'studyquest-sso-start', 20, 10 * 60 * 1000);
  if (!rl.allowed) {
    return json(
      { error: 'ログイン試行が多すぎます。少し待ってからお試しください。' },
      429
    );
  }

  let body: Record<string, unknown> = {};
  try {
    const rawText = await request.text();
    if (rawText.trim()) {
      body = JSON.parse(rawText) as Record<string, unknown>;
    }
  } catch {
    return json({ error: 'リクエスト形式が不正です' }, 400);
  }

  const inviteCode =
    typeof body.inviteCode === 'string' && body.inviteCode.trim()
      ? body.inviteCode.trim().slice(0, 64)
      : undefined;
  const addAccountMode = Boolean(body.addAccountMode);
  const rawNext = typeof body.next === 'string' ? body.next.trim() : '';
  const next =
    rawNext &&
    rawNext.startsWith('/') &&
    !rawNext.startsWith('//') &&
    !rawNext.includes('\\')
      ? rawNext
      : '/';

  const state = crypto.randomBytes(32).toString('base64url');
  const payload = {
    state,
    ...(inviteCode ? { inviteCode } : {}),
    addAccountMode,
    next,
    exp: Date.now() + SSO_STATE_TTL_MS,
  };

  let signedToken = '';
  try {
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = signStatePayload(encoded);
    signedToken = `${encoded}.${sig}`;
  } catch {
    return json({ error: 'サーバー設定が不足しているため認証を開始できません' }, 503);
  }

  const origin = getCurrentOrigin(request);
  const authorizeUrl = `${getStudyQuestWebUrl()}/auth/studynote?intent=sso_to_studynote&state=${encodeURIComponent(state)}&returnOrigin=${encodeURIComponent(origin)}`;

  const res = NextResponse.json(
    { ok: true, authorizeUrl },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.headers.append(
    'Set-Cookie',
    `${SSO_STATE_COOKIE_NAME}=${encodeURIComponent(signedToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SSO_STATE_TTL_SEC}${secure}`
  );
  return res;
}
