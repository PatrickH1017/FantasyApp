import Link from "next/link";
import type { BracketMatchView, BracketSide, BracketView } from "@/lib/queries/league-winner";

/**
 * The whole bracket at a glance: one column per round, compact rows. Scrolls sideways on a
 * phone (the page itself never does). Voting happens in BracketMatchCard, not here.
 */
export function BracketOverview({ bracket }: { bracket: BracketView }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-edge bg-card">
      <div className="flex min-w-max gap-4 p-3">
        {bracket.rounds.map((round) => (
          <div key={round.round} className="flex w-44 flex-col">
            <div className="mb-2 flex items-baseline justify-between text-xs">
              <span className="font-semibold uppercase tracking-wide text-muted">{round.name}</span>
              {round.round === bracket.currentRound && (
                <span className="rounded bg-accent-soft px-1.5 py-px text-[11px] font-medium text-accent">live</span>
              )}
            </div>
            {/* Later rounds have fewer matches; spread them out so lines up roughly with their feeders. */}
            <div className="flex flex-1 flex-col justify-around gap-2">
              {round.matches.map((m) => (
                <MiniMatch key={m.id} match={m} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function MiniMatch({ match }: { match: BracketMatchView }) {
  return (
    <div className="divide-y divide-edge rounded-lg border border-edge text-xs">
      <MiniSide side={match.home} winnerId={match.winnerPlayerId} />
      <MiniSide side={match.away} winnerId={match.winnerPlayerId} />
    </div>
  );
}

function MiniSide({ side, winnerId }: { side: BracketSide | null; winnerId: string | null }) {
  if (!side) return <div className="px-2 py-1.5 text-muted">TBD</div>;
  const won = winnerId === side.player.id;
  const lost = winnerId !== null && !won;
  return (
    <Link
      href={`/players/${side.player.id}`}
      className={`flex items-center gap-1.5 px-2 py-1.5 hover:bg-hover ${won ? "font-semibold" : ""} ${lost ? "text-muted line-through decoration-edge" : ""}`}
    >
      <span className="w-4 shrink-0 text-[10px] text-muted">{side.seed}</span>
      <span className="min-w-0 flex-1 truncate">{side.player.name}</span>
      <span className="shrink-0 tabular-nums text-muted">{side.votes}</span>
    </Link>
  );
}
