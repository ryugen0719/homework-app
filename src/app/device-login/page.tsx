'use client';
/* eslint-disable @next/next/no-img-element */

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  LoaderCircle,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';

interface DevicePreview {
  valid: boolean;
  expired?: boolean;
  deviceLabel?: string;
  expiresAt?: string;
}

function DeviceLoginContent() {
  const searchParams = useSearchParams();
  const initialCode = (searchParams.get('code') || '').replace(/\D+/g, '').slice(0, 6);

  const [authState, setAuthState] = useState<'loading' | 'unauthenticated' | 'authenticated'>('loading');
  const [userName, setUserName] = useState('');
  const [code, setCode] = useState(initialCode);
  const [preview, setPreview] = useState<DevicePreview | null>(null);
  const [checkedCode, setCheckedCode] = useState('');
  const [approving, setApproving] = useState(false);
  const [approvedDevice, setApprovedDevice] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/auth/session', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : { authenticated: false }))
      .then((data: { authenticated?: boolean; user?: { displayName?: string } }) => {
        if (!active) return;
        if (data.authenticated) {
          setAuthState('authenticated');
          setUserName(data.user?.displayName || '');
        } else {
          setAuthState('unauthenticated');
        }
      })
      .catch(() => {
        if (active) setAuthState('unauthenticated');
      });
    return () => {
      active = false;
    };
  }, []);

  const checking = authState === 'authenticated' && code.length === 6 && checkedCode !== code;

  useEffect(() => {
    if (authState !== 'authenticated' || code.length !== 6) {
      return;
    }
    let active = true;
    fetch(`/api/auth/device-login?code=${encodeURIComponent(code)}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : { valid: false }))
      .then((data: DevicePreview) => {
        if (!active) return;
        setPreview(data);
        setCheckedCode(code);
      })
      .catch(() => {
        if (!active) return;
        setPreview({ valid: false });
        setCheckedCode(code);
      });
    return () => {
      active = false;
    };
  }, [authState, code]);

  async function handleApprove() {
    if (code.length !== 6) return;
    setApproving(true);
    setError('');
    try {
      const res = await fetch('/api/auth/device-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'approve', code }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        deviceLabel?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || '承認に失敗しました。');
        return;
      }
      setApprovedDevice(data.deviceLabel || '別の端末');
    } catch {
      setError('通信エラーが発生しました。');
    } finally {
      setApproving(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-4 py-12 text-ink">
      <div className="w-full max-w-md rounded-3xl border border-line bg-card-elevated p-7 shadow-xl">
        <div className="mb-5 flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-[12px] border border-black/[0.06] bg-white shadow-sm dark:border-white/15">
            <img src="/logo.png" alt="" width={26} height={26} className="object-contain" />
          </span>
          <div>
            <h1 className="m-0 text-lg font-bold tracking-tight text-ink">別端末ログイン承認</h1>
            <p className="m-0 text-xs text-muted">studynote · ワンタイム認証</p>
          </div>
        </div>

        {authState === 'loading' ? (
          <div className="flex items-center justify-center py-10 text-sm text-muted">
            <LoaderCircle size={18} className="mr-2 animate-spin" />
            確認しています...
          </div>
        ) : authState === 'unauthenticated' ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-line bg-canvas p-4 text-sm leading-relaxed text-muted">
              先にこの端末でstudynoteにログインしてから、もう一度QRコードを読み取るかコードを入力してください。
            </div>
            <Link
              href="/login"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary-fill px-4 py-3 text-sm font-semibold text-white transition hover:opacity-95"
            >
              ログイン画面へ進む
              <ArrowRight size={16} />
            </Link>
          </div>
        ) : approvedDevice ? (
          <div className="space-y-4 text-center">
            <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-reward-soft text-reward-ink">
              <CheckCircle2 size={28} />
            </div>
            <div>
              <h2 className="m-0 text-lg font-bold text-ink">ログインを承認しました</h2>
              <p className="m-0 mt-1.5 text-sm text-muted">
                {approvedDevice} が数秒以内に「{userName}」としてログインされます。この画面は閉じて構いません。
              </p>
            </div>
            <Link
              href="/"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-line bg-card px-5 py-2.5 text-xs font-semibold text-ink transition hover:bg-card-subtle"
            >
              studynoteに戻る
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <label htmlFor="device-code-input" className="mb-1.5 block text-xs font-semibold text-ink">
                6桁のログインコード
              </label>
              <input
                id="device-code-input"
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={(e) => {
                  const next = e.target.value.replace(/\D+/g, '').slice(0, 6);
                  setCode(next);
                  setError('');
                  if (next.length < 6) {
                    setPreview(null);
                    setCheckedCode('');
                  }
                }}
                placeholder="123456"
                className="w-full rounded-xl border border-line bg-canvas px-4 py-3 text-center font-mono text-2xl font-bold tracking-[0.28em] text-ink outline-none focus:border-primary"
              />
            </div>

            {checking && (
              <p className="m-0 flex items-center justify-center gap-2 text-xs text-muted">
                <LoaderCircle size={13} className="animate-spin" />
                端末情報を確認中...
              </p>
            )}

            {!checking && preview && !preview.valid && (
              <div className="flex items-start gap-2.5 rounded-xl border border-error/30 bg-error-soft px-3.5 py-2.5 text-xs text-error-ink">
                <AlertCircle size={15} className="mt-0.5 shrink-0" />
                <span>
                  {preview.expired
                    ? 'このコードは有効期限が切れています。別端末で再発行してください。'
                    : '有効なログインコードが見つかりません。数字を確認してください。'}
                </span>
              </div>
            )}

            {!checking && preview?.valid && (
              <div className="space-y-3 rounded-2xl border border-primary/25 bg-primary-soft/60 p-4">
                <div className="flex items-center gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-card-elevated text-primary shadow-xs">
                    <Smartphone size={18} />
                  </span>
                  <div className="min-w-0">
                    <p className="m-0 text-sm font-bold text-ink">{preview.deviceLabel}</p>
                    <p className="m-0 text-xs text-muted">
                      「{userName}」としてログインをリクエスト中
                    </p>
                  </div>
                </div>
                <p className="m-0 flex items-start gap-1.5 text-[11px] leading-relaxed text-muted">
                  <ShieldCheck size={13} className="mt-0.5 shrink-0 text-primary" />
                  ご自身で操作している端末のみ承認してください。
                </p>
              </div>
            )}

            {error && (
              <p className="m-0 rounded-xl border border-error/30 bg-error-soft px-3.5 py-2.5 text-xs text-error-ink">
                {error}
              </p>
            )}

            <button
              type="button"
              disabled={!preview?.valid || approving}
              onClick={() => void handleApprove()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary-fill px-4 py-3 text-sm font-semibold text-white transition hover:opacity-95 disabled:opacity-50"
            >
              {approving && <LoaderCircle size={16} className="animate-spin" />}
              この端末のログインを承認
            </button>
          </div>
        )}
      </div>
    </main>
  );
}

export default function DeviceLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-canvas text-sm text-muted">
          <LoaderCircle size={18} className="mr-2 animate-spin" />
          読み込み中...
        </div>
      }
    >
      <DeviceLoginContent />
    </Suspense>
  );
}
