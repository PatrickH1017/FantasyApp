import Link from "next/link";
import { BackLink } from "@/components/BackLink";
import { MentionText } from "@/components/MentionText";
import { TeamLogo } from "@/components/TeamLogo";
import { CommentList } from "@/components/CommentList";
import { DeleteButton } from "@/components/ModerationControls";
import { PollCard } from "@/components/PollCard";
import { MomentMedia } from "@/components/MomentMedia";

import { ThreadMeta } from "@/components/ThreadRow";
import { PinButton } from "@/components/PinButton";
import { VoteButtons } from "@/components/VoteButtons";
import type { SessionUser } from "@/lib/auth";
import { canDelete, canModerate } from "@/lib/permissions";
import type { CommentSort, ThreadDetail } from "@/lib/queries/threads";
import type { TopWindow } from "@/lib/validation";
import { threadParentPath, threadPath } from "@/lib/thread-path";

/** One thread with its comments — the same page whether it lives under a player or at /threads. */
export function ThreadView({
  thread,
  user,
  sort,
  window,
}: {
  thread: ThreadDetail;
  user: SessionUser | null;
  sort: CommentSort;
  window: TopWindow;
}) {
  const path = threadPath(thread);
  const primary = thread.player;
  const others = thread.players.filter((p) => p.id !== primary?.id);
  // With no primary player, the primary team is where the post "lives" (DESIGN_NOTES §14).
  const primaryTeam = primary ? null : (thread.teams[0] ?? null);
  const otherTeams = thread.teams.filter((t) => t.id !== primaryTeam?.id);
  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
{/* Back goes wherever you came from — the homepage, search, a profile. The player (or
          home) is only the fallback, for a link opened cold with nothing behind it. */}
      <BackLink href={threadParentPath(thread)} className="text-sm text-muted hover:underline">
        {primary ? (
          <>
            ← {primary.name}
            <span className="text-muted/70">
              {" "}
              · {primary.position} · {primary.team ?? "FA"}
            </span>
          </>
        ) : thread.community ? (
          <>← c/{thread.community.slug}</>
        ) : primaryTeam ? (
          <>← {primaryTeam.name}</>
        ) : (
          "← Home"
        )}
      </BackLink>

      <article className="mt-3 flex gap-3 rounded-xl border border-edge bg-card p-4">
        <VoteButtons threadId={thread.id} score={thread.score} viewerVote={thread.viewerVote} isSignedIn={Boolean(user)} />
        <div className="min-w-0 flex-1">
          {thread.moment ? (
            <h1 className="whitespace-pre-wrap text-lg font-medium leading-snug">
              <MentionText text={thread.moment.body} mentions={thread.mentions} />
            </h1>
          ) : (
            <h1 className="text-xl font-bold leading-snug">{thread.title}</h1>
          )}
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
          {(others.length > 0 || otherTeams.length > 0 || thread.community || (!primary && !primaryTeam && !thread.isSystemSeeded)) && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
              {thread.community && (
                <Link href={`/c/${thread.community.slug}`} className="rounded-full bg-accent-soft px-2 py-px font-semibold text-accent hover:underline">
                  c/{thread.community.slug}
                </Link>
              )}
              <span className="text-muted">{primary || primaryTeam ? "Also about" : thread.community ? (others.length || otherTeams.length ? "About" : "") : "General post"}</span>
              {others.map((p) => (
                <Link key={p.id} href={`/players/${p.id}`} className="rounded-full border border-edge px-2 py-px font-medium hover:border-accent">
                  {p.name} <span className="font-normal text-muted">{p.position}</span>
                </Link>
              ))}
              {otherTeams.map((t) => (
                <Link key={t.id} href={`/teams/${t.id}`} className="inline-flex items-center gap-1 rounded-full border border-edge py-px pl-0.5 pr-2 font-medium hover:border-accent">
                  <TeamLogo team={t} size={16} /> {t.nickname}
                </Link>
              ))}
            </div>
          )}
          {thread.moment ? (
            thread.moment.mediaUrl && <MomentMedia url={thread.moment.mediaUrl} variant="full" />
          ) : (
            thread.body && (
              <div className="mt-4 whitespace-pre-wrap text-[15px] leading-relaxed">
                <MentionText text={thread.body} mentions={thread.mentions} />
              </div>
            )
          )}
          {thread.poll && <PollCard poll={thread.poll} isSignedIn={Boolean(user)} canReveal={canModerate(user)} />}
        </div>
      </article>

      <CommentList
        threadId={thread.id}
        threadPath={path}
        comments={thread.comments}
        hiddenByWindow={thread.hiddenByWindow}
        sort={sort}
        window={window}
        viewer={user ? { id: user.id, role: user.role } : null}
        isSignedIn={Boolean(user)}
      />
    </main>
  );
}
