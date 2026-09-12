import { requireFantasyAdmin } from "@/lib/fantasy/gate";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AddFranchiseForm,
  DeleteLeagueButton,
  OpenSeasonButton,
  RemoveFranchiseButton,
  CopyButton,
  InviteForm,
  RegenerateCodeButton,
  RevokeInviteButton,
  VisibilityForm,
} from "@/components/fantasy/FantasyControls";
import { visibilityLabel } from "@/lib/fantasy/membership";
import { STAT_KEYS, STAT_LABELS } from "@/lib/fantasy/scoring";
import { plural } from "@/lib/format";
import { seasonYearFor } from "@/lib/league-winner";
import { env } from "@/lib/env";
import { getLeague, getLeagueHistory, listPendingInvites } from "@/lib/queries/fantasy";

type Props = { params: Promise<{ leagueId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireFantasyAdmin();
  const league = await getLeague((await params).leagueId);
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
  await requireFantasyAdmin();
  const { leagueId } = await params;
  const [league, history, invites] = await Promise.all([getLeague(leagueId), getLeagueHistory(leagueId), listPendingInvites(leagueId)]);
  if (!league) notFound();

  const nextYear = league.seasons.length > 0 ? Math.max(...league.seasons.map((s) => s.year)) + 1 : seasonYearFor();
  const openSeason = league.seasons.find((s) => s.status !== "COMPLETE");
  const s = league.slots;
  // All-time sums skip imported seasons entered without the figure; an asterisk says so.
  const record = (f: (typeof history.franchises)[number]) =>
    f.unknownRecords === f.seasons ? "N/A" : `${f.wins}-${f.losses}${f.ties ? `-${f.ties}` : ""}${f.unknownRecords ? "*" : ""}`;
  const points = (f: (typeof history.franchises)[number]) => (f.unknownPoints === f.seasons ? "N/A" : `${f.pointsFor.toFixed(1)}${f.unknownPoints ? "*" : ""}`);
  const partial = history.franchises.some((f) => f.unknownRecords || f.unknownPoints);
  const inviteLink = `${env.baseUrl}/fantasy/join/${league.id}?code=${league.inviteCode}`;

  return (
    <main>
      <header className="mb-6">
        <h1 className="text-2xl font-bold">{league.name}</h1>
        <p className="mt-1 text-sm text-muted">
          Commissioner{" "}
          <Link href={`/u/${league.commissioner.id}`} className="text-fg hover:underline">
            {league.commissioner.displayName}
          </Link>{" "}
          · QB {s.qbSlots} · RB {s.rbSlots} · WR {s.wrSlots} · TE {s.teSlots} · FLEX {s.flexSlots} · Bench {s.benchSlots} · IR {s.irSlots} ·{" "}
          {league.regularSeasonWeeks} weeks + {league.playoffTeams}-team playoffs
        </p>
        <p className="mt-1 text-xs text-muted">
          {visibilityLabel(league)} · up to {league.maxTeams} teams
        </p>
      </header>

      <section className="mb-8 rounded-xl border border-dashed border-accent bg-card p-4">
        <h2 className="mb-3 text-sm font-semibold">Members &amp; invites</h2>
        <div className="space-y-4">
          <VisibilityForm leagueId={league.id} isPublic={league.isPublic} openJoin={league.openJoin} maxTeams={league.maxTeams} teamCount={league.teams.length} />
          <div>
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Invite link</div>
            <div className="flex flex-wrap items-center gap-2">
              <code className="max-w-full truncate rounded bg-hover px-2 py-1 text-xs">{inviteLink}</code>
              <CopyButton text={inviteLink} />
              <RegenerateCodeButton leagueId={league.id} />
            </div>
            <p className="mt-1 text-xs text-muted">Anyone with the link can claim a franchise while there&apos;s room. Text it to the group.</p>
          </div>
          <div>
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Invite someone</div>
            <InviteForm leagueId={league.id} />
            {invites.length > 0 && (
              <ul className="mt-2 divide-y divide-edge overflow-hidden rounded-lg border border-edge text-sm">
                {invites.map((i) => (
                  <li key={i.id} className="flex items-center gap-3 px-3 py-2">
                    <span className="min-w-0 flex-1">
                      {i.user ? (
                        <Link href={`/u/${i.user.id}`} className="font-medium hover:underline">
                          {i.user.displayName}
                        </Link>
                      ) : (
                        <span className="font-medium">{i.email}</span>
                      )}
                      <span className="ml-2 text-xs text-muted">{i.user ? "invited" : "invited by email — shows up once they sign up with it"}</span>
                    </span>
                    <RevokeInviteButton inviteId={i.id} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      <section className="mb-8">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Seasons</h2>
        {league.seasons.length > 0 && (
          <ul className="mb-3 divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
            {league.seasons.map((season) => (
              <li key={season.id}>
                <Link href={`/fantasy/${league.id}/${season.year}`} className="flex items-center gap-3 px-3 py-2.5 hover:bg-hover">
                  <span className="font-medium">{season.year}</span>
                  <span className="text-xs text-muted">{season.imported ? `imported${season.importedFrom ? ` from ${season.importedFrom}` : ""}` : (STATUS_LABEL[season.status] ?? season.status)}</span>
                  <span className="ml-auto text-sm text-accent">open →</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {!openSeason && league.teams.length >= 2 && <OpenSeasonButton leagueId={league.id} year={nextYear} />}
          {league.teams.length >= 2 && (
            <Link href={`/fantasy/${league.id}/import`} className="rounded-lg border border-edge bg-card px-3 py-1.5 text-sm font-medium hover:border-accent">
              Add a past season
            </Link>
          )}
        </div>
        {league.teams.length < 2 ? (
          <p className="mt-2 text-sm text-muted">Add at least two franchises to open a season or enter past ones.</p>
        ) : (
          <p className="mt-2 text-xs text-muted">Coming over from ESPN, Sleeper or elsewhere? Enter the seasons you played there and the history carries on here.</p>
        )}
      </section>

      {history.franchises.some((f) => f.seasons > 0) && (
        <section className="mb-8">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">All-time</h2>
          <div className="overflow-x-auto rounded-xl border border-edge bg-card">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-3 py-2">Franchise</th>
                  <th className="px-2 py-2 text-right">Seasons</th>
                  <th className="px-2 py-2 text-right">Record</th>
                  <th className="px-2 py-2 text-right">PF</th>
                  <th className="px-2 py-2 text-right">Playoffs</th>
                  <th className="px-2 py-2 text-right">Titles</th>
                  <th className="px-3 py-2 text-right">Best year</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-edge">
                {history.franchises.map((f) => (
                  <tr key={f.teamId}>
                    <td className="px-3 py-2 font-medium">
                      {f.titles > 0 && "🏆".repeat(Math.min(f.titles, 3))} {f.name}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{f.seasons}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{record(f)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{points(f)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{f.playoffs}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{f.titles}</td>
                    <td className="px-3 py-2 text-right text-xs text-muted">{f.bestSeason ? `${f.bestSeason.pointsFor.toFixed(1)} (${f.bestSeason.year})` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {partial && <p className="mt-1 text-xs text-muted">* some seasons were entered without this figure; the total covers the seasons that have it.</p>}
          {history.champions.length > 0 && (
            <p className="mt-3 text-sm">
              <span className="font-medium">Champions:</span>{" "}
              <span className="text-muted">{history.champions.map((c) => `${c.year} ${c.name}`).join(" · ")}</span>
              {history.pointsRecord && (
                <>
                  {" "}
                  · <span className="font-medium">Most points in a season:</span>{" "}
                  <span className="text-muted">
                    {history.pointsRecord.name}, {history.pointsRecord.pointsFor.toFixed(1)} ({history.pointsRecord.year})
                  </span>
                </>
              )}
            </p>
          )}

          <h3 className="mt-5 mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
            Head-to-head (row vs column{history.imported.length ? " · seasons played here only" : ", all time"})
          </h3>
          <div className="overflow-x-auto rounded-xl border border-edge bg-card">
            <table className="text-xs">
              <thead>
                <tr>
                  <th className="px-2 py-1.5" />
                  {history.franchises.map((f) => (
                    <th key={f.teamId} className="max-w-20 truncate px-2 py-1.5 text-left font-medium text-muted" title={f.name}>
                      {f.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-edge">
                {history.franchises.map((row) => (
                  <tr key={row.teamId}>
                    <th className="max-w-28 truncate px-2 py-1.5 text-left font-medium" title={row.name}>
                      {row.name}
                    </th>
                    {history.franchises.map((col) => {
                      if (row.teamId === col.teamId) return <td key={col.teamId} className="px-2 py-1.5 text-center text-muted">—</td>;
                      const r = history.headToHead[`${row.teamId}|${col.teamId}`];
                      const tone = !r || r.wins === r.losses ? "text-muted" : r.wins > r.losses ? "text-accent" : "text-danger";
                      return (
                        <td key={col.teamId} className={`px-2 py-1.5 text-center tabular-nums ${tone}`}>
                          {r ? `${r.wins}-${r.losses}${r.ties ? `-${r.ties}` : ""}` : "—"}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {history.notable.highestScoring.length > 0 && (
            <div className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
              {(
                [
                  ["Highest scoring", history.notable.highestScoring],
                  ["Closest", history.notable.closest],
                  ["Biggest blowouts", history.notable.biggestBlowouts],
                ] as const
              ).map(([label, games]) => (
                <div key={label} className="rounded-xl border border-edge bg-card p-3">
                  <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">{label}</div>
                  <ol className="space-y-1 text-xs">
                    {games.map((g, i) => {
                      const h = history.teamSeasonNames[g.homeId];
                      const a = history.teamSeasonNames[g.awayId];
                      return (
                        <li key={i}>
                          <span className="font-medium">{h?.name}</span> {g.homeScore?.toFixed(1)} – {g.awayScore?.toFixed(1)}{" "}
                          <span className="font-medium">{a?.name}</span>
                          <span className="text-muted">
                            {" "}
                            · {h?.year} wk {g.week}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="mb-8">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Scoring</h2>
        <div className="grid grid-cols-2 gap-x-6 gap-y-1 rounded-xl border border-edge bg-card p-3 text-sm sm:grid-cols-3">
          {STAT_KEYS.filter((k) => league.rules[k] !== undefined).map((k) => (
            <div key={k} className="flex justify-between gap-2">
              <span className="text-muted">{STAT_LABELS[k]}</span>
              <span className="tabular-nums">{league.rules[k]}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="mb-8">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">
          Franchises
          <span className="ml-2 font-normal normal-case tracking-normal">{plural(league.teams.length, "team")}</span>
        </h2>
        {league.teams.length > 0 && (
          <ul className="mb-3 divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
            {league.teams.map((t) => (
              <li key={t.id} className="flex items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{t.name}</div>
                  <div className="text-xs text-muted">{t.owner ? `owned by ${t.owner.displayName}` : "unclaimed — a member will claim it by invite"}</div>
                </div>
                {!openSeason && <RemoveFranchiseButton teamId={t.id} />}
              </li>
            ))}
          </ul>
        )}
        {!openSeason && <AddFranchiseForm leagueId={league.id} />}
        {openSeason && <p className="text-xs text-muted">Franchises are locked while a season is under way.</p>}
      </section>

      <div className="border-t border-edge pt-4">
        <DeleteLeagueButton leagueId={league.id} name={league.name} />
      </div>
    </main>
  );
}
