import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ThreadView } from "@/components/ThreadView";
import { getCurrentUser } from "@/lib/auth";
import { getThread } from "@/lib/queries/threads";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ playerId: string; threadId: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { threadId } = await params;
  const thread = await getThread(threadId);
  return { title: thread ? `${thread.title}${thread.player ? ` — ${thread.player.name}` : ""}` : "Thread not found" };
}

/** A thread under its primary player. Any player it's about may appear in the URL — the page is the same. */
export default async function ThreadPage({ params }: Props) {
  const { playerId, threadId } = await params;
  const user = await getCurrentUser();
  const thread = await getThread(threadId, user?.id ?? null);
  if (!thread || !thread.players.some((p) => p.id === playerId)) notFound();
  return <ThreadView thread={thread} user={user} />;
}
