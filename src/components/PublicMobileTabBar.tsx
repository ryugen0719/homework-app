'use client';

import Link from 'next/link';
import { Compass, LayoutGrid, LogIn, Play } from 'lucide-react';

export type PublicTabId = 'about' | 'demo' | 'gallery' | 'login' | 'changelog';

interface PublicMobileTabBarProps {
  active: PublicTabId;
}

const TABS: ReadonlyArray<{
  id: Exclude<PublicTabId, 'changelog'>;
  href: string;
  label: string;
  icon: typeof Compass;
}> = [
  { id: 'about', href: '/about', label: '紹介', icon: Compass },
  { id: 'demo', href: '/demo', label: 'デモ', icon: Play },
  { id: 'gallery', href: '/desk-gallery', label: '図鑑', icon: LayoutGrid },
  { id: 'login', href: '/', label: 'ログイン', icon: LogIn },
];

export default function PublicMobileTabBar({ active }: PublicMobileTabBarProps) {
  return (
    <nav
      aria-label="主要ナビゲーション"
      className="glass-bar fixed inset-x-0 bottom-0 z-40 border-t border-line/70 pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <div className="mx-auto grid max-w-lg grid-cols-4 px-2 pt-1 pb-1">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = active === tab.id;
          return (
            <Link
              key={tab.id}
              href={tab.href}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl px-1 text-[11px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                isActive
                  ? 'text-primary'
                  : 'text-muted hover:text-ink active:bg-card-subtle/70'
              }`}
            >
              <span
                className={`grid h-7 w-12 place-items-center rounded-full transition ${
                  isActive ? 'bg-primary-soft text-primary' : ''
                }`}
              >
                <Icon size={20} strokeWidth={isActive ? 2.4 : 2} aria-hidden="true" />
              </span>
              <span className="leading-none">{tab.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
