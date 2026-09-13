"use client";

// The live draft room. The page hands over the room state and the player pool once;
// after that this polls /api/fantasy/draft/:seasonId every few seconds (the poll also
// runs the pick clock server-side), counts the clock down locally, and makes picks
// through the draftPick action. Phone-first: one column with Players / Picks / Teams
// tabs; two columns from `lg` up.

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { PlayerPeek } from "@/components/fantasy/PlayerPeek";
import { TeamBadge } from "@/components/fantasy/TeamBadge";
import { draftNext, draftPick, pauseLiveDraft, resumeLiveDraft, toggleAutoPilot } from "@/lib/actions/fantasy";
import { positionCap } from "@/lib/fantasy/draft";
import { positionLabel } from "@/lib/fantasy/positions";
import type { DraftPoolPlayer, DraftRoomPick, DraftRoomState } from "@/lib/queries/fantasy";

const POSITIONS = ["ALL", "QB", "RB", "WR", "TE", "K", "DEF"] as const;
const POLL_MS = 3000;

type Props = {
  initial: DraftRoomState;
  pool: DraftPoolPlayer[];
  viewer: { id: string; isAdmin: boolean };
  commissionerId: string;
};

export function DraftRoom({ initial, pool, viewer, commissionerId }: Props) {
  const [room, setRoom] = useState(initial);
  const [skew, setSkew] = useState(() => Date.now() - Date.parse(initial.serverNow));
  const [now, setNow] = useState(() => Date.now());
  // A finished draft opens on the recap; a live one on the board.
  const [tab, setTab] = useState<"players" | "picks" | "teams">(initial.status === "COMPLETE" ? "picks" : "players");
  const [query, setQuery] = useState("");
  const [position, setPosition] = useState<(typeof POSITIONS)[number]>("ALL");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [offline, setOffline] = useState(false);
  const polling = useRef(false);

  const live = room.status === "IN_PROGRESS" || room.status === "PAUSED";

  const poll = useCallback(async () => {
    if (polling.current) return;
    polling.current = true;
    try {
      const res = await fetch(`/api/fantasy/draft/${room.seasonId}`, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const next = (await res.json()) as DraftRoomState;
      setRoom(next);
      setSkew(Date.now() - Date.parse(next.serverNow));
      setOffline(false);
    } catch {
      setOffline(true);
    } finally {
      polling.current = false;
    }
  }, [room.seasonId]);

  // The heartbeat: poll while the draft is live, tick the clock display every second.
  useEffect(() => {
    if (!live) return;
    const id = setInterval(poll, POLL_MS);
    return () => clearInterval(id);
  }, [live, poll]);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const teamById = useMemo(() => new Map(room.teams.map((t) => [t.id, t])), [room.teams]);
  const taken = useMemo(() => new Set(room.picks.map((p) => p.player.id)), [room.picks]);
  const onClock = room.onTheClock ? teamById.get(room.onTheClock.teamSeasonId) : undefined;
  const myTeam = room.teams.find((t) => t.owner?.id === viewer.id);
  const canRun = viewer.isAdmin || viewer.id === commissionerId;
  const canPickNow = room.status === "IN_PROGRESS" && onClock !== undefined && (canRun || onClock.id === myTeam?.id);

  const remaining = room.clockEndsAt ? Math.max(0, Math.ceil((Date.parse(room.clockEndsAt) - (now - skew)) / 1000)) : null;
  // Clock hit zero: ask the server straight away rather than waiting for the next poll.
  useEffect(() => {
    if (!live || remaining !== 0) return;
    const id = setTimeout(() => void poll(), 0);
    return () => clearTimeout(id);
  }, [live, remaining, poll]);

  const available = useMemo(() => {
    const q = query.trim().toLowerCase();
    return pool.filter((p) => !taken.has(p.id) && (position === "ALL" || p.position === position) && (!q || p.name.toLowerCase().includes(q)));
  }, [pool, taken, position, query]);

  const countsFor = (teamSeasonId: string) => {
    const counts: Record<string, number> = {};
    for (const p of room.picks) if (p.teamSeasonId === teamSeasonId) counts[p.player.position] = (counts[p.player.position] ?? 0) + 1;
    return counts;
  };

  function run(action: () => Promise<{ ok: boolean; error?: string }>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) setError(result.error ?? "Something went wrong.");
      await poll();
    });
  }

  const pick = (playerId: string) => {
    if (!room.onTheClock) return;
    run(() => draftPick(room.leagueId, room.year, room.seasonId, room.onTheClock!.teamSeasonId, playerId));
  };

  const pickLabel = (slot: { round: number; pickNumber: number }) => `${slot.round}.${String(slot.pickNumber - (slot.round - 1) * room.teams.length).padStart(2, "0")}`;

  return (
    <div className="space-y-4">
      {/* Status bar */}
      <section className={`rounded-xl border p-4 ${room.status === "IN_PROGRESS" ? "border-accent bg-accent-soft/30" : "border-edge bg-card"}`}>
        {room.status === "COMPLETE" ? (
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-accent">Draft complete</div>
            <p className="mt-1 text-sm">
              All {room.totalPicks} picks are in. Rosters are set and the schedule is generated —{" "}
              <Link href={`/fantasy/${room.leagueId}/${room.year}`} className="font-medium text-accent hover:underline">
                go to the season →
              </Link>
            </p>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted">
                {room.status === "PAUSED" ? "Paused" : "On the clock"} · round {room.onTheClock?.round} · pick {room.onTheClock?.pickNumber} of {room.totalPicks}
              </div>
              <div className="truncate text-xl font-bold">
                {onClock?.name}
                {onClock?.id === myTeam?.id && <span className="ml-2 text-sm font-medium text-accent">your pick</span>}
                {onClock?.autoPilot && <span className="ml-2 text-xs font-medium text-muted">autopilot</span>}
              </div>
            </div>
            <div className={`text-3xl font-bold tabular-nums ${remaining !== null && remaining <= 10 ? "text-danger" : ""}`} aria-live="polite">
              {room.status === "PAUSED" ? "⏸" : remaining !== null ? `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}` : "—"}
            </div>
          </div>
        )}
        {room.upcoming.length > 0 && room.status !== "COMPLETE" && (
          <div className="mt-3 flex gap-2 overflow-x-auto text-xs text-muted">
            <span className="shrink-0 py-0.5">Up next:</span>
            {room.upcoming.map((slot) => (
              <span key={slot.pickNumber} className="shrink-0 rounded-full border border-edge px-2 py-0.5">
                <span className="tabular-nums">{pickLabel(slot)}</span> {teamById.get(slot.teamSeasonId)?.name}
              </span>
            ))}
          </div>
        )}
        {(canRun || myTeam) && room.status !== "COMPLETE" && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-edge pt-3 text-sm">
            {canRun && room.status === "IN_PROGRESS" && (
              <button type="button" disabled={pending} onClick={() => run(() => pauseLiveDraft(room.leagueId, room.year, room.seasonId))} className={quiet}>
                Pause
              </button>
            )}
            {canRun && room.status === "PAUSED" && (
              <button type="button" disabled={pending} onClick={() => run(() => resumeLiveDraft(room.leagueId, room.year, room.seasonId))} className={primary}>
                Resume
              </button>
            )}
            {canRun && onClock && (
              <button type="button" disabled={pending} onClick={() => run(() => draftNext(room.leagueId, room.year, room.seasonId, 1))} className={quiet}>
                Auto-pick for {onClock.name}
              </button>
            )}
            {canRun && (
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  const left = room.totalPicks - room.picks.length;
                  if (window.confirm(`Auto-draft all ${left} remaining picks?`)) run(() => draftNext(room.leagueId, room.year, room.seasonId, left));
                }}
                className={`${quiet} text-muted`}
              >
                Auto-draft the rest
              </button>
            )}
            {myTeam && (
              <label className="ml-auto inline-flex items-center gap-2 text-xs text-muted">
                <input type="checkbox" checked={myTeam.autoPilot} disabled={pending} onChange={(e) => run(() => toggleAutoPilot(room.leagueId, room.year, myTeam.id, e.target.checked))} className="h-4 w-4 accent-[var(--accent)]" />
                Autopilot my picks
              </label>
            )}
          </div>
        )}
        {error && (
          <p role="alert" className="mt-2 text-sm text-danger">
            {error}
          </p>
        )}
        {offline && <p className="mt-2 text-xs text-muted">Reconnecting…</p>}
      </section>

      {/* Phone tabs */}
      <nav className="flex gap-4 border-b border-edge lg:hidden" aria-label="Draft room">
        {(
          [
            ["players", room.status === "COMPLETE" ? `Undrafted (${available.length})` : `Players (${available.length})`],
            ["picks", `Picks (${room.picks.length})`],
            ["teams", "Teams"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setTab(value)}
            aria-current={tab === value ? "page" : undefined}
            className={`-mb-px border-b-2 px-1 pb-2 text-sm font-medium ${tab === value ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg"}`}
          >
            {label}
          </button>
        ))}
      </nav>

      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        {/* Players */}
        <section className={tab === "players" ? "" : "hidden lg:block"}>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search players"
              aria-label="Search players"
              className="min-w-40 flex-1 rounded-lg border border-edge bg-card px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-accent"
            />
            <div className="flex gap-1" role="group" aria-label="Position">
              {POSITIONS.map((pos) => (
                <button
                  key={pos}
                  type="button"
                  onClick={() => setPosition(pos)}
                  aria-pressed={position === pos}
                  className={`rounded-full px-2.5 py-1 text-xs font-medium ${position === pos ? "bg-accent text-accent-fg" : "border border-edge text-muted hover:text-fg"}`}
                >
                  {pos === "ALL" ? "All" : positionLabel(pos)}
                </button>
              ))}
            </div>
          </div>
          {onClock && room.status === "IN_PROGRESS" && (
            <p className="mb-2 text-xs text-muted">
              {onClock.name} has {describeCounts(countsFor(onClock.id))}
              {canPickNow ? " — tap Draft to make the pick." : "."}
            </p>
          )}
          <ul className="max-h-[32rem] divide-y divide-edge overflow-y-auto rounded-xl border border-edge bg-card">
            {available.slice(0, 80).map((p) => {
              const overCap = onClock ? (countsFor(onClock.id)[p.position] ?? 0) >= positionCap(p.position, room.slots) : false;
              return (
                <li key={p.id} className="flex items-center gap-3 px-3 py-2">
                  <span className="w-8 shrink-0 text-right text-xs tabular-nums text-muted">{p.searchRank}</span>
                  <PlayerAvatar name={p.name} photoUrl={p.photoUrl} size={32} injuryStatus={p.injuryStatus} />
                  <div className="min-w-0 flex-1">
                    <PlayerPeek playerId={p.id} className="block truncate text-sm font-medium hover:underline">
                      {p.name}
                    </PlayerPeek>
                    <div className="text-xs text-muted">
                      {positionLabel(p.position)} · {p.team ?? "FA"}
                      {overCap && " · roster full at this spot"}
                    </div>
                  </div>
                  {room.status !== "COMPLETE" && (
                    <button type="button" disabled={!canPickNow || pending} onClick={() => pick(p.id)} className={`${primary} px-3 py-1.5`}>
                      Draft
                    </button>
                  )}
                </li>
              );
            })}
            {available.length === 0 && <li className="px-4 py-8 text-center text-sm text-muted">Nobody matches.</li>}
          </ul>
          {available.length > 80 && <p className="mt-1 text-xs text-muted">Showing the top 80 — search to narrow it down.</p>}
        </section>

        {/* Picks / teams */}
        <div className="space-y-4">
          <section className={tab === "picks" ? "" : "hidden lg:block"}>
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Picks</h2>
            {room.picks.length === 0 ? (
              <p className="rounded-xl border border-dashed border-edge px-4 py-6 text-center text-sm text-muted">No picks yet.</p>
            ) : (
              <ol className="max-h-[32rem] divide-y divide-edge overflow-y-auto rounded-xl border border-edge bg-card text-sm">
                {[...room.picks].reverse().map((p) => (
                  <PickRow key={p.pickNumber} pick={p} label={pickLabel(p)} teamName={teamById.get(p.teamSeasonId)?.name ?? ""} />
                ))}
              </ol>
            )}
          </section>
          <section className={tab === "teams" ? "" : "hidden lg:block"}>
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Teams</h2>
            <ul className="space-y-2">
              {room.teams.map((t) => {
                const picks = room.picks.filter((p) => p.teamSeasonId === t.id);
                return (
                  <li key={t.id} className={`rounded-xl border bg-card p-3 ${t.id === onClock?.id ? "border-accent" : "border-edge"}`}>
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="flex min-w-0 items-center gap-2 truncate font-medium">
                        <TeamBadge team={t} size={20} />
                        <span className="text-muted">#{t.draftPosition}</span> {t.name}
                        {t.owner && <span className="ml-1 text-xs font-normal text-muted">· {t.owner.displayName}</span>}
                      </span>
                      <span className="flex shrink-0 items-center gap-2 text-xs text-muted">
                        {describeCounts(countsFor(t.id))}
                        {canRun && room.status !== "COMPLETE" && (
                          <label className="inline-flex items-center gap-1" title="Pick for this team automatically when it's on the clock">
                            <input type="checkbox" checked={t.autoPilot} disabled={pending} onChange={(e) => run(() => toggleAutoPilot(room.leagueId, room.year, t.id, e.target.checked))} className="h-3.5 w-3.5 accent-[var(--accent)]" />
                            auto
                          </label>
                        )}
                      </span>
                    </div>
                    {picks.length > 0 && (
                      <p className="mt-1 truncate text-xs text-muted">
                        {picks.map((p) => p.player.name.split(" ").slice(-1)[0]).join(" · ")}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}

function PickRow({ pick, label, teamName }: { pick: DraftRoomPick; label: string; teamName: string }) {
  return (
    <li className="flex items-center gap-3 px-3 py-1.5">
      <span className="w-10 shrink-0 text-xs tabular-nums text-muted">{label}</span>
      <PlayerAvatar name={pick.player.name} photoUrl={pick.player.photoUrl} size={24} injuryStatus={pick.player.injuryStatus} />
      <span className="min-w-0 flex-1 truncate">
        <PlayerPeek playerId={pick.player.id} className="font-medium hover:underline">
          {pick.player.name}
        </PlayerPeek>{" "}
        <span className="text-xs text-muted">
          {positionLabel(pick.player.position)} · {pick.player.team ?? "FA"}
        </span>
      </span>
      <span className="max-w-28 truncate text-xs text-muted">{teamName}</span>
    </li>
  );
}

/** "1 QB · 2 RB · 1 WR" */
function describeCounts(counts: Record<string, number>): string {
  const parts = ["QB", "RB", "WR", "TE", "K", "DEF"].filter((pos) => counts[pos]).map((pos) => `${counts[pos]} ${positionLabel(pos)}`);
  return parts.length ? parts.join(" · ") : "no picks yet";
}

const primary = "rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-fg hover:opacity-90 disabled:opacity-40";
const quiet = "rounded-lg border border-edge bg-card px-3 py-1.5 text-sm font-medium hover:border-accent disabled:opacity-60";
