import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    optimizePackageImports: ["motion/react", "firebase/auth", "@radix-ui/react-dialog"],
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
        source: "/:path((?!api/).+)",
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
        ],
      },
    ];
  },
};

export default nextConfig;
