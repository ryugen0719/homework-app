'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, ArrowLeft } from 'lucide-react';
import PageLoadingView from '../../../components/PageLoadingView';

function sanitizeNextPath(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return '/';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return '/';
  }
  return trimmed;
}

function StudyQuestCallbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const startedRef = useRef(false);
  const mountedRef = useRef(true);
  const [initialParams] = useState(() => ({
    code: searchParams.get('code')?.trim() || '',
    state: searchParams.get('state')?.trim() || '',
  }));
  const [error, setError] = useState(() =>
    !initialParams.code || !initialParams.state
      ? '認証情報が不足しています。もう一度 Study Quest からログインをやり直してください。'
      : ''
  );

  useEffect(() => {
    mountedRef.current = true;
    const cleanup = () => {
      mountedRef.current = false;
    };

    if (startedRef.current) return cleanup;
    startedRef.current = true;

    // Strip OAuth params from URL immediately so code/state never linger in history or referrers.
    if (typeof window !== 'undefined' && window.location.search) {
      window.history.replaceState(null, '', '/auth/studyquest');
    }

    const { code, state } = initialParams;
    if (!code || !state) {
      return cleanup;
    }

    fetch('/api/auth/studyquest/callback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, state }),
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          next?: string;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || 'Study Quest ログインに失敗しました。');
        }
        return data;
      })
      .then((data) => {
        if (!mountedRef.current) return;
        const safeNext = sanitizeNextPath(data.next);
        router.replace(safeNext);
      })
      .catch((err) => {
        if (!mountedRef.current) return;
        setError(err instanceof Error ? err.message : 'Study Quest ログイン処理でエラーが発生しました。');
      });

    return cleanup;
  }, [router, initialParams]);

  if (!error) {
    return <PageLoadingView label="Study Quest でログインしています" />;
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 text-ink">
      <div className="w-full max-w-[400px] rounded-[24px] bg-card-elevated p-6 text-center shadow-[0_16px_48px_-24px_rgba(15,23,42,0.18)] sm:p-7">
        <div className="mx-auto mb-4 grid size-12 place-items-center rounded-2xl bg-error-soft text-error-ink">
          <AlertCircle size={24} aria-hidden="true" />
        </div>
        <h1 className="m-0 text-lg font-extrabold tracking-tight text-ink">
          ログインを完了できませんでした
        </h1>
        <p className="m-0 mt-2 text-xs leading-relaxed text-muted">{error}</p>
        <Link
          href="/login"
          className="mt-5 inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-primary-fill px-4 text-sm font-semibold text-white transition hover:bg-primary-hover active:scale-[0.99]"
        >
          <ArrowLeft size={15} aria-hidden="true" />
          ログイン画面に戻る
        </Link>
      </div>
    </div>
  );
}

export default function StudyQuestCallbackPage() {
  return (
    <Suspense fallback={<PageLoadingView label="Study Quest でログインしています" />}>
      <StudyQuestCallbackContent />
    </Suspense>
  );
}
