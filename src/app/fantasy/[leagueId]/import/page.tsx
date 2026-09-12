import { requireFantasyAdmin } from "@/lib/fantasy/gate";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ImportSeasonForm } from "@/components/fantasy/ImportSeasonForm";
import { seasonYearFor } from "@/lib/league-winner";
import { getImportedSeason, getLeague } from "@/lib/queries/fantasy";
import { leagueViewer } from "@/lib/fantasy/viewer";

type Props = { params: Promise<{ leagueId: string }>; searchParams: Promise<{ year?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireFantasyAdmin();
  const league = await getLeague((await params).leagueId);
  return { title: league ? `Past seasons · ${league.name}` : "Past seasons" };
}

/**
 * Bring a league's history over from wherever it was played before. One season per
 * visit: `?year=` opens an already-imported season for editing.
 */
export default async function ImportSeasonPage({ params, searchParams }: Props) {
  const user = await requireFantasyAdmin();
  const { leagueId } = await params;
  const league = await getLeague(leagueId);
  if (!league) notFound();
  if (!(await leagueViewer(user, { commissionerId: league.commissioner.id })).canRun) notFound();
  const requested = Number.parseInt((await searchParams).year ?? "", 10);
  const existing = Number.isInteger(requested) ? await getImportedSeason(leagueId, requested) : null;
  const currentYear = seasonYearFor();
  const taken = new Set(league.seasons.map((s) => s.year));
  let defaultYear = currentYear - 1;
  while (taken.has(defaultYear) && defaultYear > 1990) defaultYear--;

  return (
    <main>
      <Link href={`/fantasy/${leagueId}`} className="text-sm text-muted hover:underline">
        ← {league.name}
      </Link>
      <h1 className="mt-1 text-2xl font-bold">{existing ? `Edit the ${requested} season` : "Add a past season"}</h1>
      <p className="mt-1 mb-5 text-sm text-muted">
        Moving over from ESPN, Sleeper or anywhere else? Type in each season the league already played and the franchise history — records, titles, points — carries on here as if it never left.
      </p>
      {league.teams.length < 2 ? (
        <p className="rounded-xl border border-dashed border-edge px-4 py-8 text-center text-sm text-muted">Add the league&apos;s franchises first, then come back to enter their past seasons.</p>
      ) : (
        <ImportSeasonForm
          leagueId={leagueId}
          franchises={league.teams.map((t) => ({ id: t.id, name: t.name }))}
          playedYears={league.seasons.filter((s) => !s.imported).map((s) => s.year)}
          currentYear={currentYear}
          existing={existing ? { year: requested, seasonId: existing.id, importedFrom: existing.importedFrom, rows: existing.rows } : null}
          defaultYear={defaultYear}
        />
      )}
    </main>
  );
}
