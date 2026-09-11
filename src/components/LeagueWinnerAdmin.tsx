"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState, useTransition } from "react";
import {
  advanceLeagueWinnerBracket,
  cancelLeagueWinnerBracket,
  declareLeagueWinner,
  openSeason,
  setBracketRoundClose,
  setPredictionsState,
  startLeagueWinnerBracket,
  type AdminFormState,
} from "@/lib/actions/league-winner";
import { BRACKET_SIZES, DEFAULT_BRACKET_SIZE, DEFAULT_ROUND_DAYS, bracketSizeFor } from "@/lib/league-winner";
import type { SeasonView, PickStanding } from "@/lib/queries/league-winner";

const inputClass =
  "rounded-lg border border-edge bg-card px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-accent";
const buttonClass =
  "rounded-lg border border-edge bg-card px-3 py-1.5 text-sm font-medium disabled:opacity-60";

/** Turns a Date into the value a <input type="datetime-local"> wants (local time, no seconds). */
function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

type Props = {
  season: SeasonView | null;
  standings: PickStanding[];
  /** How many different players have at least one pick — sizes the bracket. */
  distinctPicked: number;
  suggestedYear: number;
  suggestedCloseAt: Date;
};

/** Admin-only controls: open a season, lock/reopen picks, run the bracket, crown the winner. */
export function LeagueWinnerAdmin({ season, standings, distinctPicked, suggestedYear, suggestedCloseAt }: Props) {
  const [openState, openAction, openPending] = useActionState<AdminFormState, FormData>(openSeason, {});
  const [bracketState, bracketAction, bracketPending] = useActionState<AdminFormState, FormData>(
    startLeagueWinnerBracket,
    {},
  );
  const [error, setError] = useState<string | null>(null);
  const [reopenAt, setReopenAt] = useState(toLocalInput(suggestedCloseAt));
  const [roundCloseAt, setRoundCloseAt] = useState(
    toLocalInput(season?.bracketRoundClosesAt ?? suggestedCloseAt),
  );
  const [maxSize, setMaxSize] = useState(DEFAULT_BRACKET_SIZE);
  const [winnerId, setWinnerId] = useState(standings[0]?.player.id ?? "");
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function run(fn: () => Promise<{ ok: true } | { ok: false; error: string }>, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    setError(null);
    startTransition(async () => {
      const result = await fn();
      if (!result.ok) setError(result.error);
      else router.refresh();
    });
  }

  const canOpenNew = !season || season.status === "COMPLETE";
  const inBracket = season?.status === "BRACKET";
  const effectiveSize = bracketSizeFor(distinctPicked, maxSize);

  return (
    <section className="rounded-xl border border-dashed border-accent bg-card p-4">
      <h2 className="text-sm font-semibold">Admin · run the season</h2>

      {canOpenNew && (
        <form action={openAction} className="mt-3 grid gap-3 sm:grid-cols-3">
          <label className="block text-xs text-muted">
            Season year
            <input name="year" type="number" defaultValue={suggestedYear} className={`${inputClass} mt-1 w-full`} />
          </label>
          <label className="block text-xs text-muted">
            Predictions close (your local time)
            <input
              name="predictionsCloseAt"
              type="datetime-local"
              defaultValue={toLocalInput(suggestedCloseAt)}
              className={`${inputClass} mt-1 w-full`}
            />
          </label>
          <label className="block text-xs text-muted">
            Eligible if outside preseason top…
            <input name="minRank" type="number" min={1} max={500} defaultValue={60} className={`${inputClass} mt-1 w-full`} />
          </label>
          <div className="flex items-center gap-3 sm:col-span-3">
            <button
              type="submit"
              disabled={openPending}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-fg hover:opacity-90 disabled:opacity-60"
            >
              {openPending ? "Opening…" : "Open predictions"}
            </button>
            <span className="text-xs text-muted">
              Snapshots every player&apos;s current Sleeper rank as their preseason rank.
            </span>
          </div>
          {openState.error && (
            <p role="alert" className="text-sm text-danger sm:col-span-3">
              {openState.error}
            </p>
          )}
          {openState.success && <p className="text-sm text-accent sm:col-span-3">{openState.success}</p>}
        </form>
      )}

      {season && season.status !== "COMPLETE" && !inBracket && (
        <div className="mt-3 space-y-4">
          {/* Picks: lock now, or reopen/extend. */}
          <div className="flex flex-wrap items-center gap-2">
            {season.status === "PREDICTIONS" && season.isOpen ? (
              <button
                type="button"
                onClick={() => run(() => setPredictionsState("close"))}
                disabled={pending}
                className={`${buttonClass} hover:border-danger hover:text-danger`}
              >
                Lock predictions now
              </button>
            ) : (
              <>
                <input
                  type="datetime-local"
                  value={reopenAt}
                  onChange={(e) => setReopenAt(e.target.value)}
                  className={inputClass}
                />
                <button
                  type="button"
                  onClick={() => run(() => setPredictionsState("reopen", new Date(reopenAt).toISOString()))}
                  disabled={pending}
                  className={`${buttonClass} hover:border-accent`}
                >
                  Reopen picks until that date
                </button>
              </>
            )}
          </div>

          {/* Bracket: the normal way a season ends. */}
          <form action={bracketAction} className="space-y-2 rounded-lg border border-edge p-3">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted">Bracket</div>
            <div className="flex flex-wrap items-end gap-2">
              <label className="block text-xs text-muted">
                Up to
                <select
                  name="maxSize"
                  value={maxSize}
                  onChange={(e) => setMaxSize(Number(e.target.value))}
                  className={`${inputClass} mt-1 block`}
                >
                  {BRACKET_SIZES.map((n) => (
                    <option key={n} value={n}>
                      {n} players
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs text-muted">
                Days per round
                <input
                  name="roundDays"
                  type="number"
                  min={1}
                  max={14}
                  defaultValue={DEFAULT_ROUND_DAYS}
                  className={`${inputClass} mt-1 block w-24`}
                />
              </label>
              <button
                type="submit"
                disabled={bracketPending || !season.canStartBracket || effectiveSize === 0}
                className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-fg hover:opacity-90 disabled:opacity-60"
              >
                {bracketPending ? "Starting…" : "Start the bracket"}
              </button>
            </div>
            <p className="text-xs text-muted">
              {!season.canStartBracket
                ? "Lock predictions first (or wait for the deadline)."
                : effectiveSize === 0
                  ? `Only ${distinctPicked} player${distinctPicked === 1 ? "" : "s"} picked — not enough for a bracket.`
                  : `${distinctPicked} different players have picks → ${effectiveSize === 8 ? "an" : "a"} ${effectiveSize}-player bracket, seeded by pick count. The hourly job advances each round when its time is up; you can also advance by hand.`}
            </p>
            {bracketState.error && (
              <p role="alert" className="text-sm text-danger">
                {bracketState.error}
              </p>
            )}
            {bracketState.success && <p className="text-sm text-accent">{bracketState.success}</p>}
          </form>

          {/* Escape hatch: no bracket, just name the winner. */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={winnerId}
              onChange={(e) => setWinnerId(e.target.value)}
              className={inputClass}
              aria-label="Winner"
            >
              <option value="">Skip the bracket and crown…</option>
              {standings.map((s) => (
                <option key={s.player.id} value={s.player.id}>
                  {s.player.name} — {s.count} {s.count === 1 ? "pick" : "picks"}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={pending || !winnerId}
              onClick={() =>
                run(
                  () => declareLeagueWinner(winnerId),
                  "Crown this player and award badges to everyone who picked them? This ends the season.",
                )
              }
              className={`${buttonClass} hover:border-accent`}
            >
              🏆 Crown directly
            </button>
          </div>
        </div>
      )}

      {season && inBracket && (
        <div className="mt-3 space-y-3">
          <p className="text-sm">
            <span className="font-medium">
              Round {season.bracketRound} of {season.bracketTotalRounds} · {season.bracketRoundName}
            </span>{" "}
            <span className="text-muted">
              {season.bracketOpen ? "is taking votes." : "has run out of time — the next hourly job will advance it."}
            </span>
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="datetime-local"
              value={roundCloseAt}
              onChange={(e) => setRoundCloseAt(e.target.value)}
              className={inputClass}
              aria-label="Round closes at"
            />
            <button
              type="button"
              onClick={() => run(() => setBracketRoundClose(new Date(roundCloseAt).toISOString()))}
              disabled={pending}
              className={`${buttonClass} hover:border-accent`}
            >
              Set round close
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                run(
                  () => advanceLeagueWinnerBracket(),
                  season.bracketRound >= season.bracketTotalRounds
                    ? "Tally the final now? The winner is crowned and badges go out. This ends the season."
                    : "Tally this round now and open the next one?",
                )
              }
              disabled={pending}
              className="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-accent-fg hover:opacity-90 disabled:opacity-60"
            >
              {season.bracketRound >= season.bracketTotalRounds ? "🏆 Tally the final" : "Advance to the next round"}
            </button>
            <button
              type="button"
              onClick={() =>
                run(
                  () => cancelLeagueWinnerBracket(),
                  "Throw the bracket away? Every bracket vote is deleted and picks go back to locked.",
                )
              }
              disabled={pending}
              className={`${buttonClass} text-muted hover:border-danger hover:text-danger`}
            >
              Cancel bracket
            </button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
