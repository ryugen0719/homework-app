'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import confetti from 'canvas-confetti';
import { ArrowRight, Gift, Sparkles, X } from 'lucide-react';
import {
  ALL_CHEST_CATEGORIES,
  DESK_LEVEL_META,
  getCategoryLabel,
  getDeskItemById,
  type DeskChestCategory,
  type DeskRewardDelta,
  type DeskSlotId,
} from '../../lib/study-desk';
import { playAppSound } from '../sounds';

const VoxelItemPreview = dynamic(() => import('./VoxelItemPreview'), { ssr: false });

interface DeskRewardModalProps {
  reward: DeskRewardDelta | null;
  token: string;
  onClose: () => void;
  onGoToStudyRoom: () => void;
}

/**
 * 勉強記録保存直後にお祝い通知・宝箱開封・即時装備ができるモーダル
 */
export default function DeskRewardModal({
  reward,
  token,
  onClose,
  onGoToStudyRoom,
}: DeskRewardModalProps) {
  const [busy, setBusy] = useState(false);
  const [openedItems, setOpenedItems] = useState<string[]>([]);
  const [openedCounts, setOpenedCounts] = useState<Partial<Record<DeskChestCategory, number>>>({});
  const [equippedIds, setEquippedIds] = useState<Set<string>>(new Set());

  if (!reward) return null;

  const leveledUp = reward.newLevel > reward.previousLevel;
  const displayItemIds = [...reward.unlockedItemIds, ...openedItems];
  const pendingChestEntries = ALL_CHEST_CATEGORIES.flatMap((cat) => {
    const gained = reward.gainedChests[cat] || 0;
    const opened = openedCounts[cat] || 0;
    const left = Math.max(0, gained - opened);
    return left > 0 ? [{ category: cat, count: left }] : [];
  });

  const handleEquipNow = async (slot: DeskSlotId, itemId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/desk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-app-token': token },
        body: JSON.stringify({ action: 'equip', slot, itemId }),
      });
      if (res.ok) {
        playAppSound('clasp');
        setEquippedIds((prev) => new Set(prev).add(itemId));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleOpenChestNow = async (category: DeskChestCategory) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/desk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-app-token': token },
        body: JSON.stringify({ action: 'open-chest', category }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; itemId?: string } | null;
      if (res.ok && json?.itemId) {
        playAppSound('treasure');
        confetti({
          particleCount: 65,
          spread: 60,
          origin: { y: 0.6 },
        });
        setOpenedItems((prev) => [...prev, json.itemId!]);
        setOpenedCounts((prev) => ({ ...prev, [category]: (prev[category] || 0) + 1 }));
      }
    } finally {
      setBusy(false);
    }
  };

  const heroItemId = displayItemIds[displayItemIds.length - 1] ?? null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="新しいアイテムを獲得しました"
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[3px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-3xl border border-line bg-card p-5 text-ink shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 text-amber-700 dark:text-amber-300 px-2.5 py-0.5 text-[10.5px] font-extrabold mb-1">
              <Sparkles size={12} />
              <span>{leveledUp ? `デスク Lv.${reward.newLevel} に成長！` : 'ご褒美ゲット！'}</span>
            </div>
            <h3 className="m-0 text-base font-extrabold">
              {leveledUp
                ? `${DESK_LEVEL_META[reward.newLevel].name}にアップグレード！`
                : '自習室アイテムを獲得しました'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="grid size-8 place-items-center rounded-xl bg-card-subtle text-muted hover:text-ink cursor-pointer shrink-0"
          >
            <X size={15} />
          </button>
        </div>

        {heroItemId && (
          <div className="mx-auto flex justify-center rounded-2xl bg-card-subtle p-2">
            <VoxelItemPreview itemId={heroItemId} size={170} />
          </div>
        )}

        {/* 獲得済みアイテム一覧 */}
        {displayItemIds.length > 0 && (
          <div className="space-y-2 max-h-40 overflow-y-auto">
            {displayItemIds.map((id) => {
              const def = getDeskItemById(id);
              if (!def) return null;
              const equipped = equippedIds.has(def.id);
              return (
                <div
                  key={id}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-line/70 bg-card-subtle/60 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="m-0 text-xs font-extrabold truncate">{def.name}</p>
                    <p className="m-0 text-[10px] text-muted truncate">
                      {getCategoryLabel(def.category)} · {def.rarity === 'milestone' ? 'マイルストーン解放' : def.rarity === 'special' ? 'スペシャル' : 'レア宝箱'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy || equipped}
                    onClick={() => void handleEquipNow(def.slot, def.id)}
                    className={`rounded-xl px-2.5 py-1 text-[11px] font-bold shrink-0 cursor-pointer transition-colors ${
                      equipped
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[#536C80] hover:bg-[#465C6E] text-white'
                    }`}
                  >
                    {equipped ? '装備済み' : 'すぐ飾る'}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* 獲得した宝箱 */}
        {pendingChestEntries.length > 0 && (
          <div className="space-y-2">
            {pendingChestEntries.map((entry) => (
              <div
                key={entry.category}
                className="flex items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50/80 dark:border-amber-400/35 dark:bg-amber-500/12 px-3 py-2.5"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Gift size={16} className="text-amber-500 shrink-0" />
                  <span className="text-xs font-extrabold truncate">
                    {getCategoryLabel(entry.category)}の宝箱 ×{entry.count}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleOpenChestNow(entry.category)}
                  className="rounded-xl bg-amber-500 hover:bg-amber-600 text-white px-3 py-1.5 text-[11px] font-extrabold cursor-pointer active:scale-95 transition-all shrink-0"
                >
                  今すぐ開ける！
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl bg-card-subtle py-2 text-xs font-bold text-ink cursor-pointer"
          >
            閉じる
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onGoToStudyRoom();
            }}
            className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-[#536C80] hover:bg-[#465C6E] text-white py-2 text-xs font-extrabold cursor-pointer"
          >
            <span>自習室で見る</span>
            <ArrowRight size={13} />
          </button>
        </div>
      </div>
    </div>
  );
}
