'use client';

import { useEffect, useState } from 'react';
import { Check, LoaderCircle, RotateCcw, Shirt, X } from 'lucide-react';
import VoxelAvatarPreview from '../VoxelAvatarPreview';
import { useModalBackgroundLock } from '../../hooks/useModalBackgroundLock';
import { playAppSound } from '../sounds';
import {
  AVATAR_HAIR_COLORS,
  AVATAR_HAIR_STYLES,
  AVATAR_OUTFIT_COLORS,
  AVATAR_OUTFIT_STYLES,
  AVATAR_SKIN_TONES,
  resolveAvatarConfig,
  type VoxelAvatarConfig,
} from '../../lib/avatar-config';

interface AvatarCustomizeModalProps {
  open: boolean;
  initialConfig?: VoxelAvatarConfig;
  onClose: () => void;
  onSaved: (nextConfig?: VoxelAvatarConfig, message?: string) => void;
  onSaveCustom?: (nextConfig: VoxelAvatarConfig | null) => Promise<void> | void;
}

export default function AvatarCustomizeModal({
  open,
  initialConfig,
  onClose,
  onSaved,
  onSaveCustom,
}: AvatarCustomizeModalProps) {
  const [avatarDraft, setAvatarDraft] = useState<VoxelAvatarConfig>(() =>
    resolveAvatarConfig(initialConfig, true, 0)
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setAvatarDraft(resolveAvatarConfig(initialConfig, true, 0));
      setError('');
    }
  }

  useModalBackgroundLock(open);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSave() {
    setSaving(true);
    setError('');
    try {
      if (onSaveCustom) {
        await onSaveCustom(avatarDraft);
        playAppSound('heart');
        onSaved(avatarDraft, 'キャラクターを更新しました');
        onClose();
        return;
      }
      const res = await fetch('/api/students', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ avatarConfig: avatarDraft }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || 'キャラクター設定を保存できませんでした。');
        return;
      }
      playAppSound('heart');
      onSaved(avatarDraft, 'キャラクターを更新しました');
      onClose();
    } catch {
      setError('通信エラーが発生しました。');
    } finally {
      setSaving(false);
    }
  }

  async function handleReset() {
    setSaving(true);
    setError('');
    try {
      if (onSaveCustom) {
        await onSaveCustom(null);
        playAppSound('unclasp');
        setAvatarDraft(resolveAvatarConfig(undefined, true, 0));
        onSaved(undefined, 'キャラクターを初期設定に戻しました');
        onClose();
        return;
      }
      const res = await fetch('/api/students', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ avatarConfig: null }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || '初期化できませんでした。');
        return;
      }
      playAppSound('unclasp');
      setAvatarDraft(resolveAvatarConfig(undefined, true, 0));
      onSaved(undefined, 'キャラクターを初期設定に戻しました');
      onClose();
    } catch {
      setError('通信エラーが発生しました。');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="avatar-customize-title"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-[440px] max-h-[88dvh] flex-col overflow-hidden rounded-[26px] bg-card-elevated shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 固定ヘッダー＋上部ピン留めキャラクタープレビュー */}
        <div className="shrink-0 bg-card-elevated pb-3 shadow-[0_8px_18px_-16px_rgba(15,23,42,0.28)] relative z-10">
          <div className="flex items-center justify-between gap-2 px-5 pt-4 pb-2">
            <div className="flex items-center gap-2">
              <span className="grid size-8 place-items-center rounded-xl bg-primary-soft text-primary">
                <Shirt size={16} />
              </span>
              <h2 id="avatar-customize-title" className="m-0 text-sm font-extrabold text-ink sm:text-base">
                キャラクター設定
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="閉じる"
              className="grid size-8 place-items-center rounded-full bg-card-subtle text-ink transition hover:bg-line/60 cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>

          <div
            data-testid="avatar-preview-pinned"
            className="mx-5 flex flex-col items-center justify-center rounded-2xl bg-card-subtle/75 py-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]"
          >
            <VoxelAvatarPreview config={avatarDraft} size={116} />
            <p className="m-0 mt-1.5 text-[11px] font-medium text-muted">
              3D自習室に表示されるアバター
            </p>
          </div>
        </div>

        {/* スクロール可能な編集オプション */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 pb-4 pt-3 space-y-4">
          {/* 髪型 */}
          <div>
            <p className="m-0 mb-1.5 text-[11px] font-bold text-muted">髪型</p>
            <div className="grid grid-cols-4 gap-1.5">
              {AVATAR_HAIR_STYLES.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setAvatarDraft((prev) => ({ ...prev, hairStyle: opt.value }))}
                  className={`truncate rounded-xl px-1 py-2 text-[11px] font-bold transition cursor-pointer ${
                    avatarDraft.hairStyle === opt.value
                      ? 'bg-primary-fill text-white shadow-subtle'
                      : 'bg-card-subtle text-ink hover:bg-line/45'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* 髪色 */}
          <div>
            <p className="m-0 mb-1.5 text-[11px] font-bold text-muted">髪の色</p>
            <div className="flex flex-wrap items-center gap-2">
              {AVATAR_HAIR_COLORS.map((c) => {
                const active = avatarDraft.hairColor.toUpperCase() === c.hex.toUpperCase();
                return (
                  <button
                    key={c.hex}
                    type="button"
                    aria-label={`髪の色: ${c.label}`}
                    onClick={() => setAvatarDraft((prev) => ({ ...prev, hairColor: c.hex }))}
                    className={`grid size-8 place-items-center rounded-full transition-transform cursor-pointer ${
                      active ? 'scale-110 ring-2 ring-primary ring-offset-2 ring-offset-card-elevated' : 'shadow-sm hover:scale-105'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  >
                    {active && <Check size={14} className="text-white drop-shadow" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 服装 */}
          <div>
            <p className="m-0 mb-1.5 text-[11px] font-bold text-muted">服装</p>
            <div className="grid grid-cols-4 gap-1.5">
              {AVATAR_OUTFIT_STYLES.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setAvatarDraft((prev) => ({ ...prev, outfitStyle: opt.value }))}
                  className={`truncate rounded-xl px-1 py-2 text-[11px] font-bold transition cursor-pointer ${
                    avatarDraft.outfitStyle === opt.value
                      ? 'bg-primary-fill text-white shadow-subtle'
                      : 'bg-card-subtle text-ink hover:bg-line/45'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* 服の色 */}
          <div>
            <p className="m-0 mb-1.5 text-[11px] font-bold text-muted">服の色</p>
            <div className="flex flex-wrap items-center gap-2">
              {AVATAR_OUTFIT_COLORS.map((c) => {
                const active = avatarDraft.outfitColor.toUpperCase() === c.hex.toUpperCase();
                return (
                  <button
                    key={c.hex}
                    type="button"
                    aria-label={`服の色: ${c.label}`}
                    onClick={() => setAvatarDraft((prev) => ({ ...prev, outfitColor: c.hex }))}
                    className={`grid size-8 place-items-center rounded-full transition-transform cursor-pointer ${
                      active ? 'scale-110 ring-2 ring-primary ring-offset-2 ring-offset-card-elevated' : 'shadow-sm hover:scale-105'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  >
                    {active && <Check size={14} className="text-white drop-shadow" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 肌の色 & メガネ */}
          <div className="flex items-center justify-between gap-3 pt-0.5">
            <div>
              <p className="m-0 mb-1.5 text-[11px] font-bold text-muted">肌の色</p>
              <div className="flex items-center gap-2">
                {AVATAR_SKIN_TONES.map((t) => {
                  const active = avatarDraft.skinTone === t.value;
                  return (
                    <button
                      key={t.value}
                      type="button"
                      aria-label={`肌の色: ${t.label}`}
                      onClick={() => setAvatarDraft((prev) => ({ ...prev, skinTone: t.value }))}
                      className={`grid size-8 place-items-center rounded-full transition-transform cursor-pointer ${
                        active ? 'scale-110 ring-2 ring-primary ring-offset-2 ring-offset-card-elevated' : 'shadow-sm hover:scale-105'
                      }`}
                      style={{ backgroundColor: t.hex }}
                    >
                      {active && <Check size={14} className="text-slate-800" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="text-right">
              <p className="m-0 mb-1.5 text-[11px] font-bold text-muted">メガネ</p>
              <button
                type="button"
                role="switch"
                aria-checked={avatarDraft.glasses}
                onClick={() => setAvatarDraft((prev) => ({ ...prev, glasses: !prev.glasses }))}
                className={`rounded-full px-4 py-1.5 text-xs font-bold transition cursor-pointer ${
                  avatarDraft.glasses
                    ? 'bg-primary-fill text-white'
                    : 'bg-card-subtle text-muted hover:text-ink'
                }`}
              >
                {avatarDraft.glasses ? 'あり' : 'なし'}
              </button>
            </div>
          </div>

          {error && (
            <p className="m-0 rounded-xl bg-error-soft px-3 py-2 text-xs font-semibold text-error-ink">
              {error}
            </p>
          )}
        </div>

        {/* 固定フッター */}
        <div className="shrink-0 flex items-center justify-between gap-2 bg-card-elevated px-4 sm:px-5 py-3.5 shadow-[0_-8px_20px_-16px_rgba(15,23,42,0.2)]">
          <button
            type="button"
            onClick={() => void handleReset()}
            disabled={saving}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-2 text-xs font-semibold text-muted transition hover:bg-card-subtle hover:text-ink disabled:opacity-50 cursor-pointer"
          >
            <RotateCcw size={13} className="shrink-0" />
            <span className="sm:hidden">初期化</span>
            <span className="hidden sm:inline">初期設定に戻す</span>
          </button>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="whitespace-nowrap rounded-full bg-card-subtle px-3.5 sm:px-4 py-2 text-xs font-bold text-muted transition hover:text-ink cursor-pointer"
            >
              キャンセル
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-primary-fill px-4 sm:px-5 py-2 text-xs font-bold text-white shadow-subtle transition hover:bg-primary-hover active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              {saving ? <LoaderCircle size={14} className="animate-spin shrink-0" /> : <Check size={14} className="shrink-0" />}
              <span>保存する</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
