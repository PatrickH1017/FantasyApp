import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ThreadView } from "@/components/ThreadView";
import { getCurrentUser } from "@/lib/auth";
import { getThread } from "@/lib/queries/threads";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ threadId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const thread = await getThread((await params).threadId);
  return { title: thread ? thread.title : "Thread not found" };
}

/** Where a general post (no player) lives. Works for any thread, so links never break. */
export default async function GeneralThreadPage({ params }: Props) {
  const { threadId } = await params;
  const user = await getCurrentUser();
  const thread = await getThread(threadId, user?.id ?? null);
  if (!thread) notFound();
  return <ThreadView thread={thread} user={user} />;
}
