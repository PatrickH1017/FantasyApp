import { requireFantasyAdmin } from "@/lib/fantasy/gate";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LineupEditor } from "@/components/fantasy/LineupEditor";
import { AddFreeAgentButton, ReleaseButton, TradePanel } from "@/components/fantasy/RosterMoves";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { getLineupView, getTeamRoster, listFreeAgents, listSeasonRosters } from "@/lib/queries/fantasy";
import { ordinal, pointsLabel, recordLabel } from "@/lib/fantasy/history";
import { sortRoster } from "@/lib/roster";

type Props = {
  params: Promise<{ leagueId: string; year: string; teamSeasonId: string }>;
  searchParams: Promise<{ week?: string; q?: string; pos?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireFantasyAdmin();
  const team = await getTeamRoster((await params).teamSeasonId);
  return { title: team ? team.teamSeason.name : "Team" };
}

const POSITIONS = ["QB", "RB", "WR", "TE"];

export default async function TeamSeasonPage({ params, searchParams }: Props) {
  await requireFantasyAdmin();
  const { leagueId, year, teamSeasonId } = await params;
  const sp = await searchParams;
  const data = await getTeamRoster(teamSeasonId);
  if (!data || data.season.leagueId !== leagueId) notFound();
  const { teamSeason: t, roster, season, scoredWeeks } = data;
  const byLineup = sortRoster(roster.map((r) => ({ ...r.player, entry: r })));

  const underway = season.status === "IN_SEASON" || season.status === "PLAYOFFS";
  const totalWeeks = season.regularSeasonWeeks + season.playoffWeeks;
  const weeks = Array.from({ length: totalWeeks }, (_, i) => i + 1);
  // Mid-season: the week being set. Afterwards: the team's last scored week (an eliminated
  // team's final game, not an empty playoff week it never played).
  const currentWeek = underway ? (weeks.find((w) => !scoredWeeks.includes(w)) ?? totalWeeks) : (scoredWeeks.at(-1) ?? 1);
  const requested = Number.parseInt(sp.week ?? "", 10);
  const week = Number.isInteger(requested) && requested >= 1 && requested <= totalWeeks ? requested : currentWeek;
  const position = POSITIONS.includes(sp.pos ?? "") ? sp.pos : undefined;
  const q = sp.q?.trim() || undefined;

  const [lineup, freeAgents, rosters] = await Promise.all([
    underway || (season.status === "COMPLETE" && !season.imported) ? getLineupView(teamSeasonId, week) : null,
    underway ? listFreeAgents(season.id, { q, position, limit: 25 }) : [],
    underway ? listSeasonRosters(season.id) : [],
  ]);
  const rosterPlayers = roster.map((r) => ({ id: r.player.id, name: r.player.name, position: r.player.position }));
  const full = roster.length >= season.rosterMax;
  const teamHref = `/fantasy/${leagueId}/${year}/teams/${teamSeasonId}`;

  return (
    <main>
      <Link href={`/fantasy/${leagueId}/${year}`} className="text-sm text-muted hover:underline">
        ← {year} season
      </Link>
      <header className="mt-1 mb-5">
        <h1 className="text-2xl font-bold">
          {t.isChampion && "🏆 "}
          {t.name}
        </h1>
        <p className="mt-1 text-sm text-muted">
          {t.owner ? `Owned by ${t.owner.displayName}` : "Unclaimed franchise"} · {recordLabel(t)} · {pointsLabel(t.pointsFor)} PF / {pointsLabel(t.pointsAgainst)} PA
          {t.draftPosition && ` · drafted #${t.draftPosition}`}
          {t.finalRank && ` · finished ${ordinal(t.finalRank)}`}
        </p>
      </header>

      {season.imported && (
        <p className="rounded-xl border border-dashed border-edge px-4 py-6 text-center text-sm text-muted">
          This season was played elsewhere and entered by hand — only the record is on file.{" "}
          {t.madePlayoffs === null ? "Playoffs: N/A." : t.madePlayoffs ? "Made the playoffs." : "Missed the playoffs."}
        </p>
      )}

      {lineup && (
        <section className="mb-8">
          <div className="mb-2 flex items-end justify-between gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Lineup</h2>
            {underway && week === currentWeek && !lineup.locked && <span className="text-xs text-muted">locks when week {week} is scored</span>}
          </div>
          <nav className="mb-3 flex gap-1 overflow-x-auto pb-1" aria-label="Week">
            {weeks.map((w) => (
              <Link
                key={w}
                href={w === currentWeek ? teamHref : `${teamHref}?week=${w}`}
                aria-current={w === week ? "page" : undefined}
                className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${
                  w === week ? "bg-accent text-accent-fg" : scoredWeeks.includes(w) ? "text-muted hover:bg-hover hover:text-fg" : "border border-edge text-muted hover:text-fg"
                }`}
              >
                {w > season.regularSeasonWeeks ? `P${w - season.regularSeasonWeeks}` : `Wk ${w}`}
              </Link>
            ))}
          </nav>
          <LineupEditor key={`${week}-${roster.length}`} lineup={lineup} leagueId={leagueId} year={Number(year)} canEdit={underway} />
        </section>
      )}

      {!season.imported && (
        <section className="mb-8">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">
            Roster
            <span className="ml-2 font-normal normal-case tracking-normal">
              {roster.length} of {season.rosterMax}
            </span>
          </h2>
          {roster.length === 0 ? (
            <p className="rounded-xl border border-dashed border-edge px-4 py-8 text-center text-sm text-muted">Nobody yet — the draft fills this in.</p>
          ) : (
            <ul className="divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
              {byLineup.map((p) => (
                <li key={p.id} className="flex items-center gap-3 px-3 py-2">
                  <PlayerAvatar name={p.name} photoUrl={p.photoUrl} size={32} injuryStatus={p.injuryStatus} />
                  <div className="min-w-0 flex-1">
                    <Link href={`/players/${p.id}`} className="font-medium hover:underline">
                      {p.name}
                    </Link>
                    <div className="text-xs text-muted">
                      {p.position} · {p.team ?? "FA"}
                      {p.searchRank != null && ` · Sleeper #${p.searchRank}`}
                    </div>
                  </div>
                  <div className="text-right text-xs text-muted">
                    <div>{p.entry.pick ? `Rd ${p.entry.pick.round}, pick ${p.entry.pick.pickNumber}` : p.entry.acquiredVia.toLowerCase().replace("_", " ")}</div>
                    {underway && <ReleaseButton leagueId={leagueId} year={Number(year)} teamSeasonId={teamSeasonId} player={{ id: p.id, name: p.name, position: p.position }} />}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {underway && (
        <section className="mb-8">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Free agents</h2>
          <form method="get" action={teamHref} className="mb-2 flex flex-wrap items-center gap-2">
            {week !== currentWeek && <input type="hidden" name="week" value={week} />}
            <input
              type="search"
              name="q"
              defaultValue={q ?? ""}
              placeholder="Search free agents"
              aria-label="Search free agents"
              className="min-w-40 flex-1 rounded-lg border border-edge bg-card px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-accent"
            />
            <select name="pos" defaultValue={position ?? ""} aria-label="Position" className="rounded-lg border border-edge bg-card px-2 py-2 text-sm outline-none focus:border-accent">
              <option value="">All</option>
              {POSITIONS.map((pos) => (
                <option key={pos} value={pos}>
                  {pos}
                </option>
              ))}
            </select>
            <button type="submit" className="rounded-lg border border-edge bg-card px-3 py-2 text-sm font-medium hover:border-accent">
              Search
            </button>
          </form>
          <ul className="divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
            {freeAgents.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-3 py-2">
                <PlayerAvatar name={p.name} photoUrl={p.photoUrl} size={32} injuryStatus={p.injuryStatus} />
                <div className="min-w-0 flex-1">
                  <Link href={`/players/${p.id}`} className="block truncate text-sm font-medium hover:underline">
                    {p.name}
                  </Link>
                  <div className="text-xs text-muted">
                    {p.position} · {p.team ?? "FA"}
                    {p.searchRank != null && ` · #${p.searchRank}`}
                  </div>
                </div>
                <AddFreeAgentButton leagueId={leagueId} year={Number(year)} teamSeasonId={teamSeasonId} player={{ id: p.id, name: p.name, position: p.position }} roster={rosterPlayers} full={full} />
              </li>
            ))}
            {freeAgents.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted">No free agents match.</li>}
          </ul>
          <p className="mt-1 text-xs text-muted">{full ? `Roster is full (${season.rosterMax}) — adding someone means dropping someone.` : `${season.rosterMax - roster.length} open roster spot${season.rosterMax - roster.length === 1 ? "" : "s"}.`}</p>
        </section>
      )}

      {underway && (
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
