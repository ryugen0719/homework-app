'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import confetti from 'canvas-confetti';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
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
  PROP_PLACEMENT_SLOTS,
  canPlaceItemInSlot,
  findEquippedSlotForItem,
  getCategoryColor,
  getCategoryLabel,
  getCompatibleSlotsForItem,
  getDeskItemById,
  getDeskSlotMeta,
  getMilestoneThresholdsForCategory,
  getUnlockConditionLabel,
  isPropPlacementSlot,
  type DeskChestCategory,
  type DeskItemDef,
  type DeskProgressView,
  type DeskSlotId,
} from '../../lib/study-desk';
import { formatDuration } from '../../lib/format-duration';
import { playAppSound } from '../sounds';

const VoxelItemPreview = dynamic(() => import('./VoxelItemPreview'), { ssr: false });

type DrawerTab = 'customize' | 'chests' | 'catalog';
type CatalogFilter = 'all' | 'owned' | 'locked';

const DESK_MAP_BACK_ROW: readonly DeskSlotId[] = ['lamp', 'symbol', 'backRight'];
const DESK_MAP_FRONT_ROW: readonly DeskSlotId[] = ['leftProp', 'mat', 'rightProp'];
const AUTO_SELECT_SLOT_ORDER: readonly DeskSlotId[] = [
  'leftProp',
  'rightProp',
  'symbol',
  'backRight',
  'lamp',
  'mat',
];

const SPOT_LABEL_MAP: Record<DeskSlotId, string> = {
  lamp: 'ライト',
  symbol: '奥中央',
  backRight: '右奥',
  leftProp: '左手前',
  mat: 'マット',
  rightProp: '右手前',
};

const RARITY_ORDER: Record<DeskItemDef['rarity'], number> = {
  milestone: 0,
  rare: 1,
  special: 2,
};

function getSpotShortLabel(slot: DeskSlotId): string {
  return SPOT_LABEL_MAP[slot] ?? getDeskSlotMeta(slot).shortLabel;
}

interface DeskCustomizeDrawerProps {
  open: boolean;
  loading: boolean;
  busy: boolean;
  progress: DeskProgressView | null;
  isDark?: boolean;
  selectedSlot?: DeskSlotId;
  onSelectSlot?: (slot: DeskSlotId) => void;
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
  selectedSlot: controlledSelectedSlot,
  onSelectSlot,
  onClose,
  onEquip,
  onOpenChest,
}: DeskCustomizeDrawerProps) {
  const [tab, setTab] = useState<DrawerTab>('customize');
  const [internalSelectedSlot, setInternalSelectedSlot] = useState<DeskSlotId>('leftProp');
  const [categoryFilter, setCategoryFilter] = useState<DeskChestCategory | 'all'>('all');
  const [ownedOnly, setOwnedOnly] = useState(false);
  const [catalogFilter, setCatalogFilter] = useState<CatalogFilter>('all');
  const [mobileTall, setMobileTall] = useState(false);
  const [previewItem, setPreviewItem] = useState<DeskItemDef | null>(null);
  const [openingCategory, setOpeningCategory] = useState<DeskChestCategory | null>(null);
  const [revealedItemId, setRevealedItemId] = useState<string | null>(null);
  const autoSelectedForOpenRef = useRef(false);
  const thumbs = useVoxelThumbnails(open);

  const selectedSlot = controlledSelectedSlot ?? internalSelectedSlot;

  const handleSelectSlot = useCallback(
    (slot: DeskSlotId) => {
      if (controlledSelectedSlot === undefined) {
        setInternalSelectedSlot(slot);
      }
      onSelectSlot?.(slot);
    },
    [controlledSelectedSlot, onSelectSlot]
  );

  const unlockedSet = useMemo(
    () => new Set(progress?.unlockedItems ?? []),
    [progress]
  );

  // ドロワーを開いた直後、現在の枠に入手済みアイテムが無ければ所持アイテムがある枠を自動選択
  useEffect(() => {
    if (!open) {
      autoSelectedForOpenRef.current = false;
      return;
    }
    if (!progress || autoSelectedForOpenRef.current) return;
    autoSelectedForOpenRef.current = true;
    const hasOwnedInCurrent = DESK_ITEMS.some(
      (item) => unlockedSet.has(item.id) && canPlaceItemInSlot(item, selectedSlot)
    );
    if (hasOwnedInCurrent) return;
    const fallbackSlot = AUTO_SELECT_SLOT_ORDER.find((slot) =>
      DESK_ITEMS.some((item) => unlockedSet.has(item.id) && canPlaceItemInSlot(item, slot))
    );
    if (fallbackSlot && fallbackSlot !== selectedSlot) {
      const timerId = window.setTimeout(() => {
        handleSelectSlot(fallbackSlot);
      }, 0);
      return () => window.clearTimeout(timerId);
    }
  }, [open, progress, unlockedSet, selectedSlot, handleSelectSlot]);

  const { ownedSlotItems, lockedSlotItems } = useMemo(() => {
    const equipped = progress?.equipped;
    const compatible = DESK_ITEMS.filter((item) => {
      if (!canPlaceItemInSlot(item, selectedSlot)) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      return true;
    });

    const owned: DeskItemDef[] = [];
    const locked: DeskItemDef[] = [];

    for (const item of compatible) {
      if (unlockedSet.has(item.id)) owned.push(item);
      else locked.push(item);
    }

    owned.sort((a, b) => {
      const aSlot = findEquippedSlotForItem(equipped, a.id);
      const bSlot = findEquippedSlotForItem(equipped, b.id);
      const aRank = aSlot === selectedSlot ? 0 : aSlot ? 1 : 2;
      const bRank = bSlot === selectedSlot ? 0 : bSlot ? 1 : 2;
      if (aRank !== bRank) return aRank - bRank;
      const rDiff = RARITY_ORDER[a.rarity] - RARITY_ORDER[b.rarity];
      if (rDiff !== 0) return rDiff;
      return a.name.localeCompare(b.name, 'ja');
    });

    locked.sort((a, b) => {
      const rDiff = RARITY_ORDER[a.rarity] - RARITY_ORDER[b.rarity];
      if (rDiff !== 0) return rDiff;
      return a.name.localeCompare(b.name, 'ja');
    });

    return { ownedSlotItems: owned, lockedSlotItems: locked };
  }, [selectedSlot, categoryFilter, unlockedSet, progress]);

  const { ownedCatalogItems, lockedCatalogItems } = useMemo(() => {
    const owned: DeskItemDef[] = [];
    const locked: DeskItemDef[] = [];
    for (const item of DESK_ITEMS) {
      if (unlockedSet.has(item.id)) owned.push(item);
      else locked.push(item);
    }
    const byRarityThenName = (a: DeskItemDef, b: DeskItemDef) => {
      const rDiff = RARITY_ORDER[a.rarity] - RARITY_ORDER[b.rarity];
      if (rDiff !== 0) return rDiff;
      return a.name.localeCompare(b.name, 'ja');
    };
    owned.sort((a, b) => {
      const aEq = findEquippedSlotForItem(progress?.equipped, a.id) ? 0 : 1;
      const bEq = findEquippedSlotForItem(progress?.equipped, b.id) ? 0 : 1;
      if (aEq !== bEq) return aEq - bEq;
      return byRarityThenName(a, b);
    });
    locked.sort(byRarityThenName);
    return { ownedCatalogItems: owned, lockedCatalogItems: locked };
  }, [unlockedSet, progress]);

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
  const selectedSlotMeta = getDeskSlotMeta(selectedSlot);
  const selectedSlotLabel = getSpotShortLabel(selectedSlot);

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

  const handlePlaceItem = (slot: DeskSlotId, itemId: string | null) => {
    playAppSound(itemId ? 'clasp' : 'unclasp');
    void onEquip(slot, itemId);
  };

  const panelClass = isDark
    ? 'bg-[#1D293B]/95 text-slate-50 border-white/14 shadow-[0_16px_48px_rgba(0,0,0,0.45)]'
    : 'bg-white/95 text-slate-900 border-slate-200/90 shadow-[0_12px_40px_rgba(15,23,42,0.18)]';

  const subtleBg = isDark ? 'bg-white/8' : 'bg-slate-100/90';
  const mutedText = isDark ? 'text-slate-300' : 'text-slate-600';

  const renderMapSpot = (slotId: DeskSlotId) => {
    const active = selectedSlot === slotId;
    const equippedId = progress?.equipped?.[slotId] ?? null;
    const equippedItem = equippedId ? getDeskItemById(equippedId) : undefined;
    const eqThumb = equippedId ? thumbs[equippedId] : undefined;
    const slotLabel = getSpotShortLabel(slotId);
    const isMat = slotId === 'mat';

    return (
      <div
        key={slotId}
        className={`relative rounded-xl border transition-all ${
          active
            ? 'border-amber-400 bg-[#536C80] text-white shadow-sm ring-2 ring-amber-400/50'
            : equippedItem
              ? isDark
                ? 'border-white/18 bg-white/10 text-slate-100 hover:bg-white/14'
                : 'border-slate-300/90 bg-white text-slate-800 hover:border-slate-400 shadow-2xs'
              : isDark
                ? 'border-dashed border-white/18 bg-white/4 text-slate-300 hover:bg-white/8'
                : 'border-dashed border-slate-300 bg-slate-50/90 text-slate-500 hover:bg-slate-100'
        }`}
      >
        <button
          type="button"
          onClick={() => handleSelectSlot(slotId)}
          aria-pressed={active}
          aria-label={`${slotLabel}（${getDeskSlotMeta(slotId).label}）${equippedItem ? `: ${equippedItem.name}` : ': 空き'}`}
          className={`w-full flex flex-col items-center justify-center gap-0.5 px-1.5 py-1.5 cursor-pointer text-center ${
            isMat ? 'min-h-[60px]' : 'min-h-[60px]'
          }`}
        >
          <span
            className={`text-[9px] font-extrabold leading-none tracking-tight ${
              active ? 'text-amber-200' : mutedText
            }`}
          >
            {slotLabel}
          </span>
          <div
            className={`size-7 rounded-md flex items-center justify-center overflow-hidden ${
              active
                ? 'bg-white/18'
                : isDark
                  ? 'bg-white/6'
                  : 'bg-slate-100'
            }`}
          >
            {eqThumb ? (
              <img
                src={eqThumb}
                alt=""
                aria-hidden="true"
                className="size-full object-contain p-0.5"
              />
            ) : equippedItem ? (
              <span
                className="size-3.5 rounded-sm"
                style={{ backgroundColor: equippedItem.color }}
              />
            ) : (
              <span className="text-[11px] font-bold opacity-60">＋</span>
            )}
          </div>
          <span className="w-full text-[9px] font-bold leading-tight truncate">
            {equippedItem ? equippedItem.name : '+ 空き'}
          </span>
        </button>

        {equippedId && (
          <button
            type="button"
            disabled={busy}
            onClick={(e) => {
              e.stopPropagation();
              handlePlaceItem(slotId, null);
            }}
            aria-label={`${slotLabel}の${equippedItem?.name ?? 'アイテム'}を外す`}
            title="外す"
            className={`absolute -top-1.5 -right-1.5 grid size-4.5 place-items-center rounded-full border cursor-pointer transition-colors disabled:opacity-50 ${
              active
                ? 'bg-slate-900 border-amber-300 text-white hover:bg-rose-600'
                : isDark
                  ? 'bg-slate-800 border-white/25 text-slate-200 hover:bg-rose-600 hover:text-white'
                  : 'bg-white border-slate-300 text-slate-600 hover:bg-rose-500 hover:text-white hover:border-rose-500 shadow-2xs'
            }`}
          >
            <X size={9} strokeWidth={3} />
          </button>
        )}
      </div>
    );
  };

  const renderItemCard = (item: DeskItemDef, unlocked: boolean) => {
    const equippedInSlot = findEquippedSlotForItem(progress?.equipped, item.id);
    const equippedHere = equippedInSlot === selectedSlot;
    const equippedElsewhere = Boolean(equippedInSlot && equippedInSlot !== selectedSlot);
    const isProp = isPropPlacementSlot(item.slot);
    const catColor = getCategoryColor(item.category);
    const thumbUrl = thumbs[item.id];
    const oldSlotShortLabel = equippedInSlot ? getSpotShortLabel(equippedInSlot) : null;

    return (
      <div
        key={item.id}
        className={`group relative rounded-2xl border p-2 flex flex-col gap-1.5 transition-all ${
          equippedHere
            ? 'border-emerald-500 bg-emerald-500/10 ring-1 ring-emerald-500/50'
            : equippedElsewhere
              ? isDark
                ? 'border-amber-400/50 bg-amber-500/8'
                : 'border-amber-300 bg-amber-50/50'
              : unlocked
                ? isDark
                  ? 'border-white/12 bg-white/6 hover:bg-white/10'
                  : 'border-slate-200 bg-white hover:border-slate-300 shadow-2xs'
                : isDark
                  ? 'border-white/8 bg-white/3 opacity-85'
                  : 'border-slate-200/70 bg-slate-50/90 opacity-90'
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
              handlePlaceItem(selectedSlot, equippedHere ? null : item.id);
            }}
            className={`h-full w-full flex items-center justify-center ${
              unlocked ? 'cursor-pointer' : 'cursor-default'
            }`}
            aria-label={
              unlocked
                ? equippedHere
                  ? `${item.name}を外す`
                  : equippedElsewhere
                    ? `${item.name}を${selectedSlotLabel}に移動`
                    : `${item.name}を${selectedSlotLabel}に飾る`
                : item.name
            }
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

          {/* 配置中チェック */}
          {equippedHere ? (
            <span className="pointer-events-none absolute bottom-1.5 right-1.5 inline-flex items-center gap-0.5 rounded-full bg-emerald-600 text-white px-1.5 py-0.5 text-[9px] font-extrabold shadow-xs">
              <Check size={9} />
              <span>ここに配置中</span>
            </span>
          ) : equippedElsewhere && oldSlotShortLabel ? (
            <span className="pointer-events-none absolute bottom-1.5 right-1.5 inline-flex items-center rounded-full bg-amber-500 text-slate-950 px-1.5 py-0.5 text-[8.5px] font-extrabold shadow-xs">
              {oldSlotShortLabel}に配置中
            </span>
          ) : null}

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
          <div className="mt-auto space-y-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => handlePlaceItem(selectedSlot, equippedHere ? null : item.id)}
              className={`w-full inline-flex items-center justify-center gap-1 rounded-lg py-1 text-[10px] font-bold cursor-pointer transition-colors disabled:opacity-50 ${
                equippedHere
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : equippedElsewhere
                    ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                    : 'bg-[#536C80] hover:bg-[#465C6E] text-white'
              }`}
            >
              {equippedHere ? (
                <>
                  <Check size={11} />
                  <span>外す</span>
                </>
              ) : equippedElsewhere ? (
                <span>ここに移動</span>
              ) : (
                <span>ここに飾る</span>
              )}
            </button>

            {isProp && (
              <div className="grid grid-cols-4 gap-0.5" role="group" aria-label={`${item.name}の配置場所`}>
                {PROP_PLACEMENT_SLOTS.map((spot) => {
                  const isAtSpot = equippedInSlot === spot;
                  const isCurrentTarget = selectedSlot === spot;
                  return (
                    <button
                      key={spot}
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        handleSelectSlot(spot);
                        handlePlaceItem(spot, isAtSpot ? null : item.id);
                      }}
                      title={`${getSpotShortLabel(spot)}${isAtSpot ? 'から外す' : 'に置く'}`}
                      className={`rounded-md py-0.5 text-[8.5px] font-bold leading-tight cursor-pointer transition-colors disabled:opacity-50 whitespace-nowrap ${
                        isAtSpot
                          ? 'bg-emerald-600 text-white'
                          : isCurrentTarget
                            ? 'bg-[#536C80]/20 text-[#3E556B] dark:text-[#DCE8EF] border border-[#536C80]/40'
                            : `${subtleBg} ${mutedText} hover:opacity-85`
                      }`}
                    >
                      {getSpotShortLabel(spot)}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <span className={`mt-auto inline-flex items-center gap-1 text-[9.5px] font-semibold px-0.5 ${mutedText}`}>
            <Lock size={9.5} className="shrink-0" />
            <span className="truncate">{getUnlockConditionLabel(item)}</span>
          </span>
        )}
      </div>
    );
  };

  return (
    <>
      <aside
        aria-label="デスク模様替え＆宝箱パネル"
        className={`fixed z-30 border backdrop-blur-md flex flex-col overflow-hidden transition-all
          inset-x-0 bottom-0 rounded-t-3xl
          ${mobileTall ? 'max-h-[70dvh]' : 'max-h-[46dvh]'}
          md:inset-x-auto md:top-16 md:right-4 md:bottom-4 md:w-[364px] md:max-h-none md:rounded-3xl ${panelClass}`}
      >
        {/* モバイル高さ切替ハンドル */}
        <button
          type="button"
          onClick={() => setMobileTall((v) => !v)}
          aria-label={mobileTall ? 'パネルを低くしてデスクを見る' : 'パネルを広げる'}
          aria-expanded={mobileTall}
          className="md:hidden w-full flex items-center justify-center gap-1.5 pt-2 pb-1 text-[10px] font-bold opacity-75 hover:opacity-100 cursor-pointer shrink-0"
        >
          <span className="h-1 w-9 rounded-full bg-current/30" aria-hidden="true" />
          <span className="inline-flex items-center gap-0.5">
            {mobileTall ? (
              <>
                <ChevronDown size={12} />
                <span>縮める</span>
              </>
            ) : (
              <>
                <ChevronUp size={12} />
                <span>広げる</span>
              </>
            )}
          </span>
        </button>

        {/* ヘッダー */}
        <div className="flex items-center justify-between gap-2 px-4 pt-2 md:pt-3.5 pb-2.5 border-b border-current/8 shrink-0">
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
              {/* 2Dミニデスク配置マップ（6スポット） */}
              <div
                className={`rounded-2xl border p-2.5 space-y-1.5 ${
                  isDark
                    ? 'border-white/10 bg-white/4'
                    : 'border-slate-200/90 bg-slate-50/90'
                }`}
              >
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <span className={`text-[10px] font-extrabold ${mutedText}`}>
                    デスク配置マップ（壁側）
                  </span>
                  <span className="text-[10px] font-extrabold text-[#536C80] dark:text-[#DCE8EF] truncate">
                    選択中: {selectedSlotLabel}（{selectedSlotMeta.label}）
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {DESK_MAP_BACK_ROW.map(renderMapSpot)}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {DESK_MAP_FRONT_ROW.map(renderMapSpot)}
                </div>
                <div className={`flex items-center justify-between px-0.5 text-[9.5px] font-semibold ${mutedText}`}>
                  <span>手前側</span>
                  <span>
                    {isPropPlacementSlot(selectedSlot)
                      ? '小物・飾りは4か所に自由に移動できます'
                      : `${selectedSlotLabel}専用アイテムを表示中`}
                  </span>
                </div>
              </div>

              {/* フィルター（入手済みのみ + 教科） */}
              <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                <button
                  type="button"
                  onClick={() => setOwnedOnly((v) => !v)}
                  aria-pressed={ownedOnly}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                    ownedOnly
                      ? 'bg-emerald-600 text-white'
                      : `${subtleBg} ${mutedText} hover:opacity-85`
                  }`}
                >
                  {ownedOnly && <Check size={10} />}
                  <span>入手済みのみ</span>
                </button>
                <span className={`h-3 w-px shrink-0 ${isDark ? 'bg-white/15' : 'bg-slate-300'}`} aria-hidden="true" />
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
                  onClick={() => handlePlaceItem(selectedSlot, null)}
                  className={`w-full rounded-xl py-1.5 text-[11px] font-bold cursor-pointer transition-opacity hover:opacity-80 disabled:opacity-50 ${subtleBg} ${mutedText}`}
                >
                  {selectedSlotLabel}の装飾を外す
                </button>
              )}

              {/* 入手済みセクション（常に一番上） */}
              <section aria-label="入手済みアイテム" className="space-y-2">
                <div className="flex items-center justify-between px-0.5">
                  <h4 className="m-0 text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300">
                    入手済み（{ownedSlotItems.length}）
                  </h4>
                </div>
                {ownedSlotItems.length > 0 ? (
                  <div className="grid grid-cols-2 gap-2.5">
                    {ownedSlotItems.map((item) => renderItemCard(item, true))}
                  </div>
                ) : (
                  <div className={`rounded-2xl border border-dashed px-3 py-4 text-center text-[11px] font-semibold ${
                    isDark ? 'border-white/15 bg-white/3' : 'border-slate-300 bg-slate-50/70'
                  } ${mutedText}`}>
                    この枠に置ける入手済みアイテムはまだありません
                  </div>
                )}
              </section>

              {/* 未入手セクション */}
              {!ownedOnly && lockedSlotItems.length > 0 && (
                <section aria-label="未入手アイテム" className="space-y-2 pt-2 border-t border-current/8">
                  <div className="flex items-center justify-between px-0.5">
                    <h4 className={`m-0 text-[11px] font-extrabold ${mutedText}`}>
                      未入手（{lockedSlotItems.length}）
                    </h4>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {lockedSlotItems.map((item) => renderItemCard(item, false))}
                  </div>
                </section>
              )}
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
            /* 図鑑タブ（入手済みを常に最上部セクションに固定表示） */
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs font-extrabold">
                <span>コレクション図鑑</span>
                <span className="font-numbers text-[#536C80] dark:text-[#DCE8EF]">
                  {ownedCatalogItems.length} / {DESK_ITEMS.length}
                </span>
              </div>

              {/* 図鑑フィルター */}
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'all', label: `すべて (${DESK_ITEMS.length})` },
                    { id: 'owned', label: `入手済み (${ownedCatalogItems.length})` },
                    { id: 'locked', label: `未入手 (${lockedCatalogItems.length})` },
                  ] as const
                ).map((f) => {
                  const active = catalogFilter === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setCatalogFilter(f.id)}
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold cursor-pointer whitespace-nowrap transition-colors ${
                        active
                          ? 'bg-[#536C80] text-white'
                          : `${subtleBg} ${mutedText} hover:opacity-85`
                      }`}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>

              {catalogFilter !== 'locked' && (
                <section aria-label="入手済みコレクション" className="space-y-2">
                  <h4 className="m-0 text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300 px-0.5">
                    入手済み（{ownedCatalogItems.length}）
                  </h4>
                  {ownedCatalogItems.length > 0 ? (
                    <div className="grid grid-cols-2 gap-2.5">
                      {ownedCatalogItems.map((item) => {
                        const thumbUrl = thumbs[item.id];
                        const equippedSlot = findEquippedSlotForItem(progress?.equipped, item.id);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setPreviewItem(item)}
                            className={`text-left rounded-2xl border p-2 cursor-pointer transition-all flex flex-col gap-1.5 ${
                              equippedSlot
                                ? 'border-emerald-500/70 bg-emerald-500/10'
                                : isDark
                                  ? 'border-white/12 bg-white/6 hover:bg-white/12'
                                  : 'border-slate-200 bg-white hover:border-slate-300'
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
                                  className="h-full w-full object-contain p-1"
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
                              {equippedSlot && (
                                <span className="absolute bottom-1.5 right-1.5 rounded-full bg-emerald-600 text-white px-1.5 py-0.5 text-[8.5px] font-extrabold">
                                  {getSpotShortLabel(equippedSlot)}に配置
                                </span>
                              )}
                            </div>
                            <div className="px-0.5 min-w-0">
                              <p className="m-0 text-[11px] font-extrabold truncate">{item.name}</p>
                              <p className={`m-0 mt-0.5 text-[9.5px] truncate ${mutedText}`}>
                                {getCategoryLabel(item.category)} · {isPropPlacementSlot(item.slot) ? '小物/飾り' : getSpotShortLabel(item.slot)}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className={`rounded-2xl border border-dashed px-3 py-4 text-center text-[11px] font-semibold ${
                      isDark ? 'border-white/15 bg-white/3' : 'border-slate-300 bg-slate-50/70'
                    } ${mutedText}`}>
                      まだ入手済みアイテムはありません
                    </div>
                  )}
                </section>
              )}

              {catalogFilter !== 'owned' && lockedCatalogItems.length > 0 && (
                <section aria-label="未入手コレクション" className="space-y-2 pt-2 border-t border-current/8">
                  <h4 className={`m-0 text-[11px] font-extrabold px-0.5 ${mutedText}`}>
                    未入手（{lockedCatalogItems.length}）
                  </h4>
                  <div className="grid grid-cols-2 gap-2.5">
                    {lockedCatalogItems.map((item) => {
                      const thumbUrl = thumbs[item.id];
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setPreviewItem(item)}
                          className={`text-left rounded-2xl border p-2 cursor-pointer transition-all flex flex-col gap-1.5 ${
                            isDark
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
                                className="h-full w-full object-contain p-1 grayscale opacity-45"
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
                            <span className="absolute top-1.5 right-1.5 grid size-5 place-items-center rounded-full bg-slate-900/65 text-white">
                              <Lock size={9.5} />
                            </span>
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
                </section>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* 単体3Dボクセルプレビューモーダル */}
      {previewItem && (() => {
        const isUnlocked = unlockedSet.has(previewItem.id);
        const compatibleSlots = getCompatibleSlotsForItem(previewItem);
        const equippedSlot = findEquippedSlotForItem(progress?.equipped, previewItem.id);
        const isProp = isPropPlacementSlot(previewItem.slot);

        return (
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
                  {getCategoryLabel(previewItem.category)} · {isProp ? '小物/飾り（4か所配置可）' : getDeskSlotMeta(previewItem.slot).label}
                </span>
                <h4 className="m-0 text-base font-extrabold">{previewItem.name}</h4>
                <p className={`m-0 mt-1 text-xs leading-relaxed ${mutedText}`}>
                  {previewItem.description}
                </p>
              </div>
              {isUnlocked ? (
                <div className="space-y-2">
                  {isProp ? (
                    <>
                      <p className={`m-0 text-[10.5px] font-bold ${mutedText}`}>
                        {equippedSlot
                          ? `現在「${getSpotShortLabel(equippedSlot)}」に配置中 · 別の場所へ移動できます`
                          : '飾る場所を選んでください'}
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {compatibleSlots.map((spot) => {
                          const active = equippedSlot === spot;
                          return (
                            <button
                              key={spot}
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                handleSelectSlot(spot);
                                handlePlaceItem(spot, active ? null : previewItem.id);
                                setPreviewItem(null);
                              }}
                              className={`rounded-xl py-2 text-xs font-extrabold cursor-pointer transition-colors disabled:opacity-50 ${
                                active
                                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                  : 'bg-[#536C80] hover:bg-[#465C6E] text-white'
                              }`}
                            >
                              {active ? `${getSpotShortLabel(spot)}から外す` : `${getSpotShortLabel(spot)}に飾る`}
                            </button>
                          );
                        })}
                      </div>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        handleSelectSlot(previewItem.slot);
                        handlePlaceItem(previewItem.slot, equippedSlot === previewItem.slot ? null : previewItem.id);
                        setPreviewItem(null);
                      }}
                      className={`w-full rounded-xl py-2 text-xs font-extrabold cursor-pointer text-white ${
                        equippedSlot === previewItem.slot
                          ? 'bg-emerald-600 hover:bg-emerald-700'
                          : 'bg-[#536C80] hover:bg-[#465C6E]'
                      }`}
                    >
                      {equippedSlot === previewItem.slot ? 'デスクから外す' : '自分の席に飾る'}
                    </button>
                  )}
                </div>
              ) : (
                <div className={`rounded-xl py-2 text-xs font-bold ${subtleBg} ${mutedText}`}>
                  {getUnlockConditionLabel(previewItem)}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* 宝箱開封リビールモーダル */}
      {revealedItem && (() => {
        const isProp = isPropPlacementSlot(revealedItem.slot);
        return (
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
              {isProp ? (
                <div className="space-y-2">
                  <p className={`m-0 text-[10.5px] font-bold ${mutedText}`}>
                    飾る場所を選ぶ（1タップで配置）
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {PROP_PLACEMENT_SLOTS.map((spot) => (
                      <button
                        key={spot}
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          handleSelectSlot(spot);
                          handlePlaceItem(spot, revealedItem.id);
                          setRevealedItemId(null);
                        }}
                        className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white py-2 text-xs font-extrabold cursor-pointer disabled:opacity-50"
                      >
                        {getSpotShortLabel(spot)}に飾る
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setRevealedItemId(null)}
                    className={`w-full rounded-xl py-2 text-xs font-bold cursor-pointer ${subtleBg}`}
                  >
                    あとで
                  </button>
                </div>
              ) : (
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
                      handleSelectSlot(revealedItem.slot);
                      handlePlaceItem(revealedItem.slot, revealedItem.id);
                      setRevealedItemId(null);
                    }}
                    className="flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white py-2 text-xs font-extrabold cursor-pointer"
                  >
                    すぐ飾る
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })()}
    </>
  );
}
