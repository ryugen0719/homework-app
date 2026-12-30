'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, LoaderCircle, RefreshCw } from 'lucide-react';
import StudentAvatar from './StudentAvatar';

export interface LegacyAccountOption {
  id: string;
  displayName: string;
  color: string;
  icon: string;
  avatarUrl: string;
}

interface LegacyAccountPickerProps {
  selectedId: string;
  onSelect: (account: LegacyAccountOption) => void;
  disabled?: boolean;
}

export default function LegacyAccountPicker({
  selectedId,
  onSelect,
  disabled = false,
}: LegacyAccountPickerProps) {
  const [accounts, setAccounts] = useState<LegacyAccountOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const onSelectRef = useRef(onSelect);
  const selectedIdRef = useRef(selectedId);

  useEffect(() => {
    onSelectRef.current = onSelect;
    selectedIdRef.current = selectedId;
  }, [onSelect, selectedId]);

  useEffect(() => {
    let active = true;

    fetch('/api/auth/migrate-legacy', { cache: 'no-store' })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as {
          accounts?: LegacyAccountOption[];
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || '一覧を読み込めませんでした。');
        }
        return Array.isArray(data.accounts) ? data.accounts : [];
      })
      .then((list) => {
        if (!active) return;
        setAccounts(list);
        setError('');
        if (list.length === 1 && !selectedIdRef.current) {
          onSelectRef.current(list[0]);
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        const message =
          err instanceof Error && err.message
            ? err.message
            : '一覧を読み込めませんでした。';
        setError(message);
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reloadKey]);

  function handleRetry() {
    setLoading(true);
    setError('');
    setReloadKey((k) => k + 1);
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-2xl bg-card-subtle/70 px-4 py-6 text-xs font-medium text-muted">
        <LoaderCircle size={15} className="animate-spin text-primary" aria-hidden="true" />
        <span>以前のアカウントを読み込み中…</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center gap-2.5 rounded-2xl bg-error-soft px-4 py-5 text-center">
        <p className="m-0 text-xs font-semibold text-error-ink">{error}</p>
        <button
          type="button"
          onClick={handleRetry}
          className="inline-flex items-center gap-1.5 rounded-full bg-card px-3.5 py-1.5 text-xs font-bold text-ink transition hover:bg-card-subtle cursor-pointer"
        >
          <RefreshCw size={12} aria-hidden="true" />
          <span>再読み込み</span>
        </button>
      </div>
    );
  }

  if (accounts.length === 0) {
    return (
      <div className="rounded-2xl bg-card-subtle/70 px-4 py-5 text-center text-xs leading-relaxed text-muted">
        引き継ぎできる以前のアカウントはありません（すべて引き継ぎ済みです）
      </div>
    );
  }

  return (
    <div
      role="radiogroup"
      aria-label="以前のアカウント一覧"
      className="max-h-[220px] space-y-1.5 overflow-y-auto pr-0.5"
    >
      {accounts.map((acc) => {
        const selected = acc.id === selectedId;
        return (
          <button
            key={acc.id}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onClick={() => onSelect(acc)}
            className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              selected
                ? 'bg-primary-soft/80 ring-2 ring-primary/40'
                : 'bg-card-subtle/75 hover:bg-card-subtle'
            }`}
          >
            <StudentAvatar
              avatarUrl={acc.avatarUrl}
              icon={acc.icon}
              color={acc.color}
              name={acc.displayName}
              size="sm"
              shape="circle"
            />
            <span className="min-w-0 flex-1 truncate text-sm font-bold text-ink">
              {acc.displayName}
            </span>
            <span
              className={`grid size-5 shrink-0 place-items-center rounded-full transition ${
                selected ? 'bg-primary-fill text-white' : 'bg-line/60 text-transparent'
              }`}
              aria-hidden="true"
            >
              <Check size={12} strokeWidth={3} />
            </span>
          </button>
        );
      })}
    </div>
  );
}
