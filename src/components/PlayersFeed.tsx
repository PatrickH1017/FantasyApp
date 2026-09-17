"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { ThreadList } from "@/components/ThreadList";
import type { Actor } from "@/lib/permissions";
import type { PlayerSummary } from "@/lib/queries/players";
import type { ThreadSummary } from "@/lib/queries/threads";

type Props = {
  roster: PlayerSummary[];
  /** Latest few threads for every rostered player (see listRosterFeedPerPlayer). */
  threads: ThreadSummary[];
  /** How many threads to show at once. */
  limit?: number;
  viewer?: Actor;
};

/**
 * Homepage "Your players" (the watchlist, DESIGN_NOTES §4/§11): the chips are filters, not links. Tap a player to see just their
 * posts, tap again to clear, tap several to see the union. Everything is client-side
 * over a payload fetched once, so it's instant.
 */
export function PlayersFeed({ roster, threads, limit = 8, viewer = null }: Props) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set());

  const visible = useMemo(() => {
    const filtered = selected.size === 0 ? threads : threads.filter((t) => t.players.some((p) => selected.has(p.id)));
    return filtered.slice(0, limit);
  }, [threads, selected, limit]);

  function toggle(playerId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(playerId)) next.delete(playerId);
      else next.add(playerId);
      return next;
    });
  }

  const selectedPlayers = roster.filter((p) => selected.has(p.id));
  // Re-keying the list on selection change re-runs the fade-up animation.
  const selectionKey = [...selected].sort().join(",") || "all";

  return (
    <div>
      <div
        className="scroll-strip -mx-4 flex gap-2 overflow-x-auto px-4 pb-2"
        role="group"
        aria-label="Filter your players' posts by player"
      >
        <button
          type="button"
          onClick={() => setSelected(new Set())}
          aria-pressed={selected.size === 0}
          className={`shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
            selected.size === 0
              ? "border-accent bg-accent text-accent-fg"
              : "border-edge bg-card text-muted hover:border-accent hover:text-fg"
          }`}
        >
          All
        </button>
        {roster.map((p) => {
          const active = selected.has(p.id);
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => toggle(p.id)}
              aria-pressed={active}
              title={active ? `Showing ${p.name} — tap to remove` : `Show ${p.name}'s posts`}
              className={`flex shrink-0 items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-sm transition-colors ${
                active
                  ? "border-accent bg-accent-soft text-fg"
                  : "border-edge bg-card hover:border-accent"
              }`}
            >
              <PlayerAvatar
                name={p.name}
                photoUrl={p.photoUrl}
                size={30}
                injuryStatus={p.injuryStatus}
              />
              <span className="font-medium">{p.name}</span>
              <span className="text-xs text-muted">{p.position}</span>
            </button>
          );
        })}
      </div>

      <p className="mb-2 mt-1 text-xs text-muted" aria-live="polite">
        {selected.size === 0
          ? "Latest from all your players"
          : `Latest from ${selectedPlayers.map((p) => p.name).join(", ")}`}
        {selected.size > 0 && (
          <>
            {" · "}
            <button type="button" onClick={() => setSelected(new Set())} className="underline hover:text-fg">
              show all
            </button>
          </>
        )}
      </p>

      <div key={selectionKey} className="motion-safe:animate-fade-up">
        {visible.length === 0 && selected.size > 0 ? (
          <div className="rounded-xl border border-dashed border-edge px-4 py-6 text-center text-sm text-muted">
            Nothing posted about{" "}
            {selectedPlayers.map((p, i) => (
              <span key={p.id}>
                {i > 0 && (i === selectedPlayers.length - 1 ? " or " : ", ")}
                <Link href={`/players/${p.id}`} className="font-medium text-fg hover:underline">
                  {p.name}
                </Link>
              </span>
            ))}{" "}
            yet — be the first.
          </div>
        ) : (
          <ThreadList
            threads={visible}
            isSignedIn
            showPlayer
            viewer={viewer}
            emptyMessage="No posts about your players yet — the news bot will fill this in, or start a thread."
          />
        )}
      </div>
    </div>
  );
}
