'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import LoginView, { type SessionPayloadResponse } from '../LoginView';
import StudyRoomLoader from '../../components/study-room/StudyRoomLoader';

export default function LoginPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/session', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : { authenticated: false }))
      .then((data: SessionPayloadResponse) => {
        if (!active) return;
        if (data?.authenticated) {
          router.replace('/');
          return;
        }
        setChecking(false);
      })
      .catch(() => {
        if (active) setChecking(false);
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
      onAuthenticated={() => {
        router.replace('/');
      }}
    />
  );
}
