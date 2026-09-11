// Client-safe vote math, used for optimistic UI. The server recomputes the real score
// from the Vote table (src/lib/actions/votes.ts); this only predicts what it will say.
import type { ViewerVote } from "@/lib/queries/threads";

export type VoteState = { score: number; viewerVote: ViewerVote };

/** Reddit-style toggle: same arrow again clears the vote, the other arrow flips it. */
export function applyVoteClick(state: VoteState, clicked: 1 | -1): VoteState {
  if (state.viewerVote === clicked) {
    return { score: state.score - clicked, viewerVote: 0 };
  }
  return { score: state.score - state.viewerVote + clicked, viewerVote: clicked };
}
