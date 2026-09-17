"use client";

// "Which community is this post for?" — the third sibling of PlayerTagPicker and
// TeamTagPicker (DESIGN_NOTES §11): type to search communities and pick one, or none for
// a post that lives on the homepage and its tagged players' pages alone. A fixed community
// (the page you're posting from) can't be changed here. One community per post, the way a
// Reddit post belongs to one subreddit. Serialised as a hidden `communityId`.

import { useEffect, useState } from "react";

export type PickCommunity = { id: string; slug: string; name: string };

type Props = { fixed?: PickCommunity | null };

export function CommunityPicker({ fixed = null }: Props) {
  const [chosen, setChosen] = useState<PickCommunity | null>(fixed);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PickCommunity[]>([]);
  const [open, setOpen] = useState(false);
  const searching = !chosen && query.trim().length >= 2;

  useEffect(() => {
    if (!searching) return;
    const controller = new AbortController();
    const id = setTimeout(async () => {
      try {
        const res = await fetch(`/api/v1/communities?q=${encodeURIComponent(query.trim())}&limit=8`, { signal: controller.signal });
        if (!res.ok) return;
        const data = (await res.json()) as { communities: PickCommunity[] };
        setResults(data.communities);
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

  return (
    <div>
      <input type="hidden" name="communityId" value={chosen?.id ?? ""} />
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-muted">Community:</span>
        {chosen ? (
          <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-px text-xs ${fixed ? "border-accent" : "border-edge"}`}>
            <span className="font-medium">c/{chosen.slug}</span>
            {!fixed && (
              <button type="button" onClick={() => setChosen(null)} aria-label={`Remove ${chosen.name}`} className="ml-0.5 text-muted hover:text-danger">
                ×
              </button>
            )}
          </span>
        ) : (
          <span className="relative">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => results.length && setOpen(true)}
              onBlur={() => setTimeout(() => setOpen(false), 150)}
              placeholder="+ post in a community"
              aria-label="Post in a community"
              className="w-44 rounded-full border border-dashed border-edge bg-transparent px-2 py-px text-xs outline-none placeholder:text-muted focus:border-accent"
            />
            {open && searching && results.length > 0 && (
              <ul className="absolute left-0 z-10 mt-1 w-64 overflow-hidden rounded-lg border border-edge bg-card shadow-lg">
                {results.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setChosen(c);
                        setQuery("");
                        setOpen(false);
                      }}
                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-hover"
                    >
                      <span className="min-w-0 flex-1 truncate">{c.name}</span>
                      <span className="text-xs text-muted">c/{c.slug}</span>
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
