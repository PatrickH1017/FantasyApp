// Site search: players by name, people by display name, posts by title. One query each,
// case-insensitive substring, capped — the results page shows them in three groups.
import "server-only";

import { prisma } from "@/lib/prisma";
import { playerSummarySelect, type PlayerSummary } from "@/lib/queries/players";
import { threadSelect, toSummary, type ThreadSummary } from "@/lib/queries/threads";
import { matchTeams, SEARCH_MAX, SEARCH_MIN, type TeamMatch } from "@/lib/queries/search-shared";

export { SEARCH_MIN };

export type SearchResults = {
  /** Matched from the static team list — no query. */
  teams: TeamMatch[];
  players: PlayerSummary[];
  /** Of the matched players, the ones on the viewer's team — so a result can offer add/remove in place. Empty when signed out. */
  rosteredIds: string[];
  users: { id: string; username: string; role: string; avatarUrl: string | null; createdAt: Date; _count: { threads: number } }[];
  threads: ThreadSummary[];
};

export async function searchSite(q: string, viewerId: string | null, limit = 10): Promise<SearchResults> {
  const term = q.trim().slice(0, SEARCH_MAX);
  if (term.length < SEARCH_MIN) return { teams: [], players: [], users: [], threads: [], rosteredIds: [] };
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
      select: { id: true, username: true, role: true, avatarUrl: true, createdAt: true, _count: { select: { threads: true } } },
    }),
    prisma.thread.findMany({
      where: { title: contains },
      orderBy: [{ score: "desc" }, { createdAt: "desc" }],
      take: limit,
      select: threadSelect(viewerId),
    }),
  ]);
  const rostered = viewerId && players.length > 0
    ? await prisma.rosterEntry.findMany({ where: { userId: viewerId, playerId: { in: players.map((p) => p.id) } }, select: { playerId: true } })
    : [];
  return { teams: matchTeams(term), players, users, threads: threads.map(toSummary), rosteredIds: rostered.map((r) => r.playerId) };
}
