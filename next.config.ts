import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // Player headshots come straight from Sleeper's CDN (see src/lib/sleeper.ts).
    remotePatterns: [{ protocol: "https", hostname: "sleepercdn.com" }],
  },

  // The dev server refuses to serve its JavaScript to any hostname other than localhost,
  // so opening http://<your-LAN-ip>:3000 on a phone renders the HTML but nothing
  // interactive works. Allow the usual private-network ranges (dev only — this has no
  // effect on a production build).
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.16.*.*", "*.local"],
};

export default nextConfig;
