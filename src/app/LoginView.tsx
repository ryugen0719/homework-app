'use client';
/* eslint-disable @next/next/no-img-element */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  AtSign,
  CheckCircle2,
  Compass,
  Eye,
  EyeOff,
  Layers,
  Link2,
  LoaderCircle,
  Mail,
  Moon,
  Play,
  QrCode,
  RefreshCw,
  Sparkles,
  Sun,
  Users,
  X,
} from 'lucide-react';
import StudentAvatar from '../components/StudentAvatar';
import {
  checkEmailVerifiedAndGetToken,
  consumeGoogleRedirectIdToken,
  isFirebaseClientConfigured,
  mapFirebaseAuthError,
  resendVerificationEmail,
  sendPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from '../lib/firebase-client';
import { APP_VERSION } from '../lib/release-notes';
import { DESK_ITEMS } from '../lib/study-desk';
import QrCodeSvg from '../components/QrCodeSvg';
import AmbientParticles from '../components/AmbientParticles';

const APP_FEATURES = [
  {
    icon: Layers,
    title: '2階建て3D自習室と場所連動タイマー',
    body: '1F大机・2F個室で自動計測、ラウンジ・中庭で自動休憩。',
  },
  {
    icon: Sparkles,
    title: `教科ごとに集まる全${DESK_ITEMS.length}種のボクセル小物`,
    body: '勉強した教科の宝箱を開封して、2Fの自分の部屋を模様替えできます。',
  },
  {
    icon: Users,
    title: '友達招待・非公開ログ・マルチ端末対応',
    body: '最大4人の招待制グループ。QRコードやIDログインにも対応しています。',
  },
] as const;

export interface InvitePreview {
  valid: boolean;
  groupId?: string;
  groupName?: string;
  ownerName?: string;
  memberCount?: number;
  maxMembers?: number;
  isFull?: boolean;
  expired?: boolean;
}

export interface SavedAccountSummary {
  accountId: string;
  displayName: string;
  email: string;
  loginId: string | null;
  provider: string;
  color: string;
  icon: string;
  avatarUrl: string;
  isActive: boolean;
}

export interface SessionPayloadResponse {
  authenticated: boolean;
  joinResult?: 'joined' | 'needs_confirm' | 'skipped';
  user?: {
    uid: string;
    accountId: string;
    email: string;
    provider: string;
    loginId?: string | null;
    hasLoginPassword?: boolean;
    displayName: string;
    color: string;
    icon: string;
    avatarUrl: string;
    schoolLevel: string;
    onboardingCompleted: boolean;
    linkedLegacy: boolean;
    rankingOptOut: boolean;
  };
  group?: {
    id: string;
    name: string;
    ownerId: string;
    isOwner: boolean;
    inviteCode: string;
    inviteExpiresAt: string | null;
    memberCount: number;
    maxMembers: number;
  };
  accounts?: SavedAccountSummary[];
}

interface LoginViewProps {
  inviteCode?: string;
  invitePreview?: InvitePreview | null;
  addAccountMode?: boolean;
  nextPath?: string;
  savedAccounts?: SavedAccountSummary[];
  onAuthenticated: (data: SessionPayloadResponse) => void;
}

interface DeviceChallenge {
  requestId: string;
  code: string;
  secret: string;
  expiresAt: string;
  deviceLabel: string;
}

type AuthScreen = 'main' | 'signup' | 'id' | 'device' | 'verify' | 'reset';

const INVITE_SESSION_KEY = 'homework_pending_invite_code';

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

function formatCountdown(expiresAt: string, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((Date.parse(expiresAt) - nowMs) / 1000));
  const m = Math.floor(diffSec / 60);
  const s = diffSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function LoginView({
  inviteCode,
  invitePreview,
  addAccountMode = false,
  nextPath,
  savedAccounts: initialSavedAccounts,
  onAuthenticated,
}: LoginViewProps) {
  const [savedAccounts, setSavedAccounts] = useState<SavedAccountSummary[]>(
    initialSavedAccounts ?? []
  );
  const [switchingAccountId, setSwitchingAccountId] = useState<string | null>(null);
  const [screen, setScreen] = useState<AuthScreen>('main');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginId, setLoginId] = useState('');
  const [idPassword, setIdPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [verifyTargetEmail, setVerifyTargetEmail] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [showLegacyHint, setShowLegacyHint] = useState(false);

  const [deviceChallenge, setDeviceChallenge] = useState<DeviceChallenge | null>(null);
  const [deviceLoading, setDeviceLoading] = useState(false);
  const [deviceExpired, setDeviceExpired] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [sqLoading, setSqLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [isDark, setIsDark] = useState(false);

  const firebaseReady = isFirebaseClientConfigured();

  useEffect(() => {
    const syncTheme = () => {
      setIsDark(document.documentElement.getAttribute('data-theme') === 'dark');
    };
    syncTheme();
    const obs = new MutationObserver(syncTheme);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, []);

  function toggleTheme() {
    const next = isDark ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem('theme', next);
    } catch {
      // ignore
    }
    setIsDark(next === 'dark');
  }

  function goTo(next: AuthScreen) {
    setScreen(next);
    setError('');
    setNotice('');
    if (next !== 'reset') setResetSent(false);
  }

  const exchangeTokenForSession = useCallback(
    async (idToken: string, pendingInvite?: string) => {
      const code = pendingInvite || inviteCode || '';
      const res = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken, ...(code ? { inviteCode: code } : {}) }),
      });
      const data = (await res.json().catch(() => ({}))) as SessionPayloadResponse & {
        error?: string;
        code?: string;
      };
      if (!res.ok) {
        if (data.code === 'EMAIL_NOT_VERIFIED') {
          setVerifyTargetEmail(email.trim());
          setScreen('verify');
          return;
        }
        throw new Error(data.error || 'ログイン処理に失敗しました。');
      }
      try {
        sessionStorage.removeItem(INVITE_SESSION_KEY);
      } catch {
        // ignore
      }
      onAuthenticated(data);
    },
    [email, inviteCode, onAuthenticated]
  );

  useEffect(() => {
    let active = true;
    consumeGoogleRedirectIdToken()
      .then(async (res) => {
        if (!res || !active) return;
        setGoogleLoading(true);
        let storedInvite = '';
        try {
          storedInvite = sessionStorage.getItem(INVITE_SESSION_KEY) || '';
        } catch {
          // ignore
        }
        try {
          await exchangeTokenForSession(res.idToken, storedInvite);
        } catch (err) {
          if (active) setError(mapFirebaseAuthError(err));
        } finally {
          if (active) setGoogleLoading(false);
        }
      })
      .catch(() => {
        // ignore
      });
    return () => {
      active = false;
    };
  }, [exchangeTokenForSession]);

  const createDeviceChallenge = useCallback(async () => {
    setDeviceLoading(true);
    setDeviceExpired(false);
    setError('');
    try {
      const res = await fetch('/api/auth/device-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create' }),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<DeviceChallenge> & { error?: string };
      if (!res.ok || !data.requestId || !data.code || !data.secret || !data.expiresAt) {
        setError(data.error || 'コードを発行できませんでした。');
        return;
      }
      setDeviceChallenge({
        requestId: data.requestId,
        code: data.code,
        secret: data.secret,
        expiresAt: data.expiresAt,
        deviceLabel: data.deviceLabel || 'Web ブラウザ',
      });
    } catch {
      setError('通信エラーが発生しました。');
    } finally {
      setDeviceLoading(false);
    }
  }, []);

  useEffect(() => {
    if (screen === 'device' && !deviceChallenge && !deviceLoading && !deviceExpired) {
      const t = window.setTimeout(() => void createDeviceChallenge(), 0);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [screen, deviceChallenge, deviceLoading, deviceExpired, createDeviceChallenge]);

  useEffect(() => {
    if (screen !== 'device' || !deviceChallenge) return;
    let active = true;

    const tickId = window.setInterval(() => setNowMs(Date.now()), 1000);
    const pollId = window.setInterval(() => {
      fetch('/api/auth/device-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'poll',
          requestId: deviceChallenge.requestId,
          secret: deviceChallenge.secret,
        }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { status?: string; session?: SessionPayloadResponse } | null) => {
          if (!active || !data) return;
          if (data.status === 'approved' && data.session?.authenticated) {
            onAuthenticated(data.session);
          } else if (data.status === 'expired') {
            setDeviceChallenge(null);
            setDeviceExpired(true);
          }
        })
        .catch(() => undefined);
    }, 2500);

    return () => {
      active = false;
      window.clearInterval(tickId);
      window.clearInterval(pollId);
    };
  }, [screen, deviceChallenge, onAuthenticated]);

  async function handleStudyQuestLogin() {
    setError('');
    setNotice('');
    setSqLoading(true);
    try {
      const res = await fetch('/api/auth/studyquest/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(inviteCode ? { inviteCode } : {}),
          addAccountMode,
          ...(nextPath ? { next: nextPath } : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        authorizeUrl?: string;
        error?: string;
      };
      if (!res.ok || !data.authorizeUrl) {
        setError(data.error || 'Study Quest ログインを開始できませんでした。');
        setSqLoading(false);
        return;
      }
      window.location.href = data.authorizeUrl;
    } catch {
      setError('通信エラーが発生しました。');
      setSqLoading(false);
    }
  }

  async function handleGoogleLogin() {
    setError('');
    setNotice('');
    setGoogleLoading(true);
    try {
      if (inviteCode) {
        try {
          sessionStorage.setItem(INVITE_SESSION_KEY, inviteCode);
        } catch {
          // ignore
        }
      }
      const result = await signInWithGoogle();
      if (!result) return;
      await exchangeTokenForSession(result.idToken);
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  }

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('メールアドレスとパスワードを入力してください。');
      return;
    }
    if (screen === 'signup' && password.length < 6) {
      setError('パスワードは6文字以上で入力してください。');
      return;
    }
    setLoading(true);
    try {
      if (screen === 'signup') {
        const created = await signUpWithEmail(trimmedEmail, password);
        setVerifyTargetEmail(created.email);
        setScreen('verify');
      } else {
        const signed = await signInWithEmail(trimmedEmail, password);
        if (signed.needsEmailVerification) {
          setVerifyTargetEmail(signed.email);
          setScreen('verify');
          return;
        }
        await exchangeTokenForSession(signed.idToken);
      }
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleIdLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!loginId.trim() || !idPassword) {
      setError('ユーザーIDとパスワードを入力してください。');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login-id', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginId: loginId.trim(), password: idPassword }),
      });
      const data = (await res.json().catch(() => ({}))) as SessionPayloadResponse & { error?: string };
      if (!res.ok) {
        setError(data.error || 'IDまたはパスワードが正しくありません。');
        return;
      }
      onAuthenticated(data);
    } catch {
      setError('通信エラーが発生しました。');
    } finally {
      setLoading(false);
    }
  }

  async function handleCheckVerified() {
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const token = await checkEmailVerifiedAndGetToken();
      if (!token) {
        setError('まだ認証が完了していません。メール内のリンクをクリックしてから再度お試しください。');
        return;
      }
      await exchangeTokenForSession(token);
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleResendEmail() {
    setError('');
    setNotice('');
    setLoading(true);
    try {
      await resendVerificationEmail();
      setNotice('確認メールを再送しました。');
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleResetSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!email.trim()) {
      setError('登録済みのメールアドレスを入力してください。');
      return;
    }
    setLoading(true);
    try {
      await sendPasswordReset(email.trim());
      setResetSent(true);
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  }

  const deviceApproveUrl =
    typeof window !== 'undefined' && deviceChallenge
      ? `${window.location.origin}/device-login?code=${deviceChallenge.code}`
      : '';

  const formattedCode = deviceChallenge
    ? `${deviceChallenge.code.slice(0, 3)} ${deviceChallenge.code.slice(3)}`
    : '';

  return (
    <div className="relative flex min-h-screen flex-col bg-canvas text-ink">
      <AmbientParticles theme={isDark ? 'dark' : 'light'} />

      {/* Sticky Liquid Glass top bar */}
      <header className="glass-bar sticky top-0 z-30 w-full !border-b-0">
        <div className="mx-auto flex h-14 w-full max-w-[1080px] items-center justify-between gap-2 px-4 sm:px-6">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2.5 select-none transition hover:opacity-85"
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-white shadow-xs">
              <img src="/logo.png" alt="" width={20} height={20} className="object-contain" />
            </span>
            <span className="text-[16px] font-extrabold tracking-[-0.03em] text-ink">
              studynote
            </span>
          </Link>

          <nav className="flex items-center gap-1 sm:gap-2">
            <Link
              href="/"
              className="inline-flex h-9 items-center justify-center rounded-xl px-2.5 sm:px-3 text-xs font-semibold text-muted transition hover:bg-card-subtle hover:text-ink"
            >
              <span className="sm:hidden">紹介</span>
              <span className="hidden sm:inline">アプリ紹介</span>
            </Link>
            <Link
              href="/demo"
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-primary-soft px-3 text-xs font-semibold text-primary-ink transition hover:opacity-90"
            >
              <Play size={12} aria-hidden="true" />
              <span className="sm:hidden">デモ</span>
              <span className="hidden sm:inline">3Dデモを試す</span>
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'ライトモードに切り替え' : 'ダークモードに切り替え'}
              className="grid size-10 shrink-0 place-items-center rounded-xl text-muted transition hover:bg-card-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
            >
              {isDark ? <Sun size={18} strokeWidth={1.9} /> : <Moon size={18} strokeWidth={1.9} />}
            </button>
          </nav>
        </div>
      </header>

      {/* Split layout on desktop, prominent explanation + mobile-first card on phones */}
      <main className="relative z-10 mx-auto flex w-full max-w-[1080px] flex-1 flex-col justify-center px-4 pb-12 pt-6 sm:px-6 md:pb-6 md:pt-6">
        <div className="lg:grid lg:grid-cols-12 lg:items-center lg:gap-12">
          {/* Desktop prominent app explanation */}
          <section className="hidden lg:col-span-6 lg:block">
            <Link
              href="/changelog"
              className="inline-flex items-center gap-2 rounded-full bg-card px-3.5 py-1.5 text-xs font-semibold text-muted shadow-xs transition hover:text-ink"
            >
              <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
              <span>v{APP_VERSION} 正式リリース · 登録無料</span>
            </Link>

            <h1 className="m-0 mt-5 text-4xl font-extrabold leading-[1.18] tracking-[-0.03em] text-ink [text-wrap:balance]">
              友達と集まる、3D自習室と学習ノート
            </h1>
            <p className="m-0 mt-4 text-[15px] leading-relaxed text-muted">
              毎日の勉強記録が、そのまま2階建ての3D自習室に反映されます。最大4人の招待制グループで、ほどよい距離感のまま学習を続けられます。
            </p>

            <div className="mt-7 space-y-4">
              {APP_FEATURES.map((feat) => {
                const Icon = feat.icon;
                return (
                  <div key={feat.title} className="flex items-start gap-3.5">
                    <Icon size={20} strokeWidth={1.9} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="m-0 text-sm font-bold text-ink">{feat.title}</p>
                      <p className="m-0 mt-0.5 text-[13px] leading-relaxed text-muted">
                        {feat.body}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/demo"
                className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-primary-soft px-5 text-sm font-semibold text-primary-ink transition hover:opacity-90"
              >
                <Play size={14} aria-hidden="true" />
                登録なしで3Dデモを体験
              </Link>
              <Link
                href="/"
                className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-card px-5 text-sm font-semibold text-ink shadow-xs transition hover:bg-card-subtle"
              >
                アプリの詳しい紹介を見る
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </section>

          {/* Right column: Sign-in Card (+ Mobile Quick Intro & Overview) */}
          <div className="mx-auto w-full max-w-[420px] lg:col-span-6 lg:ml-auto lg:mr-0">
            {/* Brand icon & clear title */}
            <div className="mb-5 flex flex-col items-center text-center sm:mb-6">
              <span className="mb-3 grid size-12 place-items-center rounded-[14px] bg-white shadow-[0_6px_20px_rgba(15,23,42,0.08)] sm:mb-4 sm:size-14 sm:rounded-[16px]">
                <img src="/logo.png" alt="studynote" width={34} height={34} className="object-contain" />
              </span>
              <h2 className="m-0 text-[22px] font-extrabold tracking-[-0.025em] text-ink sm:text-[24px]">
                {screen === 'signup'
                  ? 'アカウントを作成'
                  : screen === 'id'
                    ? 'ユーザーIDでログイン'
                    : screen === 'device'
                      ? '別の端末からログイン'
                      : screen === 'verify'
                        ? 'メールを確認してください'
                        : screen === 'reset'
                          ? 'パスワードを再設定'
                          : addAccountMode
                            ? '別のアカウントを追加'
                            : 'studynoteにログイン'}
              </h2>
              {screen === 'main' && (
                <p className="m-0 mt-1 text-sm text-muted">
                  {addAccountMode
                    ? '現在のアカウントを保ったまま、切り替え用のアカウントを追加できます。'
                    : '毎日の学習記録と、友達と集まる3D自習室'}
                </p>
              )}
              {addAccountMode && screen === 'main' && (
                <Link
                  href="/"
                  className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-card px-3.5 py-1.5 text-xs font-semibold text-muted shadow-xs transition hover:bg-card-subtle hover:text-ink"
                >
                  <ArrowLeft size={13} aria-hidden="true" />
                  <span>元の画面に戻る</span>
                </Link>
              )}
            </div>

            {/* Mobile-only quick intro strip */}
            {screen === 'main' && (
              <div className="mb-4 grid grid-cols-2 gap-2.5 lg:hidden">
                <Link
                  href="/"
                  className="flex min-h-[56px] items-center gap-2.5 rounded-2xl bg-card px-3.5 py-2.5 shadow-xs transition active:scale-[0.99] hover:bg-card-subtle"
                >
                  <Compass size={18} strokeWidth={1.9} className="shrink-0 text-ink" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="m-0 truncate text-xs font-bold text-ink">アプリ紹介</p>
                    <p className="m-0 truncate text-[11px] text-muted">機能を見る</p>
                  </div>
                </Link>
                <Link
                  href="/demo"
                  className="flex min-h-[56px] items-center gap-2.5 rounded-2xl bg-primary-soft px-3.5 py-2.5 transition active:scale-[0.99] hover:opacity-90"
                >
                  <Play size={16} strokeWidth={2} className="shrink-0 text-primary" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="m-0 truncate text-xs font-bold text-ink">3Dデモを体験</p>
                    <p className="m-0 truncate text-[11px] text-primary-ink">登録なしで試す</p>
                  </div>
                </Link>
              </div>
            )}

            {invitePreview?.valid && (
              <div className="mb-4 flex items-center gap-3 rounded-2xl bg-primary-soft px-4 py-3">
                <Users size={16} className="shrink-0 text-primary" />
                <div className="min-w-0 text-xs">
                  <p className="m-0 truncate font-bold text-ink">
                    「{invitePreview.groupName}」に招待されています
                  </p>
                  <p className="m-0 text-muted">
                    現在 {invitePreview.memberCount} / {invitePreview.maxMembers} 人
                  </p>
                </div>
              </div>
            )}

            {/* Saved accounts quick-switch (borderless tonal list) */}
            {!addAccountMode && screen === 'main' && savedAccounts.length > 0 && (
              <div className="mb-4 rounded-[24px] bg-card-elevated p-4 shadow-[0_12px_36px_-22px_rgba(15,23,42,0.16)] sm:p-5">
                <p className="m-0 mb-2.5 px-1 text-[11px] font-bold text-muted">
                  この端末のアカウント
                </p>
                <div className="space-y-1.5">
                  {savedAccounts.map((acc) => {
                    const isSwitching = switchingAccountId === acc.accountId;
                    return (
                      <div
                        key={acc.accountId}
                        className="group flex items-center gap-1 rounded-2xl bg-card-subtle/60 p-1.5 transition hover:bg-card-subtle"
                      >
                        <button
                          type="button"
                          disabled={Boolean(switchingAccountId)}
                          onClick={async () => {
                            setError('');
                            setSwitchingAccountId(acc.accountId);
                            try {
                              const res = await fetch('/api/auth/accounts', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ action: 'switch', accountId: acc.accountId }),
                              });
                              const data = (await res.json().catch(() => ({}))) as SessionPayloadResponse & { error?: string };
                              if (!res.ok || !data.authenticated) {
                                setError(data.error || '切り替えに失敗しました');
                                if (Array.isArray(data.accounts)) setSavedAccounts(data.accounts);
                                return;
                              }
                              onAuthenticated(data);
                            } catch {
                              setError('通信エラーが発生しました');
                            } finally {
                              setSwitchingAccountId(null);
                            }
                          }}
                          className="flex flex-1 min-w-0 items-center gap-2.5 rounded-xl px-1.5 py-1 text-left cursor-pointer disabled:opacity-60"
                        >
                          <StudentAvatar
                            avatarUrl={acc.avatarUrl}
                            icon={acc.icon}
                            color={acc.color}
                            name={acc.displayName}
                            size="sm"
                            shape="circle"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="m-0 truncate text-xs font-bold text-ink">
                              {acc.displayName}
                            </p>
                            <p className="m-0 truncate text-[11px] text-muted">
                              {acc.loginId ? `@${acc.loginId}` : acc.email || '登録アカウント'}
                            </p>
                          </div>
                          {isSwitching && (
                            <LoaderCircle size={15} className="shrink-0 animate-spin text-primary" />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(switchingAccountId)}
                          onClick={async () => {
                            try {
                              const res = await fetch('/api/auth/accounts', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ action: 'remove', accountId: acc.accountId }),
                              });
                              const data = (await res.json().catch(() => ({}))) as { accounts?: SavedAccountSummary[] };
                              if (res.ok && Array.isArray(data.accounts)) {
                                setSavedAccounts(data.accounts);
                              }
                            } catch {
                              // ignore
                            }
                          }}
                          aria-label={`${acc.displayName}をこの端末から削除`}
                          title="この端末から削除"
                          className="grid size-7 shrink-0 place-items-center rounded-xl text-muted transition hover:bg-rose-500/10 hover:text-rose-600 cursor-pointer"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Clean borderless card container */}
            <div className="rounded-[24px] bg-card-elevated p-5 shadow-[0_16px_48px_-24px_rgba(15,23,42,0.18)] sm:p-7">
            {!firebaseReady && (
              <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                Firebase の環境変数が未設定です。
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-error/30 bg-error-soft px-3.5 py-2.5 text-xs leading-relaxed text-error-ink"
              >
                {error}
              </div>
            )}

            {notice && (
              <div className="mb-4 rounded-xl border border-reward-line/60 bg-reward-soft px-3.5 py-2.5 text-xs leading-relaxed text-reward-ink">
                {notice}
              </div>
            )}

            {/* Main Sign-in & Sign-up */}
            {(screen === 'main' || screen === 'signup') && (
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => void handleGoogleLogin()}
                  disabled={googleLoading || sqLoading || loading || Boolean(switchingAccountId) || !firebaseReady}
                  className="flex h-12 w-full items-center justify-center gap-2.5 rounded-xl bg-white px-4 text-sm font-semibold text-slate-900 shadow-[0_2px_8px_rgba(15,23,42,0.08)] transition hover:bg-slate-50 active:scale-[0.99] disabled:opacity-60 sm:h-11 cursor-pointer"
                >
                  {googleLoading ? <LoaderCircle size={16} className="animate-spin" /> : <GoogleMark />}
                  Google で続ける
                </button>

                {screen === 'main' && (
                  <button
                    type="button"
                    onClick={() => void handleStudyQuestLogin()}
                    disabled={sqLoading || googleLoading || loading || Boolean(switchingAccountId)}
                    className="flex h-12 w-full items-center justify-center gap-2.5 rounded-xl border border-line bg-card px-4 text-sm font-semibold text-ink transition hover:bg-card-subtle active:scale-[0.99] disabled:opacity-60 sm:h-11 cursor-pointer"
                  >
                    {sqLoading ? (
                      <LoaderCircle size={16} className="animate-spin text-primary" />
                    ) : (
                      <Link2 size={16} className="text-primary" aria-hidden="true" />
                    )}
                    Study Quest でログイン
                  </button>
                )}

                <div className="flex items-center gap-3">
                  <div className="h-px flex-1 bg-line" />
                  <span className="text-[11px] font-medium text-muted">または</span>
                  <div className="h-px flex-1 bg-line" />
                </div>

                <form onSubmit={handleEmailSubmit} className="space-y-3">
                  <div>
                    <label htmlFor="auth-email" className="mb-1 block text-xs font-semibold text-ink">
                      メールアドレス
                    </label>
                    <input
                      id="auth-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="h-12 w-full rounded-xl bg-card-subtle/75 px-3.5 text-base text-ink outline-none transition focus:ring-2 focus:ring-primary sm:h-11 sm:text-sm"
                      required
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label htmlFor="auth-password" className="text-xs font-semibold text-ink">
                        パスワード
                      </label>
                      {screen === 'main' && (
                        <button
                          type="button"
                          onClick={() => goTo('reset')}
                          className="text-[11px] text-primary hover:underline cursor-pointer"
                        >
                          忘れた場合
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={screen === 'signup' ? 'new-password' : 'current-password'}
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={screen === 'signup' ? '6文字以上' : 'パスワード'}
                        className="h-12 w-full rounded-xl bg-card-subtle/75 px-3.5 pr-11 text-base text-ink outline-none transition focus:ring-2 focus:ring-primary sm:h-11 sm:text-sm"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'パスワードを隠す' : 'パスワードを表示'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted transition hover:text-ink cursor-pointer"
                      >
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading || googleLoading || sqLoading || !firebaseReady}
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary-fill px-4 text-sm font-semibold text-white transition hover:bg-primary-hover active:scale-[0.99] disabled:opacity-60 sm:h-11 cursor-pointer"
                  >
                    {loading && <LoaderCircle size={16} className="animate-spin" />}
                    {screen === 'signup' ? 'アカウントを作成' : 'ログイン'}
                  </button>
                </form>

                {/* Alternative methods (calm secondary links) */}
                {screen === 'main' && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => goTo('id')}
                      className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-card-subtle/75 text-xs font-medium text-muted transition hover:bg-card-subtle hover:text-ink sm:h-9 sm:rounded-lg cursor-pointer"
                    >
                      <AtSign size={13} />
                      IDでログイン
                    </button>
                    <button
                      type="button"
                      onClick={() => goTo('device')}
                      className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-card-subtle/75 text-xs font-medium text-muted transition hover:bg-card-subtle hover:text-ink sm:h-9 sm:rounded-lg cursor-pointer"
                    >
                      <QrCode size={13} />
                      別端末コード
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* User ID + Password */}
            {screen === 'id' && (
              <form onSubmit={handleIdLoginSubmit} className="space-y-3.5">
                <p className="m-0 text-xs leading-relaxed text-muted">
                  設定画面で登録したユーザーIDとパスワードでログインできます。
                </p>
                <div>
                  <label htmlFor="auth-login-id" className="mb-1 block text-xs font-semibold text-ink">
                    ユーザーID
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted">
                      @
                    </span>
                    <input
                      id="auth-login-id"
                      type="text"
                      autoCapitalize="none"
                      autoCorrect="off"
                      value={loginId}
                      onChange={(e) => setLoginId(e.target.value.replace(/^@+/, ''))}
                      placeholder="your_id"
                      className="h-12 w-full rounded-xl bg-card-subtle/75 pl-8 pr-3.5 text-base text-ink outline-none transition focus:ring-2 focus:ring-primary sm:h-11 sm:text-sm"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="auth-id-password" className="mb-1 block text-xs font-semibold text-ink">
                    パスワード
                  </label>
                  <div className="relative">
                    <input
                      id="auth-id-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={idPassword}
                      onChange={(e) => setIdPassword(e.target.value)}
                      placeholder="8文字以上・英数混在"
                      className="h-12 w-full rounded-xl bg-card-subtle/75 px-3.5 pr-11 text-base text-ink outline-none transition focus:ring-2 focus:ring-primary sm:h-11 sm:text-sm"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'パスワードを隠す' : 'パスワードを表示'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted transition hover:text-ink cursor-pointer"
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary-fill px-4 text-sm font-semibold text-white transition hover:bg-primary-hover disabled:opacity-60 sm:h-11 cursor-pointer"
                >
                  {loading && <LoaderCircle size={16} className="animate-spin" />}
                  ログイン
                </button>

                <button
                  type="button"
                  onClick={() => goTo('main')}
                  className="flex w-full items-center justify-center gap-1 pt-1 text-xs font-medium text-muted transition hover:text-ink cursor-pointer"
                >
                  <ArrowLeft size={13} />
                  戻る
                </button>
              </form>
            )}

            {/* One-Time Device QR / 6-digit Code */}
            {screen === 'device' && (
              <div className="space-y-4 text-center">
                {deviceLoading ? (
                  <div className="flex flex-col items-center justify-center gap-2 py-8 text-xs text-muted">
                    <LoaderCircle size={20} className="animate-spin text-primary" />
                    コードを発行しています...
                  </div>
                ) : deviceExpired ? (
                  <div className="space-y-3 py-4">
                    <p className="m-0 text-xs text-muted">コードの有効期限が切れました。</p>
                    <button
                      type="button"
                      onClick={() => void createDeviceChallenge()}
                      className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-primary-fill px-4 text-xs font-semibold text-white transition hover:bg-primary-hover cursor-pointer"
                    >
                      <RefreshCw size={14} />
                      再発行する
                    </button>
                  </div>
                ) : deviceChallenge ? (
                  <>
                    <QrCodeSvg value={deviceApproveUrl} size={156} />
                    <div>
                      <p className="m-0 text-xs text-muted">
                        ログイン済みのスマホでQRを読み取るか、6桁コードを入力してください
                      </p>
                      <p className="m-0 mt-1.5 font-mono text-2xl font-extrabold tracking-[0.2em] text-ink">
                        {formattedCode}
                      </p>
                    </div>
                    <div className="flex items-center justify-center gap-3 text-[11px] text-muted">
                      <span className="tabular-nums">
                        残り {formatCountdown(deviceChallenge.expiresAt, nowMs)}
                      </span>
                      <span>·</span>
                      <button
                        type="button"
                        onClick={() => void createDeviceChallenge()}
                        className="inline-flex items-center gap-1 font-semibold text-primary hover:underline cursor-pointer"
                      >
                        <RefreshCw size={11} />
                        再発行
                      </button>
                    </div>
                  </>
                ) : null}

                <button
                  type="button"
                  onClick={() => goTo('main')}
                  className="flex w-full items-center justify-center gap-1 pt-1 text-xs font-medium text-muted transition hover:text-ink cursor-pointer"
                >
                  <ArrowLeft size={13} />
                  戻る
                </button>
              </div>
            )}

            {/* Email Verification */}
            {screen === 'verify' && (
              <div className="space-y-4">
                <div className="flex items-center gap-2.5">
                  <Mail size={20} className="shrink-0 text-primary" />
                  <p className="m-0 truncate text-xs font-semibold text-ink">{verifyTargetEmail || email}</p>
                </div>
                <p className="m-0 text-xs leading-relaxed text-muted">
                  届いた確認メールのリンクをクリックしてから、下のボタンを押してください。
                </p>
                <button
                  type="button"
                  onClick={() => void handleCheckVerified()}
                  disabled={loading}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary-fill px-4 text-sm font-semibold text-white transition hover:bg-primary-hover disabled:opacity-60 cursor-pointer"
                >
                  {loading ? <LoaderCircle size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                  認証完了を確認
                </button>
                <button
                  type="button"
                  onClick={() => void handleResendEmail()}
                  disabled={loading}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-line bg-card px-4 text-xs font-semibold text-ink transition hover:bg-card-subtle cursor-pointer"
                >
                  <RefreshCw size={14} />
                  確認メールを再送
                </button>
                <button
                  type="button"
                  onClick={() => goTo('main')}
                  className="flex w-full items-center justify-center gap-1 pt-1 text-xs text-muted hover:text-ink cursor-pointer"
                >
                  <ArrowLeft size={13} />
                  戻る
                </button>
              </div>
            )}

            {/* Password Reset */}
            {screen === 'reset' && (
              <form onSubmit={handleResetSubmit} className="space-y-4">
                {resetSent ? (
                  <div className="rounded-xl border border-reward-line/60 bg-reward-soft px-3.5 py-3 text-xs leading-relaxed text-reward-ink">
                    再設定メールを送信しました。メールの案内に従ってパスワードを更新してください。
                  </div>
                ) : (
                  <>
                    <p className="m-0 text-xs leading-relaxed text-muted">
                      登録済みのメールアドレス宛に再設定リンクをお送りします。
                    </p>
                    <input
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="h-12 w-full rounded-xl bg-card-subtle/75 px-3.5 text-base text-ink outline-none transition focus:ring-2 focus:ring-primary sm:h-11 sm:text-sm"
                      required
                    />
                    <button
                      type="submit"
                      disabled={loading}
                      className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary-fill px-4 text-sm font-semibold text-white transition hover:bg-primary-hover disabled:opacity-60 sm:h-11 cursor-pointer"
                    >
                      {loading && <LoaderCircle size={16} className="animate-spin" />}
                      再設定メールを送る
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => goTo('main')}
                  className="flex w-full items-center justify-center gap-1 pt-1 text-xs text-muted hover:text-ink cursor-pointer"
                >
                  <ArrowLeft size={13} />
                  戻る
                </button>
              </form>
            )}
          </div>

          {/* Switch between Login / Sign up below card (standard major-service pattern) */}
          {(screen === 'main' || screen === 'signup') && (
            <p className="m-0 mt-5 text-center text-xs text-muted">
              {screen === 'main' ? (
                <>
                  アカウントをお持ちでない方は{' '}
                  <button
                    type="button"
                    onClick={() => goTo('signup')}
                    className="font-semibold text-primary hover:underline cursor-pointer"
                  >
                    新規登録
                  </button>
                </>
              ) : (
                <>
                  すでにアカウントをお持ちの方は{' '}
                  <button
                    type="button"
                    onClick={() => goTo('main')}
                    className="font-semibold text-primary hover:underline cursor-pointer"
                  >
                    ログイン
                  </button>
                </>
              )}
            </p>
          )}

          {/* Discreet legacy migration hint */}
          <div className="mt-4 text-center">
            <button
              type="button"
              aria-expanded={showLegacyHint}
              onClick={() => setShowLegacyHint((v) => !v)}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted transition hover:text-ink cursor-pointer"
            >
              <ArrowRightLeft size={12} />
              以前のアカウントをお使いの方へ
            </button>
            {showLegacyHint && (
              <p className="m-0 mt-2 rounded-xl bg-card px-3.5 py-2.5 text-left text-[11px] leading-relaxed text-muted shadow-xs">
                Google またはメールでログインしたあと、表示される「以前のアカウント」から自分のアカウントを選んでパスワードを入力すると、これまでの記録・部屋・アイテムがそのまま引き継がれます。
              </p>
            )}
          </div>
            {/* Mobile-only feature overview card */}
            <section className="mt-6 rounded-[24px] bg-card p-5 shadow-[0_10px_34px_-22px_rgba(15,23,42,0.16)] lg:hidden">
              <h3 className="m-0 text-sm font-bold tracking-tight text-ink">
                studynoteでできること
              </h3>
              <ul className="m-0 mt-3 list-none space-y-3.5 p-0">
                {APP_FEATURES.map((feat) => {
                  const Icon = feat.icon;
                  return (
                    <li key={feat.title} className="flex items-start gap-3">
                      <Icon size={18} strokeWidth={1.9} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="m-0 text-xs font-bold text-ink">{feat.title}</p>
                        <p className="m-0 mt-0.5 text-[12px] leading-relaxed text-muted">
                          {feat.body}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <Link
                href="/"
                className="mt-5 flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-canvas text-xs font-semibold text-ink transition hover:bg-card-subtle"
              >
                アプリの詳細を詳しく見る
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </section>
          </div>
        </div>
      </main>

      {/* Calm footer with showcase, demo, and version links */}
      <footer className="relative z-10 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 pb-8 pt-2 text-center text-[11px] text-muted">
        <Link href="/" className="hover:text-ink hover:underline">
          アプリ紹介
        </Link>
        <span aria-hidden="true">·</span>
        <Link href="/demo" className="hover:text-ink hover:underline">
          デモを体験
        </Link>
        <span aria-hidden="true">·</span>
        <Link href="/changelog" className="hover:text-ink hover:underline">
          studynote v{APP_VERSION} · 更新情報
        </Link>
      </footer>
    </div>
  );
}
