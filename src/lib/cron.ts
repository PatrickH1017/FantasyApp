// Guards the /api/sync/* route handlers. Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`
// automatically when the CRON_SECRET env var is set on the project; anything else calling
// the job (GitHub Actions, curl) must send the same header.

import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

export function isAuthorizedCronRequest(request: Request): boolean {
  // No secret configured: allow in development so `curl localhost:3000/api/sync/players`
  // just works, but never in production.
  if (!env.cronSecret) return !env.isProduction;

  const header = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${env.cronSecret}`;
  if (header.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(header), Buffer.from(expected));
}

export function unauthorizedResponse(): Response {
  return Response.json({ error: "Unauthorized" }, { status: 401 });
}
