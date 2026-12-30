'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import LoginView, {
  type SavedAccountSummary,
  type SessionPayloadResponse,
} from '../LoginView';
import PageLoadingView from '../../components/PageLoadingView';

function LoginPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isAddMode = searchParams.get('mode') === 'add';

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
          router.replace('/');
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
  }, [router, isAddMode]);

  if (redirecting) {
    return <PageLoadingView label="ホームへ移動しています" />;
  }

  if (checking) {
    return <PageLoadingView label="認証状態を確認しています" />;
  }

  return (
    <LoginView
      addAccountMode={isAddMode}
      savedAccounts={savedAccounts}
      onAuthenticated={() => {
        setRedirecting(true);
        router.replace('/');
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
