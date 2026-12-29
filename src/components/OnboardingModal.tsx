'use client';

import { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowRightLeft, Check, LoaderCircle, Sparkles } from 'lucide-react';
import { type SchoolLevel } from '../lib/subject-classifier';

const SCHOOL_LEVEL_OPTIONS: ReadonlyArray<{ id: SchoolLevel; label: string }> = [
  { id: 'junior_high', label: '中学生' },
  { id: 'high_school', label: '高校生' },
];

const THEME_COLORS = [
  '#0F6F65',
  '#2563EB',
  '#D97706',
  '#7C3AED',
  '#E11D48',
  '#059669',
  '#EA580C',
  '#DB2777',
];

interface OnboardingResult {
  migrated?: boolean;
  displayName?: string;
  restoredDaysCount?: number;
}

interface OnboardingModalProps {
  open: boolean;
  initialDisplayName: string;
  initialColor: string;
  initialSchoolLevel: SchoolLevel;
  onCompleted: (result?: OnboardingResult) => Promise<void> | void;
}

export default function OnboardingModal({
  open,
  initialDisplayName,
  initialColor,
  initialSchoolLevel,
  onCompleted,
}: OnboardingModalProps) {
  const [mode, setMode] = useState<'profile' | 'migrate'>('profile');
  const [displayName, setDisplayName] = useState(initialDisplayName || '');
  const [color, setColor] = useState(initialColor || THEME_COLORS[0]);
  const [schoolLevel, setSchoolLevel] = useState<SchoolLevel>(initialSchoolLevel || 'high_school');

  const [legacyName, setLegacyName] = useState('');
  const [legacyPassword, setLegacyPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = displayName.trim();
    if (!trimmed) {
      setError('ニックネームを入力してください。');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/students', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: trimmed.slice(0, 20),
          color,
          schoolLevel,
          onboardingCompleted: true,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || 'プロフィールを保存できませんでした。');
        return;
      }
      await onCompleted();
    } catch {
      setError('通信エラーが発生しました。');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMigrateLegacy(e: React.FormEvent) {
    e.preventDefault();
    if (!legacyName.trim() || !legacyPassword.trim()) {
      setError('以前の名前とパスワードを入力してください。');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/auth/migrate-legacy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          legacyName: legacyName.trim(),
          legacyPassword: legacyPassword.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        displayName?: string;
        restoredDaysCount?: number;
      };
      if (!res.ok) {
        setError(data.error || '旧アカウントを引き継げませんでした。');
        return;
      }
      await onCompleted({
        migrated: true,
        displayName: data.displayName,
        restoredDaysCount: data.restoredDaysCount,
      });
    } catch {
      setError('通信エラーが発生しました。');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog.Root open={open}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs" />
        <Dialog.Content
          onEscapeKeyDown={(e) => e.preventDefault()}
          onPointerDownOutside={(e) => e.preventDefault()}
          className="fixed left-1/2 top-1/2 z-50 w-[min(92vw,440px)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-line bg-card-elevated p-6 shadow-2xl"
        >
          <div className="mb-4 flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-primary-soft text-primary">
              {mode === 'profile' ? <Sparkles size={18} /> : <ArrowRightLeft size={18} />}
            </span>
            <div>
              <Dialog.Title className="text-lg font-bold text-ink">
                {mode === 'profile' ? 'はじめの設定' : '以前のアカウントを引き継ぐ'}
              </Dialog.Title>
              <Dialog.Description className="text-xs text-muted">
                {mode === 'profile'
                  ? '自習室で表示する名前とカラーを決めましょう'
                  : 'これまでの勉強記録と自習室アイテムをそのまま連携します'}
              </Dialog.Description>
            </div>
          </div>

          <div className="mb-4 grid grid-cols-2 rounded-xl bg-canvas p-1 border border-line/70">
            <button
              type="button"
              onClick={() => {
                setError('');
                setMode('profile');
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                mode === 'profile'
                  ? 'bg-card-elevated text-ink shadow-xs'
                  : 'text-muted hover:text-ink'
              }`}
            >
              はじめての方
            </button>
            <button
              type="button"
              onClick={() => {
                setError('');
                setMode('migrate');
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                mode === 'migrate'
                  ? 'bg-card-elevated text-ink shadow-xs'
                  : 'text-muted hover:text-ink'
              }`}
            >
              以前のアカウント
            </button>
          </div>

          {error && (
            <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-200">
              {error}
            </div>
          )}

          {mode === 'profile' ? (
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">
                  ニックネーム
                </label>
                <input
                  type="text"
                  maxLength={20}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="例: あおい"
                  className="w-full rounded-xl border border-line bg-canvas px-3.5 py-2.5 text-sm text-ink outline-none transition focus:border-primary"
                  required
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">
                  テーマカラー
                </label>
                <div className="flex flex-wrap gap-2">
                  {THEME_COLORS.map((hex) => {
                    const selected = color.toLowerCase() === hex.toLowerCase();
                    return (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setColor(hex)}
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-full border-2 transition ${
                          selected ? 'scale-110 border-ink' : 'border-transparent hover:scale-105'
                        }`}
                        style={{ backgroundColor: hex }}
                        aria-label={`カラー ${hex}`}
                      >
                        {selected && <Check size={14} className="text-white" strokeWidth={3} />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">
                  学年・区分
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {SCHOOL_LEVEL_OPTIONS.map((opt) => {
                    const active = schoolLevel === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSchoolLevel(opt.id)}
                        className={`rounded-xl border px-3 py-2 text-xs font-medium transition ${
                          active
                            ? 'border-primary bg-primary-soft text-primary'
                            : 'border-line bg-canvas text-muted hover:text-ink'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary-fill px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-95 disabled:opacity-60"
              >
                {submitting && <LoaderCircle size={16} className="animate-spin" />}
                <span>自習室をはじめる</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleMigrateLegacy} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">
                  以前ログインしていた名前
                </label>
                <input
                  type="text"
                  value={legacyName}
                  onChange={(e) => setLegacyName(e.target.value)}
                  placeholder="例: 生徒1"
                  className="w-full rounded-xl border border-line bg-canvas px-3.5 py-2.5 text-sm text-ink outline-none transition focus:border-primary"
                  required
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">
                  以前のパスワード
                </label>
                <input
                  type="password"
                  value={legacyPassword}
                  onChange={(e) => setLegacyPassword(e.target.value)}
                  placeholder="パスワード"
                  className="w-full rounded-xl border border-line bg-canvas px-3.5 py-2.5 text-sm text-ink outline-none transition focus:border-primary"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary-fill px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-95 disabled:opacity-60"
              >
                {submitting && <LoaderCircle size={16} className="animate-spin" />}
                <span>引き継いで続ける</span>
              </button>
            </form>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
