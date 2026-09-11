"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { voteBracketMatch } from "@/lib/actions/league-winner";
import type { BracketMatchView, BracketSide } from "@/lib/queries/league-winner";

type Props = {
  match: BracketMatchView;
  /** This match belongs to the round that's taking votes right now. */
  isLive: boolean;
  isSignedIn: boolean;
};

/**
 * One head-to-head. Two big tap targets side by side; tap one to vote (or switch). Shows the
 * running tally and, once the round is decided, who advanced.
 */
export function BracketMatchCard({ match, isLive, isSignedIn }: Props) {
  const [vote, setVote] = useState<string | null>(match.viewerVote);
  const [home, setHome] = useState(match.home);
  const [away, setAway] = useState(match.away);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const pathname = usePathname();

  if (!home || !away) {
    return (
      <div className="rounded-xl border border-dashed border-edge px-4 py-6 text-center text-sm text-muted">
        Waiting on the previous round.
      </div>
    );
  }

  const total = home.votes + away.votes;
  const homeShare = total === 0 ? 0.5 : home.votes / total;

  function choose(side: BracketSide) {
    if (!isLive || pending) return;
    if (!isSignedIn) {
      router.push(`/welcome?next=${encodeURIComponent(pathname)}`);
      return;
    }
    if (vote === side.player.id) return;

    // Optimistic: move the viewer's vote (and one tally) before the server confirms.
    const previous = { vote, home, away };
    const delta = (s: BracketSide) => (s.player.id === side.player.id ? 1 : s.player.id === vote ? -1 : 0);
    setError(null);
    setVote(side.player.id);
    setHome((h) => h && { ...h, votes: h.votes + delta(h) });
    setAway((a) => a && { ...a, votes: a.votes + delta(a) });
    startTransition(async () => {
      const result = await voteBracketMatch(match.id, side.player.id);
      if (!result.ok) {
        setVote(previous.vote);
        setHome(previous.home);
        setAway(previous.away);
        setError(result.error);
      } else {
        router.refresh();
      }
    });
  }

  return (
    <div className="rounded-xl border border-edge bg-card p-3">
      <div className="grid grid-cols-2 gap-2">
        <SideButton side={home} onPick={() => choose(home)} {...sideState(home, vote, match.winnerPlayerId, isLive)} pending={pending} />
        <SideButton side={away} onPick={() => choose(away)} {...sideState(away, vote, match.winnerPlayerId, isLive)} pending={pending} />
      </div>

      {/* Tally bar: home's share fills from the left, away's from the right; empty until someone votes. */}
      <div className="mt-2 flex items-center gap-2 text-xs tabular-nums text-muted">
        <span className="w-8">{home.votes}</span>
        <div className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-hover">
          {total > 0 && (
            <>
              <div className="bg-accent transition-[width]" style={{ width: `${homeShare * 100}%` }} />
              <div className="flex-1 bg-muted/50" />
            </>
          )}
        </div>
        <span className="w-8 text-right">{away.votes}</span>
      </div>

      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

type SideState = { chosen: boolean; won: boolean; lost: boolean; tappable: boolean };

function sideState(side: BracketSide, vote: string | null, winnerId: string | null, isLive: boolean): SideState {
  return {
    chosen: vote === side.player.id,
    won: winnerId === side.player.id,
    lost: winnerId !== null && winnerId !== side.player.id,
    tappable: isLive,
  };
}

function SideButton({
  side,
  onPick,
  chosen,
  won,
  lost,
  tappable,
  pending,
}: SideState & { side: BracketSide; onPick: () => void; pending: boolean }) {
  const { player } = side;
  const ring = won
    ? "border-accent bg-accent-soft/40"
    : chosen
      ? "border-accent"
      : "border-edge";
  const content = (
    <>
      <PlayerAvatar name={player.name} photoUrl={player.photoUrl} size={40} injuryStatus={player.injuryStatus} className="shrink-0" />
      <div className="min-w-0">
        <div className="text-sm font-semibold leading-tight">
          <span className="mr-1 text-xs font-medium text-muted">#{side.seed}</span>
          {player.name}
        </div>
        <div className="text-xs text-muted">
          {player.position} · {player.team ?? "FA"}
        </div>
        <div className="mt-0.5 text-xs">
          {won && <span className="font-medium text-accent">✓ Advances</span>}
          {!won && chosen && <span className="font-medium text-accent">Your vote</span>}
          {!won && !chosen && tappable && <span className="text-muted">Tap to vote</span>}
        </div>
      </div>
    </>
  );

  const className = `flex min-h-[72px] w-full items-center gap-2 rounded-lg border p-2 text-left transition-colors ${ring} ${
    lost ? "opacity-50" : ""
  } ${tappable ? "hover:border-accent active:bg-hover" : ""} disabled:opacity-60`;

  if (!tappable) {
    return (
      <Link href={`/players/${player.id}`} className={className}>
        {content}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onPick} disabled={pending} aria-pressed={chosen} className={className}>
      {content}
    </button>
  );
}
