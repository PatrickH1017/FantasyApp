// Builds (or rebuilds) the public demo league — the one league flagged `showcase`, which
// anybody can look at read-only so they can see what hosting here looks like. Everything in
// it is made up: invented team names, no real owners, simulated scores.
//
//   npm run demo-league          rebuild it from scratch
//   npm run demo-league -- keep  leave it alone if it already exists
//
// It drives the same lifecycle a real league does (open a season, draft, score weeks), so
// what people see is the product rather than a mock-up. Safe to re-run: it only ever
// touches the league it owns, by invite code.
import "dotenv/config";
import { prisma } from "@/lib/prisma";
import { rulesToRows, SCORING_PRESETS } from "@/lib/fantasy/scoring";
import { advancePlayoffs, autoDraft, openSeason, scoreWeek, startDraft, startPlayoffs } from "@/lib/fantasy/service";
import { seasonYearFor } from "@/lib/league-winner";

const INVITE_CODE = "demo-league";
const REGULAR_WEEKS = 14;
const PLAYOFF_WEEKS = 3;
const NAME = "The Demo League";

/** Ten franchises with names that read like a real league's and belong to nobody. */
const TEAMS = [
  "Gridiron Ghosts",
  "Sunday Scaries",
  "Couch Coaches",
  "Hail Mary Hooligans",
  "Waiver Wire Wolves",
  "Fourth & Forever",
  "Pylon Pirates",
  "Two-Minute Warning",
  "Play Action Heroes",
  "Red Zone Rebels",
];

async function main() {
  const keep = process.argv.includes("keep");
  const existing = await prisma.fantasyLeague.findUnique({ where: { inviteCode: INVITE_CODE }, select: { id: true } });
  if (existing && keep) {
    console.log("demo league already exists —", existing.id);
    return;
  }
  if (existing) {
    await prisma.fantasyLeague.delete({ where: { id: existing.id } });
    console.log("removed the old demo league");
  }

  // The commissioner is the admin account: somebody has to own the row, and it keeps the
  // league out of anyone else's "your leagues" list.
  const commissioner = await prisma.user.findFirstOrThrow({ orderBy: { createdAt: "asc" }, select: { id: true } });
  const thisYear = seasonYearFor();

  const league = await prisma.fantasyLeague.create({
    data: {
      name: NAME,
      inviteCode: INVITE_CODE,
      commissionerId: commissioner.id,
      maxTeams: TEAMS.length,
      isPublic: true,
      openJoin: false,
      showcase: true,
      regularSeasonWeeks: 14,
      playoffTeams: 6,
      playoffWeeks: 3,
      scoringRules: { create: rulesToRows(SCORING_PRESETS.halfPpr.rules) },
      teams: { create: TEAMS.map((name) => ({ name })) },
    },
    select: { id: true },
  });
  console.log("league", league.id);

  // Last season, played to a champion, so the league has history and a crown to defend.
  await playSeason(league.id, thisYear - 1, { toTheEnd: true });
  // This season, three weeks in — standings that mean something and a week still to set.
  await playSeason(league.id, thisYear, { weeks: 3 });

  console.log("done. Demo league is", league.id);
}

async function playSeason(leagueId: string, year: number, opts: { weeks?: number; toTheEnd?: boolean }) {
  const opened = await openSeason(leagueId, year);
  if (!opened.ok) throw new Error(`open ${year}: ${opened.error}`);
  const season = await prisma.fantasyLeagueSeason.findFirstOrThrow({ where: { leagueId, year }, select: { id: true } });

  const started = await startDraft(season.id);
  if (!started.ok) throw new Error(`draft ${year}: ${started.error}`);
  // autoDraft picks in batches; keep going until the board is full.
  for (let guard = 0; guard < 40; guard++) {
    const drafted = await autoDraft(season.id, 50);
    if (!drafted.ok) throw new Error(`auto-draft ${year}: ${drafted.error}`);
    if (drafted.complete) break;
  }

  const weeks = opts.toTheEnd ? REGULAR_WEEKS : (opts.weeks ?? 0);
  for (let week = 1; week <= weeks; week++) {
    const scored = await scoreWeek(season.id, week);
    if (!scored.ok) throw new Error(`score ${year} week ${week}: ${scored.error}`);
  }
  if (!opts.toTheEnd) {
    console.log(`  ${year}: drafted, ${weeks} weeks scored`);
    return;
  }

  // Play it out: score the round, advance the bracket, repeat until somebody is crowned.
  const bracket = await startPlayoffs(season.id);
  if (!bracket.ok) throw new Error(`playoffs ${year}: ${bracket.error}`);
  for (let week = REGULAR_WEEKS + 1; week <= REGULAR_WEEKS + PLAYOFF_WEEKS; week++) {
    const scored = await scoreWeek(season.id, week);
    if (!scored.ok) throw new Error(`score ${year} week ${week}: ${scored.error}`);
    const next = await advancePlayoffs(season.id);
    if (!next.ok) throw new Error(`advance ${year} week ${week}: ${next.error}`);
    if (next.outcome === "champion") break;
  }
  const champion = await prisma.fantasyTeamSeason.findFirst({ where: { leagueSeasonId: season.id, isChampion: true }, select: { name: true } });
  console.log(`  ${year}: drafted, played out — champion: ${champion?.name ?? "none"}`);
}

main().finally(() => prisma.$disconnect());
