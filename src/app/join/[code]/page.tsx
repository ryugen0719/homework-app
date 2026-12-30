'use client';

import { Suspense, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { AlertCircle, ArrowRight, CheckCircle2, LoaderCircle, Users } from 'lucide-react';
import LoginView, { type InvitePreview } from '../../LoginView';

interface SessionInfo {
  authenticated: boolean;
  user?: {
    accountId: string;
    displayName: string;
  };
  group?: {
    id: string;
    name: string;
  };
}

function JoinInviteContent() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const code = String(params?.code || '').trim().toUpperCase();

  const [loading, setLoading] = useState(true);
  const [invite, setInvite] = useState<InvitePreview | null>(null);
  const [session, setSession] = useState<SessionInfo>({ authenticated: false });
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch(`/api/groups?inviteCode=${encodeURIComponent(code)}`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : { valid: false }))
        .catch(() => ({ valid: false })),
      fetch('/api/auth/session', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : { authenticated: false }))
        .catch(() => ({ authenticated: false })),
    ]).then(([inviteData, sessionData]) => {
      if (!active) return;
      setInvite(inviteData as InvitePreview);
      setSession(sessionData as SessionInfo);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [code]);

  async function handleJoin() {
    setJoining(true);
    setError('');
    try {
      const res = await fetch('/api/groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'join',
          inviteCode: code,
          confirmSwitch: true,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || '自習室に参加できませんでした。');
        return;
      }
      router.push('/');
    } catch {
      setError('通信エラーが発生しました。');
    } finally {
      setJoining(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-sm text-muted">
        <LoaderCircle size={18} className="mr-2 animate-spin" />
        招待情報を確認しています...
      </div>
    );
  }

  if (!invite?.valid || invite.expired || invite.isFull) {
    const title = !invite?.valid
      ? '招待リンクが見つかりません'
      : invite.expired
        ? '招待リンクの有効期限が切れています'
        : 'この自習室は満員です';
    const desc = !invite?.valid
      ? 'コードが間違っているか、すでに再発行された可能性があります。'
      : invite.expired
        ? 'オーナーに新しい招待リンクの発行をお願いしてください。'
        : `この自習室は最大${invite.maxMembers}人に達しています。`;

    return (
      <main className="flex min-h-screen items-center justify-center bg-canvas px-4 py-12">
        <div className="w-full max-w-md rounded-2xl border border-line bg-card-elevated p-8 text-center shadow-lg">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-error/30 bg-error-soft text-error-ink">
            <AlertCircle size={24} />
          </div>
          <h1 className="text-lg font-bold text-ink">{title}</h1>
          <p className="mt-2 text-sm text-muted">{desc}</p>
          <Link
            href="/"
            className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-primary-fill px-5 py-2.5 text-sm font-semibold text-white transition hover:opacity-90"
          >
            トップへ戻る
            <ArrowRight size={15} />
          </Link>
        </div>
      </main>
    );
  }

  if (!session.authenticated) {
    return (
      <LoginView
        inviteCode={code}
        invitePreview={invite}
        onAuthenticated={() => {
          router.push('/');
        }}
      />
    );
  }

  const alreadyJoined = session.group?.id === invite.groupId;

  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-line bg-card-elevated p-8 shadow-lg">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
          {alreadyJoined ? <CheckCircle2 size={24} /> : <Users size={24} />}
        </div>

        <h1 className="text-center text-xl font-bold text-ink">
          {alreadyJoined ? '参加済みの自習室です' : `「${invite.groupName}」に招待されています`}
        </h1>
        <p className="mt-2 text-center text-sm text-muted">
          {alreadyJoined
            ? 'すでにこの自習室のメンバーとして参加しています。'
            : `${invite.ownerName} の自習室（${invite.memberCount} / ${invite.maxMembers} 人）`}
        </p>

        {error && (
          <div className="mt-4 rounded-xl border border-error/30 bg-error-soft px-3 py-2 text-xs text-error-ink">
            {error}
          </div>
        )}

        {alreadyJoined ? (
          <Link
            href="/"
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-primary-fill px-5 py-2.5 text-sm font-semibold text-white transition hover:opacity-90"
          >
            自習室を開く
            <ArrowRight size={15} />
          </Link>
        ) : (
          <div className="mt-6 space-y-3">
            {session.group?.name && (
              <p className="rounded-xl border border-line bg-canvas px-3 py-2 text-xs text-muted">
                現在の自習室「{session.group.name}」から移動します。自分の勉強記録や2F個室はそのまま引き継がれます。
              </p>
            )}
            <button
              type="button"
              onClick={() => void handleJoin()}
              disabled={joining}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary-fill px-5 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-60"
            >
              {joining && <LoaderCircle size={16} className="animate-spin" />}
              この自習室に参加する
            </button>
            <Link
              href="/"
              className="block w-full py-1.5 text-center text-xs text-muted transition hover:text-ink"
            >
              今は参加せず戻る
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}

export default function JoinInvitePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-canvas text-sm text-muted">
          <LoaderCircle size={18} className="mr-2 animate-spin" />
          招待情報を確認しています...
        </div>
      }
    >
      <JoinInviteContent />
    </Suspense>
  );
}
