import Link from "next/link";
import { CommentForm } from "@/components/CommentForm";
import { DeleteButton, RoleBadge, UserBadges } from "@/components/ModerationControls";
import { PollCard } from "@/components/PollCard";
import { RelativeTime } from "@/components/RelativeTime";
import { ThreadMeta } from "@/components/ThreadRow";
import { PinButton } from "@/components/PinButton";
import { VoteButtons } from "@/components/VoteButtons";
import type { SessionUser } from "@/lib/auth";
import { plural } from "@/lib/format";
import { canDelete } from "@/lib/permissions";
import type { ThreadDetail } from "@/lib/queries/threads";
import { threadPath } from "@/lib/thread-path";

/** One thread with its comments — the same page whether it lives under a player or at /threads. */
export function ThreadView({ thread, user }: { thread: ThreadDetail; user: SessionUser | null }) {
  const path = threadPath(thread);
  const primary = thread.player;
  const others = thread.players.filter((p) => p.id !== primary?.id);
  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      {primary ? (
        <Link href={`/players/${primary.id}`} className="text-sm text-muted hover:underline">
          ← {primary.name}
          <span className="text-muted/70">
            {" "}
            · {primary.position} · {primary.team ?? "FA"}
          </span>
        </Link>
      ) : (
        <Link href="/" className="text-sm text-muted hover:underline">
          ← Home
        </Link>
      )}

      <article className="mt-3 flex gap-3 rounded-xl border border-edge bg-card p-4">
        <VoteButtons threadId={thread.id} score={thread.score} viewerVote={thread.viewerVote} isSignedIn={Boolean(user)} />
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold leading-snug">{thread.title}</h1>
          <div className="flex flex-wrap items-center gap-x-3">
            <ThreadMeta thread={thread}>
              {user && thread.author?.id === user.id && (
                <>
                  <span aria-hidden="true">·</span>
                  <PinButton threadId={thread.id} pinned={thread.pinnedAt !== null} />
                </>
              )}
            </ThreadMeta>
            {canDelete(user, thread.author?.id ?? null) && <DeleteButton kind="thread" id={thread.id} redirectAfter className="mt-1" />}
          </div>
          {(others.length > 0 || (!primary && !thread.isSystemSeeded)) && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-muted">{primary ? "Also about" : "General post"}</span>
              {others.map((p) => (
                <Link key={p.id} href={`/players/${p.id}`} className="rounded-full border border-edge px-2 py-px font-medium hover:border-accent">
                  {p.name} <span className="font-normal text-muted">{p.position}</span>
                </Link>
              ))}
            </div>
          )}
          {thread.body && <div className="mt-4 whitespace-pre-wrap text-[15px] leading-relaxed">{thread.body}</div>}
          {thread.poll && <PollCard poll={thread.poll} isSignedIn={Boolean(user)} />}
        </div>
      </article>

      <section className="mt-6">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">{plural(thread.comments.length, "comment")}</h2>

        <div className="mb-6">
          <CommentForm threadId={thread.id} threadPath={path} isSignedIn={Boolean(user)} />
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
