import Link from "next/link";
import { PlayerList } from "@/components/PlayerList";
import { PlayersFeed } from "@/components/PlayersFeed";
import { NewMomentForm } from "@/components/NewMomentForm";
import { NewThreadForm } from "@/components/NewThreadForm";
import { SortMenu, type SortOption } from "@/components/SortMenu";
import { TabLink } from "@/components/TabLink";
import { ThreadList } from "@/components/ThreadList";
import { MatchupCard } from "@/components/fantasy/MatchupCard";
import { TrendingStrip } from "@/components/TrendingStrip";
import { getCurrentUser } from "@/lib/auth";
import { getPositionRanks, listLatestPlayerUpdates, listPlayers } from "@/lib/queries/players";
import { getTrendingPlayers } from "@/lib/queries/trending";
import { listStaffPins } from "@/lib/queries/pins";
import { getCurrentSeason } from "@/lib/queries/league-winner";
import { hasPublicMatchups, listTopMatchups } from "@/lib/queries/fantasy";
import { getRoster, listRosterFeedPerPlayer } from "@/lib/queries/roster";
import { listMoments, listRecentOfficialThreads, listRecentThreads, listTopThreads } from "@/lib/queries/threads";
import { listFollowingFeed } from "@/lib/queries/users";
import { pickLatestNews } from "@/lib/seed-kinds";
import { homeFeedSchema, homeMomentsTabSchema, homePostsTabSchema, topWindowSchema, type TopWindow } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ top?: string; posts?: string; feed?: string; m?: string }> };

/** "Sep 30" in US Eastern — the deadline dates in the League Winner banner. */
function shortDate(d: Date): string {
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });
}

const TOP_WINDOWS: { value: TopWindow; label: string }[] = [
  { value: "day", label: "24h" },
  { value: "week", label: "Week" },
  { value: "all", label: "All time" },
];

/**
 * 24h / Week / All time — the Top window, for whichever feed is showing. `defaultWindow`
 * is the one that feed opens on, so it's the one that needs no `?top=` in its link.
 */
function WindowPills({
  topWindow,
  base = "/",
  defaultWindow = "week",
}: {
  topWindow: TopWindow;
  base?: string;
  defaultWindow?: TopWindow;
}) {
  const join = base.includes("?") ? "&" : "?";
  return (
    <div className="flex shrink-0 gap-0.5 sm:gap-1" role="group" aria-label="Time window">
      {TOP_WINDOWS.map((w) => (
        <TabLink
          key={w.value}
          href={w.value === defaultWindow ? base : `${base}${join}top=${w.value}`}
          pressed={topWindow === w.value}
          className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs sm:px-2.5 ${
            topWindow === w.value ? "bg-accent text-accent-fg" : "text-muted hover:bg-hover hover:text-fg"
          }`}
        >
          {/* "All time" is the one label that doesn't fit beside the tabs on a phone. */}
          {w.value === "all" ? (
            <>
              <span className="sm:hidden">All</span>
              <span className="hidden sm:inline">All time</span>
            </>
          ) : (
            w.label
          )}
        </TabLink>
      ))}
    </div>
  );
}

export default async function HomePage({ searchParams }: Props) {
  const sp = await searchParams;
  const postsTab = homePostsTabSchema.parse(sp.posts);
  // Two feeds share the section: long-form Threads (the tabs above) and quick Moments,
  // each with its own sort — and its own Following list (DESIGN_NOTES §14).
  const feed = homeFeedSchema.parse(sp.feed);
  // Top posts opens on All time so the front page isn't empty in a quiet week; top
  // Moments still opens on the week.
  const topWindow = sp.top ? topWindowSchema.parse(sp.top) : feed === "threads" ? "all" : "week";
  const momentsTab = homeMomentsTabSchema.parse(sp.m);
  const user = await getCurrentUser();
  const viewer = user ? { id: user.id, role: user.role } : null;
  const [trending, players, playerUpdates, positionRanks, followingFeed, roster, rosterFeed, topThreads, season, showMatches, matchups, pinned, newsCandidates] = await Promise.all([
    getTrendingPlayers(8),
    listPlayers(),
    listLatestPlayerUpdates(),
    getPositionRanks(),
    user && postsTab === "following" ? listFollowingFeed(user.id, 15) : Promise.resolve([]),
    user ? getRoster(user.id) : Promise.resolve([]),
    user ? listRosterFeedPerPlayer(user.id, 5) : Promise.resolve([]),
    postsTab === "news"
      ? listRecentOfficialThreads({ viewerId: user?.id ?? null, limit: 10 })
      : postsTab === "recent"
        ? listRecentThreads({ viewerId: user?.id ?? null, limit: 15 })
        : postsTab === "matches"
          ? Promise.resolve([])
          : listTopThreads({ window: topWindow, viewerId: user?.id ?? null, limit: 8 }),
    getCurrentSeason(),
    // The "Top matches" tab only exists once a public fantasy league has played a game.
    hasPublicMatchups(),
    postsTab === "matches" ? listTopMatchups(user?.id ?? null, 10) : Promise.resolve([]),
    // Staff pins for the homepage (DESIGN_NOTES §11): shown above the tabs on the Threads feed.
    feed === "threads" ? listStaffPins({ kind: "home" }, user?.id ?? null) : Promise.resolve([]),
    // Fetched by kind: one sync can post dozens of clearances, which would push every
    // injury and trade out of a single "newest 15".
    feed === "threads" && postsTab === "top"
      ? Promise.all(
          [["injury", "team"] as const, ["news"] as const, ["injury-cleared"] as const].map((kinds) =>
            listRecentOfficialThreads({ viewerId: user?.id ?? null, limit: 15, kinds }),
          ),
        ).then((groups) => groups.flat())
      : Promise.resolve([]),
  ]);
  const pinnedIds = new Set(pinned.map((t) => t.id));
  const moments =
    feed === "moments"
      ? await listMoments({
          sort: momentsTab === "top" ? "top" : "recent",
          window: topWindow,
          viewerId: user?.id ?? null,
          limit: 20,
          followedBy: momentsTab === "following" && user ? user.id : undefined,
        })
      : [];
  const matchesTab = showMatches || postsTab === "matches";
  // Following is a signed-in idea: a visitor follows nobody, so the tab shouldn't exist
  // for them at all rather than sit there empty.
  const followingTab = user !== null;
  const threads = (postsTab === "following" ? followingFeed : topThreads).filter((t) => !pinnedIds.has(t.id));
  // The bot's updates shown under Top posts, minus anything already on screen.
  const onScreen = new Set([...pinnedIds, ...threads.map((t) => t.id)]);
  const latestNews = pickLatestNews(
    newsCandidates.filter((t) => !onScreen.has(t.id)),
    5,
  );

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
        {/* Two feeds in one section. The Threads | Moments switch is the primary control;
            underneath it, the sorts for whichever feed is active — a flat row on wider
            screens, a single dropdown on a phone (DESIGN_NOTES §14). Everything is a plain
            link, so it all works without JS except the phone dropdown. */}
        <div className="mb-3 flex items-center gap-2">
          <div className="inline-flex rounded-full border border-edge bg-card p-0.5" role="group" aria-label="Feed">
            {[
              { value: "threads", label: "Threads", href: "/" },
              { value: "moments", label: "Moments", href: "/?feed=moments" },
            ].map((t) => (
              <TabLink
                key={t.value}
                href={t.href}
                pressed={feed === t.value}
                className={`rounded-full px-3 py-1 text-sm font-semibold ${
                  feed === t.value ? "bg-accent text-accent-fg" : "text-muted hover:text-fg"
                }`}
              >
                {t.label}
              </TabLink>
            ))}
          </div>
          <span className="hidden text-xs text-muted sm:inline">
            {feed === "moments" ? "quick reactions, 280 characters" : "the long-form discussion"}
          </span>
        </div>

        {feed === "moments" ? (
          <MomentsFeed
            moments={moments}
            momentsTab={momentsTab}
            topWindow={topWindow}
            isSignedIn={Boolean(user)}
            viewer={viewer}
          />
        ) : (
          <>
            {pinned.length > 0 && (
              <section className="mb-4">
                <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">📌 Pinned by staff</h3>
                <ThreadList threads={pinned} isSignedIn={Boolean(user)} showPlayer viewer={viewer} pinScope={{ kind: "home" }} />
              </section>
            )}
            <div className="mb-2 flex items-end justify-between gap-2 border-b border-edge">
              <nav className="scroll-hidden hidden gap-3 overflow-x-auto sm:flex sm:gap-4" aria-label="Posts">
                {threadTabs(topWindow, followingTab, matchesTab).map((t) => (
                  <TabLink
                    key={t.value}
                    href={t.href}
                    current={postsTab === t.value}
                    className={`-mb-px whitespace-nowrap border-b-2 px-0.5 pb-2 text-xs font-semibold uppercase tracking-wide sm:px-1 sm:text-sm ${
                      postsTab === t.value ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg"
                    }`}
                  >
                    {t.label}
                  </TabLink>
                ))}
              </nav>
              {/* Phone: the same sorts as one dropdown. */}
              <div className="mb-2 sm:hidden">
                <SortMenu options={threadTabs(topWindow, followingTab, matchesTab)} current={postsTab} label="Sort threads" />
              </div>
              {/* Right side on wider screens: the time-window pills (Top) or a hint. */}
              <div className="mb-2 hidden shrink-0 items-center gap-2 sm:flex">
                {postsTab === "top" ? (
                  <WindowPills topWindow={topWindow} defaultWindow="all" />
                ) : (
                  <span className="text-xs text-muted">
                    {postsTab === "matches"
                      ? "close games from public leagues"
                      : postsTab === "recent"
                        ? "newest first, from everyone"
                        : postsTab === "following"
                          ? "the people you follow"
                          : "injuries, clearances, moves, headlines"}
                  </span>
                )}
              </div>
            </div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              {/* "+ New post" — about any players you tag, or none at all. */}
              <NewThreadForm player={null} isSignedIn={Boolean(user)} variant="pill" />
              {postsTab === "top" && (
                <div className="sm:hidden">
                  <WindowPills topWindow={topWindow} defaultWindow="all" />
                </div>
              )}
            </div>
            {postsTab === "matches" ? (
              matchups.length === 0 ? (
                <p className="rounded-xl border border-dashed border-edge px-4 py-8 text-center text-sm text-muted">
                  No public-league games yet — once a public fantasy league plays a week, its closest games land here.
                </p>
              ) : (
                <ul className="divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
                  {matchups.map((m) => (
                    <MatchupCard key={m.id} matchup={m} isSignedIn={Boolean(user)} />
                  ))}
                </ul>
              )
            ) : (
              <ThreadList
                threads={threads}
                isSignedIn={Boolean(user)}
                showPlayer
                viewer={viewer}
                pinScope={{ kind: "home" }}
                emptyMessage={
                  postsTab === "news"
                    ? "No official updates yet — the news bot posts them as they happen."
                    : postsTab === "recent"
                      ? "Nobody has posted yet — start something."
                      : postsTab === "following"
                        ? "Nothing here yet — follow people from their profile and their posts show up in this tab."
                        : "Nothing has been voted up in this window yet — be the first."
                }
              />
            )}
            {latestNews.length > 0 && (
              <section className="mt-6">
                <div className="mb-2 flex items-baseline justify-between">
                  <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Latest injuries &amp; news</h2>
                  <Link href="/?posts=news" className="py-1 text-xs text-muted hover:underline">
                    See all →
                  </Link>
                </div>
                <ThreadList threads={latestNews} isSignedIn={Boolean(user)} showPlayer viewer={viewer} />
              </section>
            )}
          </>
        )}
      </section>

      {user && (
        <section className="mb-8">
          <div className="mb-2 flex items-baseline justify-between">
            {/* "Your players", not "Your team" (DESIGN_NOTES §11): this is the flat watchlist of
                players you care about — the rail is where a fantasy *team* lives. */}
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Your players</h2>
            <Link href={`/u/${user.id}?tab=players`} className="text-xs text-muted hover:underline">
              {roster.length > 0 ? "edit players" : "add players"}
            </Link>
          </div>
          {roster.length === 0 ? (
            <Link
              href={`/u/${user.id}?tab=players`}
              className="block rounded-xl border border-dashed border-edge px-4 py-5 text-center text-sm text-muted transition-colors hover:border-accent hover:text-fg"
            >
              Add the players you&apos;ve got and their injury news and buzz show up here.
            </Link>
          ) : (
            <PlayersFeed roster={roster} threads={rosterFeed} viewer={viewer} />
          )}
        </section>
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
          <PlayerList players={players} updates={playerUpdates} ranks={positionRanks} rosteredIds={roster.map((p) => p.id)} />
        )}
      </section>
    </main>
  );
}

/** The Threads feed's sorts, as tabs (desktop) or dropdown options (phone). */
function threadTabs(topWindow: TopWindow, followingTab: boolean, matchesTab: boolean): SortOption[] {
  return [
    { value: "top", label: "Top posts", href: topWindow === "all" ? "/" : `/?top=${topWindow}` },
    { value: "recent", label: "Recent", href: "/?posts=recent" },
    { value: "news", label: "News & Injury", href: "/?posts=news" },
    ...(followingTab ? [{ value: "following", label: "Following", href: "/?posts=following" }] : []),
    ...(matchesTab ? [{ value: "matches", label: "Top matches", href: "/?posts=matches" }] : []),
  ];
}

/** The Moments feed: composer on top (Twitter-style), then Recent / Top / Following. */
function MomentsFeed({
  moments,
  momentsTab,
  topWindow,
  isSignedIn,
  viewer,
}: {
  moments: Parameters<typeof ThreadList>[0]["threads"];
  momentsTab: "recent" | "top" | "following";
  topWindow: TopWindow;
  isSignedIn: boolean;
  viewer: Parameters<typeof ThreadList>[0]["viewer"];
}) {
  const options: SortOption[] = [
    { value: "recent", label: "Recent", href: "/?feed=moments" },
    { value: "top", label: "Top moments", href: topWindow === "week" ? "/?feed=moments&m=top" : `/?feed=moments&m=top&top=${topWindow}` },
    ...(isSignedIn ? [{ value: "following", label: "Following", href: "/?feed=moments&m=following" }] : []),
  ];
  return (
    <>
      <NewMomentForm player={null} isSignedIn={isSignedIn} defaultOpen={isSignedIn} />
      <div className="mb-3 flex items-end justify-between gap-2 border-b border-edge">
        <nav className="hidden gap-4 sm:flex" aria-label="Moments">
          {options.map((t) => (
            <TabLink
              key={t.value}
              href={t.href}
              current={momentsTab === t.value}
              className={`-mb-px whitespace-nowrap border-b-2 px-1 pb-2 text-sm font-semibold uppercase tracking-wide ${
                momentsTab === t.value ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg"
              }`}
            >
              {t.label}
            </TabLink>
          ))}
        </nav>
        <div className="mb-2 sm:hidden">
          <SortMenu options={options} current={momentsTab} label="Sort moments" />
        </div>
        {momentsTab === "top" && (
          <div className="mb-2">
            <WindowPills topWindow={topWindow} base="/?feed=moments&m=top" />
          </div>
        )}
      </div>
      <ThreadList
        threads={moments}
        isSignedIn={isSignedIn}
        showPlayer
        viewer={viewer}
        emptyMessage={
          momentsTab === "following"
            ? "Nothing here yet — follow people from their profile and their moments show up in this tab."
            : momentsTab === "top"
              ? "No moments in this window yet."
              : "No moments yet — what just happened?"
        }
      />
    </>
  );
}
