"use client";

// The rail's Communities panel (DESIGN_NOTES §11): the ones you've joined, then the most
// active ones — discovery is the point, so "popular" is always there even for someone in
// none. Fetched once when the panel first shows.

import Link from "next/link";
import { useEffect, useState } from "react";
import { Glyph, PanelHeader } from "@/components/rail/RailShell";
import type { CommunitySummary } from "@/lib/queries/communities";

type Data = { popular: CommunitySummary[]; mine: CommunitySummary[] };
let cached: Data | null = null;

export function CommunitiesPanel({ onClose }: { onClose?: () => void }) {
  const [data, setData] = useState<Data | null>(cached);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/rail/communities")
      .then(async (res) => {
        if (!res.ok) throw new Error("Couldn't load communities.");
        const next = (await res.json()) as Data;
        if (cancelled) return;
        cached = next;
        setData(next);
      })
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : "Couldn't load communities."));
    return () => {
      cancelled = true;
    };
  }, []);

  const mineIds = new Set((data?.mine ?? []).map((c) => c.id));
  const popular = (data?.popular ?? []).filter((c) => !mineIds.has(c.id));

  return (
    <>
      <PanelHeader icon={<Glyph size={32}>💬</Glyph>} title="Communities" subtitle="Topic groups started by members" onClose={onClose} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {error && <p className="px-3 py-4 text-sm text-danger">{error}</p>}
        {!data && !error && <p className="px-3 py-4 text-sm text-muted">Loading…</p>}
        {data && (
          <>
            {data.mine.length > 0 && (
              <>
                <div className="border-b border-edge bg-hover/40 px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted">Yours</div>
                <List items={data.mine} />
              </>
            )}
            <div className="border-y border-edge bg-hover/40 px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted">Popular</div>
            {popular.length === 0 ? <p className="px-3 py-3 text-xs text-muted">No communities yet.</p> : <List items={popular} />}
            <Link href="/communities" className="block border-t border-edge px-3 py-2 text-center text-xs text-accent hover:bg-hover">
              All communities · start one →
            </Link>
          </>
        )}
      </div>
    </>
  );
}

function List({ items }: { items: CommunitySummary[] }) {
  return (
    <ul className="divide-y divide-edge">
      {items.map((c) => (
        <li key={c.id}>
          <Link href={`/c/${c.slug}`} className="block px-3 py-1.5 hover:bg-hover">
            <span className="block truncate text-sm font-medium">{c.name}</span>
            <span className="block truncate text-[11px] text-muted">
              c/{c.slug} · {c.memberCount} {c.memberCount === 1 ? "member" : "members"}
              {c.recentThreads > 0 && ` · ${c.recentThreads} this week`}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
