"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useActionState, useState } from "react";
import { MentionTextarea } from "@/components/MentionTextarea";
import { PlayerTagPicker, type TagPlayer } from "@/components/PlayerTagPicker";
import { PollEditor } from "@/components/PollEditor";
import { TeamTagPicker, type TagTeam } from "@/components/TeamTagPicker";
import { CommunityPicker, type PickCommunity } from "@/components/CommunityPicker";
import { createPost, createThread, type ThreadFormState } from "@/lib/actions/threads";
import { THREAD_BODY_MAX, THREAD_TITLE_MAX } from "@/lib/validation";

type Props = {
  /** The page's player — fixed as the post's first tag. Null on the homepage: a general post unless players are tagged. */
  player: TagPlayer | null;
  /** The page's NFL team — fixed as the post's first team tag (a team page). */
  team?: TagTeam | null;
  /** The community being posted from — fixed (a community page). */
  community?: PickCommunity | null;
  isSignedIn: boolean;
  /** The collapsed prompt. Tiny (a "+ New post" pill) on the homepage. */
  variant?: "wide" | "pill";
};

export function NewThreadForm({ player, team = null, community = null, isSignedIn, variant = "wide" }: Props) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const [state, action, pending] = useActionState<ThreadFormState, FormData>(player ? createThread.bind(null, player.id) : createPost, {});

  if (!open) {
    return variant === "pill" ? (
      <button type="button" onClick={() => setOpen(true)} className="rounded-full border border-edge bg-card px-2.5 py-0.5 text-xs font-medium text-muted hover:border-accent hover:text-fg">
        + New post
      </button>
    ) : (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mb-4 w-full rounded-xl border border-edge bg-card px-4 py-3 text-left text-sm text-muted transition-colors hover:border-accent hover:text-fg"
      >
        Start a thread {community ? `in c/${community.slug}` : `about ${player?.name ?? (team ? `the ${team.nickname}` : "anything")}`}…
      </button>
    );
  }

  if (!isSignedIn) {
    return (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-edge bg-card p-4">
        <p className="text-sm text-muted">You need an account to post — reading is always open.</p>
        <Link href={`/welcome?next=${encodeURIComponent(pathname)}`} className="rounded-lg bg-accent px-4 py-1.5 text-sm font-medium text-accent-fg hover:opacity-90">
          Sign in or sign up
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="mb-4 space-y-2 rounded-xl border border-accent bg-card p-4">
      <input
        name="title"
        type="text"
        required
        autoFocus
        maxLength={THREAD_TITLE_MAX}
        defaultValue={state.values?.title}
        placeholder={player ? "Title — e.g. Start him over Jacobs this week?" : "Title — e.g. Who are you taking #1 overall?"}
        className="w-full rounded-lg border border-edge bg-bg px-3 py-2 text-sm font-medium outline-none placeholder:font-normal placeholder:text-muted focus:border-accent"
      />
      <MentionTextarea
        name="body"
        rows={4}
        maxLength={THREAD_BODY_MAX}
        defaultValue={state.values?.body}
        placeholder="Context, links, your take (optional) — @ to mention someone"
        className="w-full resize-y rounded-lg border border-edge bg-bg px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-accent"
      />
      <PlayerTagPicker fixed={player} emptyLabel={team || community ? "no particular player" : undefined} />
      <TeamTagPicker fixed={team} />
      <CommunityPicker fixed={community} />
      <PollEditor player={player} />
      <label className="flex w-fit cursor-pointer items-center gap-1.5 text-sm">
        <input name="isHighlight" type="checkbox" className="accent-[var(--accent)]" />
        🎬 Highlight — this post is about a play or a clip
      </label>
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
      <div className="flex items-center justify-end gap-2">
        <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-3 py-1.5 text-sm text-muted hover:bg-hover hover:text-fg">
          Cancel
        </button>
        <button type="submit" disabled={pending} className="rounded-lg bg-accent px-4 py-1.5 text-sm font-medium text-accent-fg hover:opacity-90 disabled:opacity-60">
          {pending ? "Posting…" : "Post thread"}
        </button>
      </div>
    </form>
  );
}
