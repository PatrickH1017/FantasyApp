import { ThreadRow } from "@/components/ThreadRow";
import type { Actor } from "@/lib/permissions";
import type { ThreadSummary } from "@/lib/queries/threads";
import type { PinScope } from "@/lib/pins";

type Props = {
  threads: ThreadSummary[];
  isSignedIn: boolean;
  emptyMessage?: string;
  /** Show "in <player>" on each row — for lists that span players. */
  showPlayer?: boolean;
  /** Who's looking — enables per-row delete for authors, mods and the admin. */
  viewer?: Actor;
  /** The page this list is on, when staff may pin posts to it (DESIGN_NOTES §11). */
  pinScope?: PinScope;
};

export function ThreadList({
  threads,
  isSignedIn,
  emptyMessage = "No threads yet.",
  showPlayer = false,
  viewer = null,
  pinScope,
}: Props) {
  if (threads.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-edge px-4 py-8 text-center text-sm text-muted">
        {emptyMessage}
      </p>
    );
  }
  return (
    <ul className="divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
      {threads.map((t) => (
        <ThreadRow key={t.id} thread={t} isSignedIn={isSignedIn} showPlayer={showPlayer} viewer={viewer} pinScope={pinScope} />
      ))}
    </ul>
  );
}
