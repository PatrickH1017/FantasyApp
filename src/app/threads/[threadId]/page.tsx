import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ThreadView } from "@/components/ThreadView";
import { getCurrentUser } from "@/lib/auth";
import { getThread } from "@/lib/queries/threads";
import { commentView } from "@/lib/comment-view";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ threadId: string }>;
  /** How to sort the comments, and how far back to look. */
  searchParams: Promise<{ sort?: string; window?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const thread = await getThread((await params).threadId);
  return { title: thread ? thread.title : "Thread not found" };
}

/** Where a general post (no player) lives. Works for any thread, so links never break. */
export default async function GeneralThreadPage({ params, searchParams }: Props) {
  const { threadId } = await params;
  const { sort, window } = commentView(await searchParams);
  const user = await getCurrentUser();
  const thread = await getThread(threadId, user?.id ?? null, { sort, window });
  if (!thread) notFound();
  return <ThreadView thread={thread} user={user} sort={sort} window={window} />;
}
