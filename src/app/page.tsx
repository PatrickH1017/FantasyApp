import Link from "next/link";
import { PlayerList } from "@/components/PlayerList";
import { TeamFeed } from "@/components/TeamFeed";
import { ThreadList } from "@/components/ThreadList";
import { TrendingStrip } from "@/components/TrendingStrip";
import { getCurrentUser } from "@/lib/auth";
import { listPlayers } from "@/lib/queries/players";
import { getTrendingPlayers } from "@/lib/queries/trending";
import { getCurrentSeason } from "@/lib/queries/league-winner";
import { getRoster, listRosterFeedPerPlayer } from "@/lib/queries/roster";
import { listTopThreads } from "@/lib/queries/threads";
import { listFollowingFeed } from "@/lib/queries/users";
import { topWindowSchema, type TopWindow } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ top?: string }> };

/** "Sep 30" in US Eastern — the deadline dates in the League Winner banner. */
function shortDate(d: Date): string {
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });
}

const TOP_WINDOWS: { value: TopWindow; label: string }[] = [
  { value: "day", label: "24h" },
  { value: "week", label: "Week" },
  { value: "all", label: "All time" },
];

export default async function HomePage({ searchParams }: Props) {
  const topWindow = topWindowSchema.parse((await searchParams).top);
  const user = await getCurrentUser();
  const viewer = user ? { id: user.id, role: user.role } : null;
  const [trending, players, feed, roster, rosterFeed, topThreads, season] = await Promise.all([
    getTrendingPlayers(8),
    listPlayers(),
    user ? listFollowingFeed(user.id, 8) : Promise.resolve([]),
    user ? getRoster(user.id) : Promise.resolve([]),
    user ? listRosterFeedPerPlayer(user.id, 5) : Promise.resolve([]),
    listTopThreads({ window: topWindow, viewerId: user?.id ?? null, limit: 8 }),
    getCurrentSeason(),
  ]);

  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      {season && (season.isOpen || season.status === "BRACKET" || (season.status === "COMPLETE" && season.winner)) && (
        <Link
          href="/league-winner"
          className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent bg-accent-soft/40 px-4 py-3 transition-colors hover:bg-accent-soft"
        >
          <span className="text-sm">
            <span className="font-semibold">🏆 League Winner {season.year}</span>{" "}
            <span className="text-muted">
              {season.isOpen
                ? `— pick the late-round guy who wins it all. Closes ${shortDate(season.predictionsCloseAt)} · ${season.totalPicks} picks so far`
                : season.status === "BRACKET"
                  ? season.bracketOpen && season.bracketRoundClosesAt
                    ? `— ${season.bracketRoundName}: vote before ${shortDate(season.bracketRoundClosesAt)}`
                    : `— ${season.bracketRoundName} is being tallied`
                  : `— crowned: ${season.winner!.name}`}
            </span>
          </span>
          <span className="text-sm font-medium text-accent">
            {season.isOpen ? "Make your pick →" : season.status === "BRACKET" ? "Vote →" : "See who called it →"}
          </span>
        </Link>
      )}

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
            <TeamFeed roster={roster} threads={rosterFeed} viewer={viewer} />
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
          viewer={viewer}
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
          <ThreadList threads={feed} isSignedIn showPlayer viewer={viewer} />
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
