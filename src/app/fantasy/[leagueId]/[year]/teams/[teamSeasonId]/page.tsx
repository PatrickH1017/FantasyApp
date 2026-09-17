import { requireLeagueView } from "@/lib/fantasy/gate";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LineupEditor } from "@/components/fantasy/LineupEditor";
import { ReleaseButton, TradePanel } from "@/components/fantasy/RosterMoves";
import { WeekSwitcher } from "@/components/fantasy/WeekSwitcher";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { PlayerPeek } from "@/components/fantasy/PlayerPeek";
import { TeamBadge } from "@/components/fantasy/TeamBadge";
import { TeamBadgePicker } from "@/components/fantasy/TeamBadgePicker";
import { TeamHeaderStrip } from "@/components/fantasy/TeamHeaderStrip";
import { SeasonMvpPicker } from "@/components/fantasy/SeasonMvp";
import { BestLineupButton, PlayoffPeek } from "@/components/fantasy/RosterTools";
import { countIncomingTrades, getLineupView, getPlayoffLine, getTeamHeader, getTeamRoster, listSeasonRosters, myTeamSeason, reigningChampionTeamId } from "@/lib/queries/fantasy";
import { ordinal, pointsLabel, recordLabel } from "@/lib/fantasy/history";
import { positionLabel } from "@/lib/fantasy/positions";
import { sortRoster } from "@/lib/roster";
import { leagueViewer } from "@/lib/fantasy/viewer";

type Props = {
  params: Promise<{ leagueId: string; year: string; teamSeasonId: string }>;
  searchParams: Promise<{ week?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { leagueId, teamSeasonId } = await params;
  await requireLeagueView(leagueId);
  const team = await getTeamRoster(teamSeasonId);
  return { title: team ? team.teamSeason.name : "Team" };
}

export default async function TeamSeasonPage({ params, searchParams }: Props) {
  const { leagueId, year, teamSeasonId } = await params;
  const { user } = await requireLeagueView(leagueId);
  const sp = await searchParams;
  const data = await getTeamRoster(teamSeasonId);
  if (!data || data.season.leagueId !== leagueId) notFound();
  const { teamSeason: t, roster, season, scoredWeeks } = data;
  const { canRun } = await leagueViewer(user, { commissionerId: season.commissionerId });
  // Your own team, or the commissioner's hand on any team.
  const canManage = canRun || (user !== null && t.owner?.id === user.id);
  const byLineup = sortRoster(roster.map((r) => ({ ...r.player, entry: r })));

  const underway = season.status === "IN_SEASON" || season.status === "PLAYOFFS";
  const totalWeeks = season.regularSeasonWeeks + season.playoffWeeks;
  const weeks = Array.from({ length: totalWeeks }, (_, i) => i + 1);
  // Mid-season: the week being set. Afterwards: the team's last scored week (an eliminated
  // team's final game, not an empty playoff week it never played).
  const currentWeek = underway ? (weeks.find((w) => !scoredWeeks.includes(w)) ?? totalWeeks) : (scoredWeeks.at(-1) ?? 1);
  const requested = Number.parseInt(sp.week ?? "", 10);
  const week = Number.isInteger(requested) && requested >= 1 && requested <= totalWeeks ? requested : currentWeek;
  const [lineup, rosters, header, offersWaiting, myTeamSeasonId, playoffLine, championTeamId] = await Promise.all([
    underway || (season.status === "COMPLETE" && !season.imported) ? getLineupView(teamSeasonId, week) : null,
    underway ? listSeasonRosters(season.id) : [],
    season.imported ? null : getTeamHeader(teamSeasonId),
    underway ? countIncomingTrades(teamSeasonId) : 0,
    underway && user ? myTeamSeason(season.id, user.id) : null,
    underway ? getPlayoffLine(teamSeasonId) : null,
    reigningChampionTeamId(leagueId, Number(year)),
  ]);
  // The playoff answer only goes up once the race is real — before that it's noise.
  const showPlayoffs = playoffLine !== null && playoffLine.week >= 10;
  const isMine = user !== null && t.owner?.id === user.id;
  // You can only offer a trade if you have a team to trade from (or run the league).
  const canTrade = underway && (myTeamSeasonId !== null || canRun);
  const tradesHref = `/fantasy/${leagueId}/${year}/trades`;
  const rosterPlayers = roster.map((r) => ({ id: r.player.id, name: r.player.name, position: r.player.position }));
  const teamHref = `/fantasy/${leagueId}/${year}/teams/${teamSeasonId}`;

  return (
    <main>
      <Link href={`/fantasy/${leagueId}/${year}`} className="text-sm text-muted hover:underline">
        ← {year} season
      </Link>
      <header className="mt-1 mb-5 flex items-start gap-3">
        <TeamBadge team={t} size={44} champion={t.teamId === championTeamId} />
        <div className="min-w-0">
        <h1 className="text-2xl font-bold">
          {t.isChampion && "🏆 "}
          {t.name}
        </h1>
        <p className="mt-1 text-sm text-muted">
          {t.owner ? `Owned by ${t.owner.username}` : "Unclaimed franchise"} · {recordLabel(t)} · {pointsLabel(t.pointsFor)} PF / {pointsLabel(t.pointsAgainst)} PA
          {t.draftPosition && ` · drafted #${t.draftPosition}`}
          {t.finalRank && ` · finished ${ordinal(t.finalRank)}`}
        </p>
        {t.mvp && (
          <p className="mt-1 text-sm">
            <span className="font-semibold text-accent">🏅 {t.isChampion ? "Championship MVP" : "Season MVP"}</span>{" "}
            <span className="text-muted">
              {t.mvp.name} · {positionLabel(t.mvp.position)}
            </span>
          </p>
        )}
        {canManage && <TeamBadgePicker leagueId={leagueId} year={Number(year)} teamId={t.teamId} logo={t.logo} logoColor={t.logoColor} name={t.name} />}
        {/* The team's own manager names its MVP; the commissioner can for any team. */}
        {(isMine || canRun) && rosterPlayers.length > 0 && (
          <SeasonMvpPicker leagueId={leagueId} year={Number(year)} teamSeasonId={teamSeasonId} mvp={t.mvp} roster={rosterPlayers} champion={t.isChampion} />
        )}
        </div>
      </header>

      {season.imported && (
        <p className="rounded-xl border border-dashed border-edge px-4 py-6 text-center text-sm text-muted">
          This season was played elsewhere and entered by hand — only the record is on file.{" "}
          {t.madePlayoffs === null ? "Playoffs: N/A." : t.madePlayoffs ? "Made the playoffs." : "Missed the playoffs."}
        </p>
      )}

      {header && <TeamHeaderStrip header={header} leagueId={leagueId} year={Number(year)} regularSeasonWeeks={season.regularSeasonWeeks} teamSeasonId={teamSeasonId} />}

      {/* Trades on one side, the lineup tool on the other, the playoff answer between them.
          On a phone the three groups wrap into rows in the same order. */}
      {underway && (canManage || canTrade) && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {canManage && offersWaiting > 0 && (
              <Link
                href={`${tradesHref}?team=${teamSeasonId}`}
                className="rounded-xl border border-accent bg-accent-soft px-3 py-2 text-sm font-semibold hover:opacity-90"
              >
                📨 {offersWaiting} trade {offersWaiting === 1 ? "offer" : "offers"} waiting
              </Link>
            )}
            {canTrade && (
              <Link
                href={isMine || !myTeamSeasonId ? `${tradesHref}?team=${teamSeasonId}` : `${tradesHref}?with=${teamSeasonId}`}
                className="rounded-lg border border-edge bg-card px-3 py-2 text-sm font-medium hover:border-accent"
              >
                {isMine || !myTeamSeasonId ? "Propose a trade" : `Trade with ${t.name}`}
              </Link>
            )}
            {canManage && offersWaiting === 0 && (
              <Link href={`${tradesHref}?team=${teamSeasonId}`} className="text-xs text-muted hover:underline">
                No offers waiting
              </Link>
            )}
          </div>
          {showPlayoffs && <PlayoffPeek line={playoffLine} />}
          {lineup && canManage && !lineup.locked && <BestLineupButton lineup={lineup} leagueId={leagueId} year={Number(year)} />}
        </div>
      )}

      {lineup && (
        <section className="mb-8">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Lineup</h2>
          <WeekSwitcher
            weeks={weeks}
            week={week}
            regularSeasonWeeks={season.regularSeasonWeeks}
            hrefFor={(w) => (w === currentWeek ? teamHref : `${teamHref}?week=${w}`)}
            note={lineup.locked ? "scored — final" : underway && week === currentWeek ? "locks when this week is scored" : undefined}
          />
          <LineupEditor
            key={`${week}-${roster.length}-${lineup.entries.map((e) => e.slot).join("")}`}
            lineup={lineup}
            leagueId={leagueId}
            year={Number(year)}
            canEdit={underway && canManage}
          />
        </section>
      )}

      {!season.imported && (
        <section className="mb-8">
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
              Roster
              <span className="ml-2 font-normal normal-case tracking-normal">
                {roster.length} of {season.rosterMax}
              </span>
            </h2>
            {underway && canManage && (
              <Link
                href={`/fantasy/${leagueId}/${year}/players?team=${teamSeasonId}`}
                className="rounded-lg border border-edge bg-card px-2.5 py-1 text-xs font-medium hover:border-accent"
              >
                + Pick up a player
              </Link>
            )}
          </div>
          {roster.length === 0 ? (
            <p className="rounded-xl border border-dashed border-edge px-4 py-8 text-center text-sm text-muted">Nobody yet — the draft fills this in.</p>
          ) : (
            <ul className="divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
              {byLineup.map((p) => (
                <li key={p.id} className="flex items-center gap-3 px-3 py-2">
                  <PlayerAvatar name={p.name} photoUrl={p.photoUrl} size={32} injuryStatus={p.injuryStatus} />
                  <div className="min-w-0 flex-1">
                    <PlayerPeek playerId={p.id} scoring={lineup?.scoring ?? null} className="font-medium hover:underline">
                      {p.name}
                    </PlayerPeek>
                    <div className="text-xs text-muted">
                      {positionLabel(p.position)} · {p.team ?? "FA"}
                      {p.searchRank != null && p.position !== "DEF" && ` · Sleeper #${p.searchRank}`}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1 text-right text-xs text-muted">
                    <div>{p.entry.pick ? `Rd ${p.entry.pick.round}, pick ${p.entry.pick.pickNumber}` : p.entry.acquiredVia.toLowerCase().replace("_", " ")}</div>
                    <div className="flex items-center gap-1">
                      {canTrade && !isMine && (
                        <Link
                          href={`${tradesHref}?with=${teamSeasonId}&get=${p.id}`}
                          className="rounded-lg border border-edge px-2 py-0.5 text-xs font-medium hover:border-accent hover:text-fg"
                        >
                          Trade for
                        </Link>
                      )}
                      {underway && canManage && <ReleaseButton leagueId={leagueId} year={Number(year)} teamSeasonId={teamSeasonId} player={{ id: p.id, name: p.name, position: p.position }} label="Drop" />}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {underway && canRun && (
        <section className="mb-8 rounded-xl border border-dashed border-accent bg-card p-4">
          <h2 className="mb-1 text-sm font-semibold">Trade</h2>
          <p className="mb-3 text-xs text-muted">Executed on the spot by the commissioner. Both rosters have to fit afterwards.</p>
          <TradePanel
            leagueId={leagueId}
            year={Number(year)}
            seasonId={season.id}
            team={{ id: teamSeasonId, name: t.name, players: rosterPlayers }}
            others={rosters.filter((r) => r.id !== teamSeasonId)}
          />
        </section>
      )}
    </main>
  );
}
