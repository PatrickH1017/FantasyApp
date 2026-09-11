import { describe, expect, it } from "vitest";
import { applyVoteClick } from "./votes";

describe("applyVoteClick", () => {
  it("adds a new vote", () => {
    expect(applyVoteClick({ score: 4, viewerVote: 0 }, 1)).toEqual({ score: 5, viewerVote: 1 });
    expect(applyVoteClick({ score: 4, viewerVote: 0 }, -1)).toEqual({ score: 3, viewerVote: -1 });
  });

  it("clears the vote when the same arrow is clicked again", () => {
    expect(applyVoteClick({ score: 5, viewerVote: 1 }, 1)).toEqual({ score: 4, viewerVote: 0 });
    expect(applyVoteClick({ score: 3, viewerVote: -1 }, -1)).toEqual({ score: 4, viewerVote: 0 });
  });

  it("flips the vote when the other arrow is clicked", () => {
    expect(applyVoteClick({ score: 5, viewerVote: 1 }, -1)).toEqual({ score: 3, viewerVote: -1 });
    expect(applyVoteClick({ score: 3, viewerVote: -1 }, 1)).toEqual({ score: 5, viewerVote: 1 });
  });
});
