import { requireLeagueView } from "@/lib/fantasy/gate";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TeamBadge } from "@/components/fantasy/TeamBadge";
import { pointsLabel, recordLabel } from "@/lib/fantasy/history";
import { listSeasonTeams, reigningChampionTeamId } from "@/lib/queries/fantasy";

type Props = { params: Promise<{ leagueId: string; year: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { leagueId, year } = await params;
  await requireLeagueView(leagueId);
  return { title: `Teams · ${year}` };
}

/** Every team in the season — who owns it, how it's doing, and the way into its roster. */
export default async function TeamsPage({ params }: Props) {
  const { leagueId, year } = await params;
  const { user } = await requireLeagueView(leagueId);
  const [data, championTeamId] = await Promise.all([listSeasonTeams(leagueId, Number(year)), reigningChampionTeamId(leagueId, Number(year))]);
  if (!data) notFound();
  const showRoster = !data.imported && data.status !== "SETUP";

  return (
    <main>
      <header className="mb-5">
        <h1 className="text-2xl font-bold">Teams · {year}</h1>
        <p className="mt-1 text-sm text-muted">{data.teams.length} teams. Open one for its roster{showRoster ? " and lineup" : ""}.</p>
      </header>
      <ul className="divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
        {data.teams.map((t) => {
          const mine = user !== null && t.owner?.id === user.id;
          return (
            <li key={t.id}>
              <Link href={`/fantasy/${leagueId}/${year}/teams/${t.id}`} className="flex items-center gap-3 px-3 py-2.5 hover:bg-hover">
                <TeamBadge team={t} size={32} champion={t.teamId === championTeamId} />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">
                    {t.isChampion && "🏆 "}
                    {t.name}
                    {mine && <span className="ml-2 rounded-full bg-accent-soft px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-accent">you</span>}
                  </div>
                  <div className="text-xs text-muted">
                    {t.owner ? t.owner.displayName : "unclaimed"}
                    {t.draftPosition ? ` · drafted #${t.draftPosition}` : ""}
                    {showRoster ? ` · ${t.rosterCount} players` : ""}
                  </div>
                </div>
                <div className="text-right text-sm tabular-nums">
                  <div>{recordLabel(t)}</div>
                  <div className="text-xs text-muted">{pointsLabel(t.pointsFor)} PF</div>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
