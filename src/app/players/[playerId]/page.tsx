import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertSettings } from "@/components/AlertSettings";
import { GameLog } from "@/components/GameLog";
import { LeagueWinnerEligibility } from "@/components/LeagueWinnerEligibility";
import { InjuryBadge } from "@/components/InjuryBadge";
import { NewMomentForm } from "@/components/NewMomentForm";
import { NewThreadForm } from "@/components/NewThreadForm";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { RelativeTime } from "@/components/RelativeTime";
import { RosterButton } from "@/components/RosterButton";
import { SortTabs } from "@/components/SortTabs";
import { ThreadList } from "@/components/ThreadList";
import { getCurrentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/permissions";
import { compactNumber } from "@/lib/format";
import { getPlayer, getPlayerGameLog } from "@/lib/queries/players";
import { countPicksForPlayer, getCurrentSeason, listTitles } from "@/lib/queries/league-winner";
import { seasonYearFor, titleLabel } from "@/lib/league-winner";
import { listNotificationRules } from "@/lib/queries/notifications";
import { countRosteredBy, isOnRoster } from "@/lib/queries/roster";
import { listMoments, listThreadsForPlayer } from "@/lib/queries/threads";
import { listStaffPins } from "@/lib/queries/pins";
import { teamName } from "@/lib/teams";
import { threadSortSchema, topWindowSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ playerId: string }>;
  searchParams: Promise<{ sort?: string; t?: string; feed?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { playerId } = await params;
  const player = await getPlayer(playerId);
  if (!player) return { title: "Player not found" };
  return {
    title: player.name,
    description: `${player.name} (${player.position}, ${teamName(player.team)}) — start/sit debate, injury news, and buzz.`,
  };
}

export default async function PlayerPage({ params, searchParams }: Props) {
  const { playerId } = await params;
  const sp = await searchParams;
  const sort = threadSortSchema.parse(sp.sort);
  const window = topWindowSchema.parse(sp.t);
  const showMoments = sp.feed === "moments";

  const [player, user] = await Promise.all([getPlayer(playerId), getCurrentUser()]);
  if (!player) notFound();

  const [threadsAll, rosteredBy, onRoster, rules, season, pinned] = await Promise.all([
    showMoments
      ? listMoments({ sort: "recent", viewerId: user?.id ?? null, limit: 30, playerId })
      : listThreadsForPlayer(playerId, { sort, window, viewerId: user?.id }),
    countRosteredBy(playerId),
    user ? isOnRoster(user.id, playerId) : Promise.resolve(false),
    user ? listNotificationRules(user.id, playerId) : Promise.resolve([]),
    getCurrentSeason(),
    // Staff pins for this player's page (DESIGN_NOTES §11); pinned posts leave the list below.
    showMoments ? Promise.resolve([]) : listStaffPins({ kind: "player", playerId }, user?.id ?? null),
  ]);
  const pinnedIds = new Set(pinned.map((t) => t.id));
  const threads = threadsAll.filter((t) => !pinnedIds.has(t.id));
  const viewer = user ? { id: user.id, role: user.role } : null;
  const [leagueWinnerPicks, titles, gameLog] = await Promise.all([
    season ? countPicksForPlayer(season.year, playerId) : Promise.resolve(0),
    listTitles(playerId),
    // Real stat lines for everyone; the preview's simulated ones only for the admin.
    getPlayerGameLog(playerId, player.position, player.team, isAdmin(user)),
  ]);
  const seasonYear = season?.year ?? seasonYearFor();
  const basePath = `/players/${playerId}`;

  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <Link href="/" className="text-sm text-muted hover:underline">
        ← All players
      </Link>

      <header className="mt-3 mb-5 flex flex-wrap items-start gap-4">
        <PlayerAvatar
          name={player.name}
          photoUrl={player.photoUrl}
          size={72}
          injuryStatus={player.injuryStatus}
        />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold leading-tight">{player.name}</h1>
          <p className="mt-0.5 text-sm text-muted">
            {player.position}
            {player.number != null ? ` #${player.number}` : ""} ·{" "}
            {player.team ? (
              <Link href={`/teams/${player.team}`} className="hover:underline">
                {teamName(player.team)}
              </Link>
            ) : (
              teamName(player.team)
            )}
            {player.depthChartOrder != null ? ` · ${player.position}${player.depthChartOrder} on depth chart` : ""}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
            <InjuryBadge
              status={player.injuryStatus}
              bodyPart={player.injuryBodyPart}
              variant="full"
            />
            {player.injuryStatus && player.newsUpdatedAt && (
              <span>
                updated <RelativeTime date={player.newsUpdatedAt} />
              </span>
            )}
            {!player.injuryStatus && <span>No injury designation</span>}
            {player.trendingAdds != null && (
              <span className="rounded-md bg-accent-soft px-1.5 py-0.5 font-medium text-accent">
                🔥 +{compactNumber(player.trendingAdds)} adds on Sleeper (24h)
              </span>
            )}
            {player.trendingDrops != null && (
              <span className="rounded-md bg-hover px-1.5 py-0.5 font-medium">
                📉 {compactNumber(player.trendingDrops)} drops (24h)
              </span>
            )}
            {rosteredBy > 0 && (
              <span title={`How many people keep this player on their list`}>
                added by {rosteredBy}
              </span>
            )}
            {/* Titles: this season's is celebrated; earlier ones are a quiet footnote that stays. */}
            {titles.map((year) =>
              year === seasonYear ? (
                <Link
                  key={year}
                  href="/league-winner"
                  className="rounded-md bg-amber-100 px-1.5 py-0.5 font-medium text-amber-900 hover:underline dark:bg-amber-900/50 dark:text-amber-100"
                >
                  🏆 {titleLabel(year, seasonYear)}
                </Link>
              ) : (
                <Link
                  key={year}
                  href="/league-winner"
                  className="rounded-md border border-edge px-1.5 py-0.5 text-muted hover:text-fg"
                >
                  🏆 {titleLabel(year, seasonYear)}
                </Link>
              ),
            )}
            {!titles.includes(seasonYear) && leagueWinnerPicks > 0 && season && (
              <Link href="/league-winner" className="hover:underline" title="League Winner picks this season">
                🏆 picked by {leagueWinnerPicks} as {season.year} League Winner
              </Link>
            )}
          </div>
          {isAdmin(user) && season && season.status !== "COMPLETE" && (
            <div className="mt-3">
              <LeagueWinnerEligibility
                playerId={playerId}
                preseasonRank={player.preseasonRank}
                override={player.leagueWinnerEligible}
                minRank={season.minRank}
              />
            </div>
          )}
        </div>
        <div className="flex w-full flex-row flex-wrap gap-2 sm:w-auto sm:flex-col sm:items-end">
          <RosterButton playerId={playerId} onRoster={onRoster} isSignedIn={Boolean(user)} />
          <AlertSettings
            playerId={playerId}
            subject={player.name}
            rules={rules}
            isSignedIn={Boolean(user)}
          />
        </div>
      </header>

      {gameLog.rows.some((r) => r.opponent || r.played) && <GameLog season={gameLog.season} rows={gameLog.rows} position={player.position} />}

      {showMoments ? (
        <NewMomentForm player={{ id: player.id, name: player.name, position: player.position, team: player.team }} isSignedIn={Boolean(user)} />
      ) : (
        <NewThreadForm player={{ id: player.id, name: player.name, position: player.position, team: player.team }} isSignedIn={Boolean(user)} />
      )}

      <SortTabs basePath={basePath} sort={sort} window={window} moments={showMoments} />

      {pinned.length > 0 && (
        <section className="mb-4">
          <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">📌 Pinned by staff</h3>
          <ThreadList threads={pinned} isSignedIn={Boolean(user)} viewer={viewer} pinScope={{ kind: "player", playerId }} />
        </section>
      )}

      <ThreadList
        threads={threads}
        isSignedIn={Boolean(user)}
        viewer={viewer}
        pinScope={showMoments ? undefined : { kind: "player", playerId }}
        emptyMessage={
          showMoments
            ? `No moments about ${player.name} yet — what just happened?`
            : sort === "top" && window !== "all"
              ? "Nothing in this window yet — try “All time” or start a thread."
              : `No threads yet for ${player.name}. Be the first.`
        }
      />
    </main>
  );
}
