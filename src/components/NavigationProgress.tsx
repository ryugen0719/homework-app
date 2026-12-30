'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { LoaderCircle } from 'lucide-react';

const CHUNK_ERROR_PATTERN =
  /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed/i;
const CHUNK_RELOAD_KEY = 'studynote_chunk_reload_at';
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

function extractErrorMessage(value: unknown): string {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (value instanceof Error) return `${value.name} ${value.message}`;
  if (typeof value === 'object' && 'message' in value) {
    return String((value as { message?: unknown }).message ?? '');
  }
  return String(value);
}

function tryRecoverFromChunkError(errorLike: unknown): boolean {
  if (typeof window === 'undefined') return false;
  const msg = extractErrorMessage(errorLike);
  if (!CHUNK_ERROR_PATTERN.test(msg)) return false;
  try {
    const last = Number(window.sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
    if (Date.now() - last < CHUNK_RELOAD_COOLDOWN_MS) return false;
    window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
  } catch {
    // ignore storage errors
  }
  window.location.reload();
  return true;
}

export default function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams.toString()}`;

  const [navState, setNavState] = useState<'idle' | 'loading' | 'done'>('idle');
  const [progress, setProgress] = useState(0);
  const [showPill, setShowPill] = useState(false);

  const [prevRouteKey, setPrevRouteKey] = useState(routeKey);
  if (routeKey !== prevRouteKey) {
    setPrevRouteKey(routeKey);
    if (navState === 'loading') {
      setNavState('done');
      setProgress(100);
      setShowPill(false);
    }
  }

  const timersRef = useRef<number[]>([]);

  const clearTimers = () => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  };

  useEffect(() => {
    if (navState === 'done') {
      const id = window.setTimeout(() => {
        setNavState('idle');
        setProgress(0);
      }, 240);
      return () => window.clearTimeout(id);
    }
    return undefined;
  }, [navState]);

  useEffect(() => {
    const startProgress = () => {
      clearTimers();
      setNavState('loading');
      setProgress(18);
      setShowPill(false);

      timersRef.current.push(
        window.setTimeout(() => setProgress(52), 90),
        window.setTimeout(() => setShowPill(true), 180),
        window.setTimeout(() => setProgress(78), 420),
        window.setTimeout(() => setProgress(90), 1200),
        window.setTimeout(() => {
          setNavState('idle');
          setProgress(0);
          setShowPill(false);
        }, 10_000)
      );
    };

    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const target = e.target as Element | null;
      const anchor = target?.closest('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target && anchor.target !== '_self') return;
      if (anchor.hasAttribute('download')) return;

      const rawHref = anchor.getAttribute('href') || '';
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('mailto:') || rawHref.startsWith('tel:')) {
        return;
      }

      let nextUrl: URL;
      try {
        nextUrl = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (nextUrl.origin !== window.location.origin) return;

      const currentPathSearch = `${window.location.pathname}${window.location.search}`;
      const nextPathSearch = `${nextUrl.pathname}${nextUrl.search}`;
      if (currentPathSearch === nextPathSearch) return;

      startProgress();
    };

    const onPopState = () => {
      startProgress();
    };

    const onError = (e: ErrorEvent) => {
      tryRecoverFromChunkError(e.error || e.message);
    };

    const onUnhandledRejection = (e: PromiseRejectionEvent) => {
      tryRecoverFromChunkError(e.reason);
    };

    document.addEventListener('click', onClick, true);
    window.addEventListener('popstate', onPopState);
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onUnhandledRejection);

    return () => {
      clearTimers();
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
    };
  }, []);

  if (navState === 'idle') return null;

  return (
    <>
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-x-0 top-0 z-[100] h-[2.5px] transition-opacity duration-200 ${
          navState === 'done' ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <div
          className="h-full bg-primary shadow-[0_0_10px_rgba(37,99,235,0.55)] transition-[width] duration-200 ease-out"
          style={{ width: `${progress}%` }}
        />
      </div>

      {showPill && navState === 'loading' && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed left-1/2 top-3.5 z-[100] -translate-x-1/2 inline-flex items-center gap-2 rounded-full bg-card-elevated/92 px-3.5 py-1.5 text-xs font-semibold text-ink shadow-[0_10px_28px_-12px_rgba(15,23,42,0.28)] backdrop-blur-md"
        >
          <LoaderCircle size={13} className="shrink-0 animate-spin text-primary" aria-hidden="true" />
          <span>ページを読み込んでいます…</span>
        </div>
      )}
    </>
  );
}
