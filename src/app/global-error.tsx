'use client';

import { useEffect } from 'react';

const CHUNK_ERROR_PATTERN =
  /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed/i;
const CHUNK_RELOAD_KEY = 'studynote_chunk_reload_at';
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

export default function GlobalError({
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
    console.error('[GlobalError]', error);
  }, [error]);

  const handleRetry = () => {
    if (typeof retry === 'function') retry();
    else if (typeof reset === 'function') reset();
    else window.location.reload();
  };

  return (
    <html lang="ja">
      <body
        style={{
          margin: 0,
          minHeight: '100dvh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
          background: '#F4F6F9',
          color: '#0F172A',
          fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: '400px',
            borderRadius: '24px',
            background: '#FFFFFF',
            padding: '32px 24px',
            textAlign: 'center',
            boxShadow: '0 18px 48px -24px rgba(15, 23, 42, 0.22)',
          }}
        >
          <h1 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>
            ページの読み込みに失敗しました
          </h1>
          <p
            style={{
              margin: '10px 0 0',
              fontSize: '13px',
              lineHeight: 1.6,
              color: '#64748B',
            }}
          >
            アプリの更新直後や通信エラーが発生した可能性があります。再読み込みをお試しください。
          </p>
          <div
            style={{
              marginTop: '24px',
              display: 'flex',
              gap: '8px',
              justifyContent: 'center',
              flexWrap: 'wrap',
            }}
          >
            <button
              type="button"
              onClick={handleRetry}
              style={{
                border: 'none',
                borderRadius: '12px',
                background: '#2563EB',
                color: '#FFFFFF',
                padding: '10px 18px',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              再試行する
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                border: 'none',
                borderRadius: '12px',
                background: '#F1F5F9',
                color: '#0F172A',
                padding: '10px 18px',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              再読み込み
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
