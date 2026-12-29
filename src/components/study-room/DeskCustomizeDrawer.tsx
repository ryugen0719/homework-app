'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import confetti from 'canvas-confetti';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  Gift,
  Lock,
  Sparkles,
  X,
} from 'lucide-react';
import { useVoxelThumbnails } from './voxelThumbnailCache';
import {
  ALL_CHEST_CATEGORIES,
  DESK_ITEMS,
  DESK_LEVEL_META,
  DESK_LEVEL_THRESHOLDS,
  PROP_PLACEMENT_SLOTS,
  WALL_PLACEMENT_SLOTS,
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
type CatalogTypeFilter = 'all' | 'desk' | 'wall';

const WALL_MAP_ROW: readonly DeskSlotId[] = ['wallLeft', 'wallRight'];
const DESK_MAP_BACK_ROW: readonly DeskSlotId[] = ['lamp', 'symbol', 'backRight'];
const DESK_MAP_FRONT_ROW: readonly DeskSlotId[] = ['leftProp', 'mat', 'rightProp'];
const AUTO_SELECT_SLOT_ORDER: readonly DeskSlotId[] = [
  'leftProp',
  'rightProp',
  'symbol',
  'backRight',
  'wallLeft',
  'wallRight',
  'lamp',
  'mat',
];

const SPOT_LABEL_MAP: Record<DeskSlotId, string> = {
  wallLeft: '壁・左',
  wallRight: '壁・右',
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

function getItemKindLabel(item: DeskItemDef): string {
  if (item.slot === 'wall') return '壁飾り';
  if (isPropPlacementSlot(item.slot)) return '小物';
  if (item.slot === 'lamp') return 'ライト';
  if (item.slot === 'mat') return 'マット';
  return getDeskSlotMeta(item.slot).shortLabel;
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
  const [catalogTypeFilter, setCatalogTypeFilter] = useState<CatalogTypeFilter>('all');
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

  const {
    totalCatalogOwned,
    ownedCatalogItems,
    lockedCatalogItems,
    filteredCatalogTotal,
  } = useMemo(() => {
    let totalOwned = 0;
    const owned: DeskItemDef[] = [];
    const locked: DeskItemDef[] = [];
    for (const item of DESK_ITEMS) {
      const isOwned = unlockedSet.has(item.id);
      if (isOwned) totalOwned += 1;
      if (catalogTypeFilter === 'wall' && item.slot !== 'wall') continue;
      if (catalogTypeFilter === 'desk' && item.slot === 'wall') continue;
      if (isOwned) owned.push(item);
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
    return {
      totalCatalogOwned: totalOwned,
      ownedCatalogItems: owned,
      lockedCatalogItems: locked,
      filteredCatalogTotal: owned.length + locked.length,
    };
  }, [unlockedSet, progress, catalogTypeFilter]);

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
  const selectedSlotLabel = getSpotShortLabel(selectedSlot);
  const catalogPct = DESK_ITEMS.length > 0
    ? Math.round((totalCatalogOwned / DESK_ITEMS.length) * 100)
    : 0;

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

  // Borderless tonal surface tokens
  const panelClass = isDark
    ? 'bg-[#162030]/92 text-slate-50 shadow-[0_24px_64px_rgba(0,0,0,0.48)]'
    : 'bg-white/92 text-slate-900 shadow-[0_20px_56px_rgba(15,23,42,0.14)]';
  const tileBg = isDark ? 'bg-white/[0.06]' : 'bg-slate-900/[0.04]';
  const tileHoverBg = isDark ? 'hover:bg-white/[0.10]' : 'hover:bg-slate-900/[0.07]';
  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';
  const thumbStageBg = isDark ? 'bg-white/[0.05]' : 'bg-slate-900/[0.035]';

  const renderMapSpot = (slotId: DeskSlotId, compact = false) => {
    const active = selectedSlot === slotId;
    const equippedId = progress?.equipped?.[slotId] ?? null;
    const equippedItem = equippedId ? getDeskItemById(equippedId) : undefined;
    const eqThumb = equippedId ? thumbs[equippedId] : undefined;
    const slotLabel = getSpotShortLabel(slotId);

    return (
      <button
        key={slotId}
        type="button"
        onClick={() => handleSelectSlot(slotId)}
        aria-pressed={active}
        aria-label={`${slotLabel}（${getDeskSlotMeta(slotId).label}）${equippedItem ? `: ${equippedItem.name}` : ': 空き'}`}
        className={`w-full rounded-xl cursor-pointer transition-all text-center flex ${
          compact
            ? 'items-center gap-2 px-2.5 py-2'
            : 'flex-col items-center justify-center gap-1 px-1.5 py-2 min-h-[60px]'
        } ${
          active
            ? 'bg-[#3E5870] text-white shadow-[0_4px_14px_rgba(62,88,112,0.28)]'
            : equippedItem
              ? isDark
                ? 'bg-white/[0.10] text-slate-100 hover:bg-white/[0.14]'
                : 'bg-white text-slate-800 hover:bg-white shadow-[0_1px_4px_rgba(15,23,42,0.06)]'
              : isDark
                ? 'bg-white/[0.03] text-slate-400 hover:bg-white/[0.07]'
                : 'bg-slate-900/[0.025] text-slate-500 hover:bg-slate-900/[0.05]'
        }`}
      >
        <div
          className={`shrink-0 rounded-lg flex items-center justify-center overflow-hidden ${
            compact ? 'size-7' : 'size-6'
          } ${
            active
              ? 'bg-white/15'
              : isDark
                ? 'bg-white/[0.06]'
                : 'bg-slate-900/[0.04]'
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
              className="size-2.5 rounded-sm"
              style={{ backgroundColor: equippedItem.color }}
            />
          ) : (
            <span className="text-[10px] opacity-45">+</span>
          )}
        </div>
        <div className={compact ? 'min-w-0 text-left flex-1' : 'w-full min-w-0'}>
          <div
            className={`text-[9.5px] font-bold leading-none truncate ${
              active ? 'text-white/80' : mutedText
            }`}
          >
            {slotLabel}
          </div>
          {compact && (
            <div className="mt-0.5 text-[10px] font-semibold leading-tight truncate">
              {equippedItem ? equippedItem.name : '空き'}
            </div>
          )}
        </div>
      </button>
    );
  };

  const renderItemCard = (item: DeskItemDef, unlocked: boolean) => {
    const equippedInSlot = findEquippedSlotForItem(progress?.equipped, item.id);
    const equippedHere = equippedInSlot === selectedSlot;
    const equippedElsewhere = Boolean(equippedInSlot && equippedInSlot !== selectedSlot);
    const catColor = getCategoryColor(item.category);
    const thumbUrl = thumbs[item.id];
    const oldSlotShortLabel = equippedInSlot ? getSpotShortLabel(equippedInSlot) : null;

    const statusText = equippedHere
      ? '配置中'
      : equippedElsewhere && oldSlotShortLabel
        ? oldSlotShortLabel
        : unlocked
          ? getItemKindLabel(item)
          : getUnlockConditionLabel(item);

    return (
      <div
        key={item.id}
        className={`group relative rounded-2xl p-2 flex flex-col gap-1.5 transition-all ${
          equippedHere
            ? isDark
              ? 'bg-emerald-400/[0.15]'
              : 'bg-emerald-500/[0.12]'
            : equippedElsewhere
              ? isDark
                ? 'bg-amber-400/[0.12]'
                : 'bg-amber-500/[0.10]'
              : unlocked
                ? `${tileBg} ${tileHoverBg}`
                : isDark
                  ? 'bg-white/[0.025] opacity-75'
                  : 'bg-slate-900/[0.02] opacity-80'
        }`}
      >
        <button
          type="button"
          disabled={busy || !unlocked}
          onClick={() => {
            if (!unlocked) return;
            handlePlaceItem(selectedSlot, equippedHere ? null : item.id);
          }}
          className={`w-full text-left flex flex-col gap-1.5 ${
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
          {/* 3Dボクセルサムネイル */}
          <div
            className={`relative aspect-square w-full rounded-xl overflow-hidden flex items-center justify-center ${
              equippedHere
                ? isDark
                  ? 'bg-emerald-300/[0.08]'
                  : 'bg-white/75'
                : thumbStageBg
            }`}
          >
            {thumbUrl ? (
              <img
                src={thumbUrl}
                alt={item.name}
                className={`h-full w-full object-contain p-1.5 transition-transform duration-200 ${
                  unlocked ? 'group-hover:scale-105' : 'grayscale opacity-40'
                }`}
              />
            ) : (
              <span
                className="size-6 rounded-lg opacity-45 animate-pulse"
                style={{ backgroundColor: item.color }}
              />
            )}

            {/* 教科カラー最小ドット */}
            <span
              className="pointer-events-none absolute top-2 left-2 size-2 rounded-full"
              style={{ backgroundColor: catColor }}
            />

            {/* 未解放アイコン */}
            {!unlocked && (
              <span className="pointer-events-none absolute bottom-1.5 right-1.5 grid size-5 place-items-center rounded-full bg-slate-900/45 text-white">
                <Lock size={9.5} />
              </span>
            )}
          </div>

          {/* 1行アイテム名 + 1行ステータス */}
          <div className="px-0.5 min-w-0">
            <p className="m-0 text-[11px] font-bold leading-snug truncate">
              {item.name}
            </p>
            <p
              className={`m-0 mt-0.5 text-[9.5px] leading-tight truncate ${
                equippedHere
                  ? isDark
                    ? 'text-emerald-300 font-semibold'
                    : 'text-emerald-700 font-semibold'
                  : equippedElsewhere
                    ? isDark
                      ? 'text-amber-300 font-semibold'
                      : 'text-amber-700 font-semibold'
                    : mutedText
              }`}
            >
              {statusText}
            </p>
          </div>
        </button>

        {/* ホバー表示の3D拡大プレビューアイコン */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setPreviewItem(item);
          }}
          title="3Dで見る"
          aria-label={`${item.name}を3Dで見る`}
          className={`absolute top-3 right-3 grid size-6 place-items-center rounded-full cursor-pointer transition-all opacity-0 group-hover:opacity-100 focus:opacity-100 ${
            isDark
              ? 'bg-slate-900/75 text-slate-200 hover:bg-slate-900'
              : 'bg-white/90 text-slate-700 hover:bg-white shadow-[0_2px_6px_rgba(15,23,42,0.12)]'
          }`}
        >
          <Eye size={11.5} />
        </button>
      </div>
    );
  };

  return (
    <>
      <aside
        aria-label="デスク模様替え＆宝箱パネル"
        className={`fixed z-30 backdrop-blur-xl flex flex-col overflow-hidden transition-all
          inset-x-0 bottom-0 rounded-t-3xl
          ${mobileTall ? 'max-h-[70dvh]' : 'max-h-[46dvh]'}
          md:inset-x-auto md:top-16 md:right-4 md:bottom-4 md:w-[356px] md:max-h-none md:rounded-3xl ${panelClass}`}
      >
        {/* モバイル高さ切替グラバー */}
        <button
          type="button"
          onClick={() => setMobileTall((v) => !v)}
          aria-label={mobileTall ? 'パネルを低くしてデスクを見る' : 'パネルを広げる'}
          aria-expanded={mobileTall}
          className="md:hidden w-full flex items-center justify-center gap-1 pt-2.5 pb-1 opacity-60 hover:opacity-100 cursor-pointer shrink-0"
        >
          <span className="h-1 w-9 rounded-full bg-current/25" aria-hidden="true" />
          {mobileTall ? (
            <ChevronDown size={11} className="opacity-70" />
          ) : (
            <ChevronUp size={11} className="opacity-70" />
          )}
        </button>

        {/* ミニマルヘッダー */}
        <div className="flex items-center justify-between gap-2 px-4 pt-2 md:pt-4 pb-2 shrink-0">
          <div className="flex items-baseline gap-2 min-w-0">
            <h3 className="m-0 text-[15px] font-bold tracking-tight truncate">
              模様替え
            </h3>
            <span className={`text-[11px] font-semibold font-numbers ${mutedText}`}>
              Lv.{level}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="模様替えパネルを閉じる"
            className={`grid size-7 place-items-center rounded-full cursor-pointer transition-colors shrink-0 ${tileBg} ${tileHoverBg}`}
          >
            <X size={14} />
          </button>
        </div>

        {/* ボーダーレス セグメントタブ */}
        <div className="px-4 pb-3 shrink-0">
          <div className={`grid grid-cols-3 gap-0.5 rounded-2xl p-1 ${tileBg}`}>
            {(
              [
                { id: 'customize' as const, label: '模様替え' },
                { id: 'chests' as const, label: '宝箱', badge: totalPendingChests },
                { id: 'catalog' as const, label: '図鑑' },
              ]
            ).map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11.5px] font-bold cursor-pointer transition-all ${
                    active
                      ? isDark
                        ? 'bg-white/[0.14] text-white shadow-[0_1px_4px_rgba(0,0,0,0.2)]'
                        : 'bg-white text-slate-900 shadow-[0_1px_4px_rgba(15,23,42,0.08)]'
                      : `${mutedText} hover:opacity-85`
                  }`}
                >
                  <span>{t.label}</span>
                  {t.badge && t.badge > 0 ? (
                    <span className="inline-grid min-w-[15px] h-[15px] px-1 place-items-center rounded-full bg-amber-400 text-slate-900 text-[9px] font-extrabold font-numbers leading-none">
                      {t.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* コンテンツ本体 */}
        <div className="flex-1 overflow-y-auto px-4 pb-5 space-y-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {loading && !progress ? (
            <div className={`py-12 text-center text-xs font-medium ${mutedText}`}>
              読み込み中…
            </div>
          ) : tab === 'customize' ? (
            <>
              {/* 8スロット配置マップ（壁2 + 机6） */}
              <div className={`rounded-2xl p-2.5 space-y-1.5 ${tileBg}`}>
                <div className="flex items-center justify-between gap-2 px-1 pb-0.5">
                  <span className={`text-[10px] font-semibold ${mutedText}`}>
                    配置先 ·{' '}
                    <span className={isDark ? 'text-slate-100' : 'text-slate-800'}>
                      {selectedSlotLabel}
                    </span>
                  </span>
                  {currentEquippedId && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handlePlaceItem(selectedSlot, null)}
                      className={`text-[10px] font-semibold cursor-pointer transition-opacity hover:opacity-100 opacity-70 disabled:opacity-35 ${mutedText}`}
                    >
                      外す
                    </button>
                  )}
                </div>

                {/* 壁 Row (2列) */}
                <div className="grid grid-cols-2 gap-1.5">
                  {WALL_MAP_ROW.map((slotId) => renderMapSpot(slotId, true))}
                </div>
                {/* 机 奥 Row (3列) */}
                <div className="grid grid-cols-3 gap-1.5">
                  {DESK_MAP_BACK_ROW.map((slotId) => renderMapSpot(slotId))}
                </div>
                {/* 机 手前 Row (3列) */}
                <div className="grid grid-cols-3 gap-1.5">
                  {DESK_MAP_FRONT_ROW.map((slotId) => renderMapSpot(slotId))}
                </div>
              </div>

              {/* フィルター（スクロールバー非表示） */}
              <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <button
                  type="button"
                  onClick={() => setOwnedOnly((v) => !v)}
                  aria-pressed={ownedOnly}
                  className={`rounded-full px-2.5 py-1 text-[10.5px] font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                    ownedOnly
                      ? 'bg-[#3E5870] text-white'
                      : `${tileBg} ${mutedText} ${tileHoverBg}`
                  }`}
                >
                  入手済みのみ
                </button>
                <button
                  type="button"
                  onClick={() => setCategoryFilter('all')}
                  className={`rounded-full px-2.5 py-1 text-[10.5px] font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                    categoryFilter === 'all'
                      ? isDark
                        ? 'bg-white text-slate-900'
                        : 'bg-slate-900 text-white'
                      : `${tileBg} ${mutedText} ${tileHoverBg}`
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
                      className={`rounded-full px-2.5 py-1 text-[10.5px] font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                        active ? 'text-white' : `${tileBg} ${mutedText} ${tileHoverBg}`
                      }`}
                      style={active ? { backgroundColor: getCategoryColor(cat) } : undefined}
                    >
                      {getCategoryLabel(cat)}
                    </button>
                  );
                })}
              </div>

              {/* 入手済み（常に先頭） */}
              <section aria-label="入手済みアイテム" className="space-y-2">
                <h4 className={`m-0 text-[10.5px] font-semibold px-0.5 ${mutedText}`}>
                  入手済み · {ownedSlotItems.length}
                </h4>
                {ownedSlotItems.length > 0 ? (
                  <div className="grid grid-cols-2 gap-2.5">
                    {ownedSlotItems.map((item) => renderItemCard(item, true))}
                  </div>
                ) : (
                  <div className={`rounded-2xl px-3 py-6 text-center text-[11px] font-medium ${tileBg} ${mutedText}`}>
                    この枠のアイテムはまだありません
                  </div>
                )}
              </section>

              {/* 未入手 */}
              {!ownedOnly && lockedSlotItems.length > 0 && (
                <section aria-label="未入手アイテム" className="space-y-2 pt-1">
                  <h4 className={`m-0 text-[10.5px] font-semibold px-0.5 ${mutedText}`}>
                    未入手 · {lockedSlotItems.length}
                  </h4>
                  <div className="grid grid-cols-2 gap-2.5">
                    {lockedSlotItems.map((item) => renderItemCard(item, false))}
                  </div>
                </section>
              )}
            </>
          ) : tab === 'chests' ? (
            <div className="space-y-3">
              {/* デスクレベル進捗（ヘッダーから移動） */}
              <div className={`rounded-2xl p-3.5 space-y-2 ${tileBg}`}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-bold">
                    Lv.{level} · {levelMeta.name}
                  </span>
                  <span className={`text-[10.5px] font-semibold font-numbers ${mutedText}`}>
                    {progress?.nextLevel
                      ? `あと ${formatDuration(progress.nextLevel.remainingMinutes)}`
                      : 'MAX'}
                  </span>
                </div>
                <div className={`h-1 rounded-full overflow-hidden ${isDark ? 'bg-white/10' : 'bg-slate-900/[0.08]'}`}>
                  <div
                    className="h-full rounded-full bg-[#3E5870] dark:bg-sky-400 transition-all duration-500"
                    style={{ width: `${levelPct}%` }}
                  />
                </div>
              </div>

              {/* スペシャル宝箱 */}
              <div
                className={`rounded-2xl p-3.5 flex items-center justify-between gap-3 ${
                  isDark ? 'bg-amber-400/[0.12]' : 'bg-amber-500/[0.10]'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Sparkles size={13} className="text-amber-500 shrink-0" />
                    <span className="text-xs font-bold">スペシャル宝箱</span>
                  </div>
                  <p className={`m-0 mt-0.5 text-[10px] font-medium ${mutedText}`}>
                    収集 {progress?.specialUnlockedCount ?? 0}/{progress?.specialTotalCount ?? 6} · 教科レア完了後に出現
                  </p>
                </div>
                {(progress?.pendingChests.special ?? 0) > 0 && (
                  <button
                    type="button"
                    disabled={busy || Boolean(openingCategory)}
                    onClick={() => void handleOpenChestClick('special')}
                    className="inline-flex items-center gap-1 rounded-xl bg-amber-500 hover:bg-amber-600 text-white px-3 py-1.5 text-[11px] font-bold cursor-pointer active:scale-95 transition-all shrink-0"
                  >
                    <Gift size={12} />
                    <span>{progress?.pendingChests.special}</span>
                  </button>
                )}
              </div>

              {/* 8教科進捗 */}
              <div className="space-y-2">
                {(progress?.categories ?? []).map((cat) => {
                  const catColor = getCategoryColor(cat.categoryId);
                  const chestPct = Math.min(100, Math.round((cat.chestProgressMinutes / 60) * 100));
                  return (
                    <div key={cat.categoryId} className={`rounded-2xl p-3 space-y-2 ${tileBg}`}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="size-2 rounded-full shrink-0"
                            style={{ backgroundColor: catColor }}
                          />
                          <span className="text-xs font-bold truncate">
                            {getCategoryLabel(cat.categoryId)}
                          </span>
                          <span className={`text-[10px] font-semibold font-numbers ${mutedText}`}>
                            {formatDuration(cat.minutes)}
                          </span>
                          {cat.isRareCompleted && (
                            <span className="rounded-full bg-amber-400/25 text-amber-700 dark:text-amber-300 px-1.5 py-0.5 text-[9px] font-bold">
                              コンプ
                            </span>
                          )}
                        </div>
                        {cat.pendingChests > 0 && (
                          <button
                            type="button"
                            disabled={busy || Boolean(openingCategory)}
                            onClick={() => void handleOpenChestClick(cat.categoryId)}
                            className="inline-flex items-center gap-1 rounded-xl bg-amber-500 hover:bg-amber-600 text-white px-2.5 py-1 text-[10.5px] font-bold cursor-pointer active:scale-95 transition-all shrink-0"
                          >
                            <Gift size={11} />
                            <span>{cat.pendingChests}</span>
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1 text-[9px] font-numbers">
                        {getMilestoneThresholdsForCategory(cat.categoryId).map((m) => {
                          const reached = cat.minutes >= m;
                          return (
                            <span
                              key={m}
                              className={`flex-1 text-center rounded-md py-0.5 font-semibold ${
                                reached
                                  ? 'text-white'
                                  : `${isDark ? 'bg-white/[0.05]' : 'bg-slate-900/[0.04]'} ${mutedText}`
                              }`}
                              style={reached ? { backgroundColor: catColor } : undefined}
                            >
                              {m}分
                            </span>
                          );
                        })}
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[10px] font-medium">
                          <span className={mutedText}>
                            {cat.isRareCompleted ? '次のSP宝箱まで' : '次の宝箱まで'}
                          </span>
                          <span className="font-numbers font-semibold">
                            あと{cat.nextChestMinutes}分 · {cat.rareUnlockedCount}/{cat.rareTotalCount}
                          </span>
                        </div>
                        <div className={`h-1 rounded-full overflow-hidden ${isDark ? 'bg-white/10' : 'bg-slate-900/[0.07]'}`}>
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
            </div>
          ) : (
            /* コレクション図鑑（入手済み先頭・ボーダーレス） */
            <div className="space-y-3">
              {/* サマリー & 2pxバー */}
              <div className="space-y-1.5 px-0.5">
                <div className="flex items-baseline justify-between text-xs font-bold">
                  <span>コレクション</span>
                  <span className={`font-numbers text-[11px] font-semibold ${mutedText}`}>
                    {totalCatalogOwned} / {DESK_ITEMS.length} · {catalogPct}%
                  </span>
                </div>
                <div className={`h-0.5 w-full rounded-full overflow-hidden ${isDark ? 'bg-white/10' : 'bg-slate-900/[0.08]'}`}>
                  <div
                    className="h-full rounded-full bg-[#3E5870] dark:bg-sky-400 transition-all duration-500"
                    style={{ width: `${catalogPct}%` }}
                  />
                </div>
              </div>

              {/* 種別フィルター（すべて / 机 / 壁） */}
              <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {(
                  [
                    { id: 'all', label: 'すべて' },
                    { id: 'desk', label: '机' },
                    { id: 'wall', label: '壁' },
                  ] as const
                ).map((f) => {
                  const active = catalogTypeFilter === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setCatalogTypeFilter(f.id)}
                      className={`rounded-full px-3 py-1 text-[10.5px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                        active
                          ? isDark
                            ? 'bg-white text-slate-900'
                            : 'bg-slate-900 text-white'
                          : `${tileBg} ${mutedText} ${tileHoverBg}`
                      }`}
                    >
                      {f.label}
                    </button>
                  );
                })}
                <span className={`h-3 w-px shrink-0 ${isDark ? 'bg-white/12' : 'bg-slate-900/10'}`} aria-hidden="true" />
                {(
                  [
                    { id: 'all', label: `全${filteredCatalogTotal}` },
                    { id: 'owned', label: `入手済み ${ownedCatalogItems.length}` },
                    { id: 'locked', label: `未入手 ${lockedCatalogItems.length}` },
                  ] as const
                ).map((f) => {
                  const active = catalogFilter === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setCatalogFilter(f.id)}
                      className={`rounded-full px-2.5 py-1 text-[10.5px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                        active
                          ? 'bg-[#3E5870] text-white'
                          : `${tileBg} ${mutedText} ${tileHoverBg}`
                      }`}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>

              {catalogFilter !== 'locked' && (
                <section aria-label="入手済みコレクション" className="space-y-2">
                  <h4 className={`m-0 text-[10.5px] font-semibold px-0.5 ${mutedText}`}>
                    入手済み · {ownedCatalogItems.length}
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
                            className={`text-left rounded-2xl p-2 cursor-pointer transition-all flex flex-col gap-1.5 ${
                              equippedSlot
                                ? isDark
                                  ? 'bg-emerald-400/[0.15]'
                                  : 'bg-emerald-500/[0.12]'
                                : `${tileBg} ${tileHoverBg}`
                            }`}
                          >
                            <div
                              className={`relative aspect-square w-full rounded-xl overflow-hidden flex items-center justify-center ${
                                equippedSlot
                                  ? isDark
                                    ? 'bg-emerald-300/[0.08]'
                                    : 'bg-white/75'
                                  : thumbStageBg
                              }`}
                            >
                              {thumbUrl ? (
                                <img
                                  src={thumbUrl}
                                  alt={item.name}
                                  className="h-full w-full object-contain p-1.5"
                                />
                              ) : (
                                <span
                                  className="size-5 rounded-full opacity-45"
                                  style={{ backgroundColor: item.color }}
                                />
                              )}
                              <span
                                className="absolute top-2 left-2 size-2 rounded-full"
                                style={{ backgroundColor: getCategoryColor(item.category) }}
                              />
                            </div>
                            <div className="px-0.5 min-w-0">
                              <p className="m-0 text-[11px] font-bold leading-snug truncate">
                                {item.name}
                              </p>
                              <p
                                className={`m-0 mt-0.5 text-[9.5px] leading-tight truncate ${
                                  equippedSlot
                                    ? isDark
                                      ? 'text-emerald-300 font-semibold'
                                      : 'text-emerald-700 font-semibold'
                                    : mutedText
                                }`}
                              >
                                {equippedSlot
                                  ? getSpotShortLabel(equippedSlot)
                                  : `${getCategoryLabel(item.category)} · ${getItemKindLabel(item)}`}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className={`rounded-2xl px-3 py-6 text-center text-[11px] font-medium ${tileBg} ${mutedText}`}>
                      該当する入手済みアイテムはありません
                    </div>
                  )}
                </section>
              )}

              {catalogFilter !== 'owned' && lockedCatalogItems.length > 0 && (
                <section aria-label="未入手コレクション" className="space-y-2 pt-1">
                  <h4 className={`m-0 text-[10.5px] font-semibold px-0.5 ${mutedText}`}>
                    未入手 · {lockedCatalogItems.length}
                  </h4>
                  <div className="grid grid-cols-2 gap-2.5">
                    {lockedCatalogItems.map((item) => {
                      const thumbUrl = thumbs[item.id];
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setPreviewItem(item)}
                          className={`text-left rounded-2xl p-2 cursor-pointer transition-all flex flex-col gap-1.5 ${
                            isDark ? 'bg-white/[0.025] opacity-75' : 'bg-slate-900/[0.02] opacity-80'
                          }`}
                        >
                          <div
                            className={`relative aspect-square w-full rounded-xl overflow-hidden flex items-center justify-center ${thumbStageBg}`}
                          >
                            {thumbUrl ? (
                              <img
                                src={thumbUrl}
                                alt={item.name}
                                className="h-full w-full object-contain p-1.5 grayscale opacity-40"
                              />
                            ) : (
                              <span
                                className="size-5 rounded-full opacity-45"
                                style={{ backgroundColor: item.color }}
                              />
                            )}
                            <span
                              className="absolute top-2 left-2 size-2 rounded-full"
                              style={{ backgroundColor: getCategoryColor(item.category) }}
                            />
                            <span className="absolute bottom-1.5 right-1.5 grid size-5 place-items-center rounded-full bg-slate-900/45 text-white">
                              <Lock size={9.5} />
                            </span>
                          </div>
                          <div className="px-0.5 min-w-0">
                            <p className="m-0 text-[11px] font-bold leading-snug truncate">
                              {item.name}
                            </p>
                            <p className={`m-0 mt-0.5 text-[9.5px] leading-tight truncate ${mutedText}`}>
                              {getCategoryLabel(item.category)} · {getItemKindLabel(item)}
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
        const isWall = previewItem.slot === 'wall';
        const nonWallSlot: DeskSlotId | null = previewItem.slot === 'wall' ? null : previewItem.slot;
        const isProp = nonWallSlot !== null && isPropPlacementSlot(nonWallSlot);
        const hasMultiSlots = isWall || isProp;

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={previewItem.name}
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
            onClick={() => setPreviewItem(null)}
          >
            <div
              className={`w-full max-w-xs rounded-3xl p-5 text-center space-y-3 ${panelClass}`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-end -mb-4">
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  className={`grid size-7 place-items-center rounded-full cursor-pointer ${tileBg} ${tileHoverBg}`}
                  aria-label="閉じる"
                >
                  <X size={14} />
                </button>
              </div>
              <div className={`mx-auto flex justify-center rounded-2xl p-2 ${thumbStageBg}`}>
                <VoxelItemPreview itemId={previewItem.id} size={180} />
              </div>
              <div className="space-y-1">
                <span
                  className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold text-white"
                  style={{ backgroundColor: getCategoryColor(previewItem.category) }}
                >
                  {getCategoryLabel(previewItem.category)} · {isWall ? '壁飾り' : isProp ? '小物' : nonWallSlot ? getDeskSlotMeta(nonWallSlot).shortLabel : ''}
                </span>
                <h4 className="m-0 text-[15px] font-bold">{previewItem.name}</h4>
                <p className={`m-0 text-xs leading-relaxed ${mutedText}`}>
                  {previewItem.description}
                </p>
              </div>
              {isUnlocked ? (
                <div className="space-y-2 pt-1">
                  {hasMultiSlots ? (
                    <>
                      <p className={`m-0 text-[10.5px] font-medium ${mutedText}`}>
                        {equippedSlot
                          ? `${getSpotShortLabel(equippedSlot)}に配置中`
                          : '飾る場所を選ぶ'}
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
                              className={`rounded-xl py-2 text-xs font-bold cursor-pointer transition-colors disabled:opacity-50 ${
                                active
                                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                  : 'bg-[#3E5870] hover:bg-[#32485C] text-white'
                              }`}
                            >
                              {active ? `${getSpotShortLabel(spot)}から外す` : getSpotShortLabel(spot)}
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
                        if (!nonWallSlot) return;
                        handleSelectSlot(nonWallSlot);
                        handlePlaceItem(nonWallSlot, equippedSlot === nonWallSlot ? null : previewItem.id);
                        setPreviewItem(null);
                      }}
                      className={`w-full rounded-xl py-2.5 text-xs font-bold cursor-pointer text-white ${
                        nonWallSlot && equippedSlot === nonWallSlot
                          ? 'bg-emerald-600 hover:bg-emerald-700'
                          : 'bg-[#3E5870] hover:bg-[#32485C]'
                      }`}
                    >
                      {nonWallSlot && equippedSlot === nonWallSlot ? '外す' : '飾る'}
                    </button>
                  )}
                </div>
              ) : (
                <div className={`rounded-xl py-2 text-xs font-semibold ${tileBg} ${mutedText}`}>
                  {getUnlockConditionLabel(previewItem)}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* 宝箱開封リビールモーダル */}
      {revealedItem && (() => {
        const isWall = revealedItem.slot === 'wall';
        const nonWallSlot: DeskSlotId | null = revealedItem.slot === 'wall' ? null : revealedItem.slot;
        const isProp = nonWallSlot !== null && isPropPlacementSlot(nonWallSlot);
        const targetSlots = isWall ? WALL_PLACEMENT_SLOTS : PROP_PLACEMENT_SLOTS;
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="宝箱からアイテム獲得！"
            className="fixed inset-0 z-[75] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
            onClick={() => setRevealedItemId(null)}
          >
            <div
              className={`w-full max-w-xs rounded-3xl p-5 text-center space-y-3 ${panelClass}`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 text-amber-600 dark:text-amber-300 px-3 py-1 text-[11px] font-bold">
                <Sparkles size={13} />
                <span>{revealedItem.rarity === 'special' ? 'スペシャル獲得' : 'レア獲得'}</span>
              </div>
              <div className={`mx-auto flex justify-center rounded-2xl p-2 ${thumbStageBg}`}>
                <VoxelItemPreview itemId={revealedItem.id} size={190} />
              </div>
              <div className="space-y-1">
                <h4 className="m-0 text-[15px] font-bold">{revealedItem.name}</h4>
                <p className={`m-0 text-xs leading-relaxed ${mutedText}`}>
                  {revealedItem.description}
                </p>
              </div>
              {isWall || isProp ? (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-2 gap-1.5">
                    {targetSlots.map((spot) => (
                      <button
                        key={spot}
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          handleSelectSlot(spot);
                          handlePlaceItem(spot, revealedItem.id);
                          setRevealedItemId(null);
                        }}
                        className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        {getSpotShortLabel(spot)}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setRevealedItemId(null)}
                    className={`w-full rounded-xl py-2 text-xs font-semibold cursor-pointer ${tileBg} ${tileHoverBg}`}
                  >
                    あとで
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setRevealedItemId(null)}
                    className={`flex-1 rounded-xl py-2 text-xs font-semibold cursor-pointer ${tileBg} ${tileHoverBg}`}
                  >
                    あとで
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (!nonWallSlot) return;
                      handleSelectSlot(nonWallSlot);
                      handlePlaceItem(nonWallSlot, revealedItem.id);
                      setRevealedItemId(null);
                    }}
                    className="flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white py-2 text-xs font-bold cursor-pointer"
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
