"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useDeferredValue, useMemo, useState, useTransition } from "react";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { clearLeagueWinnerPick, setLeagueWinnerPick } from "@/lib/actions/league-winner";
import type { PlayerSummary } from "@/lib/queries/players";
import { POSITIONS } from "@/lib/teams";

type Props = {
  eligible: PlayerSummary[];
  currentPick: PlayerSummary | null;
  isSignedIn: boolean;
  isOpen: boolean;
  /** Last season's League Winner, if any — gets a quiet "reigning" marker in the list. */
  previousWinnerId?: string | null;
};

/** Make or change your one League Winner pick. Single-select over the eligible list. */
export function LeagueWinnerPicker({ eligible, currentPick, isSignedIn, isOpen, previousWinnerId = null }: Props) {
  const [pick, setPick] = useState<PlayerSummary | null>(currentPick);
  const [choosing, setChoosing] = useState(currentPick === null);
  const [query, setQuery] = useState("");
  const [position, setPosition] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const deferredQuery = useDeferredValue(query);
  const router = useRouter();
  const pathname = usePathname();

  const candidates = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    return eligible.filter((p) => {
      if (position && p.position !== position) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || (p.team ?? "").toLowerCase() === q;
    });
  }, [eligible, deferredQuery, position]);

  function choose(player: PlayerSummary) {
    if (!isSignedIn) {
      router.push(`/welcome?next=${encodeURIComponent(pathname)}`);
      return;
    }
    const previous = pick;
    setError(null);
    setPick(player);
    setChoosing(false);
    startTransition(async () => {
      const result = await setLeagueWinnerPick(player.id);
      if (!result.ok) {
        setPick(previous);
        setChoosing(previous === null);
        setError(result.error);
      } else {
        router.refresh();
      }
    });
  }

  function clear() {
    const previous = pick;
    setError(null);
    setPick(null);
    setChoosing(true);
    startTransition(async () => {
      const result = await clearLeagueWinnerPick();
      if (!result.ok) {
        setPick(previous);
        setChoosing(false);
        setError(result.error);
      } else {
        router.refresh();
      }
    });
  }

  if (!isOpen) {
    return pick ? (
      <PickCard player={pick} locked />
    ) : (
      <p className="rounded-xl border border-dashed border-edge px-4 py-6 text-center text-sm text-muted">
        Predictions are closed for this season.
      </p>
    );
  }

  if (!isSignedIn) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-edge bg-card p-4">
        <p className="text-sm text-muted">Sign in to lock in your League Winner pick.</p>
        <Link
          href={`/welcome?next=${encodeURIComponent(pathname)}`}
          className="rounded-lg bg-accent px-4 py-1.5 text-sm font-medium text-accent-fg hover:opacity-90"
        >
          Sign in or sign up
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {pick && !choosing && (
        <PickCard player={pick}>
          <button
            type="button"
            onClick={() => setChoosing(true)}
            disabled={pending}
            className="rounded-lg border border-edge bg-card px-3 py-1.5 text-sm font-medium hover:border-accent disabled:opacity-60"
          >
            Change
          </button>
          <button
            type="button"
            onClick={clear}
            disabled={pending}
            className="rounded-lg px-3 py-1.5 text-sm text-muted hover:text-danger disabled:opacity-60"
          >
            Remove
          </button>
        </PickCard>
      )}

      {choosing && (
        <div className="rounded-xl border border-accent bg-card p-4">
          <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
              placeholder="Search eligible players"
              className="flex-1 rounded-lg border border-edge bg-bg px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-accent"
            />
            <div className="flex gap-1" role="group" aria-label="Filter by position">
              {[null, ...POSITIONS].map((pos) => (
                <button
                  key={pos ?? "all"}
                  type="button"
                  onClick={() => setPosition(pos)}
                  aria-pressed={position === pos}
                  className={`rounded-full border px-3 py-1 text-xs font-medium ${
                    position === pos
                      ? "border-accent bg-accent text-accent-fg"
                      : "border-edge bg-card text-muted hover:text-fg"
                  }`}
                >
                  {pos ?? "All"}
                </button>
              ))}
            </div>
          </div>
          <ul className="max-h-96 divide-y divide-edge overflow-y-auto rounded-lg border border-edge">
            {candidates.slice(0, 60).map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => choose(p)}
                  disabled={pending}
                  className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-hover disabled:opacity-60"
                >
                  <PlayerAvatar name={p.name} photoUrl={p.photoUrl} size={30} injuryStatus={p.injuryStatus} />
                  <span className="text-sm font-medium">{p.name}</span>
                  {p.id === previousWinnerId && <ReigningTag />}
                  <span className="text-xs text-muted">
                    {p.position} · {p.team ?? "FA"}
                  </span>
                  <span className="ml-auto text-xs text-accent">pick →</span>
                </button>
              </li>
            ))}
            {candidates.length === 0 && (
              <li className="px-3 py-6 text-center text-sm text-muted">No eligible players match.</li>
            )}
            {candidates.length > 60 && (
              <li className="px-3 py-2 text-center text-xs text-muted">
                Showing 60 of {candidates.length} — narrow it down with search.
              </li>
            )}
          </ul>
          {pick && (
            <button
              type="button"
              onClick={() => setChoosing(false)}
              className="mt-2 text-xs text-muted hover:text-fg"
            >
              Keep {pick.name}
            </button>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

function PickCard({
  player,
  locked = false,
  children,
}: {
  player: PlayerSummary;
  locked?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-xl border border-accent bg-accent-soft/40 p-4">
      <PlayerAvatar name={player.name} photoUrl={player.photoUrl} size={56} injuryStatus={player.injuryStatus} />
      <div className="min-w-0 flex-1">
        <div className="text-xs font-semibold uppercase tracking-wide text-accent">
          {locked ? "Your pick (locked)" : "Your pick"}
        </div>
        <Link href={`/players/${player.id}`} className="text-lg font-bold hover:underline">
          {player.name}
        </Link>
        <div className="text-sm text-muted">
          {player.position} · {player.team ?? "FA"}
        </div>
      </div>
      {children && <div className="flex gap-2">{children}</div>}
    </div>
  );
}

/** Barely-there marker for last season's League Winner. */
export function ReigningTag() {
  return (
    <span className="text-[10px] text-muted" title="Last year's League Winner">
      🏆 last year
    </span>
  );
}
