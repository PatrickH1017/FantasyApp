"use client";

// The same up/down as a post, sized for a comment. Deliberately the same control rather
// than a separate "like": one idea to learn, one score to read, and the arrows already
// mean something here.

import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { voteOnComment } from "@/lib/actions/votes";
import type { ViewerVote } from "@/lib/queries/threads";
import { applyVoteClick, type VoteState } from "@/lib/votes";

type Props = {
  commentId: string;
  score: number;
  viewerVote: ViewerVote;
  isSignedIn: boolean;
};

export function CommentVoteButtons({ commentId, score, viewerVote, isSignedIn }: Props) {
  const [state, setState] = useState<VoteState>({ score, viewerVote });
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const pathname = usePathname();

  function click(value: 1 | -1) {
    if (!isSignedIn) {
      router.push(`/welcome?next=${encodeURIComponent(pathname)}`);
      return;
    }
    const previous = state;
    setState(applyVoteClick(state, value));
    startTransition(async () => {
      const result = await voteOnComment(commentId, value);
      if (result.ok) setState({ score: result.score, viewerVote: result.viewerVote });
      else {
        setState(previous);
        if (result.error === "unauthorized") router.push(`/welcome?next=${encodeURIComponent(pathname)}`);
      }
    });
  }

  const base = "flex h-5 w-5 items-center justify-center rounded transition-colors hover:bg-hover disabled:opacity-60";

  return (
    <div className="flex shrink-0 flex-col items-center text-muted" aria-label="Vote on this comment">
      <button type="button" onClick={() => click(1)} disabled={pending} aria-pressed={state.viewerVote === 1} aria-label="Upvote" className={`${base} ${state.viewerVote === 1 ? "text-up" : ""}`}>
        <Arrow direction="up" />
      </button>
      <span className={`min-w-5 text-center text-xs font-semibold tabular-nums ${state.viewerVote === 1 ? "text-up" : state.viewerVote === -1 ? "text-down" : "text-fg"}`}>
        {state.score}
      </span>
      <button type="button" onClick={() => click(-1)} disabled={pending} aria-pressed={state.viewerVote === -1} aria-label="Downvote" className={`${base} ${state.viewerVote === -1 ? "text-down" : ""}`}>
        <Arrow direction="down" />
      </button>
    </div>
  );
}

function Arrow({ direction }: { direction: "up" | "down" }) {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className={direction === "down" ? "rotate-180" : ""}>
      <path d="M8 2.5 14 9.5H10V13.5H6V9.5H2Z" />
    </svg>
  );
}
