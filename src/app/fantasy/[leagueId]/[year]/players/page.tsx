import { requireLeagueView } from "@/lib/fantasy/gate";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddFreeAgentButton } from "@/components/fantasy/RosterMoves";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { PlayerPeek } from "@/components/fantasy/PlayerPeek";
import { WeekStatLine } from "@/components/fantasy/WeekStatLine";
import { FANTASY_POSITIONS, positionLabel } from "@/lib/fantasy/positions";
import { scoringStyle } from "@/lib/fantasy/scoring";
import { getLeague, getTeamRoster, getWeekStats, listFreeAgents, listSeasonTeams, seasonWeek, type WeekStat } from "@/lib/queries/fantasy";
import { leagueViewer } from "@/lib/fantasy/viewer";

type Props = {
  params: Promise<{ leagueId: string; year: string }>;
  searchParams: Promise<{ q?: string; pos?: string; team?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { leagueId, year } = await params;
  await requireLeagueView(leagueId);
  return { title: `Free agents · ${year}` };
}

const POSITIONS: string[] = [...FANTASY_POSITIONS];

/**
 * The free-agent pool. Pickups land on the viewer's team; the commissioner (and the admin
 * running the preview) can act for any team via ?team=.
 */
export default async function FreeAgentsPage({ params, searchParams }: Props) {
  const { leagueId, year } = await params;
  const { user } = await requireLeagueView(leagueId);
  const sp = await searchParams;
  const [season, league] = await Promise.all([listSeasonTeams(leagueId, Number(year)), getLeague(leagueId)]);
  if (!season || !league) notFound();

  const underway = season.status === "IN_SEASON" || season.status === "PLAYOFFS";
  const { canRun: canRunAny } = await leagueViewer(user, { commissionerId: league.commissioner.id });
  const mine = user === null ? undefined : season.teams.find((t) => t.owner?.id === user.id);
  const requested = sp.team ? season.teams.find((t) => t.id === sp.team) : undefined;
  const acting = requested && canRunAny ? requested : mine;
  const position = POSITIONS.includes(sp.pos ?? "") ? sp.pos : undefined;
  const q = sp.q?.trim() || undefined;

  const [freeAgents, roster, clock] = await Promise.all([
    listFreeAgents(season.seasonId, { q, position, limit: 40 }),
    acting ? getTeamRoster(acting.id) : null,
    seasonWeek(season.seasonId),
  ]);
  // What each of them has done in the week being played — dashes before they take the field.
  const stats = clock ? await getWeekStats(freeAgents, clock.year, clock.week, league.rules) : new Map<string, WeekStat>();
  const scoring = scoringStyle(league.rules);
  const rosterPlayers = roster?.roster.map((r) => ({ id: r.player.id, name: r.player.name, position: r.player.position })) ?? [];
  const full = roster ? roster.roster.length >= roster.season.rosterMax : false;
  const href = `/fantasy/${leagueId}/${year}/players`;

  return (
    <main>
      <header className="mb-4">
        <h1 className="text-2xl font-bold">Free agents</h1>
        <p className="mt-1 text-sm text-muted">
          Everyone ranked who isn&apos;t on a roster in this league — first come, first served.
          {acting && roster && (
            <>
              {" "}
              Pickups go to{" "}
              <Link href={`/fantasy/${leagueId}/${year}/teams/${acting.id}`} className="font-medium text-fg hover:underline">
                {acting.name}
              </Link>{" "}
              ({roster.roster.length} of {roster.season.rosterMax}).
            </>
          )}
          {!acting && " Claim a team to make pickups."}
        </p>
      </header>

      <form method="get" action={href} className="mb-3 flex flex-wrap items-center gap-2">
        <input
          type="search"
          name="q"
          defaultValue={q ?? ""}
          placeholder="Search players"
          aria-label="Search players"
          className="min-w-40 flex-1 rounded-lg border border-edge bg-card px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-accent"
        />
        <select name="pos" defaultValue={position ?? ""} aria-label="Position" className="rounded-lg border border-edge bg-card px-2 py-2 text-sm outline-none focus:border-accent">
          <option value="">All</option>
          {POSITIONS.map((pos) => (
            <option key={pos} value={pos}>
              {positionLabel(pos)}
            </option>
          ))}
        </select>
        {canRunAny && (
          <select name="team" defaultValue={acting?.id ?? ""} aria-label="Acting for team" className="rounded-lg border border-edge bg-card px-2 py-2 text-sm outline-none focus:border-accent">
            <option value="">Acting for…</option>
            {season.teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        )}
        <button type="submit" className="rounded-lg border border-edge bg-card px-3 py-2 text-sm font-medium hover:border-accent">
          Search
        </button>
      </form>

      {!underway && <p className="mb-3 text-xs text-muted">Pickups open once the season is under way.</p>}

      <ul className="divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
        {freeAgents.map((p) => (
          <li key={p.id} className="flex items-center gap-3 px-3 py-2">
            <span className="w-8 shrink-0 text-right text-xs tabular-nums text-muted">{p.searchRank}</span>
            <PlayerAvatar name={p.name} photoUrl={p.photoUrl} size={32} injuryStatus={p.injuryStatus} />
            <div className="min-w-0 flex-1">
              <PlayerPeek playerId={p.id} scoring={scoring} className="block truncate text-sm font-medium hover:underline">
                {p.name}
              </PlayerPeek>
              <div className="text-xs text-muted">
                {positionLabel(p.position)} · {p.team ?? "FA"}
                {p.injuryStatus && ` · ${p.injuryStatus}`}
              </div>
              {clock && <WeekStatLine stat={stats.get(p.id) ?? null} week={clock.week} withPoints />}
            </div>
            {underway && acting && (
              <AddFreeAgentButton leagueId={leagueId} year={Number(year)} teamSeasonId={acting.id} player={{ id: p.id, name: p.name, position: p.position }} roster={rosterPlayers} full={full} />
            )}
          </li>
        ))}
        {freeAgents.length === 0 && <li className="px-4 py-8 text-center text-sm text-muted">No free agents match.</li>}
      </ul>
    </main>
  );
}
