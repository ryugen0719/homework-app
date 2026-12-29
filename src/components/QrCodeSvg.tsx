'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeSvgProps {
  value: string;
  size?: number;
}

export default function QrCodeSvg({ value, size = 156 }: QrCodeSvgProps) {
  const [svgMarkup, setSvgMarkup] = useState('');

  useEffect(() => {
    let active = true;
    if (!value) {
      return;
    }
    QRCode.toString(value, {
      type: 'svg',
      margin: 1,
      width: size,
      color: {
        dark: '#0B1220',
        light: '#FFFFFF',
      },
    })
      .then((svg) => {
        if (active) setSvgMarkup(svg);
      })
      .catch(() => {
        if (active) setSvgMarkup('');
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  return (
    <div
      style={{ width: size, height: size }}
      className="mx-auto grid place-items-center overflow-hidden rounded-2xl border border-black/[0.06] bg-white p-2 shadow-sm"
      aria-label="別端末ログイン用QRコード"
    >
      {svgMarkup ? (
        <div
          className="h-full w-full [&>svg]:h-full [&>svg]:w-full"
          dangerouslySetInnerHTML={{ __html: svgMarkup }}
        />
      ) : (
        <div className="h-full w-full animate-pulse rounded-xl bg-slate-100" />
      )}
    </div>
  );
}
