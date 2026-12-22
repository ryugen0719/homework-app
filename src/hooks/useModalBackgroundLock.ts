'use client';

import { useEffect } from 'react';

let activeModalLocks = 0;
let savedHtmlOverflow = '';
let savedBodyOverflow = '';
let savedBodyOverscroll = '';

function acquireLock() {
  if (typeof document === 'undefined') return;
  if (activeModalLocks === 0) {
    savedHtmlOverflow = document.documentElement.style.overflow;
    savedBodyOverflow = document.body.style.overflow;
    savedBodyOverscroll = document.body.style.overscrollBehavior;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';
    document.body.dataset.modalOpen = 'true';
  }
  activeModalLocks += 1;
}

function releaseLock() {
  if (typeof document === 'undefined') return;
  activeModalLocks = Math.max(0, activeModalLocks - 1);
  if (activeModalLocks === 0) {
    document.documentElement.style.overflow = savedHtmlOverflow;
    document.body.style.overflow = savedBodyOverflow;
    document.body.style.overscrollBehavior = savedBodyOverscroll;
    delete document.body.dataset.modalOpen;
  }
}

/**
 * モーダル表示中に背景のスクロール・操作（キーボード・オーバースクロール）を確実にブロックする。
 * 参照カウント付きのため、モーダルを重ねて開いても最後までロックが維持される。
 */
export function useModalBackgroundLock(active = true): void {
  useEffect(() => {
    if (!active) return;
    acquireLock();
    return () => {
      releaseLock();
    };
  }, [active]);
}
