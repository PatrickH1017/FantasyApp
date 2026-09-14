import { z } from "zod";
import type { CommentSort } from "@/lib/queries/threads";
import { topWindowSchema } from "@/lib/validation";

const commentSortSchema = z.enum(["top", "recent"]).catch("top");

/** How the reader asked for the comments. Anything unrecognised falls back to the default. */
export function commentView(searchParams: { sort?: string; window?: string }) {
  return {
    sort: commentSortSchema.parse(searchParams.sort) as CommentSort,
    // topWindowSchema falls back to "week" for Top Posts; a conversation shouldn't hide
    // its own history by default, so an absent window means all of it.
    window: searchParams.window === undefined ? ("all" as const) : topWindowSchema.parse(searchParams.window),
  };
}
