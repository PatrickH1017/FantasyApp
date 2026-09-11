// Daily job (see vercel.json): pull Sleeper's player dump, refresh tracked players,
// seed injury/team-change threads. Protected by CRON_SECRET — see src/lib/cron.ts.
import { isAuthorizedCronRequest, unauthorizedResponse } from "@/lib/cron";
import { syncPlayers } from "@/lib/sync";

export const dynamic = "force-dynamic";
// Sleeper's dump is ~5MB and we write a few hundred rows; well under a minute in practice.
// Raise this if you add heavier sources (the Vercel plan sets the ceiling).
export const maxDuration = 60;

async function handle(request: Request) {
  if (!isAuthorizedCronRequest(request)) return unauthorizedResponse();
  try {
    const result = await syncPlayers();
    return Response.json({ ok: true, ...result });
  } catch (err) {
    console.error("[sync/players] failed", err);
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : "Sync failed" },
      { status: 500 },
    );
  }
}

export const GET = handle;
export const POST = handle;
