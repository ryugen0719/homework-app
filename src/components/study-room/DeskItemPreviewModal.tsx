'use client';

import { useEffect } from 'react';
import dynamic from 'next/dynamic';
import { X } from 'lucide-react';
import {
  getCategoryColor,
  getCategoryLabel,
  getDeskSlotMeta,
  getUnlockConditionLabel,
  isPropPlacementSlot,
  type DeskItemDef,
  type DeskSlotId,
} from '../../lib/study-desk';

const VoxelItemPreview = dynamic(() => import('./VoxelItemPreview'), { ssr: false });

interface DeskItemPreviewModalProps {
  item: DeskItemDef | null;
  isDark?: boolean;
  ownerName?: string;
  slotLabel?: string;
  onClose: () => void;
}

export default function DeskItemPreviewModal({
  item,
  isDark = false,
  ownerName,
  slotLabel,
  onClose,
}: DeskItemPreviewModalProps) {
  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [item, onClose]);

  if (!item) return null;

  const isWall = item.slot === 'wall';
  const nonWallSlot: DeskSlotId | null = item.slot === 'wall' ? null : item.slot;
  const isProp = nonWallSlot !== null && isPropPlacementSlot(nonWallSlot);
  const kindLabel = isWall
    ? '壁飾り'
    : isProp
      ? '小物'
      : nonWallSlot
        ? getDeskSlotMeta(nonWallSlot).shortLabel
        : '';

  const panelClass = isDark
    ? 'bg-[#162030]/92 text-slate-50 shadow-[0_24px_64px_rgba(0,0,0,0.48)]'
    : 'bg-white/92 text-slate-900 shadow-[0_20px_56px_rgba(15,23,42,0.14)]';
  const tileBg = isDark ? 'bg-white/[0.06]' : 'bg-slate-900/[0.04]';
  const tileHoverBg = isDark ? 'hover:bg-white/[0.10]' : 'hover:bg-slate-900/[0.07]';
  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';
  const thumbStageBg = isDark ? 'bg-white/[0.05]' : 'bg-slate-900/[0.035]';

  const metaLine = ownerName && slotLabel
    ? `${ownerName} · ${slotLabel}に配置中`
    : ownerName
      ? ownerName
      : slotLabel
        ? `${slotLabel}に配置中`
        : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={item.name}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-xs rounded-3xl p-5 text-center space-y-3 ${panelClass}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-end -mb-4">
          <button
            type="button"
            onClick={onClose}
            className={`grid size-7 place-items-center rounded-full cursor-pointer ${tileBg} ${tileHoverBg}`}
            aria-label="閉じる"
          >
            <X size={14} />
          </button>
        </div>
        <div className={`mx-auto flex justify-center rounded-2xl p-2 ${thumbStageBg}`}>
          <VoxelItemPreview itemId={item.id} size={180} />
        </div>
        <div className="space-y-1">
          <span
            className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold text-white"
            style={{ backgroundColor: getCategoryColor(item.category) }}
          >
            {getCategoryLabel(item.category)} · {kindLabel}
          </span>
          <h4 className="m-0 text-[15px] font-bold">{item.name}</h4>
          {metaLine && (
            <p className={`m-0 text-[11px] font-semibold ${mutedText}`}>
              {metaLine}
            </p>
          )}
          <p className={`m-0 text-xs leading-relaxed ${mutedText}`}>
            {item.description}
          </p>
        </div>
        <div className={`rounded-xl py-2 text-xs font-semibold ${tileBg} ${mutedText}`}>
          {getUnlockConditionLabel(item)}
        </div>
      </div>
    </div>
  );
}
