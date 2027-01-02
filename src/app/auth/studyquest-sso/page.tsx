'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Link2,
  LoaderCircle,
  UserPlus,
} from 'lucide-react';
import PageLoadingView from '../../../components/PageLoadingView';
import StudentAvatar from '../../../components/StudentAvatar';
import type { SessionPayloadResponse } from '../../LoginView';

interface StudyQuestAccountStatus {
  linked: boolean;
  studyQuestUid: string | null;
  studyQuestDisplayName: string | null;
  studyQuestEmail: string | null;
  signInProvider: string | null;
  createdFromStudyNote: boolean;
  linkedAt: string | null;
  integrationEnabled: boolean;
}

const GRADE_OPTIONS = [
  '中1',
  '中2',
  '中3',
  '高1',
  '高2',
  '高3',
  '浪人',
  '大学生',
  '社会人',
  'その他',
] as const;

const CLASS_PRESETS = ['1', '2', '3', '4', '5', '6'] as const;

const VISIBILITY_OPTIONS = [
  { value: 'public', label: '公開' },
  { value: 'followers_only', label: 'フォロワーのみ' },
  { value: 'private', label: '非公開' },
] as const;

function StudyQuestSsoContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnOrigin = searchParams.get('returnOrigin') || undefined;

  const [checking, setChecking] = useState(true);
  const [sessionUser, setSessionUser] = useState<SessionPayloadResponse['user'] | null>(null);
  const [sqAccount, setSqAccount] = useState<StudyQuestAccountStatus | null>(null);
  const [busyAction, setBusyAction] = useState<'sso' | 'create' | 'link' | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [error, setError] = useState('');
  const [emailExistsInSq, setEmailExistsInSq] = useState(false);

  // Create profile form state
  const [displayName, setDisplayName] = useState('');
  const [grade, setGrade] = useState<string>('高1');
  const [className, setClassName] = useState('');
  const [school, setSchool] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'followers_only' | 'private'>('public');
  const [inheritAvatar, setInheritAvatar] = useState(true);
  const [useEmail, setUseEmail] = useState(true);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const sessionRes = await fetch('/api/auth/session', { cache: 'no-store' });
        const sessionData = (sessionRes.ok
          ? await sessionRes.json()
          : { authenticated: false }) as SessionPayloadResponse;

        if (!active) return;

        if (!sessionData?.authenticated || !sessionData.user) {
          const currentPath =
            typeof window !== 'undefined'
              ? `${window.location.pathname}${window.location.search}`
              : `/auth/studyquest-sso${returnOrigin ? `?returnOrigin=${encodeURIComponent(returnOrigin)}` : ''}`;
          router.replace(`/login?next=${encodeURIComponent(currentPath)}`);
          return;
        }

        setSessionUser(sessionData.user);
        setDisplayName(sessionData.user.displayName || '');
        setGrade(sessionData.user.schoolLevel === 'junior_high' ? '中1' : '高1');

        const accountRes = await fetch('/api/integrations/studyquest/account', {
          cache: 'no-store',
        });
        const accountData = (await accountRes.json().catch(() => null)) as
          | (StudyQuestAccountStatus & { error?: string })
          | null;

        if (!active) return;

        if (!accountRes.ok || !accountData) {
          throw new Error(accountData?.error || 'Study Quest 連携状態を取得できませんでした。');
        }

        setSqAccount(accountData);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : '通信エラーが発生しました。');
        }
      } finally {
        if (active) setChecking(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [router, returnOrigin]);

  const startHandoff = async (
    action: 'sso' | 'create' | 'link',
    payload: Record<string, unknown>
  ) => {
    setBusyAction(action);
    setError('');
    setEmailExistsInSq(false);
    try {
      const res = await fetch('/api/integrations/studyquest/handoff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          ...(returnOrigin ? { returnOrigin } : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        handoffUrl?: string;
        error?: string;
        code?: string;
      };
      if (!res.ok || !data.handoffUrl) {
        if (res.status === 409 && data.code === 'email_already_exists_in_studyquest') {
          setEmailExistsInSq(true);
        }
        throw new Error(data.error || 'Study Quest への移動URLを発行できませんでした。');
      }
      window.location.href = data.handoffUrl;
    } catch (err) {
      setError(err instanceof Error ? err.message : '通信エラーが発生しました。');
      setBusyAction(null);
    }
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = displayName.trim();
    if (!trimmedName) {
      setError('表示名を入力してください。');
      return;
    }
    void startHandoff('create', {
      intent: 'create_account',
      createProfile: {
        displayName: trimmedName,
        grade,
        ...(className.trim() ? { className: className.trim() } : {}),
        ...(school.trim() ? { school: school.trim() } : {}),
        visibility,
        inheritAvatar: Boolean(sessionUser?.avatarUrl) ? inheritAvatar : false,
        useEmail: Boolean(sessionUser?.email) ? useEmail : false,
      },
    });
  };

  if (checking) {
    return <PageLoadingView label="アカウント連携を確認しています" />;
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-8 text-ink">
      <div className="w-full max-w-[440px] rounded-[24px] bg-card-elevated p-6 shadow-[0_16px_48px_-24px_rgba(15,23,42,0.18)] sm:p-7">
        <div className="mb-5 flex flex-col items-center text-center">
          <div className="mb-3 grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary">
            <Link2 size={22} aria-hidden="true" />
          </div>
          <h1 className="m-0 text-xl font-extrabold tracking-tight text-ink">
            {sqAccount?.linked
              ? 'Study Quest にログイン'
              : 'Study Quest アカウント連携'}
          </h1>
          <p className="m-0 mt-1.5 text-xs leading-relaxed text-muted">
            {sqAccount?.linked
              ? '以下の連携済みアカウントで Study Quest に移動します。'
              : 'まだ Study Quest とリンクされていません'}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 space-y-2.5 rounded-xl border border-error/30 bg-error-soft px-3.5 py-2.5 text-xs leading-relaxed text-error-ink"
          >
            <div className="flex items-start gap-2">
              <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
            {emailExistsInSq && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void startHandoff('link', { intent: 'link_existing' })}
                className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-primary-fill px-3 text-xs font-semibold text-white transition hover:bg-primary-hover active:scale-[0.99] disabled:opacity-60 cursor-pointer"
              >
                {busyAction === 'link' ? (
                  <LoaderCircle size={14} className="animate-spin" />
                ) : (
                  <Link2 size={14} aria-hidden="true" />
                )}
                既存の Study Quest アカウントとリンクする
              </button>
            )}
          </div>
        )}

        {sessionUser && sqAccount?.linked ? (
          <div className="space-y-4">
            <div className="space-y-2.5 rounded-2xl border border-line bg-card-subtle/60 p-4">
              <div className="flex items-center gap-3">
                <StudentAvatar
                  avatarUrl={sessionUser.avatarUrl}
                  icon={sessionUser.icon}
                  color={sessionUser.color}
                  name={sessionUser.displayName}
                  size="sm"
                  shape="circle"
                />
                <div className="min-w-0 flex-1">
                  <p className="m-0 text-[10px] font-bold text-muted">studynote</p>
                  <p className="m-0 truncate text-sm font-bold text-ink">
                    {sessionUser.displayName}
                  </p>
                </div>
              </div>
              <div className="h-px bg-line/70" />
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="m-0 text-[10px] font-bold text-muted">リンク中の Study Quest</p>
                  <p className="m-0 truncate text-sm font-bold text-ink">
                    {sqAccount.studyQuestDisplayName || 'Study Quest アカウント'}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                  リンク中
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void startHandoff('sso', { intent: 'sso_login' })}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary-fill px-4 text-sm font-semibold text-white transition hover:bg-primary-hover active:scale-[0.99] disabled:opacity-60 sm:h-11 cursor-pointer"
            >
              {busyAction === 'sso' ? (
                <LoaderCircle size={16} className="animate-spin" />
              ) : (
                <ArrowRight size={16} aria-hidden="true" />
              )}
              Study Quest にログインして続ける
            </button>

            <Link
              href="/"
              className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-card-subtle/75 px-4 text-xs font-semibold text-muted transition hover:bg-card-subtle hover:text-ink"
            >
              <ArrowLeft size={14} aria-hidden="true" />
              studynote に戻る
            </Link>
          </div>
        ) : sessionUser && sqAccount && !sqAccount.linked ? (
          <div className="space-y-3">
            {!showCreateForm ? (
              <>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => {
                    setError('');
                    setShowCreateForm(true);
                  }}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary-fill px-4 text-sm font-semibold text-white transition hover:bg-primary-hover active:scale-[0.99] disabled:opacity-60 sm:h-11 cursor-pointer"
                >
                  <UserPlus size={16} aria-hidden="true" />
                  リンク済みの Study Quest アカウントを作成
                </button>

                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void startHandoff('link', { intent: 'link_existing' })}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-line bg-card px-4 text-sm font-semibold text-ink transition hover:bg-card-subtle active:scale-[0.99] disabled:opacity-60 sm:h-11 cursor-pointer"
                >
                  {busyAction === 'link' ? (
                    <LoaderCircle size={16} className="animate-spin" />
                  ) : (
                    <Link2 size={16} aria-hidden="true" />
                  )}
                  既存の Study Quest アカウントとリンク
                </button>
              </>
            ) : (
              <form
                onSubmit={handleCreateSubmit}
                className="space-y-3.5 rounded-2xl border border-line bg-card-subtle/50 p-4"
              >
                <div className="flex items-center justify-between">
                  <p className="m-0 text-xs font-bold text-ink">
                    リンク済みの Study Quest アカウントを作成
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateForm(false);
                      setError('');
                    }}
                    className="text-[11px] font-semibold text-muted hover:text-ink cursor-pointer"
                  >
                    閉じる
                  </button>
                </div>

                <div>
                  <label htmlFor="sso-sq-name" className="mb-1 block text-[11px] font-bold text-muted">
                    表示名
                  </label>
                  <input
                    id="sso-sq-name"
                    type="text"
                    maxLength={30}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="表示名"
                    className="h-10 w-full rounded-xl border border-line bg-card px-3 text-sm text-ink outline-none focus:border-primary"
                    required
                  />
                </div>

                <div>
                  <p className="m-0 mb-1.5 text-[11px] font-bold text-muted">学年</p>
                  <div className="flex flex-wrap gap-1.5">
                    {GRADE_OPTIONS.map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setGrade(g)}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                          grade === g
                            ? 'bg-primary text-white'
                            : 'border border-line bg-card text-muted hover:text-ink'
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="sso-sq-class" className="mb-1 block text-[11px] font-bold text-muted">
                    クラス（任意）
                  </label>
                  <div className="mb-1.5 flex flex-wrap gap-1.5">
                    {CLASS_PRESETS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setClassName(`${c}組`)}
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold transition cursor-pointer ${
                          className === `${c}組`
                            ? 'bg-primary text-white'
                            : 'border border-line bg-card text-muted hover:text-ink'
                        }`}
                      >
                        {c}組
                      </button>
                    ))}
                  </div>
                  <input
                    id="sso-sq-class"
                    type="text"
                    maxLength={20}
                    value={className}
                    onChange={(e) => setClassName(e.target.value)}
                    placeholder="例: 2組 / A組"
                    className="h-9 w-full rounded-xl border border-line bg-card px-3 text-xs text-ink outline-none focus:border-primary"
                  />
                </div>

                <div>
                  <label htmlFor="sso-sq-school" className="mb-1 block text-[11px] font-bold text-muted">
                    学校名（任意）
                  </label>
                  <input
                    id="sso-sq-school"
                    type="text"
                    maxLength={40}
                    value={school}
                    onChange={(e) => setSchool(e.target.value)}
                    placeholder="学校名"
                    className="h-9 w-full rounded-xl border border-line bg-card px-3 text-xs text-ink outline-none focus:border-primary"
                  />
                </div>

                <div>
                  <p className="m-0 mb-1.5 text-[11px] font-bold text-muted">公開範囲</p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {VISIBILITY_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setVisibility(opt.value)}
                        className={`rounded-xl py-1.5 text-[11px] font-bold transition cursor-pointer ${
                          visibility === opt.value
                            ? 'bg-primary text-white'
                            : 'border border-line bg-card text-muted hover:text-ink'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5 pt-0.5">
                  {sessionUser.avatarUrl && (
                    <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
                      <input
                        type="checkbox"
                        checked={inheritAvatar}
                        onChange={(e) => setInheritAvatar(e.target.checked)}
                        className="rounded border-line accent-primary"
                      />
                      <span>現在のアイコン画像を引き継ぐ</span>
                    </label>
                  )}
                  {sessionUser.email && (
                    <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
                      <input
                        type="checkbox"
                        checked={useEmail}
                        onChange={(e) => setUseEmail(e.target.checked)}
                        className="rounded border-line accent-primary"
                      />
                      <span className="truncate">メールアドレスを引き継ぐ（{sessionUser.email}）</span>
                    </label>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={busyAction !== null || !displayName.trim()}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary-fill px-4 text-sm font-semibold text-white transition hover:bg-primary-hover disabled:opacity-60 cursor-pointer"
                >
                  {busyAction === 'create' ? (
                    <LoaderCircle size={16} className="animate-spin" />
                  ) : (
                    <UserPlus size={15} aria-hidden="true" />
                  )}
                  {busyAction === 'create' ? '準備中…' : '作成して Study Quest へ進む'}
                </button>
              </form>
            )}

            <Link
              href="/"
              className="mt-2 flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-card-subtle/75 px-4 text-xs font-semibold text-muted transition hover:bg-card-subtle hover:text-ink"
            >
              <ArrowLeft size={14} aria-hidden="true" />
              studynote に戻る
            </Link>
          </div>
        ) : (
          <Link
            href="/"
            className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-card-subtle/75 px-4 text-xs font-semibold text-muted transition hover:bg-card-subtle hover:text-ink"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            studynote に戻る
          </Link>
        )}
      </div>
    </div>
  );
}

export default function StudyQuestSsoPage() {
  return (
    <Suspense fallback={<PageLoadingView label="アカウント連携を確認しています" />}>
      <StudyQuestSsoContent />
    </Suspense>
  );
}
