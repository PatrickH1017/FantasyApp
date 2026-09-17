"use server";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { createMomentFor, createThreadFor, setThreadPinnedFor, type PinThreadResult } from "@/lib/services/posts";

export type ThreadFormState = {
  error?: string;
  /** Echoed back so the form can keep what the user typed after a validation error. */
  values?: { title: string; body: string };
};

export async function createThread(
  playerId: string | null,
  _prev: ThreadFormState,
  formData: FormData,
): Promise<ThreadFormState> {
  const values = {
    title: String(formData.get("title") ?? ""),
    body: String(formData.get("body") ?? ""),
  };
  // The poll editor submits its options as JSON in a hidden field; empty = no poll.
  let poll: unknown = null;
  const raw = formData.get("poll");
  if (typeof raw === "string" && raw.trim()) {
    try {
      poll = JSON.parse(raw);
    } catch {
      return { error: "The poll couldn't be read — try again.", values };
    }
  }

  const user = await getCurrentUser();
  if (!user) return { error: "Sign in to post.", values };

  // The page's player leads; the tag picker may add more (as JSON ids). Teams likewise.
  const result = await createThreadFor(user, [...(playerId ? [playerId] : []), ...readIds(formData, "playerIds")], {
    ...values,
    poll,
    isHighlight: formData.get("isHighlight") === "on",
    teamIds: readIds(formData, "teamIds"),
    communityId: readCommunityId(formData),
  });
  if (!result.ok) return { error: result.error, values };
  redirect(result.path);
}

/** Pin one of your own posts to the top of your profile (or take it down). */
export async function toggleThreadPin(threadId: string, pinned: boolean): Promise<PinThreadResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in to pin a post." };
  return setThreadPinnedFor(user, threadId, pinned);
}

/** A post from the homepage: about whichever players were tagged, or none at all. */
export async function createPost(prev: ThreadFormState, formData: FormData): Promise<ThreadFormState> {
  return createThread(null, prev, formData);
}

export type MomentFormState = {
  error?: string;
  values?: { body: string; mediaUrl: string };
};

/** A Moment — short, no title, optional GIF/image link, optional Highlight tag. */
export async function createMoment(
  playerId: string | null,
  _prev: MomentFormState,
  formData: FormData,
): Promise<MomentFormState> {
  const values = {
    body: String(formData.get("body") ?? ""),
    mediaUrl: String(formData.get("mediaUrl") ?? ""),
  };
  const user = await getCurrentUser();
  if (!user) return { error: "Sign in to post.", values };

  const result = await createMomentFor(user, [...(playerId ? [playerId] : []), ...readIds(formData, "playerIds")], {
    ...values,
    isHighlight: formData.get("isHighlight") === "on",
    teamIds: readIds(formData, "teamIds"),
    communityId: readCommunityId(formData),
  });
  if (!result.ok) return { error: result.error, values };
  redirect(result.path);
}

/** A tag picker's hidden field: a JSON array of ids (players or teams). */
/** The community picker's hidden field: one id, or nothing. */
function readCommunityId(formData: FormData): string | null {
  const raw = formData.get("communityId");
  return typeof raw === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(raw) ? raw : null;
}

function readIds(formData: FormData, field: "playerIds" | "teamIds"): string[] {
  const raw = formData.get(field);
  if (typeof raw !== "string" || !raw.trim()) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string" && x.length > 0).slice(0, 10) : [];
  } catch {
    return [];
  }
}
