// Fixed-window rate limiting backed by the database, so it holds across serverless
// instances (in-memory counters reset every cold start and differ per instance).
//
// Usage:  const ok = await rateLimit(`signin:${ip}`, 10, 15 * 60_000);
// Returns false once `limit` hits have been recorded inside the current window.

import { prisma } from "@/lib/prisma";

export async function rateLimit(key: string, limit: number, windowMs: number): Promise<boolean> {
  const now = new Date();
  const resetAt = new Date(now.getTime() + windowMs);

  // One atomic statement: start a fresh window if the old one has expired, otherwise
  // increment. Returns the row so we can compare against the limit.
  const rows = await prisma.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" ("key", "count", "resetAt")
    VALUES (${key}, 1, ${resetAt})
    ON CONFLICT ("key") DO UPDATE SET
      "count"   = CASE WHEN "RateLimit"."resetAt" <= ${now} THEN 1 ELSE "RateLimit"."count" + 1 END,
      "resetAt" = CASE WHEN "RateLimit"."resetAt" <= ${now} THEN ${resetAt} ELSE "RateLimit"."resetAt" END
    RETURNING "count"
  `;
  return (rows[0]?.count ?? 0) <= limit;
}

/** Housekeeping for the cron jobs: drop expired windows so the table stays tiny. */
export async function pruneRateLimits(): Promise<number> {
  const res = await prisma.rateLimit.deleteMany({ where: { resetAt: { lte: new Date() } } });
  return res.count;
}

/** Limits used by the auth actions. Tune here. */
export const LIMITS = {
  signInPerEmail: { limit: 10, windowMs: 15 * 60_000 },
  signInPerIp: { limit: 30, windowMs: 15 * 60_000 },
  signUpPerIp: { limit: 5, windowMs: 60 * 60_000 },
  resetPerEmail: { limit: 3, windowMs: 60 * 60_000 },
  verifyPerEmail: { limit: 5, windowMs: 60 * 60_000 },
  verifyPerIp: { limit: 10, windowMs: 60 * 60_000 },
  resetPerIp: { limit: 10, windowMs: 60 * 60_000 },
} as const;
