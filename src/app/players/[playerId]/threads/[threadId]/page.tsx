import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CommentForm } from "@/components/CommentForm";
import { DeleteButton, RoleBadge, UserBadges } from "@/components/ModerationControls";
import { RelativeTime } from "@/components/RelativeTime";
import { ThreadMeta } from "@/components/ThreadRow";
import { VoteButtons } from "@/components/VoteButtons";
import { getCurrentUser } from "@/lib/auth";
import { plural } from "@/lib/format";
import { canDelete } from "@/lib/permissions";
import { PollCard } from "@/components/PollCard";
import { getThread } from "@/lib/queries/threads";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ playerId: string; threadId: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { threadId } = await params;
  const thread = await getThread(threadId);
  return { title: thread ? `${thread.title} — ${thread.player.name}` : "Thread not found" };
}

export default async function ThreadPage({ params }: Props) {
  const { playerId, threadId } = await params;
  const user = await getCurrentUser();
  const thread = await getThread(threadId, user?.id ?? null);

  if (!thread || thread.playerId !== playerId) notFound();

  const threadPath = `/players/${playerId}/threads/${threadId}`;

  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <Link href={`/players/${playerId}`} className="text-sm text-muted hover:underline">
        ← {thread.player.name}
        <span className="text-muted/70">
          {" "}
          · {thread.player.position} · {thread.player.team ?? "FA"}
        </span>
      </Link>

      <article className="mt-3 flex gap-3 rounded-xl border border-edge bg-card p-4">
        <VoteButtons
          threadId={thread.id}
          score={thread.score}
          viewerVote={thread.viewerVote}
          isSignedIn={Boolean(user)}
        />
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold leading-snug">{thread.title}</h1>
          <div className="flex flex-wrap items-center gap-x-3">
            <ThreadMeta thread={thread} />
            {canDelete(user, thread.author?.id ?? null) && (
              <DeleteButton kind="thread" id={thread.id} redirectAfter className="mt-1" />
            )}
          </div>
          {thread.body && (
            <div className="mt-4 whitespace-pre-wrap text-[15px] leading-relaxed">
              {thread.body}
            </div>
          )}
          {thread.poll && <PollCard poll={thread.poll} isSignedIn={Boolean(user)} />}
        </div>
      </article>

      <section className="mt-6">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">
          {plural(thread.comments.length, "comment")}
        </h2>

        <div className="mb-6">
          <CommentForm threadId={thread.id} threadPath={threadPath} isSignedIn={Boolean(user)} />
        </div>

        {thread.comments.length > 0 && (
          <ul className="divide-y divide-edge rounded-xl border border-edge bg-card">
            {thread.comments.map((c) => (
              <li key={c.id} className="px-4 py-3">
                <div className="mb-1 flex items-center gap-2 text-xs text-muted">
                  <Link href={`/u/${c.author.id}`} className="font-medium text-fg hover:underline">
                    {c.author.displayName}
                  </Link>
                  <RoleBadge role={c.author.role} />
                  <UserBadges badges={c.author.badges} />
                  <span aria-hidden="true">·</span>
                  <RelativeTime date={c.createdAt} />
                  {canDelete(user, c.author.id) && (
                    <>
                      <span aria-hidden="true">·</span>
                      <DeleteButton kind="comment" id={c.id} />
                    </>
                  )}
                </div>
                <div className="whitespace-pre-wrap text-[15px] leading-relaxed">{c.body}</div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
