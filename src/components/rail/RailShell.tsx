"use client";

// The rail's chrome (DESIGN_NOTES §11), shared by both edges of the page. One architecture,
// two mirrored instances: the left rail (your fantasy rosters) and the right rail (the live
// scoreboard, your favourite NFL teams) are the same shell with a `side`, not two systems.
//
// Two shapes depending on how wide the window is:
// - **Wide (`2xl`, 1536px and up): persistent.** The panels sit open in the page's own
//   margin beside the centred content column (`max-w-3xl` = 48rem, so the margin at 1536px
//   is 384px a side and a 320px card fits with room), anchored to the column rather than
//   the window edge. `layout="tabs"` is one card with a badge switcher across its top
//   (the left rail: one tab per fantasy team); `layout="stack"` is one card per panel,
//   stacked, sharing the same vertical footprint with internal scrolling (the right rail:
//   scoreboard above, teams below).
// - **Narrower desktops (`lg` to `2xl`): an icon dock + drawer.** A 3.5rem strip of icons on
//   the edge; clicking one opens the panel as a 320px overlay drawer beside it (click
//   again or Esc closes). Laptop margins are ~130–170px, so a panel can't be permanent.
// - Below `lg`: nothing — the phone's bottom tab bar owns navigation.
//
// A panel is a `RailPanel`: an icon for the dock/switcher and a render function that gets
// `onClose` only in the drawer (the persistent card has nothing to close). Adding a panel
// anywhere is one entry in the list the server builds — never a third shell.

import { useEffect, useState, type ReactNode } from "react";

export type RailPanel = {
  id: string;
  label: string;
  /** The dock button's face (36px) and the switcher's (28px). */
  icon: (size: number) => ReactNode;
  render: (ctx: { onClose?: () => void }) => ReactNode;
};

type Props = {
  side: "left" | "right";
  layout: "tabs" | "stack";
  panels: RailPanel[];
  /** Whether the window is at or past the wide breakpoint — decides which shell mounts content. */
  wide: boolean;
};

/** Tailwind's `2xl` — the width from which panels live in the margin. Keep in step with the classes below. */
export const WIDE_QUERY = "(min-width: 1536px)";

const CARD = "flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-edge bg-card shadow-sm";

export function RailShell({ side, layout, panels, wide }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const selected = panels.find((p) => p.id === selectedId) ?? panels[0];

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawerOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  if (!selected) return null;

  const button = (panel: RailPanel, size: number, pressed: boolean, onClick: () => void) => (
    <button
      key={panel.id}
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      aria-label={panel.label}
      title={panel.label}
      className={`rounded-xl p-1 transition-colors hover:bg-hover ${pressed ? "bg-hover ring-2 ring-accent" : ""}`}
    >
      {panel.icon(size)}
    </button>
  );

  const edge = side === "left" ? "left-0 border-r" : "right-0 border-l";
  const beside = side === "left" ? "left-14 border-r" : "right-14 border-l";
  const anchored = side === "left" ? "left-[calc(50vw-45.5rem)]" : "right-[calc(50vw-45.5rem)]";

  return (
    <>
      {/* Narrow desktops: the icon dock, and the drawer it opens. Both shells are CSS-gated
          so the first paint is right before hydration; panel content only mounts in the
          shell the window actually shows, so nothing is fetched twice. */}
      <nav
        aria-label={side === "left" ? "Your rail" : "Scoreboard rail"}
        className={`fixed bottom-0 top-14 z-10 hidden w-14 flex-col items-center gap-1 overflow-y-auto border-edge bg-card/95 py-2 backdrop-blur lg:flex 2xl:hidden ${edge}`}
      >
        {panels.map((panel) =>
          button(panel, 36, drawerOpen && selected.id === panel.id, () => {
            if (drawerOpen && selected.id === panel.id) setDrawerOpen(false);
            else {
              setSelectedId(panel.id);
              setDrawerOpen(true);
            }
          }),
        )}
      </nav>
      {drawerOpen && !wide && (
        <aside
          role="dialog"
          aria-label={selected.label}
          className={`fixed bottom-0 top-14 z-10 hidden w-80 flex-col border-edge bg-card shadow-xl motion-safe:animate-fade-up lg:flex 2xl:hidden ${beside}`}
        >
          {selected.render({ onClose: () => setDrawerOpen(false) })}
        </aside>
      )}

      {/* Wide monitors: the panels, open all the time, in the margin. Anchored to the content
          column: its left edge is at 50vw − 24rem, so a card 1.5rem outside it starts at
          50vw − 45.5rem (24 + 1.5 + its own 20rem); mirrored for the right side. */}
      <div className={`fixed bottom-4 top-[4.5rem] z-10 hidden w-80 flex-col gap-4 2xl:flex ${anchored}`}>
        {layout === "tabs" ? (
          <section className={CARD} aria-label={selected.label}>
            {panels.length > 1 && (
              <div className="flex items-center gap-1 border-b border-edge px-2 py-1.5" role="tablist">
                {panels.map((panel) => button(panel, 28, selected.id === panel.id, () => setSelectedId(panel.id)))}
              </div>
            )}
            {wide && selected.render({})}
          </section>
        ) : (
          panels.map((panel) => (
            <section key={panel.id} className={CARD} aria-label={panel.label}>
              {wide && panel.render({})}
            </section>
          ))
        )}
      </div>
    </>
  );
}

/** false on the server and until hydration, so a persistent card's content mounts only once the width is known. */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const update = () => setMatches(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, [query]);
  return matches;
}

/** A panel's header: icon or badge, title, a line under it, and the drawer's close button. */
export function PanelHeader({ icon, title, subtitle, onClose }: { icon: ReactNode; title: ReactNode; subtitle?: ReactNode; onClose?: () => void }) {
  return (
    <header className="flex items-start gap-2 border-b border-edge px-3 py-2.5">
      {icon}
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold">{title}</div>
        {subtitle && <div className="truncate text-xs text-muted">{subtitle}</div>}
      </div>
      {onClose && (
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-md px-1.5 py-0.5 text-muted hover:bg-hover hover:text-fg">
          ✕
        </button>
      )}
    </header>
  );
}

/** A dock face for a panel that isn't a team: an emoji on a soft disc. */
export function Glyph({ children, size }: { children: ReactNode; size: number }) {
  return (
    <span aria-hidden="true" className="inline-flex shrink-0 items-center justify-center rounded-full bg-accent-soft" style={{ width: size, height: size, fontSize: Math.round(size * 0.5), lineHeight: 1 }}>
      {children}
    </span>
  );
}
