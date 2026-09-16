"use client";

// "Who is this post about?" — search players and add them as chips. Zero is fine (a
// general post); several is fine (a start/sit question). A fixed chip (the page's own
// player) can't be removed. Serialised into a hidden `playerIds` field for the action.

import { useEffect, useState } from "react";
import { positionLabel } from "@/lib/fantasy/positions";

export type TagPlayer = { id: string; name: string; position: string; team: string | null };

type Props = {
  fixed?: TagPlayer | null;
  max?: number;
  /** What an empty row says. A team page's composer overrides the "general post" wording. */
  emptyLabel?: string;
};

export function PlayerTagPicker({ fixed = null, max = 6, emptyLabel = "nobody in particular (a general post)" }: Props) {
  const [tags, setTags] = useState<TagPlayer[]>([]);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<TagPlayer[]>([]);
  const [open, setOpen] = useState(false);
  const all = fixed ? [fixed, ...tags] : tags;
  const searching = query.trim().length >= 2 && all.length < max;

  useEffect(() => {
    if (!searching) return;
    const controller = new AbortController();
    const id = setTimeout(async () => {
      try {
        const res = await fetch(`/api/v1/players?q=${encodeURIComponent(query.trim())}&limit=8&untracked=1`, { signal: controller.signal });
        if (!res.ok) return;
        const data = (await res.json()) as { players: TagPlayer[] };
        setResults(data.players);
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

  const add = (p: TagPlayer) => {
    if (!all.some((t) => t.id === p.id)) setTags((ts) => [...ts, p]);
    setQuery("");
    setOpen(false);
  };

  return (
    <div>
      <input type="hidden" name="playerIds" value={JSON.stringify(tags.map((t) => t.id))} />
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-muted">About:</span>
        {all.length === 0 && <span className="text-xs text-muted">{emptyLabel}</span>}
        {all.map((p) => (
          <span key={p.id} className={`inline-flex items-center gap-1 rounded-full border px-2 py-px text-xs ${p.id === fixed?.id ? "border-accent" : "border-edge"}`}>
            <span className="font-medium">{p.name}</span>
            <span className="text-muted">{positionLabel(p.position)}</span>
            {p.id !== fixed?.id && (
              <button type="button" onClick={() => setTags((ts) => ts.filter((t) => t.id !== p.id))} aria-label={`Remove ${p.name}`} className="ml-0.5 text-muted hover:text-danger">
                ×
              </button>
            )}
          </span>
        ))}
        {all.length < max && (
          <span className="relative">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => results.length && setOpen(true)}
              onBlur={() => setTimeout(() => setOpen(false), 150)}
              placeholder={all.length ? "+ another player" : "+ tag a player"}
              aria-label="Tag a player"
              className="w-40 rounded-full border border-dashed border-edge bg-transparent px-2 py-px text-xs outline-none placeholder:text-muted focus:border-accent"
            />
            {open && searching && results.length > 0 && (
              <ul className="absolute left-0 z-10 mt-1 w-64 overflow-hidden rounded-lg border border-edge bg-card shadow-lg">
                {results
                  .filter((r) => !all.some((t) => t.id === r.id))
                  .map((r) => (
                    <li key={r.id}>
                      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => add(r)} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-hover">
                        <span className="min-w-0 flex-1 truncate">{r.name}</span>
                        <span className="text-xs text-muted">
                          {positionLabel(r.position)} · {r.team ?? "FA"}
                        </span>
                      </button>
                    </li>
                  ))}
              </ul>
            )}
          </span>
        )}
      </div>
    </div>
  );
}
