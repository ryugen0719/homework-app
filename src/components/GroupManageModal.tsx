'use client';

import { useCallback, useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  Check,
  Copy,
  Crown,
  KeyRound,
  Link2,
  LoaderCircle,
  LogOut,
  RefreshCw,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import StudentAvatar from './StudentAvatar';
import ConfirmDialog from './ConfirmDialog';

interface GroupMemberRow {
  studentId: string;
  displayName: string;
  color: string;
  icon: string;
  avatarUrl?: string;
  isOwner: boolean;
  isMe: boolean;
  joinedAt: string;
}

interface GroupDetail {
  id: string;
  name: string;
  ownerId: string;
  isOwner: boolean;
  inviteCode: string;
  inviteExpiresAt: string | null;
  maxMembers: number;
  memberCount: number;
  members: GroupMemberRow[];
}

interface LegacyRecoveryAccountRow {
  id: string;
  displayName: string;
  color: string;
  icon: string;
  avatarUrl: string;
  hasActiveCode: boolean;
  codeExpiresAt: string | null;
}

interface GroupManageModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onGroupChanged?: () => Promise<void> | void;
}

export default function GroupManageModal({
  open,
  onOpenChange,
  onGroupChanged,
}: GroupManageModalProps) {
  const [group, setGroup] = useState<GroupDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState('');
  const [roomNameDraft, setRoomNameDraft] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [copiedKey, setCopiedKey] = useState<'url' | 'code' | null>(null);
  const [error, setError] = useState('');

  const [confirmSwitch, setConfirmSwitch] = useState<{
    inviteCode: string;
    currentGroupName: string;
    targetGroupName: string;
  } | null>(null);
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);
  const [confirmKickMember, setConfirmKickMember] = useState<GroupMemberRow | null>(null);
  const [legacyAccounts, setLegacyAccounts] = useState<LegacyRecoveryAccountRow[]>([]);
  const [issuedCodes, setIssuedCodes] = useState<Record<string, { code: string; expiresAt: string }>>({});
  const [copiedLegacyId, setCopiedLegacyId] = useState<string | null>(null);

  const fetchGroup = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/groups', { cache: 'no-store' });
      const data = (await res.json().catch(() => ({}))) as { group?: GroupDetail; error?: string };
      if (!res.ok || !data.group) {
        setError(data.error || '自習室情報を読み込めませんでした。');
        return;
      }
      setGroup(data.group);
      setRoomNameDraft(data.group.name);
    } catch {
      setError('通信エラーが発生しました。');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    let active = true;
    Promise.all([
      fetch('/api/groups', { cache: 'no-store' }).then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as { group?: GroupDetail; error?: string };
        return { ok: res.ok, data };
      }),
      fetch('/api/auth/legacy-recovery-code', { cache: 'no-store' })
        .then(async (res) => {
          const data = (await res.json().catch(() => ({}))) as {
            canManage?: boolean;
            accounts?: LegacyRecoveryAccountRow[];
          };
          return { ok: res.ok, data };
        })
        .catch(() => ({ ok: false, data: { canManage: false, accounts: [] as LegacyRecoveryAccountRow[] } })),
    ])
      .then(([groupRes, legacyRes]) => {
        if (!active) return;
        if (!groupRes.ok || !groupRes.data.group) {
          setError(groupRes.data.error || '自習室情報を読み込めませんでした。');
          return;
        }
        setGroup(groupRes.data.group);
        setRoomNameDraft(groupRes.data.group.name);
        setError('');
        setLegacyAccounts(
          legacyRes.ok && legacyRes.data.canManage && Array.isArray(legacyRes.data.accounts)
            ? legacyRes.data.accounts
            : []
        );
      })
      .catch(() => {
        if (active) setError('通信エラーが発生しました。');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  const inviteUrl =
    typeof window !== 'undefined' && group?.inviteCode
      ? `${window.location.origin}/join/${group.inviteCode}`
      : '';

  async function copyText(text: string, key: 'url' | 'code') {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast.success(key === 'url' ? '招待URLをコピーしました' : '招待コードをコピーしました');
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      toast.error('コピーに失敗しました');
    }
  }

  async function handleRename(e: React.FormEvent) {
    e.preventDefault();
    if (!roomNameDraft.trim() || !group?.isOwner) return;
    setBusyAction('rename');
    setError('');
    try {
      const res = await fetch('/api/groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'rename', name: roomNameDraft.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { name?: string; error?: string };
      if (!res.ok) {
        setError(data.error || '名前を変更できませんでした。');
        return;
      }
      toast.success('自習室名を更新しました');
      await fetchGroup();
      await onGroupChanged?.();
    } finally {
      setBusyAction('');
    }
  }

  async function handleRegenerateInvite() {
    setBusyAction('regen');
    setError('');
    try {
      const res = await fetch('/api/groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'regenerate-invite' }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || '招待コードを再発行できませんでした。');
        return;
      }
      toast.success('新しい招待コードを発行しました');
      await fetchGroup();
    } finally {
      setBusyAction('');
    }
  }

  async function handleIssueLegacyCode(accountId: string) {
    setBusyAction(`legacy:${accountId}`);
    setError('');
    try {
      const res = await fetch('/api/auth/legacy-recovery-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ legacyStudentId: accountId }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        code?: string;
        expiresAt?: string;
        error?: string;
      };
      if (!res.ok || !data.code || !data.expiresAt) {
        setError(data.error || '引き継ぎコードを発行できませんでした。');
        return;
      }
      setIssuedCodes((prev) => ({
        ...prev,
        [accountId]: { code: data.code!, expiresAt: data.expiresAt! },
      }));
      setLegacyAccounts((prev) =>
        prev.map((acc) =>
          acc.id === accountId
            ? { ...acc, hasActiveCode: true, codeExpiresAt: data.expiresAt! }
            : acc
        )
      );
      toast.success('引き継ぎコードを発行しました');
    } catch {
      setError('通信エラーが発生しました。');
    } finally {
      setBusyAction('');
    }
  }

  async function copyLegacyCode(accountId: string, code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedLegacyId(accountId);
      toast.success('引き継ぎコードをコピーしました');
      setTimeout(() => setCopiedLegacyId((prev) => (prev === accountId ? null : prev)), 1800);
    } catch {
      toast.error('コピーに失敗しました');
    }
  }

  async function performJoin(code: string, confirmed: boolean) {
    setBusyAction('join');
    setError('');
    try {
      const res = await fetch('/api/groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'join',
          inviteCode: code,
          confirmSwitch: confirmed,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
        currentGroupName?: string;
        targetGroupName?: string;
      };
      if (res.status === 409 && data.code === 'CONFIRM_SWITCH') {
        setConfirmSwitch({
          inviteCode: code,
          currentGroupName: data.currentGroupName || '現在の自習室',
          targetGroupName: data.targetGroupName || '新しい自習室',
        });
        return;
      }
      if (!res.ok) {
        setError(data.error || '自習室に参加できませんでした。');
        return;
      }
      setJoinCode('');
      setConfirmSwitch(null);
      toast.success('自習室に参加しました');
      await fetchGroup();
      await onGroupChanged?.();
    } finally {
      setBusyAction('');
    }
  }

  async function handleLeave() {
    setBusyAction('leave');
    setError('');
    try {
      const res = await fetch('/api/groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'leave' }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || '退出に失敗しました。');
        return;
      }
      setConfirmLeaveOpen(false);
      toast.success('新しいマイ自習室を作成して移動しました');
      await fetchGroup();
      await onGroupChanged?.();
    } finally {
      setBusyAction('');
    }
  }

  async function handleKick(member: GroupMemberRow) {
    setBusyAction(`kick:${member.studentId}`);
    setError('');
    try {
      const res = await fetch('/api/groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'kick', memberId: member.studentId }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || 'メンバーの退出処理に失敗しました。');
        return;
      }
      setConfirmKickMember(null);
      toast.success(`${member.displayName} を自習室から退出させました`);
      await fetchGroup();
      await onGroupChanged?.();
    } finally {
      setBusyAction('');
    }
  }

  const expiryLabel = group?.inviteExpiresAt
    ? new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(group.inviteExpiresAt))
    : null;

  return (
    <>
      <Dialog.Root open={open} onOpenChange={onOpenChange}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[88vh] w-[min(94vw,480px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-line bg-card-elevated p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-primary-soft text-primary">
                  <Users size={18} />
                </span>
                <div>
                  <Dialog.Title className="text-base font-bold text-ink">
                    自習室・友達招待
                  </Dialog.Title>
                  <Dialog.Description className="text-xs text-muted">
                    最大4人まで同じ3D自習室に集まれます
                  </Dialog.Description>
                </div>
              </div>
              <Dialog.Close className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted transition hover:bg-canvas hover:text-ink">
                <X size={18} />
              </Dialog.Close>
            </div>

            {error && (
              <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-200">
                {error}
              </div>
            )}

            {loading || !group ? (
              <div className="flex items-center justify-center py-12 text-sm text-muted">
                <LoaderCircle size={18} className="mr-2 animate-spin" />
                読み込み中...
              </div>
            ) : (
              <div className="space-y-5">
                {/* Room Name */}
                <section className="rounded-xl border border-line bg-canvas/60 p-3.5">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold text-muted">自習室名</span>
                    <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                      {group.memberCount} / {group.maxMembers} 人
                    </span>
                  </div>
                  {group.isOwner ? (
                    <form onSubmit={handleRename} className="flex gap-2">
                      <input
                        type="text"
                        maxLength={24}
                        value={roomNameDraft}
                        onChange={(e) => setRoomNameDraft(e.target.value)}
                        className="min-w-0 flex-1 rounded-lg border border-line bg-card-elevated px-3 py-1.5 text-sm text-ink outline-none focus:border-primary"
                      />
                      <button
                        type="submit"
                        disabled={busyAction === 'rename' || roomNameDraft.trim() === group.name}
                        className="rounded-lg bg-primary-fill px-3 py-1.5 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
                      >
                        保存
                      </button>
                    </form>
                  ) : (
                    <p className="text-sm font-semibold text-ink">{group.name}</p>
                  )}
                </section>

                {/* Invite Share */}
                <section className="space-y-2.5 rounded-xl border border-line bg-canvas/60 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                      <UserPlus size={14} className="text-primary" />
                      友達を招待
                    </span>
                    {expiryLabel && (
                      <span className="text-[11px] text-muted">期限: {expiryLabel} まで</span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-line bg-card-elevated px-3 py-2 text-xs text-muted">
                      <Link2 size={14} className="shrink-0" />
                      <span className="truncate font-mono">{inviteUrl}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void copyText(inviteUrl, 'url')}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-primary-fill px-3 py-2 text-xs font-semibold text-white transition hover:opacity-90"
                    >
                      {copiedKey === 'url' ? <Check size={14} /> : <Copy size={14} />}
                      URL
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-muted">招待コード</span>
                      <code className="rounded-lg border border-line bg-card-elevated px-2.5 py-1 text-sm font-bold tracking-widest text-ink">
                        {group.inviteCode}
                      </code>
                      <button
                        type="button"
                        onClick={() => void copyText(group.inviteCode, 'code')}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-line bg-card-elevated text-muted transition hover:text-ink"
                        aria-label="招待コードをコピー"
                      >
                        {copiedKey === 'code' ? <Check size={13} /> : <Copy size={13} />}
                      </button>
                    </div>

                    {group.isOwner && (
                      <button
                        type="button"
                        onClick={() => void handleRegenerateInvite()}
                        disabled={busyAction === 'regen'}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-muted transition hover:text-ink"
                      >
                        <RefreshCw
                          size={12}
                          className={busyAction === 'regen' ? 'animate-spin' : ''}
                        />
                        再発行
                      </button>
                    )}
                  </div>
                </section>

                {/* Members */}
                <section className="space-y-2">
                  <h3 className="text-xs font-semibold text-muted">メンバー</h3>
                  <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-canvas/40">
                    {group.members.map((m) => (
                      <div
                        key={m.studentId}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <StudentAvatar
                            name={m.displayName}
                            color={m.color}
                            avatarUrl={m.avatarUrl}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-ink">
                              {m.displayName}
                              {m.isMe && (
                                <span className="ml-1.5 text-[11px] text-muted">(自分)</span>
                              )}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          {m.isOwner && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                              <Crown size={11} />
                              オーナー
                            </span>
                          )}
                          {group.isOwner && !m.isMe && (
                            <button
                              type="button"
                              onClick={() => setConfirmKickMember(m)}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted transition hover:bg-rose-500/10 hover:text-rose-600"
                              aria-label={`${m.displayName} を退出させる`}
                            >
                              <UserMinus size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Legacy recovery codes (owner / admin only) */}
                {legacyAccounts.length > 0 && (
                  <section className="space-y-2 border-t border-line pt-4">
                    <div>
                      <h3 className="text-xs font-semibold text-muted">
                        パスワードを忘れた旧アカウントの引き継ぎ
                      </h3>
                      <p className="mt-0.5 text-[11px] text-muted">
                        パスワードが分からないメンバー向けに、24時間有効・1回限りの引き継ぎコードを発行できます。
                      </p>
                    </div>
                    <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-canvas/40">
                      {legacyAccounts.map((acc) => {
                        const issued = issuedCodes[acc.id];
                        const isBusy = busyAction === `legacy:${acc.id}`;
                        return (
                          <div key={acc.id} className="space-y-2 px-3.5 py-2.5">
                            <div className="flex items-center justify-between gap-2.5">
                              <div className="flex min-w-0 items-center gap-2.5">
                                <StudentAvatar
                                  name={acc.displayName}
                                  color={acc.color}
                                  avatarUrl={acc.avatarUrl}
                                  size="sm"
                                />
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-medium text-ink">
                                    {acc.displayName}
                                  </p>
                                  {acc.hasActiveCode && (
                                    <span className="inline-flex items-center rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                      発行済み
                                    </span>
                                  )}
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={Boolean(busyAction)}
                                onClick={() => void handleIssueLegacyCode(acc.id)}
                                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-card-elevated px-2.5 py-1.5 text-[11px] font-semibold text-ink transition hover:bg-primary-soft hover:text-primary disabled:opacity-50 cursor-pointer"
                              >
                                {isBusy ? (
                                  <LoaderCircle size={12} className="animate-spin" />
                                ) : (
                                  <KeyRound size={12} />
                                )}
                                <span>{acc.hasActiveCode ? '再発行' : 'コード発行'}</span>
                              </button>
                            </div>
                            {issued && (
                              <div className="flex items-center justify-between gap-2 rounded-lg bg-primary-soft/65 px-3 py-2">
                                <div className="min-w-0">
                                  <p className="m-0 font-mono text-sm font-extrabold tracking-widest text-ink">
                                    {issued.code}
                                  </p>
                                  <p className="m-0 text-[10px] text-muted">
                                    24時間有効・1回限り
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => void copyLegacyCode(acc.id, issued.code)}
                                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-card px-2.5 py-1.5 text-[11px] font-bold text-ink transition hover:bg-card-subtle cursor-pointer"
                                >
                                  {copiedLegacyId === acc.id ? (
                                    <Check size={12} />
                                  ) : (
                                    <Copy size={12} />
                                  )}
                                  <span>{copiedLegacyId === acc.id ? 'コピー済み' : 'コピー'}</span>
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Join another room */}
                <section className="space-y-2 border-t border-line pt-4">
                  <h3 className="text-xs font-semibold text-muted">
                    別の自習室に参加する
                  </h3>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (joinCode.trim()) void performJoin(joinCode.trim().toUpperCase(), false);
                    }}
                    className="flex gap-2"
                  >
                    <input
                      type="text"
                      maxLength={12}
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                      placeholder="6桁の招待コード"
                      className="min-w-0 flex-1 rounded-xl border border-line bg-canvas px-3 py-2 text-sm uppercase tracking-wider text-ink outline-none focus:border-primary"
                    />
                    <button
                      type="submit"
                      disabled={busyAction === 'join' || !joinCode.trim()}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-line bg-card-elevated px-3.5 py-2 text-xs font-semibold text-ink transition hover:border-primary hover:text-primary disabled:opacity-50"
                    >
                      {busyAction === 'join' && <LoaderCircle size={13} className="animate-spin" />}
                      参加
                    </button>
                  </form>
                  <p className="text-[11px] text-muted">
                    移動しても、自分の勉強記録・獲得アイテム・2F個室のレイアウトはそのまま保持されます。
                  </p>
                </section>

                {/* Leave */}
                <div className="flex justify-end border-t border-line pt-3">
                  <button
                    type="button"
                    onClick={() => setConfirmLeaveOpen(true)}
                    disabled={busyAction === 'leave'}
                    className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-600 transition hover:bg-rose-500/10"
                  >
                    <LogOut size={13} />
                    この自習室から退出する
                  </button>
                </div>
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <ConfirmDialog
        options={
          confirmSwitch
            ? {
                title: '自習室を移動しますか？',
                description: `「${confirmSwitch.currentGroupName}」から退出して「${confirmSwitch.targetGroupName}」へ参加します。自分の学習記録や2F個室は引き継がれます。`,
                confirmLabel: '移動する',
                cancelLabel: 'キャンセル',
                tone: 'primary',
                onConfirm: () => {
                  void performJoin(confirmSwitch.inviteCode, true);
                },
              }
            : null
        }
        busy={busyAction === 'join'}
        onClose={() => setConfirmSwitch(null)}
      />

      <ConfirmDialog
        options={
          confirmLeaveOpen
            ? {
                title: '自習室から退出しますか？',
                description:
                  '退出すると、新しい1人用のマイ自習室が作成されます。勉強記録やアイテムはすべて残ります。',
                confirmLabel: '退出する',
                cancelLabel: 'キャンセル',
                tone: 'danger',
                icon: 'logout',
                onConfirm: () => {
                  void handleLeave();
                },
              }
            : null
        }
        busy={busyAction === 'leave'}
        onClose={() => setConfirmLeaveOpen(false)}
      />

      <ConfirmDialog
        options={
          confirmKickMember
            ? {
                title: 'メンバーを退出させますか？',
                description: `${confirmKickMember.displayName} をこの自習室から退出させますか？`,
                confirmLabel: '退出させる',
                cancelLabel: 'キャンセル',
                tone: 'danger',
                onConfirm: () => {
                  void handleKick(confirmKickMember);
                },
              }
            : null
        }
        busy={Boolean(confirmKickMember && busyAction === `kick:${confirmKickMember.studentId}`)}
        onClose={() => setConfirmKickMember(null)}
      />
    </>
  );
}
