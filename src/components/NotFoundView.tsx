'use client';
/* eslint-disable @next/next/no-img-element */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, Compass, Home, LogIn, Moon, Sun } from 'lucide-react';
import AmbientParticles from './AmbientParticles';

const QUICK_LINKS = [
  {
    href: '/demo',
    label: '3D自習室を体験',
    description: '登録なしでそのまま試せます',
    icon: Compass,
  },
  {
    href: '/login',
    label: 'ログイン・新規登録',
    description: '学習記録やマイ自習室をひらく',
    icon: LogIn,
  },
] as const;

export default function NotFoundView() {
  const router = useRouter();
  const [theme, setTheme] = useState<'light' | 'dark'>('light');

  useEffect(() => {
    const sync = () => {
      const current = document.documentElement.getAttribute('data-theme');
      setTheme(current === 'dark' ? 'dark' : 'light');
    };
    sync();
  }, []);

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem('theme', next);
    } catch {
      // ignore storage errors
    }
  }

  return (
    <div className="relative flex min-h-[100dvh] flex-col bg-canvas text-ink overflow-x-clip">
      <AmbientParticles theme={theme} />

      <header className="glass-bar sticky top-0 z-30 w-full !border-b-0">
        <div className="mx-auto flex h-14 w-full max-w-[1200px] items-center justify-between gap-2 px-4 sm:px-6">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2.5 select-none transition hover:opacity-85"
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-white shadow-xs">
              <img
                src="/logo.png"
                alt=""
                width={20}
                height={20}
                className="object-contain"
              />
            </span>
            <span className="text-[16px] font-extrabold tracking-[-0.03em] text-ink">
              studynote
            </span>
          </Link>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'ライトモードに切り替え' : 'ダークモードに切り替え'}
            className="grid size-10 shrink-0 place-items-center rounded-xl text-muted transition hover:bg-card-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
          >
            {theme === 'dark' ? (
              <Sun size={18} strokeWidth={1.9} aria-hidden="true" />
            ) : (
              <Moon size={18} strokeWidth={1.9} aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-12 sm:px-6 sm:py-16">
        <div className="w-full max-w-xl text-center">
          <div className="mx-auto mb-5 grid size-14 place-items-center rounded-2xl bg-card shadow-[0_10px_30px_-16px_rgba(15,23,42,0.18)]">
            <img
              src="/logo.png"
              alt=""
              width={32}
              height={32}
              className="object-contain"
            />
          </div>

          <p className="m-0 font-numbers text-6xl font-extrabold leading-none tracking-[-0.05em] text-primary sm:text-7xl">
            404
          </p>

          <h1 className="m-0 mt-4 text-xl font-extrabold tracking-[-0.02em] text-ink [text-wrap:balance] sm:text-2xl">
            ページが見つかりません
          </h1>

          <p className="m-0 mt-2.5 text-sm leading-relaxed text-muted [text-wrap:balance]">
            アクセスしたURLは移動または削除された可能性があります。
            <br className="hidden sm:block" />
            アドレスをお確かめのうえ、下のリンクから移動してください。
          </p>

          <div className="mt-7 flex flex-col items-center justify-center gap-2.5 sm:flex-row">
            <Link
              href="/"
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary-fill px-5 text-sm font-semibold text-white shadow-[0_10px_24px_-12px_rgba(0,87,255,0.55)] transition hover:bg-primary-hover active:scale-[0.98] sm:w-auto"
            >
              <Home size={16} strokeWidth={2} aria-hidden="true" />
              <span>トップページに戻る</span>
            </Link>

            <button
              type="button"
              onClick={() => {
                if (
                  typeof window !== 'undefined' &&
                  window.history.length > 1 &&
                  document.referrer.startsWith(window.location.origin)
                ) {
                  router.back();
                } else {
                  router.push('/');
                }
              }}
              className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-card px-5 text-sm font-semibold text-ink shadow-[0_6px_20px_-14px_rgba(15,23,42,0.18)] transition hover:bg-card-subtle active:scale-[0.98] cursor-pointer sm:w-auto"
            >
              <ArrowLeft size={16} strokeWidth={2} aria-hidden="true" />
              <span>前のページに戻る</span>
            </button>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-2.5 text-left sm:grid-cols-2">
            {QUICK_LINKS.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="group flex items-center gap-3 rounded-2xl bg-card/90 p-3.5 shadow-[0_8px_28px_-20px_rgba(15,23,42,0.18)] backdrop-blur-sm transition hover:-translate-y-0.5 hover:bg-card"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-card-subtle text-primary transition group-hover:bg-primary-soft">
                    <Icon size={17} strokeWidth={1.9} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="m-0 text-xs font-bold text-ink">
                      {item.label}
                    </p>
                    <p className="m-0 mt-0.5 text-[11px] leading-snug text-muted">
                      {item.description}
                    </p>
                  </div>
                  <ArrowRight
                    size={14}
                    className="shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-ink"
                    aria-hidden="true"
                  />
                </Link>
              );
            })}
          </div>
        </div>
      </main>
    </div>
  );
}
