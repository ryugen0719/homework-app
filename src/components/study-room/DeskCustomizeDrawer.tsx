'use client';

import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import confetti from 'canvas-confetti';
import {
  BookOpen,
  Check,
  Eye,
  Gift,
  Lock,
  Palette,
  Sparkles,
  X,
} from 'lucide-react';
import { useVoxelThumbnails } from './voxelThumbnailCache';
import {
  ALL_CHEST_CATEGORIES,
  DESK_ITEMS,
  DESK_LEVEL_META,
  DESK_LEVEL_THRESHOLDS,
  DESK_SLOTS,
  getCategoryColor,
  getCategoryLabel,
  getDeskItemById,
  getMilestoneThresholdsForCategory,
  getUnlockConditionLabel,
  type DeskChestCategory,
  type DeskItemDef,
  type DeskProgressView,
  type DeskSlotId,
} from '../../lib/study-desk';
import { formatDuration } from '../../lib/format-duration';
import { playAppSound } from '../sounds';

const VoxelItemPreview = dynamic(() => import('./VoxelItemPreview'), { ssr: false });

type DrawerTab = 'customize' | 'chests' | 'catalog';

interface DeskCustomizeDrawerProps {
  open: boolean;
  loading: boolean;
  busy: boolean;
  progress: DeskProgressView | null;
  isDark?: boolean;
  onClose: () => void;
  onEquip: (slot: DeskSlotId, itemId: string | null) => Promise<void>;
  onOpenChest: (category: DeskChestCategory) => Promise<string | null>;
}

export default function DeskCustomizeDrawer({
  open,
  loading,
  busy,
  progress,
  isDark = false,
  onClose,
  onEquip,
  onOpenChest,
}: DeskCustomizeDrawerProps) {
  const [tab, setTab] = useState<DrawerTab>('customize');
  const [selectedSlot, setSelectedSlot] = useState<DeskSlotId>('symbol');
  const [categoryFilter, setCategoryFilter] = useState<DeskChestCategory | 'all'>('all');
  const [previewItem, setPreviewItem] = useState<DeskItemDef | null>(null);
  const [openingCategory, setOpeningCategory] = useState<DeskChestCategory | null>(null);
  const [revealedItemId, setRevealedItemId] = useState<string | null>(null);
  const thumbs = useVoxelThumbnails(open);

  const unlockedSet = useMemo(
    () => new Set(progress?.unlockedItems ?? []),
    [progress]
  );

  const slotItems = useMemo(() => {
    return DESK_ITEMS.filter((item) => {
      if (item.slot !== selectedSlot) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      return true;
    }).sort((a, b) => {
      const au = unlockedSet.has(a.id) ? 0 : 1;
      const bu = unlockedSet.has(b.id) ? 0 : 1;
      if (au !== bu) return au - bu;
      const rOrder = { milestone: 0, rare: 1, special: 2 };
      return rOrder[a.rarity] - rOrder[b.rarity];
    });
  }, [selectedSlot, categoryFilter, unlockedSet]);

  if (!open) return null;

  const currentEquippedId = progress?.equipped?.[selectedSlot] ?? null;
  const level = progress?.level ?? 1;
  const totalMinutes = progress?.totalMinutes ?? 0;
  const levelMeta = DESK_LEVEL_META[level];
  const levelStartMin = DESK_LEVEL_THRESHOLDS[level - 1];
  const nextReqMin = progress?.nextLevel?.requiredMinutes ?? levelStartMin;
  const levelPct = progress?.nextLevel
    ? Math.min(100, Math.round(((totalMinutes - levelStartMin) / Math.max(1, nextReqMin - levelStartMin)) * 100))
    : 100;

  const totalPendingChests = progress?.totalPendingChests ?? 0;
  const revealedItem = revealedItemId ? getDeskItemById(revealedItemId) ?? null : null;

  const handleOpenChestClick = async (category: DeskChestCategory) => {
    if (busy || openingCategory) return;
    setOpeningCategory(category);
    setRevealedItemId(null);
    const wonId = await onOpenChest(category);
    setOpeningCategory(null);
    if (wonId) {
      playAppSound('treasure');
      confetti({
        particleCount: 70,
        spread: 65,
        origin: { y: 0.62 },
        colors: ['#E5BD67', '#536C80', '#829E91', '#F59E0B', '#DCE8EF'],
      });
      setRevealedItemId(wonId);
    }
  };

  const panelClass = isDark
    ? 'bg-[#1D293B]/95 text-slate-50 border-white/14 shadow-[0_16px_48px_rgba(0,0,0,0.45)]'
    : 'bg-white/95 text-slate-900 border-slate-200/90 shadow-[0_12px_40px_rgba(15,23,42,0.18)]';

  const subtleBg = isDark ? 'bg-white/8' : 'bg-slate-100/90';
  const mutedText = isDark ? 'text-slate-300' : 'text-slate-600';

  return (
    <>
      <aside
        aria-label="デスク模様替え＆宝箱パネル"
        className={`fixed z-30 border backdrop-blur-md flex flex-col overflow-hidden transition-all
          inset-x-0 bottom-0 max-h-[48dvh] rounded-t-3xl
          md:inset-x-auto md:top-16 md:right-4 md:bottom-24 md:w-[348px] md:max-h-none md:rounded-3xl ${panelClass}`}
      >
        {/* ヘッダー */}
        <div className="flex items-center justify-between gap-2 px-4 pt-3.5 pb-2.5 border-b border-current/8 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center rounded-md bg-[#536C80] text-white px-1.5 py-0.5 text-[10px] font-extrabold font-numbers">
                Lv.{level}
              </span>
              <h3 className="m-0 text-sm font-extrabold truncate">
                マイルーム装飾 · {levelMeta.name}
              </h3>
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <div className={`h-1.5 flex-1 rounded-full overflow-hidden ${isDark ? 'bg-white/12' : 'bg-slate-200'}`}>
                <div
                  className="h-full rounded-full bg-amber-400 transition-all duration-500"
                  style={{ width: `${levelPct}%` }}
                />
              </div>
              <span className={`text-[10px] font-bold font-numbers whitespace-nowrap ${mutedText}`}>
                {progress?.nextLevel
                  ? `次Lvまで ${formatDuration(progress.nextLevel.remainingMinutes)}`
                  : 'MAX'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="模様替えパネルを閉じる"
            className={`grid size-8 place-items-center rounded-xl cursor-pointer transition-colors shrink-0 ${subtleBg} hover:opacity-80`}
          >
            <X size={15} />
          </button>
        </div>

        {/* タブ切替 */}
        <div className="grid grid-cols-3 gap-1 px-3 py-2 border-b border-current/8 shrink-0">
          {[
            { id: 'customize' as const, label: '模様替え', icon: Palette },
            {
              id: 'chests' as const,
              label: '教科・宝箱',
              icon: Gift,
              badge: totalPendingChests,
            },
            { id: 'catalog' as const, label: '図鑑', icon: BookOpen },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`relative inline-flex items-center justify-center gap-1.5 rounded-xl py-1.5 text-[11px] font-bold cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#536C80] text-white'
                    : `${mutedText} hover:bg-current/5`
                }`}
              >
                <Icon size={12} />
                <span>{t.label}</span>
                {t.badge && t.badge > 0 ? (
                  <span className="inline-grid min-w-[16px] h-4 px-1 place-items-center rounded-full bg-amber-400 text-slate-900 text-[9px] font-extrabold font-numbers">
                    {t.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {/* コンテンツ本体 */}
        <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3">
          {loading && !progress ? (
            <div className={`py-10 text-center text-xs font-semibold ${mutedText}`}>
              読み込み中…
            </div>
          ) : tab === 'customize' ? (
            <>
              {/* 5スロット切替（装備中の3Dミニサムネイル付き） */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {DESK_SLOTS.map((slot) => {
                  const active = selectedSlot === slot.id;
                  const equippedId = progress?.equipped?.[slot.id];
                  const eqThumb = equippedId ? thumbs[equippedId] : undefined;
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      onClick={() => setSelectedSlot(slot.id)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors shrink-0 ${
                        active
                          ? 'bg-[#536C80] text-white shadow-xs'
                          : `${subtleBg} ${mutedText} hover:opacity-90`
                      }`}
                    >
                      {eqThumb ? (
                        <img
                          src={eqThumb}
                          alt=""
                          aria-hidden="true"
                          className="size-4 rounded-sm object-contain bg-white/80 dark:bg-slate-800/70"
                        />
                      ) : equippedId ? (
                        <span
                          className={`size-1.5 rounded-full ${active ? 'bg-amber-300' : 'bg-emerald-500'}`}
                          aria-hidden="true"
                        />
                      ) : null}
                      <span>{slot.shortLabel}</span>
                    </button>
                  );
                })}
              </div>

              {/* 教科フィルター */}
              <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                <button
                  type="button"
                  onClick={() => setCategoryFilter('all')}
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                    categoryFilter === 'all'
                      ? isDark
                        ? 'bg-white text-slate-900'
                        : 'bg-slate-900 text-white'
                      : `${subtleBg} ${mutedText}`
                  }`}
                >
                  すべて
                </button>
                {ALL_CHEST_CATEGORIES.map((cat) => {
                  const active = categoryFilter === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                        active
                          ? 'text-white'
                          : `${subtleBg} ${mutedText}`
                      }`}
                      style={active ? { backgroundColor: getCategoryColor(cat) } : undefined}
                    >
                      <span>{getCategoryLabel(cat)}</span>
                    </button>
                  );
                })}
              </div>

              {/* 外すボタン */}
              {currentEquippedId && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    playAppSound('unclasp');
                    void onEquip(selectedSlot, null);
                  }}
                  className={`w-full rounded-xl py-1.5 text-[11px] font-bold cursor-pointer transition-opacity hover:opacity-80 disabled:opacity-50 ${subtleBg} ${mutedText}`}
                >
                  この枠の装飾をデフォルトに戻す
                </button>
              )}

              {/* アイテムグリッド（実物3Dボクセルサムネイル表示） */}
              <div className="grid grid-cols-2 gap-2.5">
                {slotItems.map((item) => {
                  const unlocked = unlockedSet.has(item.id);
                  const equipped = currentEquippedId === item.id;
                  const catColor = getCategoryColor(item.category);
                  const thumbUrl = thumbs[item.id];
                  return (
                    <div
                      key={item.id}
                      className={`group relative rounded-2xl border p-2 flex flex-col gap-1.5 transition-all ${
                        equipped
                          ? 'border-emerald-500 bg-emerald-500/10 ring-1 ring-emerald-500/50'
                          : unlocked
                            ? isDark
                              ? 'border-white/12 bg-white/6 hover:bg-white/10'
                              : 'border-slate-200 bg-white hover:border-slate-300 shadow-2xs'
                            : isDark
                              ? 'border-white/8 bg-white/3'
                              : 'border-slate-200/70 bg-slate-50/90'
                      }`}
                    >
                      {/* 3Dボクセルサムネイルエリア */}
                      <div
                        className={`relative aspect-square w-full rounded-xl overflow-hidden flex items-center justify-center ${
                          isDark ? 'bg-white/6' : 'bg-[#EEF2F6]'
                        }`}
                      >
                        <button
                          type="button"
                          disabled={busy || !unlocked}
                          onClick={() => {
                            if (!unlocked) return;
                            playAppSound(equipped ? 'unclasp' : 'clasp');
                            void onEquip(selectedSlot, equipped ? null : item.id);
                          }}
                          className={`h-full w-full flex items-center justify-center ${
                            unlocked ? 'cursor-pointer' : 'cursor-default'
                          }`}
                          aria-label={unlocked ? `${item.name}を${equipped ? '外す' : '飾る'}` : item.name}
                        >
                          {thumbUrl ? (
                            <img
                              src={thumbUrl}
                              alt={item.name}
                              className={`h-full w-full object-contain p-1 transition-transform duration-200 ${
                                unlocked
                                  ? 'group-hover:scale-105'
                                  : 'grayscale opacity-45'
                              }`}
                            />
                          ) : (
                            <span
                              className="size-6 rounded-lg opacity-50 animate-pulse"
                              style={{ backgroundColor: item.color }}
                            />
                          )}
                        </button>

                        {/* 教科＆レア度バッジ */}
                        <span
                          className="pointer-events-none absolute top-1.5 left-1.5 text-[9px] font-extrabold px-1.5 py-0.5 rounded-md text-white shadow-2xs"
                          style={{ backgroundColor: catColor }}
                        >
                          {item.rarity === 'special'
                            ? 'SP'
                            : item.rarity === 'rare'
                              ? 'レア'
                              : `${item.unlockMinutes}分`}
                        </span>

                        {/* 3D回転拡大プレビューボタン */}
                        <button
                          type="button"
                          onClick={() => setPreviewItem(item)}
                          title="3Dで拡大して見る"
                          aria-label={`${item.name}を3Dで拡大`}
                          className={`absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-lg cursor-pointer transition-colors ${
                            isDark
                              ? 'bg-slate-900/75 text-slate-200 hover:bg-slate-900'
                              : 'bg-white/85 text-slate-700 hover:bg-white shadow-2xs'
                          }`}
                        >
                          <Eye size={12} />
                        </button>

                        {/* 装備中チェック */}
                        {equipped && (
                          <span className="pointer-events-none absolute bottom-1.5 right-1.5 inline-flex items-center gap-0.5 rounded-full bg-emerald-600 text-white px-1.5 py-0.5 text-[9px] font-extrabold shadow-xs">
                            <Check size={9} />
                            <span>装備中</span>
                          </span>
                        )}

                        {/* 未解放ロックオーバーレイ */}
                        {!unlocked && (
                          <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                            <span className="grid size-7 place-items-center rounded-full bg-slate-900/65 text-white">
                              <Lock size={12} />
                            </span>
                          </span>
                        )}
                      </div>

                      <p className="m-0 text-[11px] font-extrabold leading-tight truncate px-0.5">
                        {item.name}
                      </p>

                      {unlocked ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            playAppSound(equipped ? 'unclasp' : 'clasp');
                            void onEquip(selectedSlot, equipped ? null : item.id);
                          }}
                          className={`mt-auto inline-flex items-center justify-center gap-1 rounded-lg py-1 text-[10px] font-bold cursor-pointer transition-colors disabled:opacity-50 ${
                            equipped
                              ? 'bg-emerald-600 text-white'
                              : 'bg-[#536C80] text-white hover:bg-[#465C6E]'
                          }`}
                        >
                          {equipped ? (
                            <>
                              <Check size={11} />
                              <span>外す</span>
                            </>
                          ) : (
                            <span>飾る</span>
                          )}
                        </button>
                      ) : (
                        <span className={`mt-auto inline-flex items-center gap-1 text-[9.5px] font-semibold px-0.5 ${mutedText}`}>
                          <Lock size={9.5} className="shrink-0" />
                          <span className="truncate">{getUnlockConditionLabel(item)}</span>
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          ) : tab === 'chests' ? (
            <div className="space-y-2.5">
              {/* スペシャル宝箱 */}
              <div
                className={`rounded-2xl border p-3 ${
                  isDark
                    ? 'border-amber-400/35 bg-amber-500/10'
                    : 'border-amber-300 bg-amber-50/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Sparkles size={13} className="text-amber-500 shrink-0" />
                      <span className="text-xs font-extrabold">スペシャル宝箱</span>
                    </div>
                    <p className={`m-0 mt-0.5 text-[10px] font-semibold ${mutedText}`}>
                      収集 {progress?.specialUnlockedCount ?? 0}/{progress?.specialTotalCount ?? 6} · 教科レアをコンプ後に出現
                    </p>
                  </div>
                  {(progress?.pendingChests.special ?? 0) > 0 && (
                    <button
                      type="button"
                      disabled={busy || Boolean(openingCategory)}
                      onClick={() => void handleOpenChestClick('special')}
                      className="inline-flex items-center gap-1 rounded-xl bg-amber-500 hover:bg-amber-600 text-white px-2.5 py-1.5 text-[11px] font-extrabold cursor-pointer active:scale-95 transition-all shrink-0"
                    >
                      <Gift size={12} />
                      <span>開ける ({progress?.pendingChests.special})</span>
                    </button>
                  )}
                </div>
              </div>

              {/* 8教科の進捗＆宝箱 */}
              {(progress?.categories ?? []).map((cat) => {
                const catColor = getCategoryColor(cat.categoryId);
                const chestPct = Math.min(100, Math.round((cat.chestProgressMinutes / 60) * 100));
                return (
                  <div
                    key={cat.categoryId}
                    className={`rounded-2xl border p-3 space-y-2 ${
                      isDark ? 'border-white/10 bg-white/5' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="size-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: catColor }}
                        />
                        <span className="text-xs font-extrabold truncate">
                          {getCategoryLabel(cat.categoryId)}
                        </span>
                        <span className={`text-[10px] font-bold font-numbers ${mutedText}`}>
                          {formatDuration(cat.minutes)}
                        </span>
                        {cat.isRareCompleted && (
                          <span className="rounded-full bg-amber-400/25 text-amber-700 dark:text-amber-300 px-1.5 py-0.5 text-[9px] font-extrabold">
                            コンプ!
                          </span>
                        )}
                      </div>
                      {cat.pendingChests > 0 && (
                        <button
                          type="button"
                          disabled={busy || Boolean(openingCategory)}
                          onClick={() => void handleOpenChestClick(cat.categoryId)}
                          className="inline-flex items-center gap-1 rounded-xl bg-amber-500 hover:bg-amber-600 text-white px-2.5 py-1 text-[10.5px] font-extrabold cursor-pointer active:scale-95 transition-all shrink-0"
                        >
                          <Gift size={11} />
                          <span>開ける ({cat.pendingChests})</span>
                        </button>
                      )}
                    </div>

                    {/* マイルストーン到達ドット（カタログ定義から動的生成） */}
                    <div className="flex items-center justify-between gap-1 text-[9px] font-numbers">
                      {getMilestoneThresholdsForCategory(cat.categoryId).map((m) => {
                        const reached = cat.minutes >= m;
                        return (
                          <span
                            key={m}
                            className={`flex-1 text-center rounded-md py-0.5 font-bold ${
                              reached
                                ? 'text-white'
                                : `${subtleBg} ${mutedText}`
                            }`}
                            style={reached ? { backgroundColor: catColor } : undefined}
                          >
                            {m}分
                          </span>
                        );
                      })}
                    </div>

                    {/* 次の宝箱ゲージ */}
                    <div className="space-y-0.5">
                      <div className="flex items-center justify-between text-[10px] font-semibold">
                        <span className={mutedText}>
                          {cat.isRareCompleted ? '次のSP宝箱まで' : '次の宝箱まで'}
                        </span>
                        <span className="font-numbers font-bold">
                          あと {cat.nextChestMinutes}分（レア {cat.rareUnlockedCount}/{cat.rareTotalCount}）
                        </span>
                      </div>
                      <div className={`h-1.5 rounded-full overflow-hidden ${isDark ? 'bg-white/10' : 'bg-slate-200'}`}>
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{ width: `${chestPct}%`, backgroundColor: catColor }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* 図鑑タブ */
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs font-extrabold">
                <span>コレクション図鑑</span>
                <span className="font-numbers text-[#536C80] dark:text-[#DCE8EF]">
                  {progress?.unlockedItems.length ?? 0} / {DESK_ITEMS.length}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {DESK_ITEMS.map((item) => {
                  const unlocked = unlockedSet.has(item.id);
                  const thumbUrl = thumbs[item.id];
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setPreviewItem(item)}
                      className={`text-left rounded-2xl border p-2 cursor-pointer transition-all flex flex-col gap-1.5 ${
                        unlocked
                          ? isDark
                            ? 'border-white/12 bg-white/6 hover:bg-white/12'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                          : isDark
                            ? 'border-white/6 bg-white/2 opacity-75'
                            : 'border-slate-200/70 bg-slate-50 opacity-80'
                      }`}
                    >
                      <div
                        className={`relative aspect-square w-full rounded-xl overflow-hidden flex items-center justify-center ${
                          isDark ? 'bg-white/6' : 'bg-[#EEF2F6]'
                        }`}
                      >
                        {thumbUrl ? (
                          <img
                            src={thumbUrl}
                            alt={item.name}
                            className={`h-full w-full object-contain p-1 ${
                              unlocked ? '' : 'grayscale opacity-45'
                            }`}
                          />
                        ) : (
                          <span
                            className="size-5 rounded-full opacity-50"
                            style={{ backgroundColor: item.color }}
                          />
                        )}
                        <span
                          className="absolute top-1.5 left-1.5 size-2.5 rounded-full ring-1 ring-white/60"
                          style={{ backgroundColor: getCategoryColor(item.category) }}
                        />
                        {!unlocked && (
                          <span className="absolute top-1.5 right-1.5 grid size-5 place-items-center rounded-full bg-slate-900/65 text-white">
                            <Lock size={9.5} />
                          </span>
                        )}
                      </div>
                      <div className="px-0.5 min-w-0">
                        <p className="m-0 text-[11px] font-extrabold truncate">{item.name}</p>
                        <p className={`m-0 mt-0.5 text-[9.5px] truncate ${mutedText}`}>
                          {getCategoryLabel(item.category)} · {DESK_SLOTS.find((s) => s.id === item.slot)?.shortLabel}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* 単体3Dボクセルプレビューモーダル */}
      {previewItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={previewItem.name}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className={`w-full max-w-xs rounded-3xl border p-5 text-center space-y-3 ${panelClass}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-end -mb-4">
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className={`grid size-7 place-items-center rounded-xl cursor-pointer ${subtleBg}`}
                aria-label="閉じる"
              >
                <X size={14} />
              </button>
            </div>
            <div className="mx-auto flex justify-center rounded-2xl bg-slate-100/80 dark:bg-white/6 p-2">
              <VoxelItemPreview itemId={previewItem.id} size={180} />
            </div>
            <div>
              <span
                className="inline-block rounded-full px-2 py-0.5 text-[10px] font-bold text-white mb-1"
                style={{ backgroundColor: getCategoryColor(previewItem.category) }}
              >
                {getCategoryLabel(previewItem.category)} · {DESK_SLOTS.find((s) => s.id === previewItem.slot)?.label}
              </span>
              <h4 className="m-0 text-base font-extrabold">{previewItem.name}</h4>
              <p className={`m-0 mt-1 text-xs leading-relaxed ${mutedText}`}>
                {previewItem.description}
              </p>
            </div>
            {unlockedSet.has(previewItem.id) ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  playAppSound('clasp');
                  void onEquip(previewItem.slot, previewItem.id);
                  setPreviewItem(null);
                }}
                className="w-full rounded-xl bg-[#536C80] hover:bg-[#465C6E] text-white py-2 text-xs font-extrabold cursor-pointer"
              >
                自分の席に飾る
              </button>
            ) : (
              <div className={`rounded-xl py-2 text-xs font-bold ${subtleBg} ${mutedText}`}>
                {getUnlockConditionLabel(previewItem)}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 宝箱開封リビールモーダル */}
      {revealedItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="宝箱からアイテム獲得！"
          className="fixed inset-0 z-[75] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[3px]"
          onClick={() => setRevealedItemId(null)}
        >
          <div
            className={`w-full max-w-xs rounded-3xl border p-5 text-center space-y-3 ${panelClass}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="inline-flex items-center gap-1 rounded-full bg-amber-400/25 text-amber-600 dark:text-amber-300 px-3 py-1 text-[11px] font-extrabold">
              <Sparkles size={13} />
              <span>{revealedItem.rarity === 'special' ? 'スペシャル獲得！' : 'レアアイテム獲得！'}</span>
            </div>
            <div className="mx-auto flex justify-center rounded-2xl bg-amber-50/80 dark:bg-white/6 p-2">
              <VoxelItemPreview itemId={revealedItem.id} size={190} />
            </div>
            <div>
              <h4 className="m-0 text-base font-extrabold">{revealedItem.name}</h4>
              <p className={`m-0 mt-1 text-xs leading-relaxed ${mutedText}`}>
                {revealedItem.description}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setRevealedItemId(null)}
                className={`flex-1 rounded-xl py-2 text-xs font-bold cursor-pointer ${subtleBg}`}
              >
                あとで
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  playAppSound('clasp');
                  void onEquip(revealedItem.slot, revealedItem.id);
                  setRevealedItemId(null);
                }}
                className="flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white py-2 text-xs font-extrabold cursor-pointer"
              >
                すぐ飾る
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
