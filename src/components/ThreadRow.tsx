import Link from "next/link";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { TeamLogo } from "@/components/TeamLogo";
import { UserAvatar } from "@/components/UserAvatar";
import { UserLink } from "@/components/UserLink";
import { VoteButtons } from "@/components/VoteButtons";
import { RelativeTime } from "@/components/RelativeTime";
import { DeleteButton, RoleBadge, UserBadges } from "@/components/ModerationControls";
import { PinButton } from "@/components/PinButton";
import { StaffPinButton } from "@/components/StaffPinButton";
import { pinKey, type PinScope } from "@/lib/pins";
import { MomentMedia } from "@/components/MomentMedia";
import { MentionText } from "@/components/MentionText";
import { plural } from "@/lib/format";
import { SITE } from "@/lib/site";
import { canDelete, canModerate, type Actor } from "@/lib/permissions";
import type { ThreadSummary } from "@/lib/queries/threads";
import { SEED_FLAIR, type SeedKind } from "@/lib/seed-kinds";
import { threadPath } from "@/lib/thread-path";

type Props = {
  thread: ThreadSummary;
  isSignedIn: boolean;
  /** Show "in <player>" — for lists that span players (profiles, the following feed). */
  showPlayer?: boolean;
  /** Who's looking. When they may delete this thread, a "delete" link appears in the meta line. */
  viewer?: Actor;
  /** The page this row is on, when staff may pin the post to it. */
  pinScope?: PinScope;
};

export function ThreadRow({ thread, isSignedIn, showPlayer = false, viewer = null, pinScope }: Props) {
  return (
    <li className="flex gap-2 px-2 py-2.5 sm:px-3">
      <VoteButtons
        threadId={thread.id}
        score={thread.score}
        viewerVote={thread.viewerVote}
        isSignedIn={isSignedIn}
      />
      <div className="min-w-0 flex-1 pt-1">
        {thread.moment ? (
          <>
            {/* A Moment leads with its text — there is no title. The whole text links to the
                page with its comments; the media below is a plain picture. */}
            <Link href={threadPath(thread)} className="block whitespace-pre-wrap text-[15px] leading-snug hover:underline">
              {/* Marked, not linked: the whole body is already a link to the moment. */}
              <MentionText text={thread.moment.body} mentions={thread.mentions} linked={false} />
            </Link>
            {thread.moment.mediaUrl && <MomentMedia url={thread.moment.mediaUrl} />}
          </>
        ) : (
          <Link href={threadPath(thread)} className="group block">
            <span className="block font-medium leading-snug group-hover:underline">{thread.title}</span>
            {/* The body, cut off at the fold: two lines, however many characters that is. */}
            {thread.excerpt && <span className="mt-0.5 line-clamp-2 whitespace-pre-line text-sm text-muted">{thread.excerpt}</span>}
          </Link>
        )}
        <ThreadMeta thread={thread} showPlayer={showPlayer}>
          {viewer && thread.author?.id === viewer.id && (
            <>
              <span aria-hidden="true">·</span>
              <PinButton threadId={thread.id} pinned={thread.pinnedAt !== null} />
            </>
          )}
          {pinScope && canModerate(viewer) && (
            <>
              <span aria-hidden="true">·</span>
              <StaffPinButton threadId={thread.id} scope={pinScope} pinned={thread.staffPinKeys.includes(pinKey(pinScope))} />
            </>
          )}
          {canDelete(viewer, thread.author?.id ?? null) && (
            <>
              <span aria-hidden="true">·</span>
              <DeleteButton kind="thread" id={thread.id} />
            </>
          )}
        </ThreadMeta>
      </div>
    </li>
  );
}

export function ThreadMeta({
  thread,
  showPlayer = false,
  children,
}: {
  thread: ThreadSummary;
  showPlayer?: boolean;
  /** Extra trailing items (e.g. a delete link). */
  children?: React.ReactNode;
}) {
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
      <AuthorLabel thread={thread} />
      {thread.isHighlight && <HighlightPill />}
      {showPlayer && (thread.players.length > 0 || thread.teams.length > 0) && (
        <>
          <span>in</span>
          <span className="inline-flex flex-wrap gap-x-1">
            {thread.players.slice(0, 3).map((p, i) => (
              <span key={p.id} className="inline-flex items-center gap-1">
                <PlayerAvatar name={p.name} photoUrl={p.photoUrl} size={18} />
                <Link href={`/players/${p.id}`} className="font-medium text-fg hover:underline">
                  {p.name}
                </Link>
                {(i < Math.min(thread.players.length, 3) - 1 || thread.teams.length > 0) && ","}
              </span>
            ))}
            {thread.players.length > 3 && <span>+{thread.players.length - 3} more{thread.teams.length > 0 && ","}</span>}
            {thread.teams.map((t, i) => (
              <span key={t.id} className="inline-flex items-center gap-1">
                <TeamLogo team={t} size={18} />
                <Link href={`/teams/${t.id}`} className="font-medium text-fg hover:underline">
                  {t.nickname}
                </Link>
                {i < thread.teams.length - 1 && ","}
              </span>
            ))}
          </span>
        </>
      )}
      {showPlayer && thread.community && (
        <Link href={`/c/${thread.community.slug}`} className="rounded bg-accent-soft px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-accent hover:underline" title={thread.community.name}>
          c/{thread.community.slug}
        </Link>
      )}
      {showPlayer && thread.players.length === 0 && thread.teams.length === 0 && !thread.community && !thread.isSystemSeeded && <span className="rounded bg-hover px-1 py-px text-[10px] font-bold uppercase tracking-wide">General</span>}
      {thread.pinnedAt && (
        <span title="Pinned to the author's profile" className="rounded bg-accent-soft px-1 py-px text-[10px] font-bold uppercase tracking-wide text-accent">
          📌 Pinned
        </span>
      )}
      <span aria-hidden="true">·</span>
      <RelativeTime date={thread.createdAt} />
      <span aria-hidden="true">·</span>
      <Link href={threadPath(thread)} className="hover:underline">
        {plural(thread.commentCount, "comment")}
      </Link>
      {thread.poll && (
        <>
          <span aria-hidden="true">·</span>
          <Link href={threadPath(thread)} className="hover:underline">
            📊 poll · {plural(thread.poll.total, "vote")}
          </Link>
        </>
      )}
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
      {children}
    </div>
  );
}

/**
 * Flair for a seeded thread: says what kind of update it is and, for the event kinds,
 * that it came from the data feeds ("Official · Injury") rather than a user.
 */
export function SeedFlair({ kind }: { kind: SeedKind | null }) {
  const flair = kind ? SEED_FLAIR[kind] : null;
  if (!flair) {
    return (
      <span className="rounded bg-accent-soft px-1 py-px text-[10px] font-bold uppercase tracking-wide text-accent">
        auto
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1 rounded px-1.5 py-px text-[10px] font-bold uppercase tracking-wide ${flair.className}`}
    >
      <span aria-hidden="true">{flair.icon}</span>
      {flair.label}
    </span>
  );
}

/** The poster's own "this is a highlight" tag — same visual family as the seed-kind flair. */
export function HighlightPill() {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-amber-900 dark:bg-amber-900/50 dark:text-amber-100">
      🎬 Highlight
    </span>
  );
}

function AuthorLabel({ thread }: { thread: ThreadSummary }) {
  if (thread.isSystemSeeded) {
    return (
      <span className="inline-flex items-center gap-1.5">
        <SeedFlair kind={thread.seedKind} />
        <span>{SITE.name} bot</span>
      </span>
    );
  }
  if (!thread.author) return <span>deleted user</span>;
  return (
    <span className="inline-flex items-center gap-1">
      {/* Avatar and name are one link, so hovering the picture previews the profile too;
          the underline is kept to the name (see UserMenu for why). */}
      <UserLink userId={thread.author.id} className="group inline-flex items-center gap-1 font-medium text-fg">
        <UserAvatar name={thread.author.username} avatarUrl={thread.author.avatarUrl} size={18} />
        <span className="group-hover:underline">{thread.author.username}</span>
      </UserLink>
      <RoleBadge role={thread.author.role} />
      <UserBadges badges={thread.author.badges} />
    </span>
  );
}
