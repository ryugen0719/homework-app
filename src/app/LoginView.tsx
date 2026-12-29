'use client';
/* eslint-disable @next/next/no-img-element */

import { useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  ArrowLeft,
  ArrowRightLeft,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  LoaderCircle,
  Mail,
  Moon,
  RefreshCw,
  Sun,
  Users,
} from 'lucide-react';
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
import QrCodeSvg from '../components/QrCodeSvg';
import StudyRoomLoader from '../components/study-room/StudyRoomLoader';
import type { StudyRoomMember } from '../components/study-room/types';

const StudyRoom3D = dynamic(() => import('../components/study-room/StudyRoom3D'), {
  ssr: false,
  loading: () => (
    <StudyRoomLoader
      variant="preview"
      label="3D自習室を読み込んでいます"
    />
  ),
});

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
}

interface LoginViewProps {
  inviteCode?: string;
  invitePreview?: InvitePreview | null;
  onAuthenticated: (data: SessionPayloadResponse) => void;
}

interface DeviceChallenge {
  requestId: string;
  code: string;
  secret: string;
  expiresAt: string;
  deviceLabel: string;
}

const INVITE_SESSION_KEY = 'homework_pending_invite_code';

const PREVIEW_MEMBERS: StudyRoomMember[] = [
  {
    studentId: 'preview-aoi',
    displayName: 'あおい',
    color: '#0F6F65',
    icon: 'book',
    isMe: false,
    status: 'running',
    studySpot: 'communal',
    liveElapsedSec: 2520,
    studyNote: '数学',
    studyMinutes: 215,
    studyPoints: 235,
    rank: 1,
    isTied: false,
    hasScore: true,
    goalReached: true,
    avatarConfig: {
      hairStyle: 1,
      hairColor: '#3E3028',
      outfitStyle: 1,
      outfitColor: '#2563EB',
      skinTone: 'light',
      glasses: false,
    },
    deskConfig: {
      level: 4,
      totalMinutes: 640,
      equipped: {
        mat: 'sp_mat_starry',
        lamp: 'ma_lamp_drafter',
        leftProp: 'jp_left_fountain_pen',
        rightProp: 'ma_right_calc',
        symbol: 'sp_armillary',
      },
    },
  },
  {
    studentId: 'preview-haru',
    displayName: 'はる',
    color: '#2563EB',
    icon: 'star',
    isMe: false,
    status: 'running',
    studySpot: 'personal',
    liveElapsedSec: 1860,
    studyNote: '英語',
    studyMinutes: 170,
    studyPoints: 185,
    rank: 2,
    isTied: false,
    hasScore: true,
    goalReached: true,
    avatarConfig: {
      hairStyle: 0,
      hairColor: '#2A303C',
      outfitStyle: 0,
      outfitColor: '#059669',
      skinTone: 'medium',
      glasses: true,
    },
    deskConfig: {
      level: 3,
      totalMinutes: 360,
      equipped: {
        mat: 'en_mat_parchment',
        lamp: 'en_lamp_bankers',
        leftProp: 'en_left_dictionary',
        rightProp: 'en_rare_owl',
        symbol: 'jp_sym_sakura_bonsai',
      },
    },
  },
  {
    studentId: 'preview-minato',
    displayName: 'みなと',
    color: '#D97706',
    icon: 'sparkles',
    isMe: false,
    status: 'paused',
    studySpot: 'courtyard',
    liveElapsedSec: 940,
    studyNote: '休憩中',
    studyMinutes: 120,
    studyPoints: 132,
    rank: 3,
    isTied: false,
    hasScore: true,
    goalReached: false,
    avatarConfig: {
      hairStyle: 2,
      hairColor: '#4A3728',
      outfitStyle: 0,
      outfitColor: '#D97706',
      skinTone: 'light',
      glasses: false,
    },
    deskConfig: {
      level: 2,
      totalMinutes: 180,
      equipped: {
        mat: 'sc_mat_grid',
        lamp: 'ma_lamp_drafter',
        leftProp: 'sc_left_notebook',
        rightProp: null,
        symbol: null,
      },
    },
  },
];

function GoogleMark() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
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

export default function LoginView({ inviteCode, invitePreview, onAuthenticated }: LoginViewProps) {
  const [methodTab, setMethodTab] = useState<'email' | 'id' | 'device'>('email');
  const [emailMode, setEmailMode] = useState<'login' | 'signup'>('login');
  const [view, setView] = useState<'form' | 'verify' | 'reset'>('form');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginId, setLoginId] = useState('');
  const [idPassword, setIdPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [verifyTargetEmail, setVerifyTargetEmail] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [legacyOpen, setLegacyOpen] = useState(false);

  const [deviceChallenge, setDeviceChallenge] = useState<DeviceChallenge | null>(null);
  const [deviceLoading, setDeviceLoading] = useState(false);
  const [deviceExpired, setDeviceExpired] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [webglFailed, setWebglFailed] = useState(false);
  const [isDark, setIsDark] = useState(false);
  const [zoomCommand] = useState<{ seq: number; action: 'in' | 'out' | 'reset' | 'preset' }>({
    seq: 0,
    action: 'reset',
  });

  const firebaseReady = isFirebaseClientConfigured();
  const effectiveMembers = useMemo(() => PREVIEW_MEMBERS, []);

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
          setView('verify');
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
        // ignore redirect read error on fresh load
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
        setError(data.error || 'ログインコードを発行できませんでした。');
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

  // Automatically create code when switching to device tab
  useEffect(() => {
    if (methodTab === 'device' && !deviceChallenge && !deviceLoading && !deviceExpired) {
      const t = window.setTimeout(() => {
        void createDeviceChallenge();
      }, 0);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [methodTab, deviceChallenge, deviceLoading, deviceExpired, createDeviceChallenge]);

  // Countdown tick + poll for device approval
  useEffect(() => {
    if (methodTab !== 'device' || !deviceChallenge) return;
    let active = true;

    const tickId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);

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
  }, [methodTab, deviceChallenge, onAuthenticated]);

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
    if (emailMode === 'signup' && password.length < 6) {
      setError('パスワードは6文字以上で入力してください。');
      return;
    }
    setLoading(true);
    try {
      if (emailMode === 'signup') {
        const created = await signUpWithEmail(trimmedEmail, password);
        setVerifyTargetEmail(created.email);
        setView('verify');
      } else {
        const signed = await signInWithEmail(trimmedEmail, password);
        if (signed.needsEmailVerification) {
          setVerifyTargetEmail(signed.email);
          setView('verify');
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
        body: JSON.stringify({
          loginId: loginId.trim(),
          password: idPassword,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as SessionPayloadResponse & {
        error?: string;
      };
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
        setError('まだメール認証が完了していません。届いたメールのリンクをクリックしてからもう一度お試しください。');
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
      setNotice('確認メールを再送しました。受信トレイや迷惑メールフォルダをご確認ください。');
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
    <div className="min-h-screen bg-canvas text-ink">
      {/* Apple HIG Liquid Glass top navigation bar */}
      <header className="glass-bar sticky top-0 z-30 w-full">
        <div className="mx-auto flex h-14 w-full max-w-[1200px] items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5 select-none">
            <span className="grid size-8 shrink-0 place-items-center rounded-[10px] border border-black/[0.06] bg-white shadow-[0_1px_4px_rgba(15,23,42,0.08)] dark:border-white/15">
              <img src="/logo.png" alt="" width={22} height={22} className="object-contain" />
            </span>
            <span className="text-[16px] font-extrabold tracking-[-0.02em] text-ink">
              宿題ノート
            </span>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'ライトモードに切り替え' : 'ダークモードに切り替え'}
            className="grid size-9 place-items-center rounded-xl text-muted transition hover:bg-card-subtle hover:text-ink cursor-pointer"
          >
            {isDark ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-[1200px] items-center gap-7 px-4 py-7 sm:px-6 lg:min-h-[calc(100vh-56px)] lg:grid-cols-[1.2fr_420px] lg:gap-10 lg:py-8">
        {/* Left: Calm editorial headline + large clean 3D Study Room preview */}
        <section className="flex flex-col gap-5">
          <div className="max-w-xl">
            <h1 className="m-0 text-[26px] font-extrabold leading-[1.22] tracking-[-0.025em] text-ink sm:text-[34px]">
              友達と集まる、自分だけの3D自習室
            </h1>
            <p className="m-0 mt-2.5 text-sm leading-relaxed text-muted sm:text-[15px]">
              勉強するほど2Fの個室が少しずつ育つ。招待リンクをシェアすれば、最大4人まで同じ空間に集まれます。
            </p>
          </div>

          <div className="relative h-[290px] w-full overflow-hidden rounded-[24px] border border-line bg-[#E9EFF4] shadow-[0_18px_46px_-28px_rgba(15,23,42,0.28)] dark:bg-[#141C27] sm:h-[390px] lg:h-[470px]">
            {!webglFailed ? (
              <StudyRoom3D
                members={effectiveMembers}
                timeMode={isDark ? 'evening' : 'day'}
                autoRotate
                enterTrigger={0}
                focusedStudentId={null}
                onSelectStudent={() => undefined}
                zoomCommand={zoomCommand}
                canControl={false}
                onWebGLUnsupported={() => setWebglFailed(true)}
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-6 text-center text-sm text-muted">
                <Users size={28} className="text-primary" />
                <p className="m-0">最大4人で集まる 3D 自習室</p>
              </div>
            )}
          </div>
        </section>

        {/* Right: Crisp opaque Auth Card */}
        <section className="w-full rounded-[24px] border border-line bg-card-elevated p-6 shadow-[0_20px_50px_-30px_rgba(15,23,42,0.26)] sm:p-7">
          {invitePreview?.valid && (
            <div className="mb-5 flex items-start gap-3 rounded-2xl border border-primary/25 bg-primary-soft px-3.5 py-3">
              <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-primary-fill/15 text-primary">
                <Users size={15} />
              </span>
              <div className="min-w-0">
                <p className="m-0 truncate text-sm font-bold text-ink">
                  「{invitePreview.groupName}」に招待されています
                </p>
                <p className="m-0 mt-0.5 text-xs text-muted">
                  現在 {invitePreview.memberCount} / {invitePreview.maxMembers} 人
                </p>
              </div>
            </div>
          )}

          {!firebaseReady && (
            <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
              Firebase のクライアント環境変数が未設定です。
            </div>
          )}

          {error && (
            <div className="mb-4 rounded-xl border border-error/30 bg-error-soft px-3.5 py-2.5 text-xs leading-relaxed text-error-ink">
              {error}
            </div>
          )}

          {notice && (
            <div className="mb-4 rounded-xl border border-reward-line/60 bg-reward-soft px-3.5 py-2.5 text-xs leading-relaxed text-reward-ink">
              {notice}
            </div>
          )}

          {view === 'verify' ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2.5">
                <span className="grid size-10 place-items-center rounded-2xl bg-primary-soft text-primary">
                  <Mail size={19} />
                </span>
                <div>
                  <h2 className="m-0 text-lg font-bold text-ink">確認メールを送信しました</h2>
                  <p className="m-0 text-xs text-muted">{verifyTargetEmail || email}</p>
                </div>
              </div>
              <p className="m-0 text-sm leading-relaxed text-muted">
                届いたメール内の認証リンクをクリックしたあと、下のボタンを押して自習室に進んでください。
              </p>
              <button
                type="button"
                onClick={() => void handleCheckVerified()}
                disabled={loading}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary-fill px-4 text-sm font-semibold text-white transition hover:bg-primary-hover disabled:opacity-60 cursor-pointer"
              >
                {loading ? <LoaderCircle size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                認証完了を確認して進む
              </button>
              <button
                type="button"
                onClick={() => void handleResendEmail()}
                disabled={loading}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-line bg-card px-4 text-xs font-semibold text-ink transition hover:bg-card-subtle cursor-pointer"
              >
                <RefreshCw size={14} />
                確認メールを再送する
              </button>
              <button
                type="button"
                onClick={() => {
                  setView('form');
                  setEmailMode('login');
                  setError('');
                  setNotice('');
                }}
                className="flex w-full items-center justify-center gap-1 pt-1 text-xs text-muted transition hover:text-ink cursor-pointer"
              >
                <ArrowLeft size={13} />
                ログイン画面に戻る
              </button>
            </div>
          ) : view === 'reset' ? (
            <form onSubmit={handleResetSubmit} className="space-y-4">
              <div>
                <h2 className="m-0 text-lg font-bold text-ink">パスワードを再設定</h2>
                <p className="m-0 mt-1 text-xs text-muted">
                  登録済みのメールアドレス宛に再設定リンクをお送りします。
                </p>
              </div>
              {resetSent ? (
                <div className="rounded-xl border border-reward-line/60 bg-reward-soft px-3.5 py-3 text-xs leading-relaxed text-reward-ink">
                  再設定メールを送信しました。メールの案内に従ってパスワードを更新してください。
                </div>
              ) : (
                <>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-ink">メールアドレス</label>
                    <input
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="h-11 w-full rounded-xl border border-line bg-canvas px-3.5 text-sm text-ink outline-none transition focus:border-primary"
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary-fill px-4 text-sm font-semibold text-white transition hover:bg-primary-hover disabled:opacity-60 cursor-pointer"
                  >
                    {loading && <LoaderCircle size={16} className="animate-spin" />}
                    再設定メールを送る
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setView('form');
                  setResetSent(false);
                  setError('');
                }}
                className="flex w-full items-center justify-center gap-1 pt-1 text-xs text-muted transition hover:text-ink cursor-pointer"
              >
                <ArrowLeft size={13} />
                ログイン画面に戻る
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              <div>
                <h2 className="m-0 text-xl font-bold tracking-tight text-ink">はじめる</h2>
                <p className="m-0 mt-1 text-xs text-muted">
                  どの端末からでも同じ自習室へシームレスにログインできます
                </p>
              </div>

              <button
                type="button"
                onClick={() => void handleGoogleLogin()}
                disabled={googleLoading || loading || !firebaseReady}
                className="flex h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-line bg-white px-4 text-sm font-semibold text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.06)] transition hover:bg-slate-50 active:scale-[0.99] disabled:opacity-60 cursor-pointer"
              >
                {googleLoading ? <LoaderCircle size={16} className="animate-spin" /> : <GoogleMark />}
                Google で続ける
              </button>

              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-line" />
                <span className="text-[11px] font-medium text-muted">その他の方法</span>
                <div className="h-px flex-1 bg-line" />
              </div>

              {/* Apple-style 3-way segmented control */}
              <div className="grid grid-cols-3 rounded-xl bg-canvas p-1 border border-line/70">
                {(
                  [
                    { id: 'email', label: 'メール' },
                    { id: 'id', label: 'ID・PW' },
                    { id: 'device', label: '別端末' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setMethodTab(item.id);
                      setError('');
                      setNotice('');
                    }}
                    className={`rounded-lg py-1.5 text-xs font-semibold transition cursor-pointer ${
                      methodTab === item.id
                        ? 'bg-card-elevated text-ink shadow-xs'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {methodTab === 'email' && (
                <form onSubmit={handleEmailSubmit} className="space-y-3">
                  <div className="flex items-center justify-end gap-3 text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        setEmailMode('login');
                        setError('');
                      }}
                      className={`font-semibold transition cursor-pointer ${
                        emailMode === 'login' ? 'text-primary' : 'text-muted hover:text-ink'
                      }`}
                    >
                      ログイン
                    </button>
                    <span className="text-line-strong">/</span>
                    <button
                      type="button"
                      onClick={() => {
                        setEmailMode('signup');
                        setError('');
                      }}
                      className={`font-semibold transition cursor-pointer ${
                        emailMode === 'signup' ? 'text-primary' : 'text-muted hover:text-ink'
                      }`}
                    >
                      新規登録
                    </button>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-ink">メールアドレス</label>
                    <input
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="h-11 w-full rounded-xl border border-line bg-canvas px-3.5 text-sm text-ink outline-none transition focus:border-primary"
                      required
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label className="text-xs font-semibold text-ink">パスワード</label>
                      {emailMode === 'login' && (
                        <button
                          type="button"
                          onClick={() => {
                            setView('reset');
                            setError('');
                            setResetSent(false);
                          }}
                          className="text-[11px] text-muted transition hover:text-primary cursor-pointer"
                        >
                          お忘れですか？
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={emailMode === 'login' ? 'current-password' : 'new-password'}
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={emailMode === 'signup' ? '6文字以上' : 'パスワード'}
                        className="h-11 w-full rounded-xl border border-line bg-canvas px-3.5 pr-10 text-sm text-ink outline-none transition focus:border-primary"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted transition hover:text-ink cursor-pointer"
                        aria-label={showPassword ? 'パスワードを隠す' : 'パスワードを表示'}
                      >
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading || googleLoading || !firebaseReady}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary-fill px-4 text-sm font-semibold text-white transition hover:bg-primary-hover active:scale-[0.99] disabled:opacity-60 cursor-pointer"
                  >
                    {loading && <LoaderCircle size={16} className="animate-spin" />}
                    {emailMode === 'login' ? 'メールでログイン' : '確認メールを送って登録'}
                  </button>
                </form>
              )}

              {methodTab === 'id' && (
                <form onSubmit={handleIdLoginSubmit} className="space-y-3">
                  <p className="m-0 pb-1 text-[11px] leading-relaxed text-muted">
                    プロフィール設定で登録したIDとパスワードで、Google未ログインの端末からも入れます。
                  </p>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-ink">ユーザーID</label>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted">
                        @
                      </span>
                      <input
                        type="text"
                        autoCapitalize="none"
                        autoCorrect="off"
                        value={loginId}
                        onChange={(e) => setLoginId(e.target.value.replace(/^@+/, ''))}
                        placeholder="your_id"
                        className="h-11 w-full rounded-xl border border-line bg-canvas pl-8 pr-3.5 text-sm text-ink outline-none transition focus:border-primary"
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-ink">パスワード</label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        value={idPassword}
                        onChange={(e) => setIdPassword(e.target.value)}
                        placeholder="8文字以上・英数混在"
                        className="h-11 w-full rounded-xl border border-line bg-canvas px-3.5 pr-10 text-sm text-ink outline-none transition focus:border-primary"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted transition hover:text-ink cursor-pointer"
                        aria-label={showPassword ? 'パスワードを隠す' : 'パスワードを表示'}
                      >
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary-fill px-4 text-sm font-semibold text-white transition hover:bg-primary-hover active:scale-[0.99] disabled:opacity-60 cursor-pointer"
                  >
                    {loading && <LoaderCircle size={16} className="animate-spin" />}
                    IDでログイン
                  </button>
                </form>
              )}

              {methodTab === 'device' && (
                <div className="space-y-3 text-center">
                  {deviceLoading ? (
                    <div className="flex flex-col items-center justify-center gap-2 py-8 text-xs text-muted">
                      <LoaderCircle size={20} className="animate-spin text-primary" />
                      ワンタイムコードを発行しています...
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
                        コードを再発行
                      </button>
                    </div>
                  ) : deviceChallenge ? (
                    <>
                      <QrCodeSvg value={deviceApproveUrl} size={148} />
                      <div>
                        <p className="m-0 text-[11px] text-muted">
                          ログイン済みスマホでQRを読み取るか、6桁コードを入力
                        </p>
                        <p className="m-0 mt-1 font-mono text-2xl font-extrabold tracking-[0.2em] text-ink">
                          {formattedCode}
                        </p>
                      </div>
                      <div className="flex items-center justify-center gap-3 text-[11px] text-muted">
                        <span className="tabular-nums">
                          有効期限 {formatCountdown(deviceChallenge.expiresAt, nowMs)}
                        </span>
                        <span className="text-line-strong">·</span>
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
                </div>
              )}

              {/* Discreet collapsible note for existing legacy accounts */}
              <div className="border-t border-line pt-3">
                <button
                  type="button"
                  aria-expanded={legacyOpen}
                  onClick={() => setLegacyOpen((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 text-left text-xs font-semibold text-muted transition hover:text-ink cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <ArrowRightLeft size={13} className="text-primary" />
                    以前のアカウントをお使いの方へ
                  </span>
                  <ChevronDown
                    size={14}
                    className={`transition-transform ${legacyOpen ? 'rotate-180' : ''}`}
                  />
                </button>
                {legacyOpen && (
                  <p className="m-0 mt-2 rounded-xl bg-canvas px-3 py-2.5 text-[11px] leading-relaxed text-muted">
                    上の Google またはメールでログインしたあと、表示される「以前のアカウント」タブで旧名前・パスワードを入力すると、これまでの勉強記録・アイテム・2F個室がそのまま引き継がれます。
                  </p>
                )}
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
