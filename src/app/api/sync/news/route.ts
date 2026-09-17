// Hourly job (see vercel.json): refresh Sleeper trending counts and post ESPN headlines
// under the players they mention. Protected by CRON_SECRET — see src/lib/cron.ts.
import { pruneExpiredAuth } from "@/lib/auth";
import { isAuthorizedCronRequest, unauthorizedResponse } from "@/lib/cron";
import { syncNews, syncTrending } from "@/lib/sync";
import { runBracketClock } from "@/lib/bracket";
import { pruneRateLimits } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function handle(request: Request) {
  if (!isAuthorizedCronRequest(request)) return unauthorizedResponse();

  // Run both even if one fails; report each separately.
  const [trending, news] = await Promise.allSettled([syncTrending(), syncNews()]);
  // Housekeeping that fits naturally on the hourly tick: expired rate-limit windows, and
  // any League Winner bracket round whose clock has run out.
  await pruneRateLimits().catch((err) => console.error("[sync/news] prune failed", err));
  await pruneExpiredAuth().catch((err) => console.error("[sync/news] auth prune failed", err));
  const bracket = await runBracketClock().catch((err) => {
    console.error("[sync/news] bracket advance failed", err);
    return { error: String(err) };
  });
  const body = {
    ok: trending.status === "fulfilled" && news.status === "fulfilled",
    trending: trending.status === "fulfilled" ? trending.value : { error: String(trending.reason) },
    news: news.status === "fulfilled" ? news.value : { error: String(news.reason) },
    bracket,
  };
  if (!body.ok) console.error("[sync/news] partial failure", body);
  return Response.json(body, { status: body.ok ? 200 : 500 });
}

export const GET = handle;
export const POST = handle;
