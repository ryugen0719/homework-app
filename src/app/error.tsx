'use client';
/* eslint-disable @next/next/no-img-element */

import { useEffect } from 'react';
import Link from 'next/link';
import { Home, RefreshCw, RotateCcw } from 'lucide-react';

const CHUNK_ERROR_PATTERN =
  /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed/i;
const CHUNK_RELOAD_KEY = 'studynote_chunk_reload_at';
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

export default function ErrorPage({
  error,
  reset,
  retry,
}: {
  error: unknown;
  reset?: () => void;
  retry?: () => void;
}) {
  useEffect(() => {
    const msg =
      error instanceof Error
        ? `${error.name} ${error.message}`
        : String(error ?? '');
    if (CHUNK_ERROR_PATTERN.test(msg)) {
      try {
        const last = Number(window.sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
        if (Date.now() - last >= CHUNK_RELOAD_COOLDOWN_MS) {
          window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
          window.location.reload();
          return;
        }
      } catch {
        window.location.reload();
        return;
      }
    }
    console.error('[App ErrorBoundary]', error);
  }, [error]);

  const handleRetry = () => {
    if (typeof retry === 'function') retry();
    else if (typeof reset === 'function') reset();
    else window.location.reload();
  };

  return (
    <main className="flex min-h-[100dvh] w-full items-center justify-center bg-canvas px-4 py-12 text-ink">
      <div className="w-full max-w-md rounded-3xl bg-card-elevated px-6 py-8 text-center shadow-[0_18px_48px_-24px_rgba(15,23,42,0.22)]">
        <div className="mx-auto mb-4 grid size-12 place-items-center rounded-[14px] bg-white shadow-sm">
          <img src="/logo.png" alt="" width={28} height={28} className="object-contain" />
        </div>

        <h1 className="m-0 text-lg font-extrabold tracking-tight text-ink">
          ページの表示に問題が発生しました
        </h1>
        <p className="m-0 mt-2 text-xs leading-relaxed text-muted">
          通信の不安定さやアプリの更新直後に起きることがあります。再試行するか、ページを再読み込みしてください。
        </p>

        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={handleRetry}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-primary-fill px-4 text-xs font-bold text-white transition hover:bg-primary-hover cursor-pointer"
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>再試行する</span>
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-card-subtle px-4 text-xs font-bold text-ink transition hover:bg-line/50 cursor-pointer"
          >
            <RefreshCw size={14} aria-hidden="true" />
            <span>ページを再読み込み</span>
          </button>
        </div>

        <div className="mt-4">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted transition hover:text-ink"
          >
            <Home size={13} aria-hidden="true" />
            <span>トップページに戻る</span>
          </Link>
        </div>
      </div>
    </main>
  );
}
