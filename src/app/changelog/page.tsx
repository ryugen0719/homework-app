'use client';
/* eslint-disable @next/next/no-img-element */

import Link from 'next/link';
import {
  ArrowLeft,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import {
  APP_RELEASE_DATE,
  APP_VERSION,
  RELEASE_NOTES,
  type ReleaseEntry,
} from '../../lib/release-notes';

const CATEGORY_META: Record<
  ReleaseEntry['changes'][number]['category'],
  { label: string; className: string; icon: typeof Sparkles }
> = {
  new: {
    label: '新機能',
    className: 'bg-primary-soft text-primary-ink border-primary/20',
    icon: Sparkles,
  },
  improved: {
    label: '改善',
    className: 'bg-card-subtle text-ink border-line',
    icon: CheckCircle2,
  },
  security: {
    label: 'セキュリティ',
    className: 'bg-reward-soft text-reward-ink border-reward-line/50',
    icon: ShieldCheck,
  },
  fix: {
    label: '修正',
    className: 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/25',
    icon: Wrench,
  },
};

export default function ChangelogPage() {
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="glass-bar sticky top-0 z-30 w-full">
        <div className="mx-auto flex h-14 w-full max-w-[820px] items-center justify-between px-4 sm:px-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl px-2 py-1.5 text-xs font-semibold text-muted transition hover:bg-card-subtle hover:text-ink"
          >
            <ArrowLeft size={15} />
            <span>studynoteに戻る</span>
          </Link>

          <div className="flex items-center gap-2 select-none">
            <span className="grid size-7 shrink-0 place-items-center rounded-[8px] border border-black/[0.06] bg-white shadow-xs dark:border-white/15">
              <img src="/logo.png" alt="" width={18} height={18} className="object-contain" />
            </span>
            <span className="text-sm font-bold tracking-tight text-ink">更新情報</span>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[820px] px-4 py-10 sm:px-6 sm:py-14">
        {/* Hero Version Card */}
        <section className="rounded-[24px] border border-line bg-card-elevated p-6 sm:p-8 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <span className="grid size-12 shrink-0 place-items-center rounded-[14px] border border-black/[0.06] bg-white shadow-sm dark:border-white/15">
                <img src="/logo.png" alt="" width={30} height={30} className="object-contain" />
              </span>
              <div>
                <h1 className="m-0 text-xl font-extrabold tracking-tight text-ink sm:text-2xl">
                  studynote
                </h1>
                <p className="m-0 mt-0.5 text-xs text-muted">
                  バージョン情報・リリースノート
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="rounded-full bg-primary-fill px-3 py-1 font-mono text-xs font-bold text-white">
                v{APP_VERSION}
              </span>
              <span className="rounded-full border border-line bg-canvas px-3 py-1 text-xs font-medium text-muted tabular-nums">
                {APP_RELEASE_DATE}
              </span>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3 border-t border-line/70 pt-5 sm:grid-cols-3">
            <div>
              <p className="m-0 text-[11px] font-medium text-muted">現在のバージョン</p>
              <p className="m-0 mt-0.5 font-mono text-sm font-bold text-ink">{APP_VERSION}（正式版）</p>
            </div>
            <div>
              <p className="m-0 text-[11px] font-medium text-muted">最終更新日</p>
              <p className="m-0 mt-0.5 text-sm font-bold text-ink tabular-nums">{APP_RELEASE_DATE}</p>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <p className="m-0 text-[11px] font-medium text-muted">対応環境</p>
              <p className="m-0 mt-0.5 text-sm font-bold text-ink">iOS / iPadOS / Android / PC</p>
            </div>
          </div>
        </section>

        {/* Release Timeline */}
        <section className="mt-10 space-y-6">
          {RELEASE_NOTES.map((entry) => (
            <article
              key={entry.version}
              className="rounded-[22px] border border-line bg-card p-6 sm:p-7 shadow-xs"
            >
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono text-lg font-extrabold tracking-tight text-ink">
                  v{entry.version}
                </span>
                {entry.badge === 'latest' && (
                  <span className="rounded-full bg-reward-soft border border-reward-line/50 px-2.5 py-0.5 text-[11px] font-bold text-reward-ink">
                    正式リリース
                  </span>
                )}
                <span className="ml-auto text-xs font-medium text-muted tabular-nums">
                  {entry.date}
                </span>
              </div>

              <h2 className="m-0 mt-2 text-base font-bold text-ink sm:text-lg">
                {entry.title}
              </h2>
              <p className="m-0 mt-1.5 text-sm leading-relaxed text-muted">
                {entry.summary}
              </p>

              <ul className="m-0 mt-5 list-none space-y-2.5 border-t border-line/60 p-0 pt-4">
                {entry.changes.map((item, idx) => {
                  const meta = CATEGORY_META[item.category];
                  const Icon = meta.icon;
                  return (
                    <li key={idx} className="flex items-start gap-2.5 text-sm leading-relaxed text-ink">
                      <span
                        className={`mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold ${meta.className}`}
                      >
                        <Icon size={11} />
                        {meta.label}
                      </span>
                      <span className="min-w-0 flex-1">{item.text}</span>
                    </li>
                  );
                })}
              </ul>
            </article>
          ))}
        </section>

        <footer className="mt-12 flex flex-wrap items-center justify-center gap-4 text-xs text-muted">
          <Link href="/about" className="hover:text-ink hover:underline">
            アプリ紹介
          </Link>
          <Link href="/demo" className="hover:text-ink hover:underline">
            デモを体験
          </Link>
          <Link href="/" className="font-semibold text-primary hover:underline">
            studynoteへ戻る
          </Link>
        </footer>
      </main>
    </div>
  );
}
