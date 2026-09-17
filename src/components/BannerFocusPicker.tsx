"use client";

// Drag-to-reposition for the profile banner (DESIGN_NOTES §11): the picture sits in the
// same fixed-height window the profile shows it in; drag it up or down until the part you
// want is in view. What's saved is one number — the vertical focus as a percentage, the
// value `object-position` takes — through a range input that doubles as the keyboard and
// touch-friendly control. No stored crop, no upload: the link stays what it was.

import { useRef, useState } from "react";

type Props = {
  url: string;
  /** The saved focus, 0 (top) to 100 (bottom). */
  initialFocus: number;
  name?: string;
};

export function BannerFocusPicker({ url, initialFocus, name = "bannerFocus" }: Props) {
  const [focus, setFocus] = useState(initialFocus);
  const [failed, setFailed] = useState(false);
  const drag = useRef<{ startY: number; startFocus: number; height: number } | null>(null);

  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

  return (
    <div className="mt-2">
      <div
        className={`relative h-32 w-full select-none overflow-hidden rounded-lg bg-gradient-to-r from-accent-soft via-hover to-accent-soft sm:h-40 ${failed ? "" : "cursor-grab active:cursor-grabbing"}`}
        onPointerDown={(e) => {
          if (failed) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { startY: e.clientY, startFocus: focus, height: e.currentTarget.clientHeight };
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          // Dragging the picture down should reveal more of its top — the focus goes down.
          const dy = e.clientY - drag.current.startY;
          setFocus(clamp(drag.current.startFocus - (dy / drag.current.height) * 100));
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        title={failed ? undefined : "Drag to choose which part of the picture shows"}
      >
        {!failed && (
          // eslint-disable-next-line @next/next/no-img-element -- a pasted link previewed live; next/image would need the host allowlisted
          <img src={url} alt="" draggable={false} className="h-full w-full object-cover" style={{ objectPosition: `50% ${focus}%` }} onError={() => setFailed(true)} />
        )}
        {!failed && <span className="pointer-events-none absolute bottom-1 right-2 rounded bg-card/80 px-1.5 py-px text-[10px] font-medium text-muted">drag to reposition</span>}
      </div>
      <label className="mt-1 flex items-center gap-2 text-xs text-muted">
        <span className="shrink-0">Focus</span>
        <input
          type="range"
          name={name}
          min={0}
          max={100}
          value={focus}
          onChange={(e) => setFocus(Number(e.target.value))}
          aria-label="Which part of the banner shows, top to bottom"
          className="w-full accent-[var(--accent)]"
        />
        <span className="w-8 shrink-0 text-right tabular-nums">{focus}%</span>
      </label>
    </div>
  );
}
