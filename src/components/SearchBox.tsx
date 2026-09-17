"use client";

// The header search. From `sm` up it is the header's centrepiece — a wide, pill-shaped bar
// that fills the middle column (DESIGN_NOTES §11); on a phone a magnifying glass that
// expands into the same box. Typing shows the closest matches in a dropdown (teams, then
// players, people, posts) — Enter or the magnifier still goes to /search for the full
// list, so it works without JavaScript too.

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { RosterToggle } from "@/components/RosterToggle";
import { TeamLogo } from "@/components/TeamLogo";
import { positionLabel } from "@/lib/fantasy/positions";
import { matchTeams, SEARCH_MIN } from "@/lib/queries/search-shared";

type Suggestions = {
  signedIn: boolean;
  players: { id: string; name: string; position: string; team: string | null; photoUrl: string | null; injuryStatus: string | null; onRoster: boolean }[];
  users: { id: string; username: string }[];
  threads: { id: string; title: string; path: string }[];
};

const EMPTY: Suggestions = { signedIn: false, players: [], users: [], threads: [] };

export function SearchBox() {
  const params = useSearchParams();
  const router = useRouter();
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [results, setResults] = useState<Suggestions>(EMPTY);
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const searching = query.trim().length >= SEARCH_MIN;
  // Teams match locally — the list is static — so they appear as you type, before the fetch.
  const teams = searching ? matchTeams(query) : [];

  useEffect(() => {
    if (!searching) return;
    const controller = new AbortController();
    const id = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query.trim())}`, { signal: controller.signal });
        if (!res.ok) return;
        setResults((await res.json()) as Suggestions);
        setOpen(true);
      } catch {
        /* typing on */
      }
    }, 200);
    return () => {
      clearTimeout(id);
      controller.abort();
    };
  }, [query, searching]);

  const total = teams.length + results.players.length + results.users.length + results.threads.length;
  const go = (href: string) => {
    setOpen(false);
    setExpanded(false);
    router.push(href);
  };

  const box = (
    <form
      action="/search"
      method="get"
      role="search"
      className="relative w-full"
      onSubmit={() => {
        setOpen(false);
        setExpanded(false);
      }}
    >
      {/* The magnifier sits inside the bar's left edge and is the submit button. */}
      <button type="submit" aria-label="Search" className="absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-muted hover:text-fg">
        🔍
      </button>
      <input
        ref={inputRef}
        name="q"
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onFocus={() => total > 0 && setOpen(true)}
        onKeyUp={() => teams.length > 0 && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder="Search players, teams, people, posts"
        aria-label="Search players, teams, people and posts"
        className="h-9 w-full rounded-full border border-edge bg-bg pl-9 pr-3 text-sm outline-none placeholder:text-muted focus:border-accent"
      />
      {/* The dropdown is as wide as the bar from `sm` up; on a phone's expanded strip it hangs
          from the right edge and stays inside the viewport. */}
      {open && searching && total > 0 && (
        <div className="absolute right-0 top-full z-30 mt-1 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-edge bg-card shadow-lg sm:left-0 sm:w-auto sm:max-w-none">
          {teams.length > 0 && (
            <Group label="Teams">
              {teams.map((t) => (
                <Row key={t.id} onSelect={() => go(`/teams/${t.id}`)}>
                  <TeamLogo team={t} size={24} />
                  <span className="min-w-0 flex-1 truncate">{t.name}</span>
                  <span className="shrink-0 text-xs text-muted">{t.id}</span>
                </Row>
              ))}
            </Group>
          )}
          {results.players.length > 0 && (
            <Group label="Players">
              {results.players.map((p) => (
                <Row
                  key={p.id}
                  onSelect={() => go(`/players/${p.id}`)}
                  // Add to / drop from "my players" right here, without the trip to the page
                  // (DESIGN_NOTES §11). The row itself still opens the profile.
                  aside={<RosterToggle playerId={p.id} onRoster={p.onRoster} isSignedIn={results.signedIn} size="sm" />}
                >
                  <PlayerAvatar name={p.name} photoUrl={p.photoUrl} size={24} injuryStatus={p.injuryStatus} />
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  <span className="shrink-0 text-xs text-muted">
                    {positionLabel(p.position)} · {p.team ?? "FA"}
                  </span>
                </Row>
              ))}
            </Group>
          )}
          {results.users.length > 0 && (
            <Group label="People">
              {results.users.map((u) => (
                <Row key={u.id} onSelect={() => go(`/u/${u.id}`)}>
                  <span className="min-w-0 flex-1 truncate">{u.username}</span>
                </Row>
              ))}
            </Group>
          )}
          {results.threads.length > 0 && (
            <Group label="Posts">
              {results.threads.map((t) => (
                <Row key={t.id} onSelect={() => go(t.path)}>
                  <span className="min-w-0 flex-1 truncate">{t.title}</span>
                </Row>
              ))}
            </Group>
          )}
          <Link href={`/search?q=${encodeURIComponent(query.trim())}`} onMouseDown={(e) => e.preventDefault()} className="block border-t border-edge px-3 py-2 text-center text-xs text-accent hover:bg-hover">
            See all results →
          </Link>
        </div>
      )}
    </form>
  );

  return (
    <>
      <div className="hidden sm:block">{box}</div>
      <div className="sm:hidden">
        {expanded ? (
          <div className="absolute inset-x-0 top-0 z-20 flex h-14 items-center gap-2 bg-card px-4">
            <div className="flex-1">{box}</div>
            <button
              type="button"
              onClick={() => {
                setExpanded(false);
                setOpen(false);
              }}
              aria-label="Close search"
              className="text-muted hover:text-fg"
            >
              ✕
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              setExpanded(true);
              setTimeout(() => inputRef.current?.focus(), 0);
            }}
            aria-label="Search"
            className="rounded-md px-1.5 py-1 text-muted hover:bg-hover hover:text-fg"
          >
            🔍
          </button>
        )}
      </div>
    </>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="border-b border-edge last:border-b-0">
      <div className="px-3 pt-2 text-[10px] font-semibold uppercase tracking-wide text-muted">{label}</div>
      <ul className="pb-1">{children}</ul>
    </div>
  );
}

/** One suggestion: the row is a button that navigates; `aside` is a sibling control that doesn't. */
function Row({ onSelect, aside, children }: { onSelect: () => void; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex items-center hover:bg-hover">
      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={onSelect} className="flex min-w-0 flex-1 items-center gap-2 px-3 py-1.5 text-left text-sm">
        {children}
      </button>
      {/* mousedown is swallowed so the input keeps focus and the dropdown stays open through the click. */}
      {aside && (
        <span className="shrink-0 pr-2" onMouseDown={(e) => e.preventDefault()}>
          {aside}
        </span>
      )}
    </li>
  );
}
