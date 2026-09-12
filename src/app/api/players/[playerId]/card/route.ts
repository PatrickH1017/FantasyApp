// GET /api/players/:id/card → { player, gameLog, news, threads } — what the player overlay (the card that
// opens when you tap a player inside a fantasy league) needs. Website-only; public data,
// but simulated stat lines only come back for the admin, as on the player page.
import { api, fail } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/permissions";
import { getPlayer, getPlayerGameLog } from "@/lib/queries/players";
import { listPlayerNews, listThreadsForPlayer } from "@/lib/queries/threads";
import { threadPath } from "@/lib/thread-path";
import { teamName } from "@/lib/teams";

export const dynamic = "force-dynamic";

export const GET = api(async (_request, { params }) => {
  const { playerId } = await params;
  const [player, user] = await Promise.all([getPlayer(playerId), getCurrentUser()]);
  if (!player) return fail(404, "Not found.");
  const [gameLog, news, recent] = await Promise.all([
    getPlayerGameLog(player.id, player.position, player.team, isAdmin(user)),
    listPlayerNews(player.id, 3),
    listThreadsForPlayer(player.id, { sort: "recent", window: "all", viewerId: user?.id ?? null, limit: 12 }),
  ]);
  // The card reads top to bottom: freshest official news, the log, then everything else.
  const newsIds = new Set(news.map((t) => t.id));
  const toItem = (t: (typeof recent)[number]) => ({ id: t.id, title: t.title, path: threadPath(t), createdAt: t.createdAt, seedKind: t.seedKind, isSystemSeeded: t.isSystemSeeded, sourceUrl: t.sourceUrl, commentCount: t.commentCount, score: t.score, author: t.author?.displayName ?? null, hasPoll: t.poll !== null });
  return Response.json({
    player: {
      id: player.id,
      name: player.name,
      team: player.team,
      teamName: teamName(player.team),
      position: player.position,
      number: player.number,
      injuryStatus: player.injuryStatus,
      injuryBodyPart: player.injuryBodyPart,
      photoUrl: player.photoUrl,
      searchRank: player.searchRank,
    },
    gameLog,
    news: news.map(toItem),
    threads: recent.filter((t) => !newsIds.has(t.id)).map(toItem),
  });
});
