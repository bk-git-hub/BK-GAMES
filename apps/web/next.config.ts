import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["100.107.189.17"],
  cacheComponents: true,
  reactCompiler: true,
  // BK Derby needs no account: points live on the device, so sign-in is
  // hidden. The auth routes stay in place for the dormant server features.
  async redirects() {
    return [{ source: "/auth", destination: "/", permanent: false }];
  },
};

export default nextConfig;
