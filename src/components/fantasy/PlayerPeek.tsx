"use client";

// Tap a player inside a league and his card slides up instead of leaving the page — the
// ESPN habit. Top to bottom: headshot and status, the freshest official news, this
// season's game log, then older news and discussion, each linking to its thread. A real
// <a> underneath, so middle-click and "open in new tab" still go to the page.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { GameLog } from "@/components/GameLog";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import type { GameLogRow } from "@/lib/fantasy/gamelog";
import { positionLabel } from "@/lib/fantasy/positions";
import type { ScoringStyle } from "@/lib/fantasy/scoring";
import { RelativeTime } from "@/components/RelativeTime";
import { SEED_FLAIR, type SeedKind } from "@/lib/seed-kinds";

type CardThread = { id: string; title: string; path: string; createdAt: string; seedKind: SeedKind | null; isSystemSeeded: boolean; sourceUrl: string | null; commentCount: number; score: number; author: string | null; hasPoll: boolean };
type Card = {
  player: { id: string; name: string; team: string | null; teamName: string; position: string; number: number | null; injuryStatus: string | null; injuryBodyPart: string | null; photoUrl: string | null; searchRank: number | null };
  gameLog: { season: number; rows: GameLogRow[] };
  news: CardThread[];
  threads: CardThread[];
};

type Props = { playerId: string; children: React.ReactNode; className?: string; scoring?: ScoringStyle | null };

export function PlayerPeek({ playerId, children, className = "", scoring }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <a
        href={`/players/${playerId}`}
        onClick={(e) => {
          // Plain click opens the card; modified clicks keep browser behaviour.
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
          e.preventDefault();
          setOpen(true);
        }}
        className={className}
      >
        {children}
      </a>
      {open && <PlayerCardDialog playerId={playerId} scoring={scoring} onClose={() => setOpen(false)} />}
    </>
  );
}

function PlayerCardDialog({ playerId, scoring, onClose }: { playerId: string; scoring?: ScoringStyle | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [card, setCard] = useState<Card | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/players/${playerId}/card`, { signal: controller.signal, cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Couldn't load this player.");
        setCard((await res.json()) as Card);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Couldn't load this player.");
      });
    return () => controller.abort();
  }, [playerId]);

  const p = card?.player;
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="m-0 h-full max-h-full w-full max-w-full bg-transparent p-0 backdrop:bg-black/60 sm:m-auto sm:h-auto sm:max-h-[90vh] sm:max-w-2xl"
    >
      <div className="flex h-full flex-col overflow-hidden bg-bg text-fg sm:h-auto sm:max-h-[90vh] sm:rounded-2xl sm:border sm:border-edge">
        <div className="flex items-start gap-3 border-b border-edge p-4">
          {p ? (
            <>
              <PlayerAvatar name={p.name} photoUrl={p.photoUrl} size={56} injuryStatus={p.injuryStatus} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-lg font-bold">{p.name}</div>
                <div className="text-sm text-muted">
                  {positionLabel(p.position)}
                  {p.number != null && ` #${p.number}`} · {p.teamName}
                  {p.searchRank != null && p.position !== "DEF" && ` · Sleeper #${p.searchRank}`}
                </div>
                {p.injuryStatus && (
                  <div className="mt-0.5 text-xs text-danger">
                    {p.injuryStatus}
                    {p.injuryBodyPart && ` · ${p.injuryBodyPart}`}
                  </div>
                )}
                <Link href={`/players/${p.id}`} className="mt-1 inline-block text-xs text-accent hover:underline">
                  Full page, threads &amp; alerts →
                </Link>
              </div>
            </>
          ) : (
            <div className="flex-1 text-sm text-muted">{error ?? "Loading…"}</div>
          )}
          <button type="button" onClick={onClose} aria-label="Close" className="shrink-0 rounded-lg px-2 py-1 text-lg leading-none text-muted hover:bg-hover hover:text-fg">
            ×
          </button>
        </div>
        <div className="space-y-5 overflow-y-auto p-4">
          {card ? (
            <>
              {card.news.length > 0 && <ThreadStrip title="Latest news" items={card.news} />}
              <GameLog season={card.gameLog.season} rows={card.gameLog.rows} position={card.player.position} scoring={scoring} compact />
              {card.threads.length > 0 && <ThreadStrip title={`More on ${card.player.name}`} items={card.threads} />}
              {card.news.length === 0 && card.threads.length === 0 && <p className="text-center text-sm text-muted">No news or threads yet.</p>}
            </>
          ) : (
            !error && <div className="h-40 animate-pulse rounded-xl bg-hover" />
          )}
        </div>
      </div>
    </dialog>
  );
}

function ThreadStrip({ title, items }: { title: string; items: CardThread[] }) {
  return (
    <section>
      <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">{title}</h3>
      <ul className="divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
        {items.map((t) => {
          const flair = t.seedKind ? SEED_FLAIR[t.seedKind] : null;
          return (
            <li key={t.id} className="px-3 py-2">
              <Link href={t.path} className="block text-sm font-medium leading-snug hover:underline">
                {t.title}
              </Link>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
                {t.isSystemSeeded ? (
                  <span className={`rounded px-1 py-px text-[10px] font-bold uppercase tracking-wide ${flair?.className ?? "bg-accent-soft text-accent"}`}>
                    {flair ? `${flair.icon} ${flair.label}` : "auto"}
                  </span>
                ) : (
                  <span>{t.author ?? "deleted user"}</span>
                )}
                <RelativeTime date={new Date(t.createdAt)} />
                <span>· {t.commentCount} {t.commentCount === 1 ? "comment" : "comments"}</span>
                {t.hasPoll && <span>· 📊 poll</span>}
                {t.sourceUrl && (
                  <a href={t.sourceUrl} target="_blank" rel="noopener noreferrer" className="hover:underline">
                    source ↗
                  </a>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
