import Link from "next/link";
import { VoteButtons } from "@/components/VoteButtons";
import { RelativeTime } from "@/components/RelativeTime";
import { RoleBadge } from "@/components/ModerationControls";
import { plural } from "@/lib/format";
import type { ThreadSummary } from "@/lib/queries/threads";

type Props = {
  thread: ThreadSummary;
  isSignedIn: boolean;
  /** Show "in <player>" — for lists that span players (profiles, the following feed). */
  showPlayer?: boolean;
};

export function ThreadRow({ thread, isSignedIn, showPlayer = false }: Props) {
  return (
    <li className="flex gap-2 px-2 py-2.5 sm:px-3">
      <VoteButtons
        threadId={thread.id}
        score={thread.score}
        viewerVote={thread.viewerVote}
        isSignedIn={isSignedIn}
      />
      <div className="min-w-0 flex-1 pt-1">
        <Link
          href={`/players/${thread.playerId}/threads/${thread.id}`}
          className="block font-medium leading-snug hover:underline"
        >
          {thread.title}
        </Link>
        <ThreadMeta thread={thread} showPlayer={showPlayer} />
      </div>
    </li>
  );
}

export function ThreadMeta({
  thread,
  showPlayer = false,
}: {
  thread: ThreadSummary;
  showPlayer?: boolean;
}) {
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
      <AuthorLabel thread={thread} />
      {showPlayer && (
        <>
          <span>in</span>
          <Link href={`/players/${thread.playerId}`} className="font-medium text-fg hover:underline">
            {thread.player.name}
          </Link>
        </>
      )}
      <span aria-hidden="true">·</span>
      <RelativeTime date={thread.createdAt} />
      <span aria-hidden="true">·</span>
      <Link
        href={`/players/${thread.playerId}/threads/${thread.id}`}
        className="hover:underline"
      >
        {plural(thread.commentCount, "comment")}
      </Link>
      {thread.sourceUrl && (
        <>
          <span aria-hidden="true">·</span>
          <a
            href={thread.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:underline"
          >
            source ↗
          </a>
        </>
      )}
    </div>
  );
}

function AuthorLabel({ thread }: { thread: ThreadSummary }) {
  if (thread.isSystemSeeded) {
    return (
      <span className="inline-flex items-center gap-1">
        <span className="rounded bg-accent-soft px-1 py-px text-[10px] font-bold uppercase tracking-wide text-accent">
          auto
        </span>
        LeagueWinner bot
      </span>
    );
  }
  if (!thread.author) return <span>deleted user</span>;
  return (
    <span className="inline-flex items-center gap-1">
      <Link href={`/u/${thread.author.id}`} className="font-medium text-fg hover:underline">
        {thread.author.displayName}
      </Link>
      <RoleBadge role={thread.author.role} />
    </span>
  );
}
