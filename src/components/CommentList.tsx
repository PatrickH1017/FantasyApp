"use client";

// The conversation under a post: each comment with its own up/down, the author's picture,
// and one level of replies. Sorting and the time window are links (TabLink), so they swap
// the list in place and survive without JavaScript.

import Link from "next/link";
import { MentionText } from "@/components/MentionText";
import { useState } from "react";
import { CommentForm } from "@/components/CommentForm";
import { DeleteButton, RoleBadge, UserBadges } from "@/components/ModerationControls";
import { RelativeTime } from "@/components/RelativeTime";
import { TabLink } from "@/components/TabLink";
import { UserAvatar } from "@/components/UserAvatar";
import { UserLink } from "@/components/UserLink";
import { CommentVoteButtons } from "@/components/CommentVoteButtons";
import { plural } from "@/lib/format";
import { canDelete, type Actor } from "@/lib/permissions";
import type { CommentSort, CommentView } from "@/lib/queries/threads";
import type { TopWindow } from "@/lib/validation";

type Props = {
  threadId: string;
  threadPath: string;
  comments: CommentView[];
  hiddenByWindow: number;
  sort: CommentSort;
  window: TopWindow;
  viewer: Actor;
  isSignedIn: boolean;
};

const SORTS: { value: CommentSort; label: string }[] = [
  { value: "top", label: "Top" },
  { value: "recent", label: "Recent" },
];
const WINDOWS: { value: TopWindow; label: string }[] = [
  { value: "day", label: "24h" },
  { value: "week", label: "Week" },
  { value: "all", label: "All" },
];

export function CommentList({ threadId, threadPath, comments, hiddenByWindow, sort, window, viewer, isSignedIn }: Props) {
  const href = (next: { sort?: CommentSort; window?: TopWindow }) => {
    const params = new URLSearchParams();
    const s = next.sort ?? sort;
    const w = next.window ?? window;
    if (s !== "top") params.set("sort", s);
    if (w !== "all") params.set("window", w);
    const query = params.toString();
    return query ? `${threadPath}?${query}#comments` : `${threadPath}#comments`;
  };

  return (
    <section id="comments" className="mt-6 scroll-mt-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        {/* Count replies too, so this agrees with the post byline above it. */}
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
          {plural(comments.reduce((n, c) => n + 1 + c.replies.length, 0), "comment")}
        </h2>
        <div className="flex flex-wrap items-center gap-1 text-xs">
          {SORTS.map((s) => (
            <TabLink
              key={s.value}
              href={href({ sort: s.value })}
              pressed={sort === s.value}
              className={`rounded-full px-2.5 py-1 font-medium ${sort === s.value ? "bg-accent text-accent-fg" : "text-muted hover:bg-hover hover:text-fg"}`}
            >
              {s.label}
            </TabLink>
          ))}
          <span className="mx-1 h-4 w-px bg-edge" aria-hidden="true" />
          {WINDOWS.map((w) => (
            <TabLink
              key={w.value}
              href={href({ window: w.value })}
              pressed={window === w.value}
              className={`rounded-full px-2.5 py-1 font-medium ${window === w.value ? "bg-accent-soft text-accent" : "text-muted hover:bg-hover hover:text-fg"}`}
            >
              {w.label}
            </TabLink>
          ))}
        </div>
      </div>

      <div className="mb-6">
        <CommentForm threadId={threadId} threadPath={threadPath} isSignedIn={isSignedIn} />
      </div>

      {comments.length === 0 ? (
        <p className="rounded-xl border border-dashed border-edge px-4 py-8 text-center text-sm text-muted">
          {hiddenByWindow > 0
            ? `Nothing in this window — ${plural(hiddenByWindow, "older comment")} ${hiddenByWindow === 1 ? "is" : "are"} outside it.`
            : "No comments yet — say the first thing."}
        </p>
      ) : (
        <>
          <ul className="divide-y divide-edge rounded-xl border border-edge bg-card">
            {comments.map((c) => (
              <li key={c.id} className="px-4 py-3">
                <Comment comment={c} threadId={threadId} threadPath={threadPath} viewer={viewer} isSignedIn={isSignedIn} canReply />
                {c.replies.length > 0 && (
                  <ul className="mt-3 space-y-3 border-l-2 border-edge pl-3">
                    {c.replies.map((r) => (
                      <li key={r.id}>
                        <Comment comment={r} threadId={threadId} threadPath={threadPath} viewer={viewer} isSignedIn={isSignedIn} canReply={false} />
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
          {hiddenByWindow > 0 && (
            <p className="mt-2 text-xs text-muted">
              {plural(hiddenByWindow, "older comment")} outside this window.{" "}
              <Link href={href({ window: "all" })} className="text-accent hover:underline">
                Show all
              </Link>
            </p>
          )}
        </>
      )}
    </section>
  );
}

function Comment({
  comment,
  threadId,
  threadPath,
  viewer,
  isSignedIn,
  canReply,
}: {
  comment: CommentView;
  threadId: string;
  threadPath: string;
  viewer: Actor;
  isSignedIn: boolean;
  canReply: boolean;
}) {
  const [replying, setReplying] = useState(false);
  return (
    <div className="flex gap-2">
      <CommentVoteButtons commentId={comment.id} score={comment.score} viewerVote={comment.viewerVote} isSignedIn={isSignedIn} />
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          {comment.author ? (
            <>
              <UserLink userId={comment.author.id} className="group inline-flex items-center gap-1 font-medium text-fg">
                <UserAvatar name={comment.author.username} avatarUrl={comment.author.avatarUrl} size={18} />
                <span className="group-hover:underline">{comment.author.username}</span>
              </UserLink>
              <RoleBadge role={comment.author.role} />
              <UserBadges badges={comment.author.badges} />
            </>
          ) : (
            // Same wording a thread uses when its author is gone (AuthorLabel in ThreadRow).
            <span>deleted user</span>
          )}
          <span aria-hidden="true">·</span>
          <RelativeTime date={comment.createdAt} />
          {canReply && (
            <>
              <span aria-hidden="true">·</span>
              <button type="button" onClick={() => setReplying((r) => !r)} className="text-xs text-muted hover:text-accent hover:underline">
                {replying ? "cancel" : "reply"}
              </button>
            </>
          )}
          {canDelete(viewer, comment.author?.id ?? null) && (
            <>
              <span aria-hidden="true">·</span>
              <DeleteButton kind="comment" id={comment.id} />
            </>
          )}
        </div>
        <div className="whitespace-pre-wrap text-[15px] leading-relaxed">
          <MentionText text={comment.body} mentions={comment.mentions} />
        </div>
        {replying && (
          <div className="mt-2">
            <CommentForm
              threadId={threadId}
              threadPath={threadPath}
              isSignedIn={isSignedIn}
              parentId={comment.id}
              placeholder={comment.author ? `Reply to ${comment.author.username}` : "Reply"}
              onPosted={() => setReplying(false)}
            />
          </div>
        )}
      </div>
    </div>
  );
}
