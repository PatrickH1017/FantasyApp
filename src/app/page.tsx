import { PlayerList } from "@/components/PlayerList";
import { TrendingStrip } from "@/components/TrendingStrip";
import { listPlayers } from "@/lib/queries/players";
import { getTrendingPlayers } from "@/lib/queries/trending";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [trending, players] = await Promise.all([getTrendingPlayers(8), listPlayers()]);

  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <section className="mb-8">
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
            Trending now
          </h2>
          <span className="text-xs text-muted">last 48h</span>
        </div>
        <TrendingStrip entries={trending} />
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">
          Players
          <span className="ml-2 font-normal normal-case tracking-normal">
            {players.length} tracked
          </span>
        </h2>
        {players.length === 0 ? (
          <p className="rounded-xl border border-dashed border-edge px-4 py-8 text-center text-sm text-muted">
            No players yet — run{" "}
            <code className="rounded bg-hover px-1">npm run sync</code> (or hit{" "}
            <code className="rounded bg-hover px-1">/api/sync/players</code>) to pull the roster
            from Sleeper.
          </p>
        ) : (
          <PlayerList players={players} />
        )}
      </section>
    </main>
  );
}
