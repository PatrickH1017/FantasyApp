"use client";

// A past season typed in from another platform. One row per franchise; anything the
// commissioner doesn't have stays blank and shows as N/A. Validation mirrors the server
// (history.ts) so mistakes show before the round trip.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { importPastSeason, removeImportedSeason } from "@/lib/actions/fantasy";
import { IMPORT_SOURCES, validateImportedSeason, type ImportedTeamRow } from "@/lib/fantasy/history";

type Franchise = { id: string; name: string };
type Draft = {
  teamId: string;
  included: boolean;
  name: string;
  wins: string;
  losses: string;
  ties: string;
  pointsFor: string;
  pointsAgainst: string;
  finalRank: string;
  madePlayoffs: "" | "yes" | "no";
  isChampion: boolean;
};

type Props = {
  leagueId: string;
  franchises: Franchise[];
  /** Years the league actually played here — can't be overwritten by hand. */
  playedYears: number[];
  currentYear: number;
  existing: { year: number; seasonId: string; importedFrom: string | null; rows: ImportedTeamRow[] } | null;
  defaultYear: number;
};

const num = (s: string): number | null => (s.trim() === "" ? null : Number(s));
const str = (n: number | null): string => (n === null ? "" : String(n));

function draftsFrom(franchises: Franchise[], rows: ImportedTeamRow[] | null): Draft[] {
  return franchises.map((f) => {
    const r = rows?.find((x) => x.teamId === f.id);
    return {
      teamId: f.id,
      included: rows ? r !== undefined : true,
      name: r?.name ?? f.name,
      wins: str(r?.wins ?? null),
      losses: str(r?.losses ?? null),
      ties: str(r?.ties ?? null),
      pointsFor: str(r?.pointsFor ?? null),
      pointsAgainst: str(r?.pointsAgainst ?? null),
      finalRank: str(r?.finalRank ?? null),
      madePlayoffs: r?.madePlayoffs === true ? "yes" : r?.madePlayoffs === false ? "no" : "",
      isChampion: r?.isChampion ?? false,
    };
  });
}

export function ImportSeasonForm({ leagueId, franchises, playedYears, currentYear, existing, defaultYear }: Props) {
  const [year, setYear] = useState(String(existing?.year ?? defaultYear));
  const [source, setSource] = useState(existing?.importedFrom ?? "ESPN");
  const [drafts, setDrafts] = useState<Draft[]>(() => draftsFrom(franchises, existing?.rows ?? null));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const rows: ImportedTeamRow[] = useMemo(
    () =>
      drafts
        .filter((d) => d.included)
        .map((d) => ({
          teamId: d.teamId,
          name: d.name,
          wins: num(d.wins),
          losses: num(d.losses),
          ties: num(d.ties),
          pointsFor: num(d.pointsFor),
          pointsAgainst: num(d.pointsAgainst),
          finalRank: num(d.finalRank),
          madePlayoffs: d.madePlayoffs === "" ? null : d.madePlayoffs === "yes",
          isChampion: d.isChampion,
        })),
    [drafts],
  );
  const yearNum = Number(year);
  const played = playedYears.includes(yearNum);
  const problem = played
    ? `${yearNum} was played here — its history is already on record.`
    : validateImportedSeason(yearNum, rows, { currentYear, leagueTeamIds: franchises.map((f) => f.id) });

  const update = (teamId: string, patch: Partial<Draft>) =>
    setDrafts((ds) =>
      ds.map((d) => {
        if (d.teamId !== teamId) return patch.isChampion ? { ...d, isChampion: false } : d; // one champion
        return { ...d, ...patch };
      }),
    );

  function save() {
    setError(null);
    startTransition(async () => {
      const result = await importPastSeason(leagueId, { year: yearNum, importedFrom: source || null, rows });
      if (!result.ok) setError(result.error);
      else router.push(`/fantasy/${leagueId}/${yearNum}`);
    });
  }

  function remove() {
    if (!existing || !window.confirm(`Remove the imported ${existing.year} season?`)) return;
    setError(null);
    startTransition(async () => {
      const result = await removeImportedSeason(leagueId, existing.seasonId);
      if (!result.ok) setError(result.error);
      else router.push(`/fantasy/${leagueId}`);
    });
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-xs text-muted">
          Season
          <input type="number" value={year} min={1990} max={currentYear} onChange={(e) => setYear(e.target.value)} disabled={existing !== null} className={`${inputClass} mt-1 w-full`} />
        </label>
        <label className="block text-xs text-muted sm:col-span-2">
          Played on
          <div className="mt-1 flex gap-2">
            <select value={IMPORT_SOURCES.includes(source as (typeof IMPORT_SOURCES)[number]) ? source : "Other"} onChange={(e) => setSource(e.target.value === "Other" ? "" : e.target.value)} className={inputClass}>
              {IMPORT_SOURCES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            {!IMPORT_SOURCES.includes(source as (typeof IMPORT_SOURCES)[number]) && (
              <input value={source} onChange={(e) => setSource(e.target.value)} maxLength={40} placeholder="Where was it played?" className={`${inputClass} flex-1`} />
            )}
          </div>
        </label>
      </div>

      <p className="text-xs text-muted">
        Fill in what you have — anything left blank shows as N/A. Untick a franchise that didn&apos;t exist that year. Missing a team that has since left? Add it as a franchise on the league page first.
      </p>

      <div className="overflow-x-auto rounded-xl border border-edge bg-card">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-2 py-2">In</th>
              <th className="px-2 py-2">Team name that year</th>
              <th className="px-1 py-2 text-right">W</th>
              <th className="px-1 py-2 text-right">L</th>
              <th className="px-1 py-2 text-right">T</th>
              <th className="px-1 py-2 text-right">PF</th>
              <th className="px-1 py-2 text-right">PA</th>
              <th className="px-1 py-2 text-right">Rank</th>
              <th className="px-1 py-2">Playoffs</th>
              <th className="px-2 py-2">Champ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-edge">
            {drafts.map((d) => (
              <tr key={d.teamId} className={d.included ? "" : "opacity-50"}>
                <td className="px-2 py-1.5">
                  <input type="checkbox" checked={d.included} onChange={(e) => update(d.teamId, { included: e.target.checked })} aria-label={`${d.name} played this season`} className="h-4 w-4 accent-[var(--accent)]" />
                </td>
                <td className="px-2 py-1.5">
                  <input value={d.name} onChange={(e) => update(d.teamId, { name: e.target.value })} maxLength={40} disabled={!d.included} className={`${inputClass} w-40`} />
                </td>
                {(["wins", "losses", "ties"] as const).map((k) => (
                  <td key={k} className="px-1 py-1.5">
                    <input type="number" inputMode="numeric" min={0} max={30} value={d[k]} onChange={(e) => update(d.teamId, { [k]: e.target.value })} disabled={!d.included} placeholder="—" aria-label={`${d.name} ${k}`} className={`${inputClass} w-14 px-2 text-right`} />
                  </td>
                ))}
                {(["pointsFor", "pointsAgainst"] as const).map((k) => (
                  <td key={k} className="px-1 py-1.5">
                    <input type="number" inputMode="decimal" step="0.01" min={0} value={d[k]} onChange={(e) => update(d.teamId, { [k]: e.target.value })} disabled={!d.included} placeholder="—" aria-label={`${d.name} ${k === "pointsFor" ? "points for" : "points against"}`} className={`${inputClass} w-24 px-2 text-right`} />
                  </td>
                ))}
                <td className="px-1 py-1.5">
                  <input type="number" inputMode="numeric" min={1} max={20} value={d.finalRank} onChange={(e) => update(d.teamId, { finalRank: e.target.value })} disabled={!d.included || d.isChampion} placeholder="—" aria-label={`${d.name} final rank`} className={`${inputClass} w-14 px-2 text-right`} />
                </td>
                <td className="px-1 py-1.5">
                  <select value={d.isChampion ? "yes" : d.madePlayoffs} onChange={(e) => update(d.teamId, { madePlayoffs: e.target.value as Draft["madePlayoffs"] })} disabled={!d.included || d.isChampion} aria-label={`${d.name} made playoffs`} className={`${inputClass} px-2`}>
                    <option value="">N/A</option>
                    <option value="yes">Yes</option>
                    <option value="no">No</option>
                  </select>
                </td>
                <td className="px-2 py-1.5 text-center">
                  <input type="radio" name="champion" checked={d.isChampion} onChange={() => update(d.teamId, { isChampion: true })} disabled={!d.included} aria-label={`${d.name} champion`} className="h-4 w-4 accent-[var(--accent)]" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
        <button type="button" onClick={() => setDrafts((ds) => ds.map((d) => ({ ...d, isChampion: false })))} className="underline-offset-2 hover:text-fg hover:underline">
          nobody was champion / not known
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={pending || problem !== null} onClick={save} className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-fg hover:opacity-90 disabled:opacity-50">
          {pending ? "Saving…" : existing ? `Save changes to ${existing.year}` : `Add the ${yearNum || ""} season`}
        </button>
        {existing && (
          <button type="button" disabled={pending} onClick={remove} className="rounded-lg border border-edge bg-card px-3 py-1.5 text-sm font-medium text-muted hover:border-danger hover:text-danger disabled:opacity-60">
            Remove this season
          </button>
        )}
        <Link href={`/fantasy/${leagueId}`} className="text-sm text-muted hover:underline">
          Cancel
        </Link>
        {(error ?? problem) && (
          <span role="alert" className="text-sm text-danger">
            {error ?? problem}
          </span>
        )}
      </div>
    </div>
  );
}

const inputClass = "rounded-lg border border-edge bg-card px-3 py-1.5 text-sm outline-none placeholder:text-muted focus:border-accent disabled:opacity-50";
