import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    optimizePackageImports: ["motion/react", "firebase/auth", "@radix-ui/react-dialog"],
  },
  webpack: (config, { dev }) => {
    // Vercel のビルドキャッシュ復元時に、依存更新後も古いモジュール解決が残って
    // ビルドが失敗するのを防ぐため、本番ビルドでは永続キャッシュを使わない
    if (config.cache && !dev) {
      config.cache = { type: "memory" };
    }
    return config;
  },
  async redirects() {
    return [
      {
        source: "/",
        has: [
          {
            type: "host",
            value: "homework-app-roan.vercel.app",
          },
        ],
        destination: "https://studynote.ryugenbox.com/",
        permanent: true,
      },
      {
        source: "/:path((?!api/|_next/).+)",
        has: [
          {
            type: "host",
            value: "homework-app-roan.vercel.app",
          },
        ],
        destination: "https://studynote.ryugenbox.com/:path",
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "Cross-Origin-Opener-Policy",
            value: "same-origin-allow-popups",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'none'",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
