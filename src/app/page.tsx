import Link from "next/link";
import { PlayerList } from "@/components/PlayerList";
import { RosterList } from "@/components/RosterList";
import { ThreadList } from "@/components/ThreadList";
import { TrendingStrip } from "@/components/TrendingStrip";
import { getCurrentUser } from "@/lib/auth";
import { listPlayers } from "@/lib/queries/players";
import { getTrendingPlayers } from "@/lib/queries/trending";
import { getRoster, listRosterFeed } from "@/lib/queries/roster";
import { listTopThreads } from "@/lib/queries/threads";
import { listFollowingFeed } from "@/lib/queries/users";
import { topWindowSchema, type TopWindow } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ top?: string }> };

const TOP_WINDOWS: { value: TopWindow; label: string }[] = [
  { value: "day", label: "24h" },
  { value: "week", label: "Week" },
  { value: "all", label: "All time" },
];

export default async function HomePage({ searchParams }: Props) {
  const topWindow = topWindowSchema.parse((await searchParams).top);
  const user = await getCurrentUser();
  const [trending, players, feed, roster, rosterFeed, topThreads] = await Promise.all([
    getTrendingPlayers(8),
    listPlayers(),
    user ? listFollowingFeed(user.id, 8) : Promise.resolve([]),
    user ? getRoster(user.id) : Promise.resolve([]),
    user ? listRosterFeed(user.id, 8) : Promise.resolve([]),
    listTopThreads({ window: topWindow, viewerId: user?.id ?? null, limit: 8 }),
  ]);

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

      {user && (
        <section className="mb-8">
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Your team</h2>
            <Link href={`/u/${user.id}?tab=team`} className="text-xs text-muted hover:underline">
              {roster.length > 0 ? "edit team" : "build your team"}
            </Link>
          </div>
          {roster.length === 0 ? (
            <Link
              href={`/u/${user.id}?tab=team`}
              className="block rounded-xl border border-dashed border-edge px-4 py-5 text-center text-sm text-muted transition-colors hover:border-accent hover:text-fg"
            >
              Add the players you&apos;ve got and their injury news and buzz show up here.
            </Link>
          ) : (
            <>
              <RosterList players={roster} variant="strip" />
              {rosterFeed.length > 0 && (
                <div className="mt-3">
                  <ThreadList threads={rosterFeed} isSignedIn showPlayer />
                </div>
              )}
            </>
          )}
        </section>
      )}

      <section className="mb-8">
        <div className="mb-2 flex items-end justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Top posts</h2>
          <div className="flex gap-1" role="group" aria-label="Time window">
            {TOP_WINDOWS.map((w) => (
              <Link
                key={w.value}
                href={w.value === "week" ? "/" : `/?top=${w.value}`}
                aria-pressed={topWindow === w.value}
                className={`rounded-full px-2.5 py-0.5 text-xs ${
                  topWindow === w.value ? "bg-accent text-accent-fg" : "text-muted hover:bg-hover hover:text-fg"
                }`}
              >
                {w.label}
              </Link>
            ))}
          </div>
        </div>
        <ThreadList
          threads={topThreads}
          isSignedIn={Boolean(user)}
          showPlayer
          emptyMessage="Nothing has been voted up in this window yet — be the first."
        />
      </section>

      {user && feed.length > 0 && (
        <section className="mb-8">
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
              From people you follow
            </h2>
            <Link href={`/u/${user.id}?tab=following`} className="text-xs text-muted hover:underline">
              manage
            </Link>
          </div>
          <ThreadList threads={feed} isSignedIn showPlayer />
        </section>
      )}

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
          <PlayerList players={players} rosteredIds={roster.map((p) => p.id)} />
        )}
      </section>
    </main>
  );
}
