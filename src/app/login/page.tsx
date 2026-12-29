'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import LoginView, {
  type SavedAccountSummary,
  type SessionPayloadResponse,
} from '../LoginView';
import StudyRoomLoader from '../../components/study-room/StudyRoomLoader';

export default function LoginPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [addAccountMode, setAddAccountMode] = useState(false);
  const [savedAccounts, setSavedAccounts] = useState<SavedAccountSummary[]>([]);

  useEffect(() => {
    let active = true;
    const isAddMode =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('mode') === 'add';
    fetch('/api/auth/session', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : { authenticated: false }))
      .then((data: SessionPayloadResponse) => {
        if (!active) return;
        setAddAccountMode(isAddMode);
        if (Array.isArray(data?.accounts)) {
          setSavedAccounts(data.accounts);
        }
        if (data?.authenticated && !isAddMode) {
          router.replace('/');
          return;
        }
        setChecking(false);
      })
      .catch(() => {
        if (active) {
          setAddAccountMode(isAddMode);
          setChecking(false);
        }
      });
    return () => {
      active = false;
    };
  }, [router]);

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
        <StudyRoomLoader variant="preview" label="認証状態を確認しています" />
      </div>
    );
  }

  return (
    <LoginView
      addAccountMode={addAccountMode}
      savedAccounts={savedAccounts}
      onAuthenticated={() => {
        router.replace('/');
      }}
    />
  );
}
