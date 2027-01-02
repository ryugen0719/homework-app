'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import LoginView, {
  type SavedAccountSummary,
  type SessionPayloadResponse,
} from '../LoginView';
import PageLoadingView from '../../components/PageLoadingView';

function sanitizeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) {
    return '/';
  }
  return raw;
}

function LoginPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isAddMode = searchParams.get('mode') === 'add';
  const safeNext = sanitizeNextPath(searchParams.get('next'));

  const [checking, setChecking] = useState(true);
  const [redirecting, setRedirecting] = useState(false);
  const [savedAccounts, setSavedAccounts] = useState<SavedAccountSummary[]>([]);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/session', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : { authenticated: false }))
      .then((data: SessionPayloadResponse) => {
        if (!active) return;
        if (Array.isArray(data?.accounts)) {
          setSavedAccounts(data.accounts);
        }
        if (data?.authenticated && !isAddMode) {
          setRedirecting(true);
          router.replace(safeNext);
          return;
        }
        setChecking(false);
      })
      .catch(() => {
        if (active) {
          setChecking(false);
        }
      });
    return () => {
      active = false;
    };
  }, [router, isAddMode, safeNext]);

  if (redirecting) {
    return <PageLoadingView label={safeNext === '/' ? 'ホームへ移動しています' : '元の画面へ移動しています'} />;
  }

  if (checking) {
    return <PageLoadingView label="認証状態を確認しています" />;
  }

  return (
    <LoginView
      addAccountMode={isAddMode}
      nextPath={safeNext}
      savedAccounts={savedAccounts}
      onAuthenticated={() => {
        setRedirecting(true);
        router.replace(safeNext);
      }}
    />
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<PageLoadingView label="認証状態を確認しています" />}>
      <LoginPageContent />
    </Suspense>
  );
}
