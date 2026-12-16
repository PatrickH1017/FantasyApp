"use client";

// The right rail's scoreboard (DESIGN_NOTES §11): this NFL week's games with live scores.
// Polls /api/rail/scoreboard every 30 s while a game is on (the route refreshes from
// ESPN's free scoreboard, throttled server-side), and every couple of minutes otherwise so
// a kickoff is noticed without a reload.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Glyph, PanelHeader } from "@/components/rail/RailShell";
import { TeamLogo } from "@/components/TeamLogo";
import type { Scoreboard, ScoreboardGame } from "@/lib/queries/scoreboard";
import { TEAM_INFO, teamLogoUrl } from "@/lib/teams";

const LIVE_REFRESH_MS = 30_000;
const IDLE_REFRESH_MS = 120_000;

let cached: Scoreboard | null = null;

export function ScoreboardPanel({ onClose }: { onClose?: () => void }) {
  const [board, setBoard] = useState<Scoreboard | null>(cached);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/rail/scoreboard");
        if (!res.ok) throw new Error("Couldn't load the scoreboard.");
        const { scoreboard } = (await res.json()) as { scoreboard: Scoreboard | null };
        if (cancelled) return;
        cached = scoreboard;
        setBoard(scoreboard);
        setError(null);
        timer.current = setTimeout(load, scoreboard?.live ? LIVE_REFRESH_MS : IDLE_REFRESH_MS);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Couldn't load the scoreboard.");
      }
    }
    void load();
    return () => {
      cancelled = true;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  return (
    <>
      <PanelHeader
        icon={<Glyph size={32}>🏈</Glyph>}
        title="Scoreboard"
        subtitle={board ? `Week ${board.week}${board.live ? " · live" : ""}` : "NFL"}
        onClose={onClose}
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {error && <p className="px-3 py-4 text-sm text-danger">{error}</p>}
        {!board && !error && <p className="px-3 py-4 text-sm text-muted">Loading…</p>}
        {board && board.games.length === 0 && <p className="px-3 py-4 text-sm text-muted">No games on file for this week yet.</p>}
        {board && board.games.length > 0 && (
          <ul className="divide-y divide-edge">
            {board.games.map((g) => (
              <GameRow key={g.id} game={g} />
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

function GameRow({ game }: { game: ScoreboardGame }) {
  const live = game.state === "in";
  const done = game.state === "post";
  const homeWon = done && game.homeScore !== null && game.awayScore !== null && game.homeScore > game.awayScore;
  const awayWon = done && game.homeScore !== null && game.awayScore !== null && game.awayScore > game.homeScore;
  return (
    <li className={`flex items-center gap-2 px-3 py-1.5 ${live ? "border-l-2 border-accent" : ""}`}>
      <div className="min-w-0 flex-1 space-y-0.5">
        {/* ESPN reports 0–0 before kickoff; a blank reads better than a fake tie. */}
        <TeamLine team={game.awayTeam} record={game.awayRecord} score={game.state === "pre" ? null : game.awayScore} won={awayWon} muted={homeWon} />
        <TeamLine team={game.homeTeam} record={game.homeRecord} score={game.state === "pre" ? null : game.homeScore} won={homeWon} muted={awayWon} />
      </div>
      <span className={`w-20 shrink-0 text-right text-[11px] leading-tight ${live ? "font-semibold text-accent" : "text-muted"}`}>
        {game.detail ?? (game.state === "pre" ? kickoffLabel(game.kickoff) : live ? "Live" : "Final")}
      </span>
    </li>
  );
}

function TeamLine({ team, record, score, won, muted }: { team: string; record?: string; score: number | null; won: boolean; muted: boolean }) {
  const info = TEAM_INFO[team];
  return (
    <div className={`flex items-center gap-1.5 text-sm ${muted ? "text-muted" : ""} ${won ? "font-semibold" : ""}`}>
      <TeamLogo team={{ id: team, logoUrl: teamLogoUrl(team) }} size={18} />
      <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
        <Link href={`/teams/${team}`} className="min-w-0 truncate hover:underline">
          {info?.nickname ?? team}
        </Link>
        {record && <span className="shrink-0 text-[11px] font-normal tabular-nums text-muted">{record}</span>}
      </div>
      <span className="w-6 text-right tabular-nums">{score ?? ""}</span>
    </div>
  );
}

function kickoffLabel(iso: string): string {
  return new Date(iso).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" });
}
