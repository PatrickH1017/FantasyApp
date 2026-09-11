import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { InjuryBadge } from "@/components/InjuryBadge";
import { NewThreadForm } from "@/components/NewThreadForm";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { RelativeTime } from "@/components/RelativeTime";
import { SortTabs } from "@/components/SortTabs";
import { ThreadList } from "@/components/ThreadList";
import { getCurrentUser } from "@/lib/auth";
import { compactNumber } from "@/lib/format";
import { getPlayer } from "@/lib/queries/players";
import { listThreadsForPlayer } from "@/lib/queries/threads";
import { teamName } from "@/lib/teams";
import { threadSortSchema, topWindowSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ playerId: string }>;
  searchParams: Promise<{ sort?: string; t?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { playerId } = await params;
  const player = await getPlayer(playerId);
  if (!player) return { title: "Player not found" };
  return {
    title: player.name,
    description: `${player.name} (${player.position}, ${teamName(player.team)}) — start/sit debate, injury news, and buzz.`,
  };
}

export default async function PlayerPage({ params, searchParams }: Props) {
  const { playerId } = await params;
  const sp = await searchParams;
  const sort = threadSortSchema.parse(sp.sort);
  const window = topWindowSchema.parse(sp.t);

  const [player, user] = await Promise.all([getPlayer(playerId), getCurrentUser()]);
  if (!player) notFound();

  const threads = await listThreadsForPlayer(playerId, { sort, window, viewerId: user?.id });
  const basePath = `/players/${playerId}`;

  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <Link href="/" className="text-sm text-muted hover:underline">
        ← All players
      </Link>

      <header className="mt-3 mb-5 flex items-start gap-4">
        <PlayerAvatar name={player.name} photoUrl={player.photoUrl} size={72} />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold leading-tight">{player.name}</h1>
          <p className="mt-0.5 text-sm text-muted">
            {player.position}
            {player.number != null ? ` #${player.number}` : ""} · {teamName(player.team)}
            {player.depthChartOrder != null ? ` · ${player.position}${player.depthChartOrder} on depth chart` : ""}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
            <InjuryBadge
              status={player.injuryStatus}
              bodyPart={player.injuryBodyPart}
              variant="full"
            />
            {player.injuryStatus && player.newsUpdatedAt && (
              <span>
                updated <RelativeTime date={player.newsUpdatedAt} />
              </span>
            )}
            {!player.injuryStatus && <span>No injury designation</span>}
            {player.trendingAdds != null && (
              <span className="rounded-md bg-accent-soft px-1.5 py-0.5 font-medium text-accent">
                🔥 +{compactNumber(player.trendingAdds)} adds on Sleeper (24h)
              </span>
            )}
            {player.trendingDrops != null && (
              <span className="rounded-md bg-hover px-1.5 py-0.5 font-medium">
                📉 {compactNumber(player.trendingDrops)} drops (24h)
              </span>
            )}
          </div>
        </div>
      </header>

      <NewThreadForm playerId={playerId} playerName={player.name} isSignedIn={Boolean(user)} />

      <SortTabs basePath={basePath} sort={sort} window={window} />

      <ThreadList
        threads={threads}
        isSignedIn={Boolean(user)}
        emptyMessage={
          sort === "top" && window !== "all"
            ? "Nothing in this window yet — try “All time” or start a thread."
            : `No threads yet for ${player.name}. Be the first.`
        }
      />
    </main>
  );
}
