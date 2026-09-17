"use client";

// A start/sit poll: tap an option to vote (or change your vote); every option shows its
// share. Results are always visible — the point is to see what the room thinks.

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { UserAvatar } from "@/components/UserAvatar";
import { UserLink } from "@/components/UserLink";
import { revealPollVoters, votePoll } from "@/lib/actions/polls";
import type { PollView, PollVoters } from "@/lib/queries/threads";

type Props = {
  poll: PollView;
  isSignedIn: boolean;
  compact?: boolean;
  /** Staff: offers the per-voter breakdown (DESIGN_NOTES §11). The action checks the role again. */
  canReveal?: boolean;
};

export function PollCard({ poll: initial, isSignedIn, compact = false, canReveal = false }: Props) {
  const [poll, setPoll] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [voters, setVoters] = useState<PollVoters | null>(null);
  const [revealing, startReveal] = useTransition();
  const router = useRouter();
  const pathname = usePathname();

  function reveal() {
    if (voters) {
      setVoters(null);
      return;
    }
    startReveal(async () => {
      const result = await revealPollVoters(poll.id);
      if (result.ok) setVoters(result.voters);
      else setError(result.error);
    });
  }

  function vote(optionId: string) {
    if (!isSignedIn) {
      router.push(`/welcome?next=${encodeURIComponent(pathname)}`);
      return;
    }
    if (optionId === poll.viewerOptionId) return;
    // Optimistic: move the viewer's vote, then trust the server's counts.
    const previous = poll;
    setPoll({
      ...poll,
      total: poll.total + (poll.viewerOptionId ? 0 : 1),
      viewerOptionId: optionId,
      options: poll.options.map((o) => ({ ...o, votes: o.votes + (o.id === optionId ? 1 : 0) - (o.id === poll.viewerOptionId ? 1 : 0) })),
    });
    setError(null);
    startTransition(async () => {
      const result = await votePoll(poll.id, optionId);
      if (result.ok) setPoll(result.poll);
      else {
        setPoll(previous);
        setError(result.error);
      }
    });
  }

  const leader = Math.max(0, ...poll.options.map((o) => o.votes));
  return (
    <div className={compact ? "mt-2" : "mt-4"}>
      {!compact && <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">📊 Start/sit poll · {poll.total} {poll.total === 1 ? "vote" : "votes"}</div>}
      <ul className="space-y-1.5">
        {poll.options.map((o) => {
          const pct = poll.total ? Math.round((o.votes / poll.total) * 100) : 0;
          const mine = o.id === poll.viewerOptionId;
          const leading = poll.total > 0 && o.votes === leader;
          return (
            <li key={o.id}>
              <button
                type="button"
                disabled={pending}
                onClick={() => vote(o.id)}
                aria-pressed={mine}
                className={`relative w-full overflow-hidden rounded-lg border px-3 text-left text-sm transition-colors ${compact ? "py-1" : "py-1.5"} ${
                  mine ? "border-accent" : "border-edge hover:border-accent"
                }`}
              >
                <span className={`absolute inset-y-0 left-0 ${mine ? "bg-accent-soft" : "bg-hover"}`} style={{ width: `${pct}%` }} aria-hidden="true" />
                <span className="relative flex items-center gap-2">
                  <span className={`min-w-0 flex-1 truncate ${leading ? "font-semibold" : ""}`}>
                    {o.playerId && !compact ? (
                      <Link href={`/players/${o.playerId}`} onClick={(e) => e.stopPropagation()} className="hover:underline">
                        {o.label}
                      </Link>
                    ) : (
                      o.label
                    )}
                    {mine && <span className="ml-2 text-xs font-medium text-accent">your pick</span>}
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-muted">
                    {pct}%{!compact && ` · ${o.votes}`}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {error && (
        <p role="alert" className="mt-1 text-xs text-danger">
          {error}
        </p>
      )}
      {!compact && !isSignedIn && <p className="mt-1 text-xs text-muted">Sign in to vote.</p>}
      {canReveal && !compact && (
        <div className="mt-2">
          <button type="button" onClick={reveal} disabled={revealing} className="text-xs text-muted underline-offset-2 hover:text-fg hover:underline disabled:opacity-60">
            {voters ? "Hide who voted" : revealing ? "Loading…" : "🛠 Who voted (staff only)"}
          </button>
          {voters && (
            <ul className="mt-1.5 space-y-1.5 rounded-lg border border-edge bg-hover/40 p-2 text-xs">
              {voters.options.map((o) => (
                <li key={o.id}>
                  <span className="font-medium">{o.label}</span>
                  <span className="text-muted"> · {o.voters.length}</span>
                  {o.voters.length > 0 && (
                    <span className="ml-1 inline-flex flex-wrap gap-x-2 gap-y-1">
                      {o.voters.map((v) => (
                        <UserLink key={v.id} userId={v.id} className="inline-flex items-center gap-1 text-fg hover:underline">
                          <UserAvatar name={v.username} avatarUrl={v.avatarUrl} size={14} />
                          {v.username}
                        </UserLink>
                      ))}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
