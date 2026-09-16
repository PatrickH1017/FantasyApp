// The moderator queue behind the language filter (DESIGN_NOTES §11, "profanity filter").
// Writing a flag must never be able to fail the thing that triggered it — the same rule the
// notification dispatcher follows — so every call here is wrapped by the caller in .catch().
import "server-only";

import { ContentFlagAction, ContentFlagKind } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type { Screening } from "@/lib/moderation/language";

/** Enough of the text for a moderator to judge it, without storing an essay. */
const EXCERPT_MAX = 500;

/**
 * Everything needed to write a refused post after all. A moderator who decides the filter
 * got it wrong reinstates from this, so the shape has to carry what the create call wants —
 * not a summary of it.
 */
export type FlagPayload =
  | { kind: "THREAD"; title: string; body: string; playerIds: string[] }
  | { kind: "COMMENT"; threadId: string; parentId: string | null; body: string };

export type FlagInput = {
  kind: ContentFlagKind;
  screening: Screening;
  /** The text as written — what the moderator reads, especially when the post was refused. */
  text: string;
  authorId: string | null;
  /** The thread/comment id, when one exists to open. */
  targetId?: string | null;
  path?: string | null;
  /** Only for refused content: what to write if it turns out to be fine. */
  payload?: FlagPayload;
};

/**
 * Records a screening result. "allow" writes nothing at all — an untouched post leaves no
 * trace, which is the point of the mild bar: only serious hits ever reach a moderator.
 */
export async function recordFlag(input: FlagInput): Promise<void> {
  if (input.screening.action === "allow") return;
  await prisma.contentFlag.create({
    data: {
      kind: input.kind,
      action: input.screening.action === "block" ? ContentFlagAction.BLOCKED : ContentFlagAction.FLAGGED,
      targetId: input.targetId ?? null,
      path: input.path ?? null,
      authorId: input.authorId,
      terms: input.screening.terms,
      excerpt: input.text.slice(0, EXCERPT_MAX),
      payload: input.payload ?? undefined,
    },
  });
}

/**
 * Clears the queue entries pointing at content that's gone. A deleted post needs no review,
 * so acting on a flag by deleting the post clears the flag as a side effect rather than
 * leaving a row pointing at nothing.
 */
export async function clearFlagsForTargets(targetIds: string[]): Promise<void> {
  if (targetIds.length === 0) return;
  await prisma.contentFlag.deleteMany({ where: { targetId: { in: targetIds } } });
}
