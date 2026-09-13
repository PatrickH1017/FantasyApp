"use client";

// The header search. A text box from `sm` up; on a phone a magnifying glass that expands
// into the box. Typing shows the closest matches in a dropdown (players, then people, then
// posts) — Enter or the button still goes to /search for the full list, so it works
// without JavaScript too.

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { positionLabel } from "@/lib/fantasy/positions";
import { SEARCH_MIN } from "@/lib/queries/search-shared";

type Suggestions = {
  players: { id: string; name: string; position: string; team: string | null; photoUrl: string | null; injuryStatus: string | null }[];
  users: { id: string; displayName: string }[];
  threads: { id: string; title: string; path: string }[];
};

const EMPTY: Suggestions = { players: [], users: [], threads: [] };

export function SearchBox() {
  const params = useSearchParams();
  const router = useRouter();
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [results, setResults] = useState<Suggestions>(EMPTY);
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const searching = query.trim().length >= SEARCH_MIN;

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

  const total = results.players.length + results.users.length + results.threads.length;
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
      className="relative flex items-center gap-1"
      onSubmit={() => {
        setOpen(false);
        setExpanded(false);
      }}
    >
      <input
        ref={inputRef}
        name="q"
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onFocus={() => total > 0 && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder="Players, people, posts"
        aria-label="Search players, people and posts"
        className="w-full rounded-lg border border-edge bg-bg px-3 py-1.5 text-sm outline-none placeholder:text-muted focus:border-accent sm:w-40 md:w-56 lg:w-64"
      />
      <button type="submit" aria-label="Search" className="rounded-md px-1.5 py-1 text-muted hover:bg-hover hover:text-fg">
        🔍
      </button>
      {open && searching && total > 0 && (
        <div className="absolute right-0 top-full z-30 mt-1 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-edge bg-card shadow-lg">
          {results.players.length > 0 && (
            <Group label="Players">
              {results.players.map((p) => (
                <Row key={p.id} onSelect={() => go(`/players/${p.id}`)}>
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
                  <span className="min-w-0 flex-1 truncate">{u.displayName}</span>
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

function Row({ onSelect, children }: { onSelect: () => void; children: React.ReactNode }) {
  return (
    <li>
      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={onSelect} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-hover">
        {children}
      </button>
    </li>
  );
}
