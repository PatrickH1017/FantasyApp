import { requireFantasyAdmin } from "@/lib/fantasy/gate";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { getTeamRoster } from "@/lib/queries/fantasy";
import { sortRoster } from "@/lib/roster";

type Props = { params: Promise<{ leagueId: string; year: string; teamSeasonId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireFantasyAdmin();
  const team = await getTeamRoster((await params).teamSeasonId);
  return { title: team ? team.teamSeason.name : "Team" };
}

export default async function TeamSeasonPage({ params }: Props) {
  await requireFantasyAdmin();
  const { leagueId, year, teamSeasonId } = await params;
  const data = await getTeamRoster(teamSeasonId);
  if (!data) notFound();
  const { teamSeason: t, roster } = data;
  const byLineup = sortRoster(roster.map((r) => ({ ...r.player, entry: r })));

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
          {t.owner ? `Owned by ${t.owner.displayName}` : "Unclaimed franchise"} · {t.wins}-{t.losses}
          {t.ties ? `-${t.ties}` : ""} · {t.pointsFor.toFixed(1)} PF / {t.pointsAgainst.toFixed(1)} PA
          {t.draftPosition && ` · drafted #${t.draftPosition}`}
          {t.finalRank && ` · finished ${ordinal(t.finalRank)}`}
        </p>
      </header>

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Roster</h2>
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
                  {p.entry.pick ? `Rd ${p.entry.pick.round}, pick ${p.entry.pick.pickNumber}` : p.entry.acquiredVia.toLowerCase().replace("_", " ")}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}
