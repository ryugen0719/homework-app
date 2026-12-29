import crypto from 'node:crypto';

export const SESSION_COOKIE_NAME = 'hw_session';
export const ACCOUNTS_COOKIE_NAME = 'hw_accounts';
export const LEGACY_GATE_COOKIE_NAME = 'hw_gate';
export const MAX_SAVED_ACCOUNTS = 5;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const SESSION_TTL_SEC = Math.floor(SESSION_TTL_MS / 1000);

export type SessionPayload = {
  uid: string;
  accountId: string;
  email: string;
  provider: string;
  ver: 1;
  exp: number;
};

export type VerifiedFirebaseUser = {
  uid: string;
  email: string;
  emailVerified: boolean;
  provider: string;
  displayName: string;
  photoURL: string;
};

function getSessionSecret(): string {
  const secret =
    process.env.SESSION_SECRET ||
    process.env.GATE_SESSION_SECRET ||
    process.env.TEACHER_TOKEN ||
    process.env.FIREBASE_PRIVATE_KEY;
  if (!secret) {
    throw new Error('Session secret is not configured');
  }
  return secret;
}

function signPayload(encodedPayload: string): string {
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');
}

export function createSessionToken(payload: Omit<SessionPayload, 'ver' | 'exp'>): string {
  const full: SessionPayload = {
    uid: payload.uid,
    accountId: payload.accountId,
    email: payload.email.trim().toLowerCase(),
    provider: payload.provider,
    ver: 1,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(full), 'utf8').toString('base64url');
  const sig = signPayload(encoded);
  return `${encoded}.${sig}`;
}

export function verifySessionToken(
  token: string
): { ok: true; payload: SessionPayload } | { ok: false } {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return { ok: false };
    const [encoded, sig] = parts;
    if (!encoded || !sig) return { ok: false };

    const expectedSig = signPayload(encoded);
    const sigBuf = Buffer.from(sig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return { ok: false };
    }

    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Partial<SessionPayload>;
    if (
      parsed.ver !== 1 ||
      typeof parsed.uid !== 'string' ||
      !parsed.uid ||
      typeof parsed.accountId !== 'string' ||
      !parsed.accountId ||
      typeof parsed.email !== 'string' ||
      typeof parsed.provider !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return { ok: false };
    }
    if (Date.now() > parsed.exp) {
      return { ok: false };
    }

    return {
      ok: true,
      payload: {
        uid: parsed.uid,
        accountId: parsed.accountId,
        email: parsed.email.trim().toLowerCase(),
        provider: parsed.provider,
        ver: 1,
        exp: parsed.exp,
      },
    };
  } catch {
    return { ok: false };
  }
}

function parseCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return null;
}

export function readSessionFromRequest(request: Request): SessionPayload | null {
  const cookieVal = parseCookieValue(request.headers.get('cookie'), SESSION_COOKIE_NAME);
  if (!cookieVal) return null;
  const verified = verifySessionToken(cookieVal);
  return verified.ok ? verified.payload : null;
}

export function buildSessionCookie(token: string): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SEC}${secure}`;
}

export function buildClearSessionCookie(): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

export function buildClearLegacyGateCookie(): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${LEGACY_GATE_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

type AccountsVaultPayload = {
  ver: 1;
  accounts: SessionPayload[];
};

function sanitizeVaultEntries(raw: unknown): SessionPayload[] {
  if (!Array.isArray(raw)) return [];
  const now = Date.now();
  const seen = new Set<string>();
  const out: SessionPayload[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Partial<SessionPayload>;
    if (
      p.ver !== 1 ||
      typeof p.uid !== 'string' ||
      !p.uid ||
      typeof p.accountId !== 'string' ||
      !p.accountId ||
      typeof p.email !== 'string' ||
      typeof p.provider !== 'string' ||
      typeof p.exp !== 'number'
    ) {
      continue;
    }
    if (now > p.exp) continue;
    if (seen.has(p.accountId)) continue;
    seen.add(p.accountId);
    out.push({
      uid: p.uid,
      accountId: p.accountId,
      email: p.email.trim().toLowerCase(),
      provider: p.provider,
      ver: 1,
      exp: p.exp,
    });
    if (out.length >= MAX_SAVED_ACCOUNTS) break;
  }
  return out;
}

export function createAccountsVaultToken(entries: SessionPayload[]): string {
  const clean = sanitizeVaultEntries(entries);
  const full: AccountsVaultPayload = {
    ver: 1,
    accounts: clean,
  };
  const encoded = Buffer.from(JSON.stringify(full), 'utf8').toString('base64url');
  const sig = signPayload(encoded);
  return `${encoded}.${sig}`;
}

export function verifyAccountsVaultToken(token: string): SessionPayload[] {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return [];
    const [encoded, sig] = parts;
    if (!encoded || !sig) return [];

    const expectedSig = signPayload(encoded);
    const sigBuf = Buffer.from(sig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return [];
    }

    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as Partial<AccountsVaultPayload>;
    if (parsed.ver !== 1) return [];
    return sanitizeVaultEntries(parsed.accounts);
  } catch {
    return [];
  }
}

export function readSavedAccountsFromRequest(request: Request): SessionPayload[] {
  const vaultVal = parseCookieValue(request.headers.get('cookie'), ACCOUNTS_COOKIE_NAME);
  const existing = vaultVal ? verifyAccountsVaultToken(vaultVal) : [];
  const active = readSessionFromRequest(request);
  if (!active) return existing;
  if (existing.some((e) => e.accountId === active.accountId)) {
    return existing;
  }
  return sanitizeVaultEntries([active, ...existing]);
}

export function upsertSavedAccount(
  existing: SessionPayload[],
  next: Omit<SessionPayload, 'ver' | 'exp'>
): SessionPayload[] {
  const fresh: SessionPayload = {
    uid: next.uid,
    accountId: next.accountId,
    email: next.email.trim().toLowerCase(),
    provider: next.provider,
    ver: 1,
    exp: Date.now() + SESSION_TTL_MS,
  };
  return sanitizeVaultEntries([
    fresh,
    ...existing.filter((e) => e.accountId !== fresh.accountId),
  ]);
}

export function removeSavedAccount(
  existing: SessionPayload[],
  accountId: string
): SessionPayload[] {
  return sanitizeVaultEntries(existing.filter((e) => e.accountId !== accountId));
}

export function buildAccountsVaultCookie(entries: SessionPayload[]): string {
  const clean = sanitizeVaultEntries(entries);
  if (clean.length === 0) {
    return buildClearAccountsVaultCookie();
  }
  const token = createAccountsVaultToken(clean);
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${ACCOUNTS_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SEC}${secure}`;
}

export function buildClearAccountsVaultCookie(): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${ACCOUNTS_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

/**
 * Verify a Firebase ID token via the Identity Toolkit REST API.
 * Avoids bundling firebase-admin/auth and eliminates any circular import with homework-server.ts.
 */
export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser> {
  const trimmed = idToken.trim();
  if (!trimmed || trimmed.length < 40) {
    throw new Error('INVALID_ID_TOKEN');
  }

  const apiKey =
    process.env.FIREBASE_WEB_API_KEY || process.env.NEXT_PUBLIC_FIREBASE_API_KEY || '';
  if (!apiKey) {
    throw new Error('FIREBASE_API_KEY_NOT_CONFIGURED');
  }

  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: trimmed }),
      cache: 'no-store',
    }
  );

  if (!res.ok) {
    throw new Error(`IDENTITY_TOOLKIT_ERROR_${res.status}`);
  }

  const data = (await res.json()) as {
    users?: Array<{
      localId?: string;
      email?: string;
      emailVerified?: boolean;
      displayName?: string;
      photoUrl?: string;
      disabled?: boolean;
      providerUserInfo?: Array<{ providerId?: string }>;
    }>;
  };

  const user = data.users?.[0];
  if (!user || !user.localId) {
    throw new Error('USER_NOT_FOUND');
  }
  if (user.disabled) {
    throw new Error('USER_DISABLED');
  }

  const providers = (user.providerUserInfo || [])
    .map((p) => p.providerId || '')
    .filter(Boolean);
  const provider = providers.includes('google.com')
    ? 'google.com'
    : providers.includes('password')
      ? 'password'
      : providers[0] || 'unknown';

  const email = (user.email || '').trim().toLowerCase();
  const emailVerified = provider === 'google.com' ? true : Boolean(user.emailVerified);
  const displayName = typeof user.displayName === 'string' ? user.displayName.trim() : '';
  const photoURL = typeof user.photoUrl === 'string' ? user.photoUrl.trim() : '';

  return {
    uid: user.localId,
    email,
    emailVerified,
    provider,
    displayName,
    photoURL,
  };
}
