"use client";

// The header's layout from `sm` up (DESIGN_NOTES §11): the wordmark at the left edge, the
// account cluster at the right edge, and in the middle — on the page's own centreline —
// the search bar with the section links flanking it: Fantasy and Teams to its left,
// Communities and League Winner to its right. The bar is sized to whatever the two edge
// clusters leave (they're measured, so a staff account's wide cluster shrinks the bar
// rather than pushing it off centre), and when even that gets tight the links drop to
// their icons. Below `sm` it is the plain phone strip: logo, magnifier, account.

import Link from "next/link";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

export type HeaderNavItem = { href: string; icon: string; label: string };

type Props = {
  left: ReactNode;
  navLeft: HeaderNavItem[];
  search: ReactNode;
  navRight: HeaderNavItem[];
  right: ReactNode;
};

const GAP = 12; // px between the bar and each nav group
const BAR_MIN = 160;
const BAR_MAX = 480;
/** With less than this for bar + links, the links become icons. */
const COMPACT_BELOW = 760;

export function HeaderLayout({ left, navLeft, search, navRight, right }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const leftRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  const navLeftRef = useRef<HTMLDivElement>(null);
  const navRightRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<{ bar: number; compact: boolean } | null>(null);

  useLayoutEffect(() => {
    const measure = () => {
      const c = container.current;
      if (!c) return;
      const inner = c.clientWidth - 32; // px-4 either side
      const side = Math.max(leftRef.current?.offsetWidth ?? 0, rightRef.current?.offsetWidth ?? 0);
      // Room for the centre, measured from the wider edge cluster so the bar can sit on the
      // centreline without overlapping either. Compactness depends only on this, so the
      // link widths it changes can't make it flicker.
      const centre = inner - 2 * side - 2 * GAP;
      const compact = centre < COMPACT_BELOW;
      const nav = (navLeftRef.current?.offsetWidth ?? 0) + (navRightRef.current?.offsetWidth ?? 0);
      const bar = Math.max(BAR_MIN, Math.min(BAR_MAX, centre - nav - 2 * GAP));
      setLayout((prev) => (prev && prev.bar === bar && prev.compact === compact ? prev : { bar, compact }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    for (const el of [container.current, leftRef.current, rightRef.current, navLeftRef.current, navRightRef.current]) if (el) ro.observe(el);
    // Belt and braces: a viewport resize that doesn't change an observed box (rare) still re-measures.
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  const bar = layout?.bar ?? 320;
  const compact = layout?.compact ?? false;
  const beside = `calc(50% + ${bar / 2 + GAP}px)`;

  return (
    <div ref={container} className="relative mx-auto flex h-14 max-w-screen-2xl items-center gap-3 px-4 sm:block">
      <div ref={leftRef} className="flex shrink-0 items-center gap-2 sm:absolute sm:left-4 sm:top-1/2 sm:-translate-y-1/2">
        {left}
      </div>

      <div ref={navLeftRef} className="hidden items-center gap-0.5 sm:absolute sm:top-1/2 sm:flex sm:-translate-y-1/2" style={{ right: beside }}>
        {navLeft.map((item) => (
          <NavLink key={item.href} item={item} compact={compact} />
        ))}
      </div>
      {/* Phone: the magnifier, pushed right beside the account button. Desktop: the bar, centred. */}
      <div className="ml-auto sm:absolute sm:left-1/2 sm:top-1/2 sm:ml-0 sm:-translate-x-1/2 sm:-translate-y-1/2">
        <div className="sm:w-[var(--bar)]" style={{ ["--bar" as string]: `${bar}px` }}>
          {search}
        </div>
      </div>
      <div ref={navRightRef} className="hidden items-center gap-0.5 sm:absolute sm:top-1/2 sm:flex sm:-translate-y-1/2" style={{ left: beside }}>
        {navRight.map((item) => (
          <NavLink key={item.href} item={item} compact={compact} />
        ))}
      </div>

      <div ref={rightRef} className="flex shrink-0 items-center gap-2 sm:absolute sm:right-4 sm:top-1/2 sm:-translate-y-1/2 sm:gap-3">
        {right}
      </div>
    </div>
  );
}

function NavLink({ item, compact }: { item: HeaderNavItem; compact: boolean }) {
  return (
    <Link
      href={item.href}
      title={compact ? item.label : undefined}
      aria-label={compact ? item.label : undefined}
      className="whitespace-nowrap rounded-md px-2 py-1 text-sm font-medium text-muted hover:bg-hover hover:text-fg"
    >
      <span aria-hidden="true">{item.icon}</span>
      {!compact && <span className="ml-1">{item.label}</span>}
    </Link>
  );
}
