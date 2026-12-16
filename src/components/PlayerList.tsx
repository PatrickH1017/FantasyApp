"use client";

import Link from "next/link";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import type { PlayerSummary, PlayerUpdate } from "@/lib/queries/players";
import { SEED_FLAIR } from "@/lib/seed-kinds";
import { POSITIONS } from "@/lib/teams";
import { plural } from "@/lib/format";

type Props = {
  players: PlayerSummary[];
  /** Each player's newest injury or news update, by player id. Players with none have no entry. */
  updates?: Record<string, PlayerUpdate>;
  /** Each player's fantasy rank at their position this season, by player id. */
  ranks?: Record<string, number>;
  /** Ids of the viewer's players — shown with a star and filterable via "My players". */
  rosteredIds?: string[];
};

/** Sentinel for the "★ My players" chip, which shares the position filter state. */
const MY_TEAM = "__mine__";

/**
 * How many players the homepage shows before you ask for more, and how tall the list is
 * allowed to get. The whole tracked set is already on the client (search stays instant),
 * so this is purely about how much page the section takes up — a hundred rows underneath
 * everything else is a long scroll to nowhere on a phone.
 *
 * Two buttons rather than one that relabels itself: "Show more" adds a batch and, once
 * you've expanded, a matching "Show less" appears to collapse back to the first batch —
 * with "Show all" between them, so the row reads more · all · less. No inner scroll box:
 * the owner tried one and didn't like the scrollbar, and a nested scroller fights the page
 * scroll on a phone anyway. Searching or filtering starts over from the top.
 */
const BATCH = 12;

const moreButton = "rounded-lg border border-edge bg-card px-4 py-2 text-sm font-medium hover:border-accent";

/**
 * Searchable, filterable list of tracked players. The full tracked set (~100 rows) is
 * small enough to ship to the client and filter locally, which makes search instant.
 * If the tracked set grows into the thousands, swap this for server-side search via
 * GET /api/players?q=.
 */
export function PlayerList({ players, updates = {}, ranks = {}, rosteredIds = [] }: Props) {
  const [query, setQuery] = useState("");
  const [position, setPosition] = useState<string | null>(null);
  const rostered = useMemo(() => new Set(rosteredIds), [rosteredIds]);
  const deferredQuery = useDeferredValue(query);
  const [visible, setVisible] = useState(BATCH);
  const inputRef = useRef<HTMLInputElement>(null);

  // "/" focuses search, like GitHub / Reddit.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && ["INPUT", "TEXTAREA"].includes(target.tagName);
      if (e.key === "/" && !typing) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const filtered = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    return players.filter((p) => {
      if (position === MY_TEAM) {
        if (!rostered.has(p.id)) return false;
      } else if (position && p.position !== position) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.team ?? "").toLowerCase() === q
      );
    });
  }, [players, deferredQuery, position, rostered]);

  const shown = filtered.slice(0, visible);
  const rest = filtered.length - shown.length;
  const pick = (next: string | null) => {
    setPosition(next);
    setVisible(BATCH);
  };

  return (
    <section>
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="relative flex-1">
          <span className="sr-only">Search players</span>
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setVisible(BATCH);
            }}
            placeholder="Search players or team (press /)"
            className="w-full rounded-lg border border-edge bg-card px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-accent"
          />
        </label>
        <div className="flex gap-1" role="group" aria-label="Filter by position">
          <FilterChip active={position === null} onClick={() => pick(null)}>
            All
          </FilterChip>
          {rostered.size > 0 && (
            <FilterChip active={position === MY_TEAM} onClick={() => pick(MY_TEAM)}>
              ★ My players
            </FilterChip>
          )}
          {POSITIONS.map((pos) => (
            <FilterChip key={pos} active={position === pos} onClick={() => pick(pos)}>
              {pos}
            </FilterChip>
          ))}
        </div>
      </div>

      <ul className="divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
        {shown.map((p) => (
          <li key={p.id}>
            <Link
              href={`/players/${p.id}`}
              className="flex items-center gap-3 px-3 py-2.5 hover:bg-hover"
            >
              <PlayerAvatar
                name={p.name}
                photoUrl={p.photoUrl}
                size={36}
                injuryStatus={p.injuryStatus}
              />
              {/* On a phone the update sits under the name; wider screens give it its own column. */}
              <div className="min-w-0 flex-1 sm:w-64 sm:flex-none">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="min-w-0 truncate font-medium">{p.name}</span>
                  {ranks[p.id] && (
                    <span className="text-xs text-muted" title={`#${ranks[p.id]} ${p.position} in PPR points this season`}>
                      PR: #{ranks[p.id]}
                    </span>
                  )}
                  {rostered.has(p.id) && (
                    <span className="text-accent" title="One of your players" aria-label="One of your players">
                      ★
                    </span>
                  )}
                </div>
                <div className="text-xs text-muted">
                  {p.position} · {p.team ?? "FA"}
                  {p.number != null ? ` · #${p.number}` : ""}
                </div>
                {updates[p.id] && (
                  <div className="mt-1 sm:hidden">
                    <UpdatePill update={updates[p.id]} />
                  </div>
                )}
              </div>
              <div className="hidden min-w-0 flex-1 sm:block">
                {updates[p.id] && <UpdatePill update={updates[p.id]} />}
              </div>
              <span className="shrink-0 text-xs text-muted">
                {plural(p._count.threads, "thread")}
              </span>
            </Link>
          </li>
        ))}
        {filtered.length === 0 && (
          <li className="px-3 py-6 text-center text-sm text-muted">
            No players match “{deferredQuery}”.
          </li>
        )}
      </ul>

      {(rest > 0 || visible > BATCH) && (
        <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
          {rest > 0 && (
            <>
              <button type="button" onClick={() => setVisible((n) => n + BATCH)} className={moreButton}>
                Show {Math.min(BATCH, rest)} more
              </button>
              <button type="button" onClick={() => setVisible(filtered.length)} className="text-xs text-muted hover:text-fg hover:underline">
                Show all {filtered.length}
              </button>
            </>
          )}
          {visible > BATCH && (
            <button type="button" onClick={() => setVisible(BATCH)} className={moreButton}>
              Show less
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** A player's newest update, tinted by what kind it is (red for an injury, green for cleared…). */
function UpdatePill({ update }: { update: PlayerUpdate }) {
  const flair = SEED_FLAIR[update.kind];
  return (
    <span className={`flex w-fit max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-xs ${flair.className}`} title={update.text}>
      <span aria-hidden="true">{flair.icon}</span>
      <span className="truncate font-medium">{update.text}</span>
      <span className="hidden shrink-0 opacity-70 md:inline">· {update.when}</span>
    </span>
  );
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
        active
          ? "border-accent bg-accent text-accent-fg"
          : "border-edge bg-card text-muted hover:text-fg"
      }`}
    >
      {children}
    </button>
  );
}
