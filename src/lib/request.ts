// Request-scoped helpers for Server Actions: the caller's IP and the site's public URL.
import "server-only";

import { headers } from "next/headers";
import { env } from "@/lib/env";

/** Best-effort client IP (Vercel and most proxies set x-forwarded-for). "unknown" locally. */
export async function getClientIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return h.get("x-real-ip") ?? "unknown";
}

let warnedAboutAppUrl = false;

/**
 * Absolute origin for links in emails (password resets, confirmations). APP_URL wins when
 * set — and production should always set it: a reset link built from request headers is
 * the classic "host header poisoning" trick, where an attacker requests a reset for your
 * address with a Host of their choosing and your inbox gets a link to their site. Without
 * APP_URL, production trusts only `Host` (which the platform routes on, so it can't be a
 * stranger's domain) and never `x-forwarded-host`; dev keeps the forgiving behaviour so a
 * phone on the LAN gets a link it can open.
 */
export async function getAppUrl(): Promise<string> {
  if (env.appUrl) return env.appUrl.replace(/\/$/, "");
  const h = await headers();
  if (env.isProduction) {
    if (!warnedAboutAppUrl) {
      warnedAboutAppUrl = true;
      console.warn("[request] APP_URL is not set; emailed links are being built from the Host header. Set APP_URL in production.");
    }
    return `https://${h.get("host") ?? "localhost"}`;
  }
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
