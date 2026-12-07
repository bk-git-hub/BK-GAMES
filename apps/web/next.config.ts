import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["100.107.189.17"],
  cacheComponents: true,
  env: {
    // Unique per build: the app registers its service worker with it, so each
    // deploy installs a fresh worker that caches that build for offline play.
    NEXT_PUBLIC_BUILD_VERSION: Date.now().toString(36),
  },
  reactCompiler: true,
  // BK Derby needs no account: points live on the device, so sign-in is
  // hidden. The auth routes stay in place for the dormant server features.
  // Blackjack and baccarat are hidden for now: the lobby leaves them out and
  // their tables send players back to it. Their code stays in place, and
  // public/sw.js leaves their pages out of the offline cache.
  async redirects() {
    return [
      { source: "/auth", destination: "/", permanent: false },
      { source: "/blackjack", destination: "/", permanent: false },
      { source: "/baccarat", destination: "/", permanent: false },
    ];
  },
};

export default nextConfig;
