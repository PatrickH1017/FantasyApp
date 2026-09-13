import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TeamBadge } from "@/components/fantasy/TeamBadge";
import { requireLeagueView } from "@/lib/fantasy/gate";
import { ordinal, pointsLabel, recordLabel } from "@/lib/fantasy/history";
import { positionLabel } from "@/lib/fantasy/positions";
import { plural } from "@/lib/format";
import { getFranchiseCareer } from "@/lib/queries/franchise";

type Props = { params: Promise<{ leagueId: string; teamId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { leagueId, teamId } = await params;
  await requireLeagueView(leagueId);
  const career = await getFranchiseCareer(leagueId, teamId);
  return { title: career ? `${career.name} · all-time` : "Franchise" };
}

/**
 * A franchise's career: every season it has played, what it won, and who carried it. The
 * counterpart to a season recap — one team down the years rather than one year across the
 * league. Imported seasons show what the commissioner typed in and N/A for the rest.
 */
export default async function FranchisePage({ params }: Props) {
  const { leagueId, teamId } = await params;
  await requireLeagueView(leagueId);
  const career = await getFranchiseCareer(leagueId, teamId);
  if (!career) notFound();

  const played = career.seasons.filter((s) => s.wins !== null && s.losses !== null);
  const totals = played.reduce(
    (a, s) => ({ wins: a.wins + (s.wins ?? 0), losses: a.losses + (s.losses ?? 0), ties: a.ties + (s.ties ?? 0) }),
    { wins: 0, losses: 0, ties: 0 },
  );
  const withPoints = career.seasons.filter((s) => s.pointsFor !== null);
  const pointsFor = withPoints.reduce((a, s) => a + (s.pointsFor ?? 0), 0);
  const titles = career.seasons.filter((s) => s.isChampion);
  const best = [...withPoints].sort((a, b) => (b.pointsFor ?? 0) - (a.pointsFor ?? 0))[0] ?? null;
  const unknown = career.seasons.length - played.length;

  return (
    <main>
      <Link href={`/fantasy/${leagueId}`} className="text-sm text-muted hover:underline">
        ← {career.leagueName}
      </Link>
      <header className="mt-1 mb-6 flex items-start gap-3">
        <TeamBadge team={career} size={44} champion={titles.length > 0} />
        <div className="min-w-0">
          <h1 className="text-2xl font-bold">{career.name}</h1>
          <p className="mt-1 text-sm text-muted">
            {career.owner ? career.owner.displayName : "Unclaimed franchise"} · {plural(career.seasons.length, "season")}
            {titles.length > 0 && (
              <>
                {" · "}
                <span className="font-semibold text-accent">
                  {titles.length === 1 ? "1 title" : `${titles.length} titles`} ({titles.map((t) => t.year).join(", ")})
                </span>
              </>
            )}
          </p>
        </div>
      </header>

      <section className="mb-8 grid gap-3 sm:grid-cols-3">
        <Stat label="All-time record" value={played.length > 0 ? recordLabel(totals) : "N/A"} note={unknown > 0 ? `${unknown} season${unknown === 1 ? "" : "s"} without a record` : undefined} />
        <Stat label="Points for" value={withPoints.length > 0 ? pointsFor.toFixed(1) : "N/A"} note={withPoints.length > 0 ? `over ${plural(withPoints.length, "season")}` : undefined} />
        <Stat label="Best season" value={best ? `${best.year}` : "N/A"} note={best ? `${pointsLabel(best.pointsFor)} points` : undefined} />
      </section>

      <section className="mb-8">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Season by season</h2>
        <div className="overflow-x-auto rounded-xl border border-edge bg-card">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-3 py-2">Year</th>
                <th className="px-2 py-2">Team</th>
                <th className="px-2 py-2">W-L</th>
                <th className="px-2 py-2 text-right">PF</th>
                <th className="px-2 py-2">Finish</th>
                <th className="px-3 py-2">MVP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-edge">
              {career.seasons.map((s) => (
                <tr key={s.teamSeasonId}>
                  <td className="px-3 py-2 tabular-nums">
                    {s.imported ? (
                      <span title="Played elsewhere, entered by hand">{s.year}*</span>
                    ) : (
                      <Link href={`/fantasy/${leagueId}/${s.year}/recap`} className="hover:underline">
                        {s.year}
                      </Link>
                    )}
                  </td>
                  <td className="px-2 py-2">
                    {s.imported ? (
                      s.name
                    ) : (
                      <Link href={`/fantasy/${leagueId}/${s.year}/teams/${s.teamSeasonId}`} className="hover:underline">
                        {s.name}
                      </Link>
                    )}
                    {s.isChampion && <span title="Champion"> 🏆</span>}
                  </td>
                  <td className="px-2 py-2 tabular-nums">{recordLabel(s)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{pointsLabel(s.pointsFor)}</td>
                  <td className="px-2 py-2 text-muted">
                    {s.finalRank ? ordinal(s.finalRank) : s.madePlayoffs === null ? "N/A" : s.madePlayoffs ? "playoffs" : "missed"}
                  </td>
                  <td className="px-3 py-2 text-muted">{s.mvp ? `${s.mvp.name} · ${positionLabel(s.mvp.position)}` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {career.seasons.some((s) => s.imported) && <p className="mt-2 text-xs text-muted">* played on another platform and entered by hand.</p>}
      </section>
    </main>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-xl border border-edge bg-card p-3">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-muted">{label}</div>
      <div className="mt-1 text-xl font-bold tabular-nums">{value}</div>
      {note && <div className="mt-0.5 text-xs text-muted">{note}</div>}
    </div>
  );
}
