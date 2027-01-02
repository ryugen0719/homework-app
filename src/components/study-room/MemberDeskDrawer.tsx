'use client';

import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import StudentAvatar from '../StudentAvatar';
import { useVoxelThumbnails } from './voxelThumbnailCache';
import {
  DESK_ITEMS,
  findEquippedSlotForItem,
  getCategoryColor,
  getCategoryLabel,
  getDeskItemById,
  getDeskSlotMeta,
  isPropPlacementSlot,
  type DeskItemDef,
  type DeskMemberCollection,
  type DeskSlotId,
} from '../../lib/study-desk';
import type { StudyRoomMember } from './types';

type DrawerTab = 'equipped' | 'owned';
type TypeFilter = 'all' | 'desk' | 'wall';

const SLOT_ORDER: readonly DeskSlotId[] = [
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

interface MemberDeskDrawerProps {
  open: boolean;
  member: StudyRoomMember | null;
  collection: DeskMemberCollection | null;
  loading: boolean;
  error?: string | null;
  isDark?: boolean;
  onClose: () => void;
  onPreviewItem: (item: DeskItemDef, meta?: { ownerName?: string; slotLabel?: string }) => void;
}

export default function MemberDeskDrawer({
  open,
  member,
  collection,
  loading,
  error = null,
  isDark = false,
  onClose,
  onPreviewItem,
}: MemberDeskDrawerProps) {
  const [tab, setTab] = useState<DrawerTab>('equipped');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [mobileTall, setMobileTall] = useState(false);
  const [prevMemberId, setPrevMemberId] = useState<string | null>(member?.studentId ?? null);
  const thumbs = useVoxelThumbnails(open);

  const currentMemberId = member?.studentId ?? null;
  if (currentMemberId !== prevMemberId) {
    setPrevMemberId(currentMemberId);
    setTab('equipped');
    setTypeFilter('all');
  }

  const equipped = member?.deskConfig?.equipped ?? collection?.equipped;

  const equippedEntries = useMemo(() => {
    if (!equipped) return [];
    const list: Array<{ slot: DeskSlotId; slotLabel: string; item: DeskItemDef }> = [];
    for (const slot of SLOT_ORDER) {
      const itemId = equipped[slot];
      if (!itemId) continue;
      const item = getDeskItemById(itemId);
      if (!item) continue;
      list.push({ slot, slotLabel: getSpotShortLabel(slot), item });
    }
    return list;
  }, [equipped]);

  const unlockedSet = useMemo(
    () => new Set(collection?.unlockedItems ?? []),
    [collection]
  );

  const totalOwnedCount = collection?.unlockedItems.length ?? 0;

  const ownedItems = useMemo(() => {
    if (!collection) return [];
    const filtered = DESK_ITEMS.filter((item) => {
      if (!unlockedSet.has(item.id)) return false;
      if (typeFilter === 'wall' && item.slot !== 'wall') return false;
      if (typeFilter === 'desk' && item.slot === 'wall') return false;
      return true;
    });
    filtered.sort((a, b) => {
      const aEq = findEquippedSlotForItem(equipped, a.id) ? 0 : 1;
      const bEq = findEquippedSlotForItem(equipped, b.id) ? 0 : 1;
      if (aEq !== bEq) return aEq - bEq;
      const rDiff = RARITY_ORDER[a.rarity] - RARITY_ORDER[b.rarity];
      if (rDiff !== 0) return rDiff;
      return a.name.localeCompare(b.name, 'ja');
    });
    return filtered;
  }, [collection, unlockedSet, typeFilter, equipped]);

  if (!open || !member) return null;

  const level = member.deskConfig?.level ?? collection?.level ?? 1;
  const catalogPct = DESK_ITEMS.length > 0
    ? Math.round((totalOwnedCount / DESK_ITEMS.length) * 100)
    : 0;

  const panelClass = isDark
    ? 'bg-[#162030]/92 text-slate-50 shadow-[0_24px_64px_rgba(0,0,0,0.48)]'
    : 'bg-white/92 text-slate-900 shadow-[0_20px_56px_rgba(15,23,42,0.14)]';
  const tileBg = isDark ? 'bg-white/[0.06]' : 'bg-slate-900/[0.04]';
  const tileHoverBg = isDark ? 'hover:bg-white/[0.10]' : 'hover:bg-slate-900/[0.07]';
  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';
  const thumbStageBg = isDark ? 'bg-white/[0.05]' : 'bg-slate-900/[0.035]';

  const ownedCountLabel = collection
    ? `${totalOwnedCount}`
    : loading
      ? '…'
      : '-';

  return (
    <aside
      aria-label={`${member.displayName}の持ち物パネル`}
      className={`absolute z-30 backdrop-blur-xl flex flex-col overflow-hidden transition-all
        inset-x-0 bottom-0 rounded-t-3xl
        ${mobileTall ? 'max-h-[70dvh]' : 'max-h-[46dvh]'}
        md:inset-x-auto md:top-16 md:right-4 md:bottom-4 md:w-[356px] md:max-h-none md:rounded-3xl ${panelClass}`}
    >
      {/* モバイル高さ切替グラバー */}
      <button
        type="button"
        onClick={() => setMobileTall((v) => !v)}
        aria-label={mobileTall ? 'パネルを低くして部屋を見る' : 'パネルを広げる'}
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

      {/* ヘッダー */}
      <div className="flex items-center justify-between gap-2 px-4 pt-2 md:pt-4 pb-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <StudentAvatar
            avatarUrl={member.avatarUrl}
            icon={member.icon}
            color={member.color}
            name={member.displayName}
            size="sm"
            shape="circle"
            className="shrink-0"
          />
          <div className="flex items-baseline gap-2 min-w-0">
            <h3 className="m-0 text-[15px] font-bold tracking-tight truncate">
              {member.displayName}の持ち物
            </h3>
            <span className={`text-[11px] font-semibold font-numbers shrink-0 ${mutedText}`}>
              Lv.{level}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="持ち物パネルを閉じる"
          className={`grid size-7 place-items-center rounded-full cursor-pointer transition-colors shrink-0 ${tileBg} ${tileHoverBg}`}
        >
          <X size={14} />
        </button>
      </div>

      {/* 2タブセグメント */}
      <div className="px-4 pb-3 shrink-0">
        <div className={`grid grid-cols-2 gap-0.5 rounded-2xl p-1 ${tileBg}`}>
          {(
            [
              { id: 'equipped' as const, label: `配置中 (${equippedEntries.length})` },
              { id: 'owned' as const, label: `所持済み (${ownedCountLabel})` },
            ]
          ).map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center justify-center rounded-xl py-1.5 text-[11.5px] font-bold cursor-pointer transition-all ${
                  active
                    ? isDark
                      ? 'bg-white/[0.14] text-white shadow-[0_1px_4px_rgba(0,0,0,0.2)]'
                      : 'bg-white text-slate-900 shadow-[0_1px_4px_rgba(15,23,42,0.08)]'
                    : `${mutedText} hover:opacity-85`
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* コンテンツ本体 */}
      <div className="flex-1 overflow-y-auto px-4 pb-5 space-y-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tab === 'equipped' ? (
          equippedEntries.length > 0 ? (
            <div className="grid grid-cols-2 gap-2.5">
              {equippedEntries.map(({ slot, slotLabel, item }) => {
                const thumbUrl = thumbs[item.id];
                return (
                  <button
                    key={slot}
                    type="button"
                    onClick={() =>
                      onPreviewItem(item, {
                        ownerName: member.displayName,
                        slotLabel,
                      })
                    }
                    className={`group text-left rounded-2xl p-2 flex flex-col gap-1.5 cursor-pointer transition-all ${tileBg} ${tileHoverBg}`}
                  >
                    <div
                      className={`relative aspect-square w-full rounded-xl overflow-hidden flex items-center justify-center ${thumbStageBg}`}
                    >
                      {thumbUrl ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={thumbUrl}
                          alt={item.name}
                          className="h-full w-full object-contain p-1.5 transition-transform duration-200 group-hover:scale-105"
                        />
                      ) : (
                        <span
                          className="size-6 rounded-lg opacity-45 animate-pulse"
                          style={{ backgroundColor: item.color }}
                        />
                      )}
                      <span
                        className="pointer-events-none absolute top-2 left-2 size-2 rounded-full"
                        style={{ backgroundColor: getCategoryColor(item.category) }}
                      />
                    </div>
                    <div className="px-0.5 min-w-0">
                      <p className="m-0 text-[11px] font-bold leading-snug truncate">
                        {item.name}
                      </p>
                      <p className={`m-0 mt-0.5 text-[9.5px] leading-tight truncate font-semibold ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                        {slotLabel}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className={`rounded-2xl px-3 py-10 text-center text-[11.5px] font-medium ${tileBg} ${mutedText}`}>
              まだアイテムが置かれていません
            </div>
          )
        ) : loading && !collection ? (
          <div className={`py-12 text-center text-xs font-medium ${mutedText}`}>
            読み込み中…
          </div>
        ) : error && !collection ? (
          <div className={`rounded-2xl px-3 py-8 text-center text-xs font-medium ${tileBg} ${mutedText}`}>
            {error}
          </div>
        ) : (
          <div className="space-y-3">
            {/* 収集サマリー & 2pxバー */}
            <div className="space-y-1.5 px-0.5">
              <div className="flex items-baseline justify-between text-xs font-bold">
                <span>所持アイテム</span>
                <span className={`font-numbers text-[11px] font-semibold ${mutedText}`}>
                  収集 {totalOwnedCount} / {DESK_ITEMS.length} · {catalogPct}%
                </span>
              </div>
              <div className={`h-0.5 w-full rounded-full overflow-hidden ${isDark ? 'bg-white/10' : 'bg-slate-900/[0.08]'}`}>
                <div
                  className={`h-full rounded-full transition-all duration-500 ${isDark ? 'bg-sky-400' : 'bg-[#3E5870]'}`}
                  style={{ width: `${catalogPct}%` }}
                />
              </div>
            </div>

            {/* 種別フィルター */}
            <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {(
                [
                  { id: 'all', label: 'すべて' },
                  { id: 'desk', label: '机' },
                  { id: 'wall', label: '壁' },
                ] as const
              ).map((f) => {
                const active = typeFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setTypeFilter(f.id)}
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
            </div>

            {ownedItems.length > 0 ? (
              <div className="grid grid-cols-2 gap-2.5">
                {ownedItems.map((item) => {
                  const thumbUrl = thumbs[item.id];
                  const equippedSlot = findEquippedSlotForItem(equipped, item.id);
                  const slotLabel = equippedSlot ? getSpotShortLabel(equippedSlot) : undefined;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        onPreviewItem(item, {
                          ownerName: member.displayName,
                          slotLabel,
                        })
                      }
                      className={`group text-left rounded-2xl p-2 cursor-pointer transition-all flex flex-col gap-1.5 ${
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
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={thumbUrl}
                            alt={item.name}
                            className="h-full w-full object-contain p-1.5 transition-transform duration-200 group-hover:scale-105"
                          />
                        ) : (
                          <span
                            className="size-5 rounded-full opacity-45"
                            style={{ backgroundColor: item.color }}
                          />
                        )}
                        <span
                          className="pointer-events-none absolute top-2 left-2 size-2 rounded-full"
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
                          {slotLabel ?? `${getCategoryLabel(item.category)} · ${getItemKindLabel(item)}`}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className={`rounded-2xl px-3 py-8 text-center text-[11.5px] font-medium ${tileBg} ${mutedText}`}>
                {totalOwnedCount === 0
                  ? 'まだアイテムを持っていません'
                  : '該当するアイテムはありません'}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
