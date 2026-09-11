import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // Player headshots come straight from Sleeper's CDN (see src/lib/sleeper.ts).
    remotePatterns: [{ protocol: "https", hostname: "sleepercdn.com" }],
  },
};

export default nextConfig;
