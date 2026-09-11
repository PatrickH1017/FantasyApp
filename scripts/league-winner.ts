// League Winner from a terminal — inspect the season, or advance a due bracket round
// without waiting for the hourly job. (Reads Prisma directly: src/lib/queries is
// `server-only` and can't load under tsx.)
//
//   npm run league-winner            # print the current season, standings, bracket
//   npm run league-winner advance    # tally any round whose clock has run out
import "dotenv/config";
import { advanceDueBracketRounds } from "@/lib/bracket";
import { bracketRoundOpen, predictionsOpen, roundCount, roundName } from "@/lib/league-winner";
import { prisma } from "@/lib/prisma";

const which = (process.argv[2] ?? "status").toLowerCase();

async function main() {
  if (which === "advance") {
    console.log(await advanceDueBracketRounds());
    return;
  }
  if (which !== "status") {
    console.error(`Unknown command "${which}". Use: status | advance`);
    process.exitCode = 1;
    return;
  }

  const season = await prisma.season.findFirst({
    orderBy: { year: "desc" },
    include: { winner: { select: { name: true } }, _count: { select: { picks: true } } },
  });
  if (!season) {
    console.log("No season yet — the admin opens one from /league-winner.");
    return;
  }
  console.log({
    year: season.year,
    status: season.status,
    predictionsCloseAt: season.predictionsCloseAt.toISOString(),
    picksOpen: predictionsOpen(season),
    minRank: season.minRank,
    totalPicks: season._count.picks,
    bracket: season.bracketSize
      ? {
          size: season.bracketSize,
          round: `${season.bracketRound}/${roundCount(season.bracketSize)}`,
          closesAt: season.bracketRoundClosesAt?.toISOString() ?? null,
          open: bracketRoundOpen(season),
        }
      : null,
    winner: season.winner?.name ?? null,
  });

  const groups = await prisma.leagueWinnerPick.groupBy({
    by: ["playerId"],
    where: { seasonYear: season.year },
    _count: { _all: true },
    orderBy: { _count: { playerId: "desc" } },
    take: 10,
  });
  const names = new Map(
    (await prisma.player.findMany({ where: { id: { in: groups.map((g) => g.playerId) } }, select: { id: true, name: true } })).map(
      (p) => [p.id, p.name],
    ),
  );
  console.log("\nMost picked:");
  for (const g of groups) console.log(`  ${String(g._count._all).padStart(3)}  ${names.get(g.playerId) ?? g.playerId}`);

  if (season.bracketSize) {
    const matches = await prisma.bracketMatch.findMany({
      where: { seasonYear: season.year },
      orderBy: [{ round: "asc" }, { slot: "asc" }],
      include: { homePlayer: { select: { name: true } }, awayPlayer: { select: { name: true } }, winner: { select: { name: true } }, votes: true },
    });
    const total = roundCount(season.bracketSize);
    for (let round = 1; round <= total; round++) {
      console.log(`\n${roundName(round, total)}${round === season.bracketRound ? " (current)" : ""}:`);
      for (const m of matches.filter((x) => x.round === round)) {
        const votes = (id: string | null) => m.votes.filter((v) => v.playerId === id).length;
        const side = (name: string | undefined, seed: number | null, id: string | null) =>
          name ? `#${seed} ${name} [${votes(id)}]` : "TBD";
        console.log(
          `  ${side(m.homePlayer?.name, m.homeSeed, m.homePlayerId)}  vs  ${side(m.awayPlayer?.name, m.awaySeed, m.awayPlayerId)}` +
            (m.winner ? `  → ${m.winner.name}` : ""),
        );
      }
    }
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
