"use client";

import { useDeferredValue, useMemo, useState, useTransition } from "react";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { setRosterPublic, toggleRosterPlayer } from "@/lib/actions/roster";
import type { PlayerSummary } from "@/lib/queries/players";
import { ROSTER_MAX, sortRoster } from "@/lib/roster";
import { POSITIONS } from "@/lib/teams";

type Props = {
  /** Every tracked player — small enough to filter in the browser (see PlayerList). */
  players: PlayerSummary[];
  initialRosterIds: string[];
  initialIsPublic: boolean;
};

/**
 * Build-your-team editor for your own profile: a public/private switch, the current
 * roster with remove buttons, and a searchable picker underneath.
 */
export function RosterEditor({ players, initialRosterIds, initialIsPublic }: Props) {
  const [rosterIds, setRosterIds] = useState(() => new Set(initialRosterIds));
  const [isPublic, setIsPublic] = useState(initialIsPublic);
  const [query, setQuery] = useState("");
  const [position, setPosition] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const deferredQuery = useDeferredValue(query);

  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const roster = useMemo(
    () => sortRoster([...rosterIds].flatMap((id) => byId.get(id) ?? [])),
    [rosterIds, byId],
  );

  const candidates = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    return players.filter((p) => {
      if (rosterIds.has(p.id)) return false;
      if (position && p.position !== position) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || (p.team ?? "").toLowerCase() === q;
    });
  }, [players, rosterIds, deferredQuery, position]);

  function toggle(playerId: string) {
    const previous = new Set(rosterIds);
    const next = new Set(rosterIds);
    if (next.has(playerId)) next.delete(playerId);
    else next.add(playerId);
    setError(null);
    setRosterIds(next);
    startTransition(async () => {
      const result = await toggleRosterPlayer(playerId);
      if (!result.ok) {
        setRosterIds(previous);
        setError(
          result.error === "full"
            ? `Your list is full (${ROSTER_MAX} players). Drop someone first.`
            : "Couldn't update your players. Try again.",
        );
      }
    });
  }

  function toggleVisibility() {
    const previous = isPublic;
    setIsPublic(!isPublic);
    startTransition(async () => {
      const result = await setRosterPublic(!previous);
      if (!result.ok) setIsPublic(previous);
      else setIsPublic(result.isRosterPublic);
    });
  }

  const full = rosterIds.size >= ROSTER_MAX;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-edge bg-card px-4 py-3">
        <div className="text-sm">
          <span className="font-medium">{rosterIds.size}</span>
          <span className="text-muted"> / {ROSTER_MAX} players</span>
          {full && <span className="ml-2 text-xs text-danger">team is full</span>}
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <span className="text-muted">{isPublic ? "Visible on your profile" : "Only you can see this"}</span>
          <button
            type="button"
            role="switch"
            aria-checked={isPublic}
            onClick={toggleVisibility}
            disabled={pending}
            className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
              isPublic ? "bg-accent" : "bg-edge"
            }`}
          >
            <span
              className={`absolute left-0 top-0.5 h-5 w-5 rounded-full bg-card shadow transition-transform ${
                isPublic ? "translate-x-5" : "translate-x-0.5"
              }`}
            />
          </button>
          <span className="min-w-14 font-medium">{isPublic ? "Public" : "Private"}</span>
        </label>
      </div>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      <section>
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Your players</h3>
        {roster.length === 0 ? (
          <p className="rounded-xl border border-dashed border-edge px-4 py-6 text-center text-sm text-muted">
            No players yet — search below and add the ones you&apos;ve got.
          </p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {roster.map((p) => (
              <li
                key={p.id}
                className="flex items-center gap-3 rounded-xl border border-edge bg-card px-3 py-2"
              >
                <PlayerAvatar
                  name={p.name}
                  photoUrl={p.photoUrl}
                  size={36}
                  injuryStatus={p.injuryStatus}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">{p.name}</span>
                  </div>
                  <div className="text-xs text-muted">
                    {p.position} · {p.team ?? "FA"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => toggle(p.id)}
                  disabled={pending}
                  aria-label={`Remove ${p.name} from your players`}
                  className="rounded-md px-2 py-1 text-xs text-muted hover:bg-hover hover:text-danger disabled:opacity-60"
                >
                  Drop
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Add players</h3>
        <div className="mb-2 flex flex-col gap-2 sm:flex-row sm:items-center">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name or team"
            className="flex-1 rounded-lg border border-edge bg-card px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-accent"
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
        <ul className="max-h-96 divide-y divide-edge overflow-y-auto rounded-xl border border-edge bg-card">
          {candidates.slice(0, 60).map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-3 py-2">
              <PlayerAvatar
                name={p.name}
                photoUrl={p.photoUrl}
                size={30}
                injuryStatus={p.injuryStatus}
              />
              <div className="min-w-0 flex-1">
                <span className="text-sm font-medium">{p.name}</span>
                <span className="ml-2 text-xs text-muted">
                  {p.position} · {p.team ?? "FA"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => toggle(p.id)}
                disabled={pending || full}
                className="rounded-md border border-edge px-2.5 py-1 text-xs font-medium hover:border-accent hover:text-accent disabled:opacity-50"
              >
                + Add
              </button>
            </li>
          ))}
          {candidates.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-muted">
              {players.length === rosterIds.size ? "You've added everyone!" : "No players match."}
            </li>
          )}
          {candidates.length > 60 && (
            <li className="px-3 py-2 text-center text-xs text-muted">
              Showing 60 of {candidates.length} — narrow it down with search.
            </li>
          )}
        </ul>
      </section>
    </div>
  );
}
