"use client";

// The right rail's "your teams" card (DESIGN_NOTES §11): each favourite NFL team's record
// and where it sits in the playoff picture — its conference seed (#1–#7) or, outside the
// field, its place in the conference table — plus the next game. Teams can be added (and
// dropped) right here: the "+ Add team" control filters the static team list, and picking
// one favourites it through the same action the team page's button uses. Records only
// change at a final, so the list is fetched once and after each change.

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { Glyph, PanelHeader } from "@/components/rail/RailShell";
import { TeamLogo } from "@/components/TeamLogo";
import { toggleFavoriteTeam } from "@/lib/actions/teams";
import type { FavoriteTeamStanding } from "@/lib/queries/teams";
import { formatRecord, ordinal, TEAMS, teamFullName, teamLogoUrl, type TeamInfo } from "@/lib/teams";

let cached: FavoriteTeamStanding[] | null = null;

async function fetchFavorites(): Promise<FavoriteTeamStanding[]> {
  const res = await fetch("/api/rail/favorites");
  if (!res.ok) throw new Error("Couldn't load your teams.");
  return ((await res.json()) as { teams: FavoriteTeamStanding[] }).teams;
}

export function FavoritesPanel({ onClose }: { onClose?: () => void }) {
  const [teams, setTeams] = useState<FavoriteTeamStanding[] | null>(cached);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;
    fetchFavorites()
      .then((next) => {
        if (cancelled) return;
        cached = next;
        setTeams(next);
      })
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : "Couldn't load your teams."));
    return () => {
      cancelled = true;
    };
  }, []);

  /** Add or drop a team, then re-read the list so the seeding line is right for the newcomer. */
  function toggle(teamId: string) {
    startTransition(async () => {
      const result = await toggleFavoriteTeam(teamId);
      if (!result.ok) {
        setError(result.error === "unauthorized" ? "Sign in to pick teams." : "That team isn't known.");
        return;
      }
      try {
        const next = await fetchFavorites();
        cached = next;
        setTeams(next);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Couldn't load your teams.");
      }
    });
  }

  const have = new Set((teams ?? []).map((t) => t.id));

  return (
    <>
      <PanelHeader icon={<Glyph size={32}>⭐</Glyph>} title="Your teams" subtitle="Records and playoff seeding" onClose={onClose} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {error && <p className="px-3 py-2 text-sm text-danger">{error}</p>}
        {!teams && !error && <p className="px-3 py-4 text-sm text-muted">Loading…</p>}
        {teams && teams.length === 0 && (
          <p className="px-3 py-3 text-sm text-muted">
            Add the teams you follow and they&apos;ll show here with their record and seed. (The star on any{" "}
            <Link href="/teams" className="text-accent hover:underline">
              team page
            </Link>{" "}
            does the same.)
          </p>
        )}
        {teams && teams.length > 0 && (
          <ul className={`divide-y divide-edge ${pending ? "opacity-60" : ""}`}>
            {teams.map((t) => (
              <li key={t.id} className="group flex items-center gap-2.5 px-3 py-2">
                <TeamLogo team={t} size={32} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <Link href={`/teams/${t.id}`} className="min-w-0 truncate text-sm font-semibold hover:underline">
                      {t.nickname}
                    </Link>
                    <span className="text-sm font-semibold tabular-nums">{formatRecord(t.record)}</span>
                  </div>
                  <div className="truncate text-[11px] text-muted">
                    <SeedLabel team={t} /> · {ordinal(t.seeding.divisionPlace)} in the {t.division}
                  </div>
                  {t.next && (
                    <div className="truncate text-[11px] text-muted">
                      Next: {t.next.home ? "vs" : "@"} {t.next.opponent} · {kickoffLabel(t.next.kickoff)}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => toggle(t.id)}
                  disabled={pending}
                  aria-label={`Remove the ${t.nickname} from your teams`}
                  title="Remove from your teams"
                  className="rounded-md px-1.5 py-0.5 text-muted opacity-0 transition-opacity hover:bg-hover hover:text-danger focus:opacity-100 group-hover:opacity-100"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        {teams && <AddTeam exclude={have} onPick={toggle} disabled={pending} />}
        {teams && teams.length > 0 && (
          <p className="px-3 py-3 text-[11px] leading-snug text-muted">Seeds follow record only — the NFL&apos;s head-to-head and division tiebreakers aren&apos;t applied.</p>
        )}
      </div>
    </>
  );
}

/** "+ Add team" → a filter box over the 32 teams (minus the ones already here); picking one favourites it. */
function AddTeam({ exclude, onPick, disabled }: { exclude: Set<string>; onPick: (teamId: string) => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const matches = (t: TeamInfo) =>
    !needle || t.id.toLowerCase().startsWith(needle) || t.city.toLowerCase().includes(needle) || t.nickname.toLowerCase().includes(needle);
  const options = TEAMS.filter((t) => !exclude.has(t.id) && matches(t));

  if (!open) {
    return (
      <div className="border-t border-edge px-3 py-2">
        <button type="button" onClick={() => setOpen(true)} className="rounded-full border border-dashed border-edge px-3 py-1 text-xs font-medium text-muted hover:border-accent hover:text-fg">
          + Add team
        </button>
      </div>
    );
  }
  return (
    <div className="border-t border-edge px-3 py-2">
      <div className="flex items-center gap-2">
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
          placeholder="Team name or code"
          aria-label="Find a team to add"
          className="min-w-0 flex-1 rounded-full border border-edge bg-bg px-3 py-1 text-xs outline-none placeholder:text-muted focus:border-accent"
        />
        <button type="button" onClick={() => setOpen(false)} aria-label="Cancel" className="text-muted hover:text-fg">
          ✕
        </button>
      </div>
      <ul className="mt-1 max-h-48 overflow-y-auto">
        {options.map((t) => (
          <li key={t.id}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                onPick(t.id);
                setQuery("");
              }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm hover:bg-hover disabled:opacity-60"
            >
              <TeamLogo team={{ id: t.id, logoUrl: teamLogoUrl(t.id) }} size={20} />
              <span className="min-w-0 flex-1 truncate">{teamFullName(t)}</span>
              <span className="text-xs text-muted">{t.id}</span>
            </button>
          </li>
        ))}
        {options.length === 0 && <li className="px-2 py-1 text-xs text-muted">{exclude.size >= TEAMS.length ? "You have every team." : "No team matches that."}</li>}
      </ul>
    </div>
  );
}

/** "#2 seed AFC" inside the field, "9th in the AFC" outside it. */
function SeedLabel({ team }: { team: FavoriteTeamStanding }) {
  const { seed, rank } = team.seeding;
  if (seed !== null) {
    return (
      <span className="font-semibold text-accent">
        #{seed} seed {team.conference}
      </span>
    );
  }
  return (
    <span>
      {ordinal(rank)} in the {team.conference}
    </span>
  );
}

function kickoffLabel(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}
