"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toggleMatchupUpvote } from "@/lib/actions/fantasy";
import type { TopMatchup } from "@/lib/queries/fantasy";

/** One game from a public league, with an upvote — the homepage "Top matches" row. */
export function MatchupCard({ matchup: m, isSignedIn }: { matchup: TopMatchup; isSignedIn: boolean }) {
  const [upvotes, setUpvotes] = useState(m.upvotes);
  const [voted, setVoted] = useState(m.viewerUpvoted);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const pathname = usePathname();
  const homeWon = m.home.score > m.away.score;

  function upvote() {
    if (!isSignedIn) {
      router.push(`/welcome?next=${encodeURIComponent(pathname)}`);
      return;
    }
    const prev = { upvotes, voted };
    setVoted(!voted);
    setUpvotes(upvotes + (voted ? -1 : 1));
    startTransition(async () => {
      const result = await toggleMatchupUpvote(m.id);
      if (!result.ok) {
        setVoted(prev.voted);
        setUpvotes(prev.upvotes);
      } else {
        setVoted(result.viewerUpvoted);
        setUpvotes(result.upvotes);
      }
    });
  }

  return (
    <li className="flex gap-2 px-2 py-2.5 sm:px-3">
      <button
        type="button"
        onClick={upvote}
        disabled={pending}
        aria-pressed={voted}
        aria-label={voted ? "Remove upvote" : "Upvote this game"}
        className={`flex w-9 shrink-0 flex-col items-center rounded-md py-1 text-xs tabular-nums ${
          voted ? "text-up" : "text-muted hover:bg-hover hover:text-fg"
        }`}
      >
        <span aria-hidden="true">▲</span>
        <span className="font-semibold">{upvotes}</span>
      </button>
      <div className="min-w-0 flex-1 pt-0.5">
        <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className={homeWon ? "font-semibold" : "text-muted"}>
            {m.home.name} <span className="tabular-nums">{m.home.score.toFixed(1)}</span>
          </span>
          <span className="text-xs text-muted">–</span>
          <span className={homeWon ? "text-muted" : "font-semibold"}>
            <span className="tabular-nums">{m.away.score.toFixed(1)}</span> {m.away.name}
          </span>
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
          <span className={`rounded px-1.5 py-px text-[10px] font-bold uppercase tracking-wide ${m.margin < 5 ? "bg-danger/10 text-danger" : "bg-hover"}`}>
            {m.margin < 5 ? `🔥 decided by ${m.margin.toFixed(1)}` : `by ${m.margin.toFixed(1)}`}
          </span>
          <Link href={`/fantasy/${m.league.id}/${m.year}`} className="hover:underline">
            {m.league.name}
          </Link>
          <span aria-hidden="true">·</span>
          <span>{m.isPlayoff ? "playoffs" : `week ${m.week}`}</span>
        </div>
      </div>
    </li>
  );
}
