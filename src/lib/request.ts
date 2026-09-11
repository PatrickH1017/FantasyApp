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

/**
 * Absolute origin for links in emails. APP_URL wins when set (recommended in production);
 * otherwise it's derived from the incoming request, which is right in dev and on Vercel.
 */
export async function getAppUrl(): Promise<string> {
  if (env.appUrl) return env.appUrl.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
