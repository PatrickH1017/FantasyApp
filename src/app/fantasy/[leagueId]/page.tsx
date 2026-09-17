import { requireLeagueView } from "@/lib/fantasy/gate";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddFranchiseForm, FranchiseOwnerControls, OpenSeasonButton, RemoveFranchiseButton } from "@/components/fantasy/FantasyControls";
import { TeamBadge } from "@/components/fantasy/TeamBadge";
import { scoringLabel, visibilityLabel } from "@/lib/fantasy/membership";
import { seasonHypeLine } from "@/lib/fantasy/history";
import { computeStandings, effectivePlayoffTeams, formatGamesBehind, gamesBehind } from "@/lib/fantasy/standings";
import { RelativeTime } from "@/components/RelativeTime";
import { leagueViewer } from "@/lib/fantasy/viewer";
import { plural } from "@/lib/format";
import { seasonYearFor } from "@/lib/league-winner";
import { getLeague, getLeagueHistory, getSeason, listLeagueActivity } from "@/lib/queries/fantasy";

type Props = { params: Promise<{ leagueId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { leagueId } = await params;
  await requireLeagueView(leagueId);
  const league = await getLeague(leagueId);
  return { title: league ? league.name : "League" };
}

const STATUS_LABEL: Record<string, string> = {
  SETUP: "Setting up",
  DRAFTING: "Drafting",
  IN_SEASON: "In season",
  PLAYOFFS: "Playoffs",
  COMPLETE: "Complete",
};

export default async function LeaguePage({ params }: Props) {
  const { leagueId } = await params;
  const { user } = await requireLeagueView(leagueId);
  const [league, history] = await Promise.all([getLeague(leagueId), getLeagueHistory(leagueId)]);
  if (!league) notFound();
  const { canRun } = await leagueViewer(user, { commissionerId: league.commissioner.id });

  const nextYear = league.seasons.length > 0 ? Math.max(...league.seasons.map((s) => s.year)) + 1 : seasonYearFor();
  const openSeason = league.seasons.find((s) => s.status !== "COMPLETE");
  // Seasons are numbered from this league's own first one, imported history included: the
  // hub is for the people in the league, and they count "our third year", not 2027.
  const byYear = [...league.seasons].sort((a, b) => a.year - b.year);
  const current = openSeason ?? byYear.at(-1);
  const seasonNumber = current ? byYear.findIndex((x) => x.id === current.id) + 1 : 0;
  const viewerHasTeam = user !== null && league.teams.some((t) => t.owner?.id === user.id);

  // The season the dashboard shows: the open one, else the latest — with its table.
  const season = current ? await getSeason(league.id, current.year) : null;
  const standings =
    season && !season.imported && season.status !== "SETUP" && season.status !== "DRAFTING"
      ? computeStandings(
          season.teams.map((t) => t.id),
          season.matchups.map((m) => ({ week: m.week, homeId: m.homeId, awayId: m.awayId, homeScore: m.homeScore, awayScore: m.awayScore, isPlayoff: m.isPlayoff })),
        )
      : [];
  const teamById = new Map((season?.teams ?? []).map((t) => [t.id, t]));
  const playoffSize = season ? (effectivePlayoffTeams(season.league.playoffTeams, season.teams.length) ?? season.league.playoffTeams) : 0;
  // The week on the scoreboard: the one being played, or the last one once the season is done.
  const weekShown = season ? (season.currentWeek ?? (season.matchups.length ? Math.max(...season.matchups.map((m) => m.week)) : null)) : null;
  const weekGames = season && weekShown !== null ? season.matchups.filter((m) => m.week === weekShown) : [];
  const activity = season && !season.imported ? await listLeagueActivity(season.id) : [];

  return (
    <main>
      <header className="mb-6">
        <h1 className="text-2xl font-bold">{league.name}</h1>
        <p className="mt-1 text-sm text-muted">
          Commissioner{" "}
          <Link href={`/u/${league.commissioner.id}`} className="text-fg hover:underline">
            {league.commissioner.username}
          </Link>{" "}
          · Head-to-head points · {scoringLabel(league.rules)}
          {seasonNumber > 0 && ` · Season ${seasonNumber}`}
        </p>
        {seasonNumber > 0 && (
          <p className="mt-1 text-sm font-medium text-accent">{seasonHypeLine({ seasonNumber, leagueName: league.name, champions: history.champions.length })}</p>
        )}
        <p className="mt-1 text-xs text-muted">
          {visibilityLabel(league)} · up to {league.maxTeams} teams ·{" "}
          <Link href={`/fantasy/${league.id}/settings`} className="text-accent hover:underline">
            {canRun ? "settings, invites & scoring" : "settings & scoring"}
          </Link>
        </p>
      </header>

      {/* The Hub is this season's dashboard, ESPN-style (DESIGN_NOTES §11): this week's
          games beside the standings (W-L-T and games behind), the league's recent activity
          under them, then the franchises. Standings in full (streaks, next/last games, the
          commissioner's controls) stay on the Standings tab; the past is on History. */}
      {!current ? (
        <section className="mb-8 rounded-xl border border-dashed border-edge px-4 py-6 text-center text-sm text-muted">
          No season yet.
          {canRun && league.teams.length >= 2 && (
            <div className="mt-3 flex justify-center">
              <OpenSeasonButton leagueId={league.id} year={nextYear} />
            </div>
          )}
          {canRun && league.teams.length < 2 && <p className="mt-1">Add at least two franchises below to open one.</p>}
        </section>
      ) : season && (season.imported || standings.length === 0) ? (
        <section className="mb-8 rounded-xl border border-dashed border-edge px-4 py-6 text-center text-sm text-muted">
          {season.imported ? (
            <>
              The {current.year} season was played elsewhere —{" "}
              <Link href={`/fantasy/${league.id}/${current.year}`} className="text-accent hover:underline">
                see what was entered
              </Link>
              .
            </>
          ) : (
            <>
              {current.year}: {STATUS_LABEL[current.status] ?? current.status} — the scoreboard and standings start with the first scored week.{" "}
              <Link href={`/fantasy/${league.id}/${current.year}`} className="text-accent hover:underline">
                Open the season →
              </Link>
            </>
          )}
        </section>
      ) : season ? (
        <div className="mb-8 grid gap-4 md:grid-cols-2">
          {/* Left: this week's games. */}
          <section className="min-w-0">
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
                Scoreboard
                {weekShown && <span className="ml-2 font-normal normal-case tracking-normal">Week {weekShown}{season.status === "PLAYOFFS" ? " · playoffs" : ""}</span>}
              </h2>
              <Link href={`/fantasy/${league.id}/${current.year}/scoreboard`} className="text-xs text-accent hover:underline">
                Full scoreboard →
              </Link>
            </div>
            {weekGames.length === 0 ? (
              <p className="rounded-xl border border-dashed border-edge px-4 py-6 text-center text-sm text-muted">No games this week.</p>
            ) : (
              <ul className="divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
                {weekGames.map((m) => {
                  const home = teamById.get(m.homeId)!;
                  const away = teamById.get(m.awayId)!;
                  const bye = m.homeId === m.awayId;
                  const scored = m.homeScore !== null && m.awayScore !== null;
                  const homeWon = scored && m.homeScore! > m.awayScore!;
                  const awayWon = scored && m.awayScore! > m.homeScore!;
                  const mine = user !== null && (home.owner?.id === user.id || away.owner?.id === user.id);
                  const line = (t: (typeof home), score: number | null, won: boolean, lost: boolean) => (
                    <div className={`flex items-center gap-2 text-sm ${lost ? "text-muted" : ""} ${won ? "font-semibold" : ""}`}>
                      <TeamBadge team={t} size={20} champion={t.isChampion} />
                      <Link href={`/fantasy/${league.id}/${current.year}/teams/${t.id}`} className="min-w-0 flex-1 truncate hover:underline">
                        {t.name}
                      </Link>
                      <span className="w-12 text-right tabular-nums">{score === null ? "—" : score.toFixed(1)}</span>
                    </div>
                  );
                  return (
                    <li key={m.id} className={`relative px-3 py-2 ${mine ? "border-l-2 border-accent" : ""}`}>
                      {bye ? (
                        <div className="flex items-center gap-2 text-sm text-muted">
                          <TeamBadge team={home} size={20} champion={home.isChampion} />
                          <span className="truncate">{home.name}</span>
                          <span className="ml-auto text-xs">bye</span>
                        </div>
                      ) : (
                        <div className="space-y-1">
                          {line(away, m.awayScore, awayWon, homeWon)}
                          {line(home, m.homeScore, homeWon, awayWon)}
                          {/* The team names are links, so the box score gets its own — a link can't nest one. */}
                          <Link href={`/fantasy/${league.id}/${current.year}/matchups/${m.id}`} className="block text-[11px] text-muted hover:text-accent hover:underline">
                            {scored ? "Box score →" : "Not yet scored · box score →"}
                          </Link>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Right: the table, with games behind the leader. */}
          <section className="min-w-0">
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Standings</h2>
              <Link href={`/fantasy/${league.id}/${current.year}`} className="text-xs text-accent hover:underline">
                Full standings →
              </Link>
            </div>
            <div className="overflow-x-auto rounded-xl border border-edge bg-card">
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-3 py-2">#</th>
                    <th className="px-2 py-2">Team</th>
                    <th className="px-2 py-2 text-right">W-L-T</th>
                    <th className="px-3 py-2 text-right" title="Games behind the leader">
                      GB
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-edge">
                  {standings.map((row) => {
                    const t = teamById.get(row.teamId)!;
                    const seeded = row.rank <= playoffSize;
                    const mine = user !== null && t.owner?.id === user.id;
                    return (
                      <tr key={row.teamId} className={seeded || season.status === "COMPLETE" ? "" : "text-muted"}>
                        <td className="px-3 py-1.5 tabular-nums">{seeded ? <span className="font-semibold text-accent">{row.rank}</span> : row.rank}</td>
                        <td className="px-2 py-1.5">
                          <span className="flex items-center gap-2">
                            <TeamBadge team={t} size={20} champion={t.isChampion} />
                            <Link href={`/fantasy/${league.id}/${current.year}/teams/${t.id}`} className="min-w-0 truncate font-medium hover:underline">
                              {t.name}
                            </Link>
                            {mine && <span className="rounded-full bg-accent-soft px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-accent">you</span>}
                          </span>
                        </td>
                        <td className="px-2 py-1.5 text-right tabular-nums">
                          {row.wins}-{row.losses}-{row.ties}
                        </td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{formatGamesBehind(gamesBehind(standings[0], row))}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="border-t border-edge px-3 py-1.5 text-[11px] text-muted">
                {season.status === "COMPLETE" ? "Final regular-season table." : `Top ${playoffSize} make the playoffs as it stands.`}
              </p>
            </div>
          </section>
        </div>
      ) : null}

      {season && !season.imported && (
        <section className="mb-8">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Recent activity</h2>
          {activity.length === 0 ? (
            <p className="rounded-xl border border-dashed border-edge px-4 py-6 text-center text-sm text-muted">Nothing yet — pickups and trades show up here as they happen.</p>
          ) : (
            <ul className="divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
              {activity.map((a, i) => (
                <li key={i} className="flex items-start gap-3 px-3 py-2 text-sm">
                  <TeamBadge team={a.kind === "pickup" ? a.team : a.from} size={24} />
                  <div className="min-w-0 flex-1">
                    {a.kind === "pickup" ? (
                      <>
                        <span className="font-medium">{a.team.name}</span> added{" "}
                        <Link href={`/players/${a.player.id}`} className="font-medium hover:underline">
                          {a.player.name}
                        </Link>
                        <span className="text-muted"> · {a.player.position} · {a.via === "WAIVER" ? "waiver claim" : "free agent"}</span>
                      </>
                    ) : (
                      <>
                        <span className="font-medium">{a.from.name}</span> {a.status === "ACCEPTED" ? "traded" : "offered"}{" "}
                        <span className="text-muted">{a.fromPlayers.join(", ") || "nothing"}</span> to <span className="font-medium">{a.to.name}</span>
                        {a.toPlayers.length > 0 && (
                          <>
                            {" "}
                            for <span className="text-muted">{a.toPlayers.join(", ")}</span>
                          </>
                        )}
                        {a.status === "PENDING" && <span className="ml-2 rounded-full bg-accent-soft px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-accent">pending</span>}
                      </>
                    )}
                    <div className="text-xs text-muted">
                      <RelativeTime date={a.at} />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-muted">
            Past seasons, all-time records and head-to-head live on{" "}
            <Link href={`/fantasy/${league.id}/history`} className="text-accent hover:underline">
              History
            </Link>
            .
          </p>
        </section>
      )}

      {/* Season management stays on the Hub (the owner reported the "add season" button
          missing after the History split): open the next year once the current one is
          done, or enter a season played elsewhere. Hidden while a season is under way. */}
      {canRun && current && !openSeason && (
        <section className="mb-8 flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-edge px-4 py-3">
          <span className="text-sm text-muted">The {current.year} season is complete.</span>
          {league.teams.length >= 2 ? (
            <>
              <OpenSeasonButton leagueId={league.id} year={nextYear} />
              <Link href={`/fantasy/${league.id}/import`} className="rounded-lg border border-edge bg-card px-3 py-1.5 text-sm font-medium hover:border-accent">
                Add a past season
              </Link>
            </>
          ) : (
            <span className="text-sm text-muted">Add at least two franchises below to open the next one.</span>
          )}
        </section>
      )}

      <section className="mb-8">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">
          Franchises
          <span className="ml-2 font-normal normal-case tracking-normal">{plural(league.teams.length, "team")}</span>
        </h2>
        {league.teams.length > 0 && (
          <ul className="mb-3 divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
            {league.teams.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
                <TeamBadge team={t} />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">
                    {t.name}
                    {user !== null && t.owner?.id === user.id && <span className="ml-2 rounded-full bg-accent-soft px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-accent">you</span>}
                  </div>
                  <div className="text-xs text-muted">{t.owner ? `owned by ${t.owner.username}` : "unclaimed — claim it, assign a member, or let them join by invite"}</div>
                </div>
                {canRun && <FranchiseOwnerControls leagueId={league.id} teamId={t.id} owned={t.owner !== null} viewerHasTeam={viewerHasTeam} />}
                {canRun && !openSeason && <RemoveFranchiseButton teamId={t.id} />}
              </li>
            ))}
          </ul>
        )}
        {canRun && !openSeason && <AddFranchiseForm leagueId={league.id} />}
        {canRun && openSeason && <p className="text-xs text-muted">Franchises are locked while a season is under way.</p>}
      </section>
    </main>
  );
}
