import type { NextConfig } from "next";

// Baseline security headers for every response. No Content-Security-Policy yet: Next's
// inline runtime scripts need nonces for a strict one, which is a separate piece of work
// (see README "Adding things later").
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  images: {
    // Player headshots come straight from Sleeper's CDN (see src/lib/sleeper.ts).
    remotePatterns: [{ protocol: "https", hostname: "sleepercdn.com" }],
  },

  // Next's floating dev-mode badge would sit on top of the phone tab bar; the error overlay
  // still appears when something breaks, so nothing useful is lost.
  devIndicators: false,

  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },

  // The dev server refuses to serve its JavaScript to any hostname other than localhost,
  // so opening http://<your-LAN-ip>:3000 on a phone renders the HTML but nothing
  // interactive works. Allow the usual private-network ranges (dev only — this has no
  // effect on a production build).
  allowedDevOrigins: ["127.0.0.1", "192.168.*.*", "10.*.*.*", "172.16.*.*", "*.local"],
};

export default nextConfig;
