// The Team table (DESIGN_NOTES §14) from the static list in src/lib/teams.ts: upsert the
// 32 rows, then make sure each has this season's standing thread. Runs at the top of the
// daily players job (so a fresh database has teams before any post can tag one) and on
// its own as `npm run sync teams`. Idempotent and cheap — one upsert per team, one
// createMany for the threads.

import { prisma } from "@/lib/prisma";
import { seasonYearFor } from "@/lib/league-winner";
import { TEAMS, teamFullName, teamLogoUrl } from "@/lib/teams";
import { buildTeamSeasonSeed } from "@/lib/sync/seeds";
import { insertSeeds } from "@/lib/sync/shared";

export type SyncTeamsResult = { season: number; teams: number; seeded: number; durationMs: number };

export async function syncTeams(season: number = seasonYearFor()): Promise<SyncTeamsResult> {
  const started = Date.now();
  await prisma.$transaction(
    TEAMS.map((t) => {
      const data = {
        name: teamFullName(t),
        city: t.city,
        nickname: t.nickname,
        conference: t.conference,
        division: t.division,
        color: t.color,
        altColor: t.altColor,
        logoUrl: teamLogoUrl(t.id),
      };
      return prisma.team.upsert({ where: { id: t.id }, create: { id: t.id, ...data }, update: data });
    }),
  );
  const seeded = await insertSeeds(TEAMS.map((t) => buildTeamSeasonSeed({ id: t.id, name: teamFullName(t) }, season)));
  return { season, teams: TEAMS.length, seeded, durationMs: Date.now() - started };
}
