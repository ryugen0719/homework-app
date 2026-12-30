/**
 * Security helpers for cross-device login (ID + strong password, one-time device code).
 */

type RateBucket = {
  hits: number[];
};

const globalRateStore = globalThis as typeof globalThis & {
  __hwLoginRateLimits?: Map<string, RateBucket>;
};

function getRateMap(): Map<string, RateBucket> {
  if (!globalRateStore.__hwLoginRateLimits) {
    globalRateStore.__hwLoginRateLimits = new Map();
  }
  return globalRateStore.__hwLoginRateLimits;
}

function sanitizeIpCandidate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let candidate = raw.trim();
  if (!candidate) return null;
  if (candidate.startsWith('[')) {
    const end = candidate.indexOf(']');
    if (end > 1) candidate = candidate.slice(1, end);
  } else if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(candidate)) {
    candidate = candidate.slice(0, candidate.lastIndexOf(':'));
  }
  if (!/^[0-9a-fA-F:.]{2,64}$/.test(candidate)) return null;
  return candidate.slice(0, 64);
}

export function getClientIp(request: Request): string {
  const vercelFwd = request.headers.get('x-vercel-forwarded-for');
  if (vercelFwd) {
    const first = sanitizeIpCandidate(vercelFwd.split(',')[0]);
    if (first) return first;
  }

  const realIp = sanitizeIpCandidate(request.headers.get('x-real-ip'));
  if (realIp) return realIp;

  const fwd = request.headers.get('x-forwarded-for');
  if (fwd) {
    const parts = fwd.split(',');
    for (let i = parts.length - 1; i >= 0; i -= 1) {
      const candidate = sanitizeIpCandidate(parts[i]);
      if (candidate) return candidate;
    }
  }

  return 'unknown';
}

export function checkRateLimit(
  request: Request,
  bucket: string,
  limit: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const map = getRateMap();
  const key = `${bucket}:${getClientIp(request)}`;
  const now = Date.now();
  const cutoff = now - windowMs;

  if (map.size > 2000) {
    for (const [k, v] of map.entries()) {
      const fresh = v.hits.filter((t) => t > cutoff);
      if (fresh.length === 0) map.delete(k);
      else v.hits = fresh;
    }
  }

  const entry = map.get(key) || { hits: [] };
  const recent = entry.hits.filter((t) => t > cutoff);

  if (recent.length >= limit) {
    const oldest = recent[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    map.set(key, { hits: recent });
    return { allowed: false, retryAfterSec };
  }

  recent.push(now);
  map.set(key, { hits: recent });
  return { allowed: true, retryAfterSec: 0 };
}

export function normalizeLoginId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function isValidLoginId(id: string): boolean {
  return /^[a-z0-9][a-z0-9_]{2,19}$/.test(id);
}

export function validateStrongPassword(
  password: string
): { ok: true } | { ok: false; error: string } {
  if (password.length < 8) {
    return { ok: false, error: 'パスワードは8文字以上で入力してください。' };
  }
  if (password.length > 64) {
    return { ok: false, error: 'パスワードは64文字以内で入力してください。' };
  }
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    return { ok: false, error: 'パスワードには英字と数字の両方を含めてください。' };
  }
  return { ok: true };
}

export function describeDeviceFromUserAgent(ua: string | null): string {
  if (!ua) return 'Web ブラウザ';
  const s = ua.toLowerCase();

  let os = 'デバイス';
  if (s.includes('ipad')) os = 'iPad';
  else if (s.includes('iphone')) os = 'iPhone';
  else if (s.includes('android')) os = 'Android';
  else if (s.includes('mac os') || s.includes('macintosh')) os = 'Mac';
  else if (s.includes('windows')) os = 'Windows';
  else if (s.includes('cros')) os = 'Chromebook';
  else if (s.includes('linux')) os = 'Linux';

  let browser = 'ブラウザ';
  if (s.includes('edg/')) browser = 'Edge';
  else if (s.includes('chrome/') && !s.includes('edg/')) browser = 'Chrome';
  else if (s.includes('firefox/')) browser = 'Firefox';
  else if (s.includes('safari/') && !s.includes('chrome/')) browser = 'Safari';

  return `${os} · ${browser}`;
}
