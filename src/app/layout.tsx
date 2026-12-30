import { Suspense } from 'react';
import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans, Zen_Kaku_Gothic_New } from 'next/font/google';
import { Toaster } from 'sonner';
import AppSoundProvider from '../components/sounds/AppSoundProvider';
import NavigationProgress from '../components/NavigationProgress';
import './globals.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  display: 'swap',
  variable: '--font-plus-jakarta',
});

const zenKakuGothicNew = Zen_Kaku_Gothic_New({
  subsets: ['latin'],
  weight: ['400', '500', '700', '900'],
  display: 'swap',
  preload: false,
  variable: '--font-zen-kaku',
});
export const metadata: Metadata = {
  metadataBase: new URL('https://studynote.ryugenbox.com'),
  title: 'studynote',
  description: '日々の勉強を記録し、みんなで共有して高め合う学習ノートです。',
  robots: { index: false, follow: false },
  manifest: '/manifest.webmanifest',
  openGraph: {
    title: 'studynote',
    description: '日々の勉強を記録し、みんなで共有して高め合う学習ノートです。',
    siteName: 'studynote',
    locale: 'ja_JP',
    type: 'website',
    images: [{ url: '/icon-512.png', width: 512, height: 512, alt: 'studynote' }],
  },
  twitter: {
    card: 'summary',
    title: 'studynote',
    description: '日々の勉強を記録し、みんなで共有して高め合う学習ノートです。',
    images: ['/icon-512.png'],
  },
  appleWebApp: {
    capable: true,
    title: 'studynote',
    statusBarStyle: 'default',
  },
  icons: {
    icon: [
      { url: '/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    shortcut: '/favicon-32.png',
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };
export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="ja" className={`${plusJakartaSans.variable} ${zenKakuGothicNew.variable}`} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('theme');if(t==='dark'||t==='light'){document.documentElement.setAttribute('data-theme',t)}else if(window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches){document.documentElement.setAttribute('data-theme','dark')}else{document.documentElement.setAttribute('data-theme','light')}}catch(e){}})()`,
          }}
        />
      </head>
      <body>
        <Suspense fallback={null}>
          <NavigationProgress />
        </Suspense>
        <AppSoundProvider>{children}</AppSoundProvider>
        <Toaster
          position="top-center"
          offset={16}
          toastOptions={{
            className: '!rounded-xl !border !border-line !bg-card !text-ink !shadow-card !font-sans !text-xs sm:!text-sm !font-semibold',
          }}
        />
      </body>
    </html>
  );
}
