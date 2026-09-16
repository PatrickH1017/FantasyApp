"use client";

// The language filter's queue, in the mod room beside Open and Resolved. Refused attempts
// sit at the top — a blocked threat still needs a person to look at it — and each item
// carries the three answers a moderator actually has: leave it, take the post down, or
// suspend the account. Clearing removes the row, because the queue is what's outstanding
// rather than a log.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ConfirmButton } from "@/components/ConfirmButton";
import { RelativeTime } from "@/components/RelativeTime";
import { RoleBadge } from "@/components/ModerationControls";
import { clearContentFlag, deleteComment, deleteThread, reinstateContentFlag, setBanned } from "@/lib/actions/moderation";
import { canBan, canDelete, type Actor } from "@/lib/permissions";
import type { ContentFlagView } from "@/lib/queries/mods";

const KIND_LABEL: Record<ContentFlagView["kind"], string> = {
  THREAD: "post",
  COMMENT: "comment",
  PROFILE: "profile",
  FANTASY: "league",
};

export function FlagQueue({ flags, actor }: { flags: ContentFlagView[]; actor: Actor }) {
  if (flags.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-edge px-4 py-8 text-center text-sm text-muted">
        Nothing waiting. Ordinary language and trash talk never land here — only slurs, serious
        disrespect, and blatant threats do.
      </p>
    );
  }
  return (
    <ul className="space-y-3">
      {flags.map((flag) => (
        <FlagCard key={flag.id} flag={flag} actor={actor} />
      ))}
    </ul>
  );
}

function FlagCard({ flag, actor }: { flag: ContentFlagView; actor: Actor }) {
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const blocked = flag.action === "BLOCKED";

  // A refused post was never written, so there's nothing to take down — only the account to
  // act on. Profile and league flags point at no post either.
  const removable = flag.targetId !== null && (flag.kind === "THREAD" || flag.kind === "COMMENT");
  const author = flag.author;
  const canRemove = removable && canDelete(actor, author?.id ?? null);
  const canSuspend = author !== null && !author.bannedAt && canBan(actor, { id: author.id, role: author.role });

  function run(work: () => Promise<{ ok: boolean; error?: string }>, optimistic: boolean) {
    setError(null);
    if (optimistic) setDone(true);
    startTransition(async () => {
      const result = await work();
      if (!result.ok) {
        setDone(false);
        setError(result.error ?? "That didn't work.");
      } else {
        router.refresh();
      }
    });
  }

  if (done && !error) return null;

  return (
    <li className={`rounded-xl border bg-card p-3 ${blocked ? "border-danger/50" : "border-edge"}`}>
      <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
        <span
          className={`rounded-md px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide ${
            blocked ? "bg-danger/15 text-danger" : "bg-hover text-muted"
          }`}
        >
          {blocked ? "refused" : "posted"}
        </span>
        <span>{KIND_LABEL[flag.kind]}</span>
        <span aria-hidden="true">·</span>
        {author ? (
          <span className="inline-flex items-center gap-1">
            <Link href={`/u/${author.id}`} className="font-medium text-fg hover:underline">
              {author.username}
            </Link>
            <RoleBadge role={author.role} />
            {author.bannedAt && (
              <span className="rounded bg-hover px-1 py-px text-[10px] font-semibold uppercase tracking-wide text-danger">suspended</span>
            )}
          </span>
        ) : (
          <span>deleted user</span>
        )}
        <span aria-hidden="true">·</span>
        <RelativeTime date={flag.createdAt} />
      </div>

      <p className="whitespace-pre-wrap rounded-lg bg-hover px-3 py-2 text-sm">{flag.excerpt}</p>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs">
        <span className="text-muted">
          matched: <span className="font-mono text-fg">{flag.terms.join(", ")}</span>
        </span>
        {flag.path && (
          <Link href={flag.path} className="text-accent hover:underline">
            Open it →
          </Link>
        )}

        <span className="ml-auto flex flex-wrap items-center gap-2">
          {canRemove && (
            <ConfirmButton
              question={`Delete this ${KIND_LABEL[flag.kind]}?`}
              detail="It comes down for everyone, and this item leaves the queue with it."
              confirmLabel="Delete"
              danger
              disabled={pending}
              className="rounded-lg border border-edge px-2.5 py-1 font-medium text-danger hover:border-danger disabled:opacity-60"
              onConfirm={() =>
                run(
                  () => (flag.kind === "THREAD" ? deleteThread(flag.targetId!) : deleteComment(flag.targetId!)),
                  true,
                )
              }
            >
              Delete {KIND_LABEL[flag.kind]}
            </ConfirmButton>
          )}
          {canSuspend && (
            <ConfirmButton
              question={`Suspend ${author.username}?`}
              detail="They're signed out everywhere and can't post, vote or sign in. Their content stays up — take it down separately if it should go."
              confirmLabel="Suspend"
              danger
              disabled={pending}
              className="rounded-lg border border-edge px-2.5 py-1 font-medium text-danger hover:border-danger disabled:opacity-60"
              onConfirm={() => run(() => setBanned(author.id, true), false)}
            >
              Suspend author
            </ConfirmButton>
          )}
          {flag.reinstatable && (
            <ConfirmButton
              question={`Post this ${KIND_LABEL[flag.kind]} after all?`}
              detail="The filter refused it, so it was never written. This writes it now, under the author's own name."
              confirmLabel="Post it"
              disabled={pending}
              className="rounded-lg border border-edge px-2.5 py-1 font-medium text-accent hover:border-accent disabled:opacity-60"
              onConfirm={() => run(() => reinstateContentFlag(flag.id), true)}
            >
              Post it anyway
            </ConfirmButton>
          )}
          <ConfirmButton
            question="Clear this?"
            detail={
              blocked
                ? "The post stays refused and the account is untouched — the item just leaves the queue for good."
                : "Nothing happens to the post or the account — the item just leaves the queue for good."
            }
            confirmLabel="Clear"
            disabled={pending}
            className="rounded-lg border border-edge px-2.5 py-1 font-medium hover:border-accent disabled:opacity-60"
            onConfirm={() => run(() => clearContentFlag(flag.id), true)}
          >
            {pending ? "Working…" : "No action needed"}
          </ConfirmButton>
        </span>
      </div>
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </li>
  );
}
