"use client";

// A link that behaves like a tab: it swaps the list in place instead of navigating —
// no jump to the top, no loading skeleton flash. The href is real, so it still works
// without JavaScript, and middle-click / "open in new tab" behave normally.
//
// Why not just <Link scroll={false}>: that keeps the scroll offset, but the router still
// shows the route's loading state while the new payload arrives. The page briefly becomes
// short, the browser clamps the scroll, and you end up at the top anyway. Pushing inside a
// transition keeps the current content on screen until the new one is ready.

import { useRouter } from "next/navigation";
import { useTransition } from "react";

type Props = {
  href: string;
  children: React.ReactNode;
  className?: string;
  /** `aria-current="page"` for the active tab. */
  current?: boolean;
  /** For pill-style pickers, where `aria-pressed` reads better than `aria-current`. */
  pressed?: boolean;
  title?: string;
  "aria-label"?: string;
};

export function TabLink({ href, children, className = "", current, pressed, ...rest }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <a
      href={href}
      aria-current={current ? "page" : undefined}
      // A pill picker reads as a toggle, not a link, so give it the matching role.
      role={pressed === undefined ? undefined : "button"}
      aria-pressed={pressed}
      data-pending={pending ? "" : undefined}
      onClick={(e) => {
        // Let the browser handle modified clicks (new tab, download, …).
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        startTransition(() => router.push(href, { scroll: false }));
      }}
      className={`${className} ${pending ? "opacity-60" : ""}`}
      {...rest}
    >
      {children}
    </a>
  );
}
