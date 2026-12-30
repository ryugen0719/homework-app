import crypto from 'node:crypto';

export const SESSION_COOKIE_NAME = 'hw_session';
export const ACCOUNTS_COOKIE_NAME = 'hw_accounts';
export const LEGACY_GATE_COOKIE_NAME = 'hw_gate';
export const MAX_SAVED_ACCOUNTS = 5;
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const VAULT_MAX_LIFETIME_MS = 90 * 24 * 60 * 60 * 1000; // 90 days absolute cap
const SESSION_TTL_SEC = Math.floor(SESSION_TTL_MS / 1000);

export type SessionPayload = {
  uid: string;
  accountId: string;
  email: string;
  provider: string;
  ver: 1;
  exp: number;
  sv?: number;
  maxExp?: number;
};

export type SessionInput = Omit<SessionPayload, 'ver' | 'exp'>;

export type VerifiedFirebaseUser = {
  uid: string;
  email: string;
  emailVerified: boolean;
  provider: string;
  displayName: string;
  photoURL: string;
};

let warnedFallbackSessionSecret = false;

function getSessionSecret(): string {
  const dedicated = process.env.SESSION_SECRET || process.env.GATE_SESSION_SECRET;
  if (dedicated) {
    return dedicated;
  }
  const fallbackSource = process.env.TEACHER_TOKEN || process.env.FIREBASE_PRIVATE_KEY;
  if (!fallbackSource) {
    throw new Error('Session secret is not configured');
  }
  if (!warnedFallbackSessionSecret) {
    warnedFallbackSessionSecret = true;
    console.warn(
      '[auth-session] SESSION_SECRET is not set; using HMAC domain-separated fallback secret. Set SESSION_SECRET in environment variables.'
    );
  }
  return crypto
    .createHmac('sha256', fallbackSource)
    .update('studynote-session-v1')
    .digest('hex');
}

export function getStudentSessionVersion(
  studentData: Record<string, unknown> | undefined | null
): number {
  const raw = studentData?.sessionVersion;
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 ? raw : 0;
}

export function isSessionVersionValid(
  session: Pick<SessionPayload, 'sv'>,
  studentData: Record<string, unknown> | undefined | null
): boolean {
  const expected = getStudentSessionVersion(studentData);
  const actual =
    typeof session.sv === 'number' && Number.isInteger(session.sv) && session.sv >= 0
      ? session.sv
      : 0;
  return actual === expected;
}

export function verifySameOrigin(request: Request): boolean {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }

  const expectedOrigins = new Set<string>();
  try {
    expectedOrigins.add(new URL(request.url).origin);
  } catch {
    // ignore malformed request URL
  }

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
        expectedOrigins.add(new URL(`${proto}://${cleanHost}`).origin);
      } catch {
        // ignore invalid host/proto
      }
    }
  }

  const secFetchSite = request.headers.get('sec-fetch-site')?.trim().toLowerCase();
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return false;
  }

  const origin = request.headers.get('origin')?.trim();
  if (origin) {
    if (origin === 'null') return false;
    try {
      const parsedOrigin = new URL(origin).origin;
      return expectedOrigins.has(parsedOrigin);
    } catch {
      return false;
    }
  }

  const referer = request.headers.get('referer')?.trim();
  if (referer) {
    try {
      const parsedReferer = new URL(referer).origin;
      return expectedOrigins.has(parsedReferer);
    } catch {
      return false;
    }
  }

  return true;
}

function signPayload(encodedPayload: string): string {
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');
}

export function createSessionToken(payload: SessionInput): string {
  const now = Date.now();
  const maxExp =
    typeof payload.maxExp === 'number' && Number.isFinite(payload.maxExp)
      ? Math.min(payload.maxExp, now + VAULT_MAX_LIFETIME_MS)
      : now + VAULT_MAX_LIFETIME_MS;
  const exp = Math.min(now + SESSION_TTL_MS, maxExp);
  const sv =
    typeof payload.sv === 'number' && Number.isInteger(payload.sv) && payload.sv >= 0
      ? payload.sv
      : 0;

  const full: SessionPayload = {
    uid: payload.uid,
    accountId: payload.accountId,
    email: payload.email.trim().toLowerCase(),
    provider: payload.provider,
    ver: 1,
    exp,
    sv,
    maxExp,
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
    const now = Date.now();
    if (now > parsed.exp) {
      return { ok: false };
    }
    if (parsed.maxExp !== undefined) {
      if (typeof parsed.maxExp !== 'number' || !Number.isFinite(parsed.maxExp) || now > parsed.maxExp) {
        return { ok: false };
      }
    }
    if (
      parsed.sv !== undefined &&
      (typeof parsed.sv !== 'number' || !Number.isInteger(parsed.sv) || parsed.sv < 0)
    ) {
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
        ...(typeof parsed.sv === 'number' ? { sv: parsed.sv } : { sv: 0 }),
        ...(typeof parsed.maxExp === 'number' ? { maxExp: parsed.maxExp } : {}),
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
    if (p.maxExp !== undefined) {
      if (typeof p.maxExp !== 'number' || !Number.isFinite(p.maxExp) || now > p.maxExp) {
        continue;
      }
    }
    if (p.sv !== undefined && (typeof p.sv !== 'number' || !Number.isInteger(p.sv) || p.sv < 0)) {
      continue;
    }
    if (seen.has(p.accountId)) continue;
    seen.add(p.accountId);
    const effectiveMaxExp =
      typeof p.maxExp === 'number'
        ? Math.min(p.maxExp, now + VAULT_MAX_LIFETIME_MS)
        : undefined;
    out.push({
      uid: p.uid,
      accountId: p.accountId,
      email: p.email.trim().toLowerCase(),
      provider: p.provider,
      ver: 1,
      exp: effectiveMaxExp !== undefined ? Math.min(p.exp, effectiveMaxExp) : p.exp,
      sv: typeof p.sv === 'number' ? p.sv : 0,
      ...(effectiveMaxExp !== undefined ? { maxExp: effectiveMaxExp } : {}),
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
  next: SessionInput
): SessionPayload[] {
  const now = Date.now();
  const maxExp =
    typeof next.maxExp === 'number' && Number.isFinite(next.maxExp)
      ? Math.min(next.maxExp, now + VAULT_MAX_LIFETIME_MS)
      : now + VAULT_MAX_LIFETIME_MS;
  const exp = Math.min(now + SESSION_TTL_MS, maxExp);
  const sv =
    typeof next.sv === 'number' && Number.isInteger(next.sv) && next.sv >= 0
      ? next.sv
      : 0;

  const fresh: SessionPayload = {
    uid: next.uid,
    accountId: next.accountId,
    email: next.email.trim().toLowerCase(),
    provider: next.provider,
    ver: 1,
    exp,
    sv,
    maxExp,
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
