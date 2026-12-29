'use client';
/* eslint-disable @next/next/no-img-element */

import { m } from 'motion/react';

interface AppTitleProps {
  variant?: 'header' | 'hero';
  badge?: string;
  subtitle?: string;
}

function BrandMark({ size }: { size: number }) {
  return (
    <img
      src="/logo.png"
      alt=""
      width={size}
      height={size}
      aria-hidden="true"
      className="shrink-0 object-contain"
    />
  );
}

const TITLE_CHARS = ['s', 't', 'u', 'd', 'y', 'n', 'o', 't', 'e'] as const;

export default function AppTitle({
  variant = 'header',
  badge,
  subtitle,
}: AppTitleProps) {
  if (variant === 'hero') {
    return (
      <div className="flex flex-col items-center text-center">
        <m.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          className="mb-3 grid size-14 place-items-center rounded-[16px] bg-white border border-black/[0.06] dark:border-white/15 shadow-[0_2px_8px_rgba(15,23,42,0.08)]"
        >
          <BrandMark size={38} />
        </m.div>

        <h1 className="m-0 flex items-center justify-center text-2xl sm:text-[28px] font-extrabold tracking-[-0.02em] text-ink leading-tight">
          {TITLE_CHARS.map((char, idx) => (
            <m.span
              key={`${char}-${idx}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.28,
                delay: 0.04 * idx,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="inline-block"
            >
              {char}
            </m.span>
          ))}
        </h1>

        {subtitle && (
          <m.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.3, delay: 0.22 }}
            className="m-0 mt-2 text-xs sm:text-sm text-muted"
          >
            {subtitle}
          </m.p>
        )}
      </div>
    );
  }

  return (
    <div className="group flex items-center gap-2 min-w-0 select-none">
      <m.span
        whileHover={{ rotate: -4, scale: 1.03 }}
        transition={{ type: 'spring', stiffness: 420, damping: 24 }}
        className="grid size-8 sm:size-9 shrink-0 place-items-center rounded-[10px] bg-white border border-black/[0.06] dark:border-white/15 shadow-[0_1px_4px_rgba(15,23,42,0.08)]"
      >
        <BrandMark size={24} />
      </m.span>

      <div className="flex items-baseline gap-2 min-w-0">
        <span className="font-extrabold text-[15px] sm:text-[17px] tracking-[-0.02em] text-ink leading-none whitespace-nowrap">
          studynote
        </span>
        {badge && (
          <span className="text-[11px] font-semibold text-muted leading-none shrink-0">
            {badge}
          </span>
        )}
      </div>
    </div>
  );
}
