"use client";

// The header's layout from `sm` up (DESIGN_NOTES §11): the wordmark at the left edge, the
// account cluster at the right edge, and in the middle — on the page's own centreline —
// the search bar with the section links flanking it: Mods (staff), Fantasy and Teams to
// its left, Communities and League Winner to its right. The bar is sized to whatever the
// two edge clusters leave (they're measured, so a wide account cluster shrinks the bar
// rather than pushing it off centre). Each side decides for itself whether its links keep
// their labels: they stay as long as the group and at least the minimum bar fit between
// that side's cluster and the centreline, and only that side drops to icons otherwise —
// a long username never costs the left group its labels. Below `sm` it is the plain phone
// strip: logo, magnifier, account.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

export type HeaderNavItem = { href: string; icon: string; label: string; title?: string };

type Props = {
  left: ReactNode;
  navLeft: HeaderNavItem[];
  search: ReactNode;
  navRight: HeaderNavItem[];
  right: ReactNode;
};

type Layout = { bar: number; compactLeft: boolean; compactRight: boolean };

const GAP = 12; // px between the bar and each nav group, and between a group and its cluster
const BAR_MIN = 160;
const BAR_MAX = 480;
const INITIAL: Layout = { bar: 320, compactLeft: false, compactRight: false };

export function HeaderLayout({ left, navLeft, search, navRight, right }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const leftRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  const navLeftRef = useRef<HTMLDivElement>(null);
  const navRightRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<Layout>(INITIAL);
  // What the DOM currently shows, for the measurer (which can't see state).
  const shown = useRef<Layout>(INITIAL);
  // Each group's width *with labels*, remembered from the last render that showed them —
  // the first render always does. Deciding from this, not the live width, is what stops a
  // group that just lost its labels from flipping straight back.
  const labelled = useRef({ left: 0, right: 0 });

  useLayoutEffect(() => {
    const measure = () => {
      const c = container.current;
      if (!c) return;
      const half = (c.clientWidth - 32) / 2; // px-4 either side; the centreline is at `half`
      const navL = navLeftRef.current?.offsetWidth ?? 0;
      const navR = navRightRef.current?.offsetWidth ?? 0;
      if (!shown.current.compactLeft) labelled.current.left = navL;
      if (!shown.current.compactRight) labelled.current.right = navR;
      // Room between each cluster's inner edge and the centreline, less the gap beside the cluster.
      const roomLeft = half - (leftRef.current?.offsetWidth ?? 0) - GAP;
      const roomRight = half - (rightRef.current?.offsetWidth ?? 0) - GAP;
      const compactLeft = roomLeft < labelled.current.left + GAP + BAR_MIN / 2;
      const compactRight = roomRight < labelled.current.right + GAP + BAR_MIN / 2;
      // The bar is centred, so each half must fit its own side. Measured from the groups as
      // rendered; a group that is about to change size re-measures through its observer.
      const halfBar = Math.min(roomLeft - navL - GAP, roomRight - navR - GAP);
      const bar = Math.max(BAR_MIN, Math.min(BAR_MAX, 2 * halfBar));
      const next = { bar, compactLeft, compactRight };
      const prev = shown.current;
      if (prev.bar === bar && prev.compactLeft === compactLeft && prev.compactRight === compactRight) return;
      shown.current = next;
      setLayout(next);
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

  const { bar, compactLeft, compactRight } = layout;
  const beside = `calc(50% + ${bar / 2 + GAP}px)`;

  return (
    <div ref={container} className="relative mx-auto flex h-14 max-w-screen-2xl items-center gap-3 px-4 sm:block">
      <div ref={leftRef} className="flex shrink-0 items-center gap-2 sm:absolute sm:left-4 sm:top-1/2 sm:-translate-y-1/2">
        {left}
      </div>

      <div ref={navLeftRef} className="hidden items-center gap-0.5 sm:absolute sm:top-1/2 sm:flex sm:-translate-y-1/2" style={{ right: beside }}>
        {navLeft.map((item) => (
          <NavLink key={item.href} item={item} compact={compactLeft} />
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
          <NavLink key={item.href} item={item} compact={compactRight} />
        ))}
      </div>

      <div ref={rightRef} className="flex shrink-0 items-center gap-2 sm:absolute sm:right-4 sm:top-1/2 sm:-translate-y-1/2 sm:gap-3">
        {right}
      </div>
    </div>
  );
}

function NavLink({ item, compact }: { item: HeaderNavItem; compact: boolean }) {
  const pathname = usePathname();
  const current = pathname === item.href || pathname.startsWith(`${item.href}/`);
  return (
    <Link
      href={item.href}
      title={item.title ?? (compact ? item.label : undefined)}
      aria-label={compact ? item.label : undefined}
      aria-current={current ? "page" : undefined}
      className={`whitespace-nowrap rounded-md px-2 py-1 text-sm font-medium hover:bg-hover ${current ? "text-accent" : "text-muted hover:text-fg"}`}
    >
      <span aria-hidden="true">{item.icon}</span>
      {!compact && <span className="ml-1">{item.label}</span>}
    </Link>
  );
}
