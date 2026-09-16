"use client";

// "Which teams is this post about?" — the team-side twin of PlayerTagPicker
// (DESIGN_NOTES §14). The 32 teams are static, so there is nothing to fetch: typing
// filters the list by code, city or nickname. A fixed chip (the team page's own team)
// can't be removed. Serialised into a hidden `teamIds` field for the action.

import { useState } from "react";
import { TEAMS, teamFullName, type TeamInfo } from "@/lib/teams";

export type TagTeam = { id: string; nickname: string };

type Props = { fixed?: TagTeam | null; max?: number };

function matches(t: TeamInfo, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  return t.id.toLowerCase().startsWith(needle) || t.city.toLowerCase().includes(needle) || t.nickname.toLowerCase().includes(needle);
}

export function TeamTagPicker({ fixed = null, max = 3 }: Props) {
  const [tags, setTags] = useState<TagTeam[]>([]);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const all = fixed ? [fixed, ...tags] : tags;
  const results = query.trim().length >= 1 ? TEAMS.filter((t) => matches(t, query) && !all.some((a) => a.id === t.id)).slice(0, 8) : [];

  const add = (t: TeamInfo) => {
    if (!all.some((a) => a.id === t.id)) setTags((ts) => [...ts, { id: t.id, nickname: t.nickname }]);
    setQuery("");
    setOpen(false);
  };

  return (
    <div>
      {/* The fixed team rides along too (unlike the player picker, no action argument carries it). */}
      <input type="hidden" name="teamIds" value={JSON.stringify(all.map((t) => t.id))} />
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-muted">Teams:</span>
        {all.length === 0 && <span className="text-xs text-muted">none</span>}
        {all.map((t) => (
          <span key={t.id} className={`inline-flex items-center gap-1 rounded-full border px-2 py-px text-xs ${t.id === fixed?.id ? "border-accent" : "border-edge"}`}>
            <span className="font-medium">{t.nickname}</span>
            <span className="text-muted">{t.id}</span>
            {t.id !== fixed?.id && (
              <button type="button" onClick={() => setTags((ts) => ts.filter((x) => x.id !== t.id))} aria-label={`Remove ${t.nickname}`} className="ml-0.5 text-muted hover:text-danger">
                ×
              </button>
            )}
          </span>
        ))}
        {all.length < max && (
          <span className="relative">
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setOpen(true);
              }}
              onFocus={() => setOpen(true)}
              onBlur={() => setTimeout(() => setOpen(false), 150)}
              placeholder={all.length ? "+ another team" : "+ tag a team"}
              aria-label="Tag a team"
              className="w-36 rounded-full border border-dashed border-edge bg-transparent px-2 py-px text-xs outline-none placeholder:text-muted focus:border-accent"
            />
            {open && results.length > 0 && (
              <ul className="absolute left-0 z-10 mt-1 w-64 overflow-hidden rounded-lg border border-edge bg-card shadow-lg">
                {results.map((t) => (
                  <li key={t.id}>
                    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => add(t)} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-hover">
                      <span className="min-w-0 flex-1 truncate">{teamFullName(t)}</span>
                      <span className="text-xs text-muted">{t.id}</span>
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
