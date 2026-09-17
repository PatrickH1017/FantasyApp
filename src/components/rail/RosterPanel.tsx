"use client";

// The left rail's roster panel (DESIGN_NOTES §11): this week's lineup for one of the
// viewer's fantasy teams — slot, headshot and name, and a points figure that reads as a
// projection before kickoff, the live number during the game and the final one after,
// with a total row. Fetched when the panel first shows and cached for the page's life;
// re-polled once a minute while a starter's game is live.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { TeamBadge } from "@/components/fantasy/TeamBadge";
import type { RailRoster, RailRosterRow, RailTab } from "@/lib/queries/rail";

const LIVE_REFRESH_MS = 60_000;

const rosterCache = new Map<string, RailRoster>();

export function RosterPanel({ tab, onClose }: { tab: RailTab; onClose?: () => void }) {
  const [roster, setRoster] = useState<RailRoster | null>(rosterCache.get(tab.id) ?? null);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch(`/api/rail/roster/${encodeURIComponent(tab.id)}`);
        if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Couldn't load this roster.");
        const { roster: next } = (await res.json()) as { roster: RailRoster };
        if (cancelled) return;
        rosterCache.set(tab.id, next);
        setRoster(next);
        setError(null);
        // Keep polling only while a game is on — otherwise the numbers can't change.
        if (next.rows.some((r) => r.status === "live")) timer.current = setTimeout(load, LIVE_REFRESH_MS);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Couldn't load this roster.");
      }
    }
    void load();
    return () => {
      cancelled = true;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [tab.id]);

  const starters = roster?.rows.filter((r) => r.starter) ?? [];
  const bench = roster?.rows.filter((r) => !r.starter) ?? [];

  return (
    <>
      <header className="flex items-start gap-2 border-b border-edge px-3 py-2.5">
        <TeamBadge team={tab} size={32} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <Link href={roster?.href ?? `/fantasy/${tab.league.id}`} className="min-w-0 truncate text-sm font-semibold hover:underline">
              {tab.name}
            </Link>
            {tab.record && (
              <span className="shrink-0 text-xs font-semibold tabular-nums text-muted" title="This season's record">
                {tab.record.wins}-{tab.record.losses}
                {tab.record.ties > 0 ? `-${tab.record.ties}` : ""}
              </span>
            )}
          </div>
          <div className="truncate text-xs text-muted">
            {tab.league.name}
            {roster && ` · Week ${roster.week}`}
          </div>
        </div>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-md px-1.5 py-0.5 text-muted hover:bg-hover hover:text-fg">
            ✕
          </button>
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {error && <p className="px-3 py-4 text-sm text-danger">{error}</p>}
        {!roster && !error && <p className="px-3 py-4 text-sm text-muted">Loading…</p>}
        {roster && (
          <>
            <ul className="divide-y divide-edge">
              {starters.map((r) => (
                <RosterRow key={`${r.slot}-${r.player.id}`} row={r} />
              ))}
            </ul>
            <TotalRow roster={roster} />
            {bench.length > 0 && (
              <>
                <div className="border-t border-edge bg-hover/40 px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted">Bench</div>
                <ul className="divide-y divide-edge opacity-80">
                  {bench.map((r) => (
                    <RosterRow key={`${r.slot}-${r.player.id}`} row={r} />
                  ))}
                </ul>
              </>
            )}
            {/* The league around the team (DESIGN_NOTES §11): its pages. Members, polls and settings are on the Hub's right-rail panel. */}
            <div className="border-t border-edge bg-hover/40 px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted">
              {roster.league.name}
            </div>
            <div className="flex flex-wrap gap-1 px-3 py-2">
              {(
                [
                  ["Hub", `/fantasy/${roster.league.id}`],
                  ["Standings", `/fantasy/${roster.league.id}/${roster.league.year}`],
                  ["Scoreboard", `/fantasy/${roster.league.id}/${roster.league.year}/scoreboard`],
                  ["Trades", `/fantasy/${roster.league.id}/${roster.league.year}/trades`],
                  ["Settings", `/fantasy/${roster.league.id}/settings`],
                ] as const
              ).map(([label, href]) => (
                <Link key={label} href={href} className="rounded-full border border-edge px-2 py-0.5 text-[11px] font-medium text-muted hover:border-accent hover:text-fg">
                  {label}
                </Link>
              ))}
            </div>
            <p className="px-3 py-3 text-[11px] leading-snug text-muted">
              Points are live once a game kicks off and final after it. The projection slot stays &ldquo;—&rdquo; until a projections feed exists (DESIGN_NOTES §9).
              {roster.simulated && " Some numbers here are simulated."}
            </p>
          </>
        )}
      </div>
    </>
  );
}

function RosterRow({ row }: { row: RailRosterRow }) {
  return (
    <li className="flex items-center gap-2 px-3 py-1.5">
      <span className="w-9 shrink-0 text-[10px] font-bold uppercase tracking-wide text-muted">{row.slotLabel}</span>
      <PlayerAvatar name={row.player.name} photoUrl={row.player.photoUrl} size={28} injuryStatus={row.player.injuryStatus} />
      <span className="min-w-0 flex-1">
        <Link href={`/players/${row.player.id}`} className="block truncate text-sm font-medium hover:underline">
          {row.player.name}
        </Link>
        <span className="block truncate text-[11px] text-muted">
          {row.player.position}
          {row.player.team ? ` · ${row.player.team}` : ""}
          {row.opponent ? ` · ${row.opponent}` : ""}
          {row.status === "scheduled" && row.kickoff ? ` · ${kickoffLabel(row.kickoff)}` : ""}
        </span>
      </span>
      <Points row={row} />
    </li>
  );
}

/**
 * The figure on the right: a projection before kickoff (a dash until a feed exists), the
 * live number once the game is on, the final one after — with a marker saying which.
 */
function Points({ row }: { row: RailRosterRow }) {
  if (row.status === "bye") return <span className="text-xs font-semibold text-muted">BYE</span>;
  if (row.status === "scheduled" || row.status === "unknown") {
    return (
      <span className="text-right">
        <span className="block text-sm tabular-nums text-muted">{row.projected === null ? "—" : row.projected.toFixed(1)}</span>
        <span className="block text-[9px] uppercase tracking-wide text-muted">proj</span>
      </span>
    );
  }
  return (
    <span className="text-right">
      <span className={`block text-sm font-semibold tabular-nums ${row.status === "live" ? "text-accent" : ""}`}>{row.points === null ? "—" : row.points.toFixed(1)}</span>
      <span className={`block text-[9px] uppercase tracking-wide ${row.status === "live" ? "text-accent" : "text-muted"}`}>
        {row.status === "live" ? "● live" : "final"}
      </span>
    </span>
  );
}

function TotalRow({ roster }: { roster: RailRoster }) {
  return (
    <div className="flex items-center justify-between border-t border-edge bg-hover/40 px-3 py-2">
      <span className="text-xs font-semibold uppercase tracking-wide text-muted">
        Total
        {roster.total !== null && roster.counted < roster.starters && (
          <span className="ml-1 font-normal normal-case tracking-normal">
            · {roster.counted} of {roster.starters} started
          </span>
        )}
      </span>
      <span className="text-base font-bold tabular-nums">{roster.total === null ? "—" : roster.total.toFixed(1)}</span>
    </div>
  );
}

function kickoffLabel(iso: string): string {
  return new Date(iso).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" });
}
