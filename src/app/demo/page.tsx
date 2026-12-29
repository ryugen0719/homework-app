'use client';
/* eslint-disable @next/next/no-img-element */

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ArrowRight, BookOpen, MapPin, Moon, Sparkles, Sun } from 'lucide-react';
import StudyRoomLoader from '../../components/study-room/StudyRoomLoader';
import PublicMobileTabBar from '../../components/PublicMobileTabBar';

const StudyRoomDemo = dynamic(
  () => import('../../components/study-room/StudyRoomDemo'),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-[24px] border border-line bg-card p-6 sm:p-10">
        <StudyRoomLoader
          variant="preview"
          label="3Dデモ自習室を準備しています"
        />
      </div>
    ),
  }
);

const DEMO_TIPS = [
  {
    icon: Sun,
    title: '時間帯を切り替え',
    body: '朝・昼・夕方・夜・深夜の光を切り替えられます。',
  },
  {
    icon: MapPin,
    title: '4つの場所へ移動',
    body: '1F大机・2F個室・ラウンジ・中庭を自由に移動できます。',
  },
  {
    icon: Sparkles,
    title: '2Fの机を模様替え',
    body: '全画面モードからボクセル小物の配置も試せます。',
  },
] as const;

export default function DemoPage() {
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
    <div className="min-h-screen bg-canvas text-ink">
      <header className="glass-bar sticky top-0 z-30 w-full">
        <div className="mx-auto flex h-14 w-full max-w-[1200px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/about"
              className="flex shrink-0 items-center gap-2.5 select-none hover:opacity-85 transition"
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-[10px] border border-black/[0.06] bg-white shadow-xs dark:border-white/15">
                <img
                  src="/logo.png"
                  alt=""
                  width={20}
                  height={20}
                  className="object-contain"
                />
              </span>
              <span className="text-[15px] font-bold tracking-tight text-ink">
                宿題ノート
              </span>
            </Link>
            <span className="hidden rounded-full border border-line bg-card-subtle px-2.5 py-0.5 text-[11px] font-semibold text-muted sm:inline-flex">
              インタラクティブデモ
            </span>
          </div>

          <nav className="flex items-center gap-1.5 sm:gap-2">
            <Link
              href="/about"
              className="hidden rounded-xl px-3 py-1.5 text-xs font-semibold text-muted transition hover:bg-card-subtle hover:text-ink md:inline-flex"
            >
              アプリ紹介
            </Link>
            <Link
              href="/desk-gallery"
              className="hidden rounded-xl px-3 py-1.5 text-xs font-semibold text-muted transition hover:bg-card-subtle hover:text-ink sm:inline-flex"
            >
              アイテム図鑑
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'ライトモードに切り替え' : 'ダークモードに切り替え'}
              className="grid size-10 shrink-0 place-items-center rounded-xl border border-line bg-card text-muted transition hover:bg-card-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
            >
              {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <Link
              href="/"
              className="inline-flex h-9 shrink-0 items-center justify-center rounded-xl bg-primary-fill px-3.5 text-xs font-semibold text-white transition hover:bg-primary-hover"
            >
              無料ではじめる
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1200px] px-4 pb-24 pt-6 sm:px-6 sm:pt-10 md:pb-10">
        <div className="mb-5 flex flex-col gap-2 sm:mb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="m-0 text-2xl font-extrabold tracking-tight text-ink [text-wrap:balance] sm:text-[28px]">
              登録なしで3D自習室を体験
            </h1>
            <p className="m-0 mt-1.5 text-sm leading-relaxed text-muted">
              時間帯の切り替え、1F・2F・ラウンジ・中庭への移動、ボクセル小物の模様替えをそのまま試せます。
            </p>
          </div>
          <Link
            href="/desk-gallery"
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 self-start text-xs font-semibold text-primary hover:underline sm:self-auto"
          >
            <BookOpen size={14} />
            全54種のアイテムを見る
          </Link>
        </div>

        {/* 試せること 3項目 */}
        <div className="mb-5 grid grid-cols-1 gap-2.5 sm:grid-cols-3 sm:gap-3">
          {DEMO_TIPS.map((tip) => {
            const Icon = tip.icon;
            return (
              <div
                key={tip.title}
                className="flex items-start gap-3 rounded-2xl border border-line bg-card px-4 py-3"
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary-ink">
                  <Icon size={15} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="m-0 text-xs font-bold text-ink">{tip.title}</p>
                  <p className="m-0 mt-0.5 text-[11px] leading-relaxed text-muted">
                    {tip.body}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        <StudyRoomDemo />

        <section className="mt-8 rounded-[24px] border border-line bg-card-elevated px-5 py-6 sm:mt-10 sm:flex sm:items-center sm:justify-between sm:gap-6 sm:px-8 sm:py-7">
          <div>
            <h2 className="m-0 text-lg font-bold tracking-tight text-ink sm:text-xl">
              自分の自習室をつくる
            </h2>
            <p className="m-0 mt-1 text-sm text-muted">
              Google・メールアドレスで登録すると、学習記録が自動で保存され友達を招待できます。
            </p>
          </div>
          <div className="mt-4 flex flex-col gap-2.5 sm:mt-0 sm:shrink-0 sm:flex-row sm:items-center">
            <Link
              href="/about"
              className="inline-flex h-12 w-full items-center justify-center rounded-xl border border-line bg-card px-4 text-sm font-semibold text-ink transition hover:bg-card-subtle sm:h-10 sm:w-auto sm:text-xs"
            >
              アプリの詳細を見る
            </Link>
            <Link
              href="/"
              className="inline-flex h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-primary-fill px-5 text-sm font-semibold text-white transition hover:bg-primary-hover sm:h-10 sm:w-auto sm:text-xs"
            >
              無料ではじめる
              <ArrowRight size={14} />
            </Link>
          </div>
        </section>
      </main>

      <PublicMobileTabBar active="demo" />
    </div>
  );
}
