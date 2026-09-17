import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

/**
 * Content-Security-Policy (DESIGN_NOTES §12). Next's own bootstrap runs as inline scripts
 * and only dynamically rendered pages can carry a per-request nonce, so `script-src` keeps
 * `'unsafe-inline'` — a strict, nonce-based policy would mean forcing every page dynamic,
 * which isn't worth it while React already escapes everything and nothing in the codebase
 * uses dangerouslySetInnerHTML. What this policy does buy, for free: no script from any
 * other origin (an injected `<script src>` is dead), no plugins, no framing, forms can only
 * post to us, no `<base>` hijack, and the only outbound requests a page can make are to us.
 * Pictures come from anywhere over https because avatars, banners and Moments are pasted
 * links (validation.ts / media.ts decide which), plus Next's image route and inline SVG
 * data URIs. Dev adds what the Next dev server needs (eval for source maps, the HMR socket).
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
  "media-src 'self' https:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "manifest-src 'self'",
  "worker-src 'self' blob:",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

// Baseline security headers for every response.
const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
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
