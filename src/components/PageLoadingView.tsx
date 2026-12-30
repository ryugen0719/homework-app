'use client';
/* eslint-disable @next/next/no-img-element */

import { LoaderCircle } from 'lucide-react';

interface PageLoadingViewProps {
  label?: string;
  sublabel?: string;
}

export default function PageLoadingView({
  label = 'ページを読み込んでいます',
  sublabel,
}: PageLoadingViewProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[100dvh] w-full flex-col items-center justify-center bg-canvas px-4 text-ink"
    >
      <div className="flex flex-col items-center gap-4 text-center">
        <div className="relative grid size-14 place-items-center">
          <span
            className="absolute inset-0 rounded-2xl bg-primary/10 motion-safe:animate-pulse"
            aria-hidden="true"
          />
          <span className="relative grid size-12 place-items-center rounded-[14px] bg-white shadow-[0_10px_28px_-14px_rgba(15,23,42,0.22)]">
            <img
              src="/logo.png"
              alt=""
              width={26}
              height={26}
              className="object-contain"
            />
          </span>
        </div>

        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-sm font-bold text-ink">
            <LoaderCircle
              size={15}
              className="shrink-0 animate-spin text-primary"
              aria-hidden="true"
            />
            <span>{label}</span>
          </div>
          {sublabel && (
            <p className="m-0 text-xs text-muted">{sublabel}</p>
          )}
        </div>
      </div>
    </div>
  );
}
