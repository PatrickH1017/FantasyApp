// @-mentions (DESIGN_NOTES §11): the pure parts, client-safe and tested. A mention is a
// token in the text — "@Fantasy_Mike" — that the write path resolves to an account and
// stores as a ThreadMention/CommentMention row (userId + the handle as typed). Nothing here
// touches the database; the renderer uses the stored rows to turn tokens into links and
// shows each account's *current* name, so a rename never breaks or misdirects a mention.

import { toUsernameKey } from "@/lib/validation";

/** A post or comment can name at most this many people — a brake on mention spam. */
export const MENTION_MAX = 5;

/**
 * A handle token: what an account's username becomes inside text. Usernames may contain
 * spaces ("Fantasy Mike"); a token can't, so spaces become underscores — and since
 * `toUsernameKey()` ignores everything but letters and digits, "Fantasy_Mike" still
 * resolves to the same account.
 */
export function mentionHandle(username: string): string {
  return username.trim().replace(/\s+/g, "_");
}

/** A token starts after whitespace, a bracket or the start of the text, and is the same characters a username allows. */
const TOKEN = /(^|[\s(\[{"'])@([A-Za-z0-9][A-Za-z0-9_.\-']{0,23})/g;

/** Trailing punctuation belongs to the sentence, not the handle: "@mike." mentions mike. */
function trimToken(token: string): string {
  return token.replace(/[.\-']+$/, "");
}

/** The distinct handles a text mentions, in order of first appearance. */
export function extractMentionHandles(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const m of text.matchAll(TOKEN)) {
    const handle = trimToken(m[2]);
    const key = toUsernameKey(handle);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(handle);
  }
  return out;
}

export type MentionRef = { userId: string; handle: string; username: string };

export type MentionPart = { text: string } | { mention: MentionRef };

/**
 * Splits a body into plain runs and mention parts, matching each stored handle's token
 * (case-insensitively, at token boundaries). Unknown "@words" stay plain text — only
 * what was resolved at write time becomes a link.
 */
export function splitMentions(text: string, mentions: readonly MentionRef[]): MentionPart[] {
  if (mentions.length === 0 || !text.includes("@")) return [{ text }];
  const byKey = new Map(mentions.map((m) => [toUsernameKey(m.handle), m]));
  const parts: MentionPart[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const raw = m[2];
    const handle = trimToken(raw);
    const ref = byKey.get(toUsernameKey(handle));
    if (!ref) continue;
    const start = m.index! + m[1].length; // the "@"
    const end = start + 1 + handle.length;
    if (start > last) parts.push({ text: text.slice(last, start) });
    parts.push({ mention: ref });
    last = end;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

/**
 * What the composer needs: the "@partial" the caret is on, if any. `caret` is the
 * selection start; the token must run right up to it, so typing elsewhere in the text
 * doesn't reopen suggestions for an earlier mention.
 */
export function mentionQueryAt(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const m = /(^|[\s(\[{"'])@([A-Za-z0-9][A-Za-z0-9_.\-']{0,23})$/.exec(before);
  if (!m) return null;
  return { start: m.index + m[1].length, query: m[2] };
}
