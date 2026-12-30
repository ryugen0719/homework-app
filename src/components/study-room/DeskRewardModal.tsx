'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import confetti from 'canvas-confetti';
import { ArrowRight, Gift, Sparkles, X } from 'lucide-react';
import { useModalBackgroundLock } from '../../hooks/useModalBackgroundLock';
import {
  ALL_CHEST_CATEGORIES,
  DESK_LEVEL_META,
  PROP_PLACEMENT_SLOTS,
  WALL_PLACEMENT_SLOTS,
  getCategoryLabel,
  getDeskItemById,
  isPropPlacementSlot,
  type DeskChestCategory,
  type DeskRewardDelta,
  type DeskSlotId,
} from '../../lib/study-desk';
import { playAppSound } from '../sounds';

const VoxelItemPreview = dynamic(() => import('./VoxelItemPreview'), { ssr: false });

const SPOT_SHORT_LABELS: Record<DeskSlotId, string> = {
  wallLeft: '壁・左',
  wallRight: '壁・右',
  lamp: 'ライト',
  symbol: '奥中央',
  backRight: '右奥',
  leftProp: '左手前',
  mat: 'マット',
  rightProp: '右手前',
};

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
  const [equippedSlotByItem, setEquippedSlotByItem] = useState<Record<string, DeskSlotId>>({});
  const [actionError, setActionError] = useState<string | null>(null);
  const [prevReward, setPrevReward] = useState<DeskRewardDelta | null>(reward);

  if (reward !== prevReward) {
    setPrevReward(reward);
    setOpenedItems([]);
    setOpenedCounts({});
    setEquippedSlotByItem({});
    setActionError(null);
  }

  useModalBackgroundLock(Boolean(reward));

  useEffect(() => {
    if (!reward) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [reward, onClose]);

  void token;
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
    setActionError(null);
    try {
      const res = await fetch('/api/desk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'equip', slot, itemId }),
      });
      if (res.ok) {
        playAppSound('clasp');
        setEquippedSlotByItem((prev) => ({ ...prev, [itemId]: slot }));
      } else {
        setActionError('アイテムを配置できませんでした。もう一度お試しください。');
      }
    } catch {
      setActionError('通信エラーが発生しました。もう一度お試しください。');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenChestNow = async (category: DeskChestCategory) => {
    if (busy) return;
    setBusy(true);
    setActionError(null);
    try {
      const res = await fetch('/api/desk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'open-chest', category }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; itemId?: string } | null;
      if (res.ok && json?.itemId) {
        playAppSound('treasure');
        confetti({
          particleCount: 65,
          spread: 60,
          origin: { y: 0.6 },
          disableForReducedMotion: true,
        });
        setOpenedItems((prev) => [...prev, json.itemId!]);
        setOpenedCounts((prev) => ({ ...prev, [category]: (prev[category] || 0) + 1 }));
      } else {
        setActionError('宝箱を開けられませんでした。もう一度お試しください。');
      }
    } catch {
      setActionError('通信エラーが発生しました。もう一度お試しください。');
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
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-3xl bg-card p-5 text-ink shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 text-amber-700 dark:text-amber-300 px-2.5 py-0.5 text-[10.5px] font-bold mb-1">
              <Sparkles size={12} />
              <span>{leveledUp ? `デスク Lv.${reward.newLevel} に成長` : 'アイテム獲得'}</span>
            </div>
            <h3 className="m-0 text-base font-bold">
              {leveledUp
                ? `${DESK_LEVEL_META[reward.newLevel].name}にアップグレード`
                : '自習室アイテムを獲得しました'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="grid size-8 place-items-center rounded-full bg-card-subtle text-muted hover:text-ink cursor-pointer shrink-0"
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
          <div className="space-y-2 max-h-52 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {displayItemIds.map((id) => {
              const def = getDeskItemById(id);
              if (!def) return null;
              const equippedSlot = equippedSlotByItem[def.id] ?? null;
              const isWall = def.slot === 'wall';
              const nonWallSlot: DeskSlotId | null = def.slot === 'wall' ? null : def.slot;
              const isProp = nonWallSlot !== null && isPropPlacementSlot(nonWallSlot);
              const defaultSlot: DeskSlotId = nonWallSlot ?? 'wallLeft';
              const quickSlots = isWall ? WALL_PLACEMENT_SLOTS : PROP_PLACEMENT_SLOTS;

              return (
                <div
                  key={id}
                  className="rounded-2xl bg-card-subtle/75 px-3 py-2.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="m-0 text-xs font-bold truncate">{def.name}</p>
                      <p className="m-0 text-[10px] text-muted truncate">
                        {getCategoryLabel(def.category)} ·{' '}
                        {def.rarity === 'milestone'
                          ? 'マイルストーン'
                          : def.rarity === 'special'
                            ? 'スペシャル'
                            : 'レア宝箱'}
                      </p>
                    </div>
                    {!(isWall || isProp) && (
                      <button
                        type="button"
                        disabled={busy || Boolean(equippedSlot)}
                        onClick={() => void handleEquipNow(defaultSlot, def.id)}
                        className={`rounded-xl px-2.5 py-1 text-[11px] font-bold shrink-0 cursor-pointer transition-colors ${
                          equippedSlot
                            ? 'bg-emerald-600 text-white'
                            : 'bg-[#3E5870] hover:bg-[#32485C] text-white'
                        }`}
                      >
                        {equippedSlot ? `${SPOT_SHORT_LABELS[equippedSlot]}に配置` : 'すぐ飾る'}
                      </button>
                    )}
                  </div>

                  {(isWall || isProp) && (
                    <div
                      className={`grid gap-1.5 ${isWall ? 'grid-cols-2' : 'grid-cols-4'}`}
                      role="group"
                      aria-label={`${def.name}の配置場所を選択`}
                    >
                      {quickSlots.map((spot) => {
                        const active = equippedSlot === spot;
                        return (
                          <button
                            key={spot}
                            type="button"
                            disabled={busy}
                            onClick={() => void handleEquipNow(spot, def.id)}
                            className={`rounded-xl py-1.5 text-[10.5px] font-bold cursor-pointer transition-colors disabled:opacity-50 ${
                              active
                                ? 'bg-emerald-600 text-white'
                                : 'bg-card text-muted hover:text-ink'
                            }`}
                          >
                            {SPOT_SHORT_LABELS[spot]}
                          </button>
                        );
                      })}
                    </div>
                  )}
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
                className="flex items-center justify-between gap-2 rounded-2xl bg-amber-500/[0.12] px-3 py-2.5"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Gift size={16} className="text-amber-500 shrink-0" />
                  <span className="text-xs font-bold truncate">
                    {getCategoryLabel(entry.category)}の宝箱 ×{entry.count}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleOpenChestNow(entry.category)}
                  className="rounded-xl bg-amber-500 hover:bg-amber-600 text-white px-3 py-1.5 text-[11px] font-bold cursor-pointer active:scale-95 transition-all shrink-0"
                >
                  開ける
                </button>
              </div>
            ))}
          </div>
        )}

        {actionError && (
          <p className="m-0 rounded-xl bg-error-soft px-3 py-2 text-xs font-semibold text-error-ink">
            {actionError}
          </p>
        )}

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl bg-card-subtle py-2 text-xs font-semibold text-ink cursor-pointer"
          >
            閉じる
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onGoToStudyRoom();
            }}
            className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-[#3E5870] hover:bg-[#32485C] text-white py-2 text-xs font-bold cursor-pointer"
          >
            <span>自習室で見る</span>
            <ArrowRight size={13} />
          </button>
        </div>
      </div>
    </div>
  );
}
