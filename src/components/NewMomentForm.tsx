"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useActionState, useState } from "react";
import { MentionTextarea } from "@/components/MentionTextarea";
import { MomentMedia } from "@/components/MomentMedia";
import { PlayerTagPicker, type TagPlayer } from "@/components/PlayerTagPicker";
import { TeamTagPicker, type TagTeam } from "@/components/TeamTagPicker";
import { CommunityPicker, type PickCommunity } from "@/components/CommunityPicker";
import { createMoment, type MomentFormState } from "@/lib/actions/threads";
import { normalizeMediaUrl } from "@/lib/media";
import { MOMENT_BODY_MAX } from "@/lib/validation";

type Props = {
  /** The page's player — fixed as the first tag. Null on the homepage. */
  player: TagPlayer | null;
  /** The page's NFL team — fixed as the first team tag (a team page). */
  team?: TagTeam | null;
  /** The community being posted from — fixed (a community page). */
  community?: PickCommunity | null;
  isSignedIn: boolean;
  /** Start open (the Moments feed leads with the box, Twitter-style) or behind a prompt. */
  defaultOpen?: boolean;
};

/**
 * The Moment composer: a short box with a live character count, an optional GIF/image
 * link (previewed only when it's from an allowed host — the same rule the server applies,
 * so a link that won't embed is obvious before posting), player tags, and a Highlight tag.
 * No title: Moments are reactions, not topics (DESIGN_NOTES §14).
 */
export function NewMomentForm({ player, team = null, community = null, isSignedIn, defaultOpen = false }: Props) {
  const [open, setOpen] = useState(defaultOpen);
  const pathname = usePathname();
  const [state, action, pending] = useActionState<MomentFormState, FormData>(createMoment.bind(null, player?.id ?? null), {});
  const [body, setBody] = useState(state.values?.body ?? "");
  const [media, setMedia] = useState(state.values?.mediaUrl ?? "");
  const preview = normalizeMediaUrl(media);
  const remaining = MOMENT_BODY_MAX - body.length;

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mb-4 w-full rounded-xl border border-edge bg-card px-4 py-3 text-left text-sm text-muted transition-colors hover:border-accent hover:text-fg"
      >
        What just happened{player ? ` with ${player.name}` : team ? ` with the ${team.nickname}` : ""}?
      </button>
    );
  }

  if (!isSignedIn) {
    return (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-edge bg-card p-4">
        <p className="text-sm text-muted">You need an account to post a moment — reading is always open.</p>
        <Link href={`/welcome?next=${encodeURIComponent(pathname)}`} className="rounded-lg bg-accent px-4 py-1.5 text-sm font-medium text-accent-fg hover:opacity-90">
          Sign in or sign up
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="mb-4 space-y-2 rounded-xl border border-accent bg-card p-4">
      <MentionTextarea
        name="body"
        rows={3}
        required
        autoFocus={!defaultOpen}
        maxLength={MOMENT_BODY_MAX}
        value={body}
        onValueChange={setBody}
        placeholder={player ? `What just happened with ${player.name}?` : "What just happened?"}
        className="w-full resize-y rounded-lg border border-edge bg-bg px-3 py-2 text-[15px] outline-none placeholder:text-muted focus:border-accent"
      />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <input
          name="mediaUrl"
          type="url"
          inputMode="url"
          value={media}
          onChange={(e) => setMedia(e.target.value)}
          placeholder="GIF or image link (Giphy, Tenor, Imgur, Reddit, X)"
          className="min-w-0 flex-1 rounded-lg border border-edge bg-bg px-3 py-1.5 text-sm outline-none placeholder:text-muted focus:border-accent"
        />
        <label className="flex cursor-pointer items-center gap-1.5 text-sm">
          <input name="isHighlight" type="checkbox" className="accent-[var(--accent)]" />
          🎬 Highlight
        </label>
        <span className={`ml-auto text-xs tabular-nums ${remaining < 20 ? "text-danger" : "text-muted"}`} aria-live="polite">
          {remaining}
        </span>
      </div>
      {media.trim() && !preview && (
        <p className="text-xs text-danger">That link won&apos;t embed — paste a direct GIF/image link from an allowed host, or leave it out.</p>
      )}
      {preview && <MomentMedia url={preview} />}
      <PlayerTagPicker fixed={player} emptyLabel={team || community ? "no particular player" : undefined} />
      <TeamTagPicker fixed={team} />
      <CommunityPicker fixed={community} />
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
      <div className="flex items-center justify-end gap-2">
        {!defaultOpen && (
          <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-3 py-1.5 text-sm text-muted hover:bg-hover hover:text-fg">
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={pending || body.trim().length === 0}
          className="rounded-lg bg-accent px-4 py-1.5 text-sm font-medium text-accent-fg hover:opacity-90 disabled:opacity-60"
        >
          {pending ? "Posting…" : "Post moment"}
        </button>
      </div>
    </form>
  );
}
