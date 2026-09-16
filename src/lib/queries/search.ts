// Site search: players by name, people by display name, posts by title. One query each,
// case-insensitive substring, capped — the results page shows them in three groups.
import "server-only";

import { prisma } from "@/lib/prisma";
import { playerSummarySelect, type PlayerSummary } from "@/lib/queries/players";
import { threadSelect, toSummary, type ThreadSummary } from "@/lib/queries/threads";
import { matchTeams, SEARCH_MIN, type TeamMatch } from "@/lib/queries/search-shared";

export { SEARCH_MIN };

export type SearchResults = {
  /** Matched from the static team list — no query. */
  teams: TeamMatch[];
  players: PlayerSummary[];
  users: { id: string; username: string; role: string; createdAt: Date; _count: { threads: number } }[];
  threads: ThreadSummary[];
};

export async function searchSite(q: string, viewerId: string | null, limit = 10): Promise<SearchResults> {
  const term = q.trim();
  if (term.length < SEARCH_MIN) return { teams: [], players: [], users: [], threads: [] };
  const contains = { contains: term, mode: "insensitive" as const };
  const [players, users, threads] = await Promise.all([
    prisma.player.findMany({
      where: { name: contains, searchRank: { not: null } },
      orderBy: [{ isTracked: "desc" }, { searchRank: { sort: "asc", nulls: "last" } }],
      take: limit,
      select: playerSummarySelect,
    }),
    prisma.user.findMany({
      where: { username: contains, bannedAt: null },
      orderBy: { createdAt: "asc" },
      take: limit,
      select: { id: true, username: true, role: true, createdAt: true, _count: { select: { threads: true } } },
    }),
    prisma.thread.findMany({
      where: { title: contains },
      orderBy: [{ score: "desc" }, { createdAt: "desc" }],
      take: limit,
      select: threadSelect(viewerId),
    }),
  ]);
  return { teams: matchTeams(term), players, users, threads: threads.map(toSummary) };
}
