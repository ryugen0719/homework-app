'use client';

import { CloudOff, LoaderCircle, RefreshCw, UploadCloud } from 'lucide-react';

interface QuotaBannerProps {
  quotaExceeded: boolean;
  quotaMessage?: string;
  pendingCount: number;
  syncing: boolean;
  onRetrySync: () => void;
}

export default function QuotaBanner({
  quotaExceeded,
  quotaMessage,
  pendingCount,
  syncing,
  onRetrySync,
}: QuotaBannerProps) {
  if (!quotaExceeded && pendingCount === 0) {
    return null;
  }

  if (!quotaExceeded && pendingCount > 0) {
    return (
      <section
        role="status"
        aria-live="polite"
        className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/25 bg-primary/10 px-4 py-3 text-ink shadow-subtle"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <UploadCloud size={18} className="text-primary shrink-0" />
          <p className="m-0 text-xs sm:text-sm font-bold leading-snug">
            この端末に未同期の記録が <span className="font-numbers text-primary">{pendingCount}</span> 件あります。
          </p>
        </div>
        <button
          type="button"
          disabled={syncing}
          onClick={onRetrySync}
          className="inline-flex items-center gap-1.5 rounded-xl bg-primary-fill px-3.5 py-1.5 text-xs font-bold text-white shadow-subtle hover:bg-primary-hover active:scale-95 transition-all cursor-pointer disabled:opacity-60"
        >
          {syncing ? <LoaderCircle size={14} className="animate-spin" /> : <RefreshCw size={14} />}
          <span>{syncing ? '同期中…' : '今すぐ同期'}</span>
        </button>
      </section>
    );
  }

  return (
    <section
      role="status"
      aria-live="polite"
      className="mb-5 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3.5 text-ink shadow-subtle"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-amber-500/20 text-amber-800 dark:text-amber-300">
            <CloudOff size={17} />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="m-0 text-sm font-extrabold text-amber-900 dark:text-amber-200">
                データベースの1日の利用上限に達しています
              </h2>
              {pendingCount > 0 && (
                <span className="inline-flex items-center rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-900 dark:text-amber-200 font-numbers">
                  この端末に一時保存中: {pendingCount}件
                </span>
              )}
            </div>
            <p className="m-0 text-xs sm:text-[13px] leading-relaxed text-ink/90">
              {quotaMessage ? `${quotaMessage} ` : ''}
              無料枠の上限到達によりクラウド同期を一時停止中です（通常、日本時間の16:00〜17:00頃に自動リセットされます）。
              <strong className="font-bold"> 勉強の記録・編集はこの端末に一時保存でき、復旧後に自動で反映されます。</strong>
            </p>
            <p className="m-0 text-[11px] text-muted leading-relaxed">
              ※ 写真添付とレースのクラウド更新は復旧後に利用できます。同期完了前にブラウザの履歴・サイトデータを消去しないでください。
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={syncing}
          onClick={onRetrySync}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 self-start rounded-xl border border-amber-600/30 bg-card px-3.5 py-2 text-xs font-bold text-ink shadow-subtle hover:bg-card-subtle active:scale-95 transition-all cursor-pointer disabled:opacity-60"
        >
          {syncing ? <LoaderCircle size={14} className="animate-spin text-amber-700 dark:text-amber-300" /> : <RefreshCw size={14} className="text-amber-700 dark:text-amber-300" />}
          <span>{syncing ? '確認中…' : '復旧を確認・再同期'}</span>
        </button>
      </div>
    </section>
  );
}
