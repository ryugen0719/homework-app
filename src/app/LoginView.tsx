'use client';

import { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  ArrowLeft,
  ArrowRightLeft,
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  LoaderCircle,
  Mail,
  RefreshCw,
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
import type { StudyRoomMember } from '../components/study-room/types';

const StudyRoom3D = dynamic(() => import('../components/study-room/StudyRoom3D'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#EAF2F8] via-[#F2F6F4] to-[#E9EFEA] text-xs font-medium text-slate-500">
      <LoaderCircle size={16} className="mr-2 animate-spin" />
      3D自習室を読み込んでいます...
    </div>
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

export default function LoginView({ inviteCode, invitePreview, onAuthenticated }: LoginViewProps) {
  const [authTab, setAuthTab] = useState<'login' | 'signup'>('login');
  const [view, setView] = useState<'form' | 'verify' | 'reset'>('form');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [verifyTargetEmail, setVerifyTargetEmail] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [webglFailed, setWebglFailed] = useState(false);
  const [zoomCommand] = useState<{ seq: number; action: 'in' | 'out' | 'reset' | 'preset' }>({
    seq: 0,
    action: 'reset',
  });

  const firebaseReady = isFirebaseClientConfigured();
  const effectiveMembers = useMemo(() => PREVIEW_MEMBERS, []);

  async function exchangeTokenForSession(idToken: string, pendingInvite?: string) {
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
  }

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
      if (!result) return; // redirect in progress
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
    if (authTab === 'signup' && password.length < 6) {
      setError('パスワードは6文字以上で入力してください。');
      return;
    }

    setLoading(true);
    try {
      if (authTab === 'signup') {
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

  return (
    <main className="relative min-h-screen overflow-hidden bg-canvas text-ink">
      <div className="mx-auto grid min-h-screen w-full max-w-[1280px] items-center gap-6 px-4 py-8 lg:grid-cols-[1.15fr_440px] lg:gap-10 lg:px-8">
        {/* Left: Welcome + Live 3D Study Room Preview */}
        <section className="flex flex-col gap-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-primary-fill text-on-primary shadow-sm">
              <BookOpen size={20} strokeWidth={2.2} />
            </span>
            <div>
              <p className="text-base font-bold tracking-tight text-ink">宿題ノート</p>
              <p className="text-xs text-muted">3D自習室・学習記録</p>
            </div>
          </div>

          <div className="max-w-xl">
            <h1 className="text-2xl font-bold leading-snug tracking-tight text-ink sm:text-3xl">
              友達と集まって、自分の部屋を育てる3D自習室
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              勉強するほどアイテムが集まり、2Fの個人ルームが少しずつ充実していきます。招待リンクをシェアすれば、最大4人まで同じ空間で一緒に集中できます。
            </p>
          </div>

          <div className="relative h-[280px] w-full overflow-hidden rounded-3xl border border-line/80 bg-[#E9EFF4] shadow-[0_18px_48px_-24px_rgba(15,23,42,0.28)] sm:h-[380px] lg:h-[460px]">
            {!webglFailed ? (
              <StudyRoom3D
                members={effectiveMembers}
                timeMode="day"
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
                <p>最大4人で集まる 3D 自習室</p>
              </div>
            )}
            <div className="pointer-events-none absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full border border-white/60 bg-white/80 px-3 py-1 text-[11px] font-medium text-slate-700 backdrop-blur-md">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              3D自習室プレビュー（最大4人）
            </div>
          </div>
        </section>

        {/* Right: Auth Card */}
        <section className="w-full rounded-3xl border border-line bg-card-elevated p-6 shadow-[0_24px_60px_-28px_rgba(15,23,42,0.22)] backdrop-blur-md sm:p-8">
          {invitePreview?.valid && (
            <div className="mb-5 flex items-start gap-3 rounded-2xl border border-primary/25 bg-primary-soft px-4 py-3">
              <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                <Users size={16} />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-ink">
                  「{invitePreview.groupName}」に招待されています
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  現在 {invitePreview.memberCount} / {invitePreview.maxMembers} 人・ログインすると自動で参加できます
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
            <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs leading-relaxed text-rose-700 dark:text-rose-200">
              {error}
            </div>
          )}

          {notice && (
            <div className="mb-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-xs leading-relaxed text-emerald-700 dark:text-emerald-200">
              {notice}
            </div>
          )}

          {view === 'verify' ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-primary-soft text-primary">
                  <Mail size={20} />
                </span>
                <div>
                  <h2 className="text-lg font-bold text-ink">確認メールを送信しました</h2>
                  <p className="text-xs text-muted">{verifyTargetEmail || email}</p>
                </div>
              </div>
              <p className="text-sm leading-relaxed text-muted">
                届いたメール内の認証リンクをクリックしたあと、下のボタンを押して自習室に進んでください。
              </p>
              <button
                type="button"
                onClick={() => void handleCheckVerified()}
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary-fill px-4 py-2.5 text-sm font-semibold text-on-primary transition hover:opacity-95 disabled:opacity-60"
              >
                {loading ? <LoaderCircle size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                認証完了を確認して進む
              </button>
              <button
                type="button"
                onClick={() => void handleResendEmail()}
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-line bg-canvas px-4 py-2.5 text-xs font-semibold text-ink transition hover:border-primary"
              >
                <RefreshCw size={14} />
                確認メールを再送する
              </button>
              <button
                type="button"
                onClick={() => {
                  setView('form');
                  setAuthTab('login');
                  setError('');
                  setNotice('');
                }}
                className="flex w-full items-center justify-center gap-1 pt-1 text-xs text-muted transition hover:text-ink"
              >
                <ArrowLeft size={13} />
                ログイン画面に戻る
              </button>
            </div>
          ) : view === 'reset' ? (
            <form onSubmit={handleResetSubmit} className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-ink">パスワードを再設定</h2>
                <p className="mt-1 text-xs text-muted">
                  登録済みのメールアドレス宛に再設定リンクをお送りします。
                </p>
              </div>
              {resetSent ? (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-3 text-xs leading-relaxed text-emerald-700 dark:text-emerald-200">
                  再設定メールを送信しました。メールの案内に従ってパスワードを更新してください。
                </div>
              ) : (
                <>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-ink">
                      メールアドレス
                    </label>
                    <input
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full rounded-xl border border-line bg-canvas px-3.5 py-2.5 text-sm text-ink outline-none transition focus:border-primary"
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary-fill px-4 py-2.5 text-sm font-semibold text-on-primary transition hover:opacity-95 disabled:opacity-60"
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
                className="flex w-full items-center justify-center gap-1 pt-1 text-xs text-muted transition hover:text-ink"
              >
                <ArrowLeft size={13} />
                ログイン画面に戻る
              </button>
            </form>
          ) : (
            <div className="space-y-5">
              <div>
                <h2 className="text-xl font-bold text-ink">
                  {authTab === 'login' ? 'ログイン' : '新規アカウント登録'}
                </h2>
                <p className="mt-1 text-xs text-muted">
                  登録するとすぐに自分だけの3D自習室が使えます
                </p>
              </div>

              <button
                type="button"
                onClick={() => void handleGoogleLogin()}
                disabled={googleLoading || loading || !firebaseReady}
                className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-line bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-xs transition hover:bg-slate-50 disabled:opacity-60"
              >
                {googleLoading ? <LoaderCircle size={16} className="animate-spin" /> : <GoogleMark />}
                Google で続ける
              </button>

              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-line" />
                <span className="text-[11px] font-medium text-muted">またはメールで</span>
                <div className="h-px flex-1 bg-line" />
              </div>

              <div className="grid grid-cols-2 rounded-xl bg-canvas p-1">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('login');
                    setError('');
                  }}
                  className={`rounded-lg py-2 text-xs font-semibold transition ${
                    authTab === 'login' ? 'bg-card-elevated text-ink shadow-xs' : 'text-muted hover:text-ink'
                  }`}
                >
                  ログイン
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('signup');
                    setError('');
                  }}
                  className={`rounded-lg py-2 text-xs font-semibold transition ${
                    authTab === 'signup' ? 'bg-card-elevated text-ink shadow-xs' : 'text-muted hover:text-ink'
                  }`}
                >
                  新規登録
                </button>
              </div>

              <form onSubmit={handleEmailSubmit} className="space-y-3.5">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ink">
                    メールアドレス
                  </label>
                  <input
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-line bg-canvas px-3.5 py-2.5 text-sm text-ink outline-none transition focus:border-primary"
                    required
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="text-xs font-semibold text-ink">パスワード</label>
                    {authTab === 'login' && (
                      <button
                        type="button"
                        onClick={() => {
                          setView('reset');
                          setError('');
                          setResetSent(false);
                        }}
                        className="text-[11px] text-muted transition hover:text-primary"
                      >
                        お忘れですか？
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={authTab === 'login' ? 'current-password' : 'new-password'}
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={authTab === 'signup' ? '6文字以上' : 'パスワード'}
                      className="w-full rounded-xl border border-line bg-canvas px-3.5 py-2.5 pr-10 text-sm text-ink outline-none transition focus:border-primary"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted transition hover:text-ink"
                      aria-label={showPassword ? 'パスワードを隠す' : 'パスワードを表示'}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading || googleLoading || !firebaseReady}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary-fill px-4 py-2.5 text-sm font-semibold text-on-primary transition hover:opacity-95 disabled:opacity-60"
                >
                  {loading && <LoaderCircle size={16} className="animate-spin" />}
                  {authTab === 'login' ? 'ログイン' : '確認メールを送って登録'}
                </button>
              </form>

              <div className="rounded-2xl border border-primary/25 bg-primary-soft/60 px-4 py-3">
                <div className="flex items-start gap-2.5">
                  <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-primary-fill/15 text-primary">
                    <ArrowRightLeft size={13} />
                  </span>
                  <div className="min-w-0 text-xs leading-relaxed">
                    <p className="font-bold text-ink">以前のアカウントをお使いの方へ</p>
                    <p className="mt-0.5 text-muted">
                      まず上の Google またはメールでログインし、次の画面で「以前のアカウントを引き継ぐ」から旧名前・パスワードを入力すると、これまでの記録と部屋がそのまま引き継がれます。
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
