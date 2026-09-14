"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { backSteps, noteBackJump } from "@/lib/nav-history";

/**
 * A "back" link that goes where you actually came from. A thread reached from the homepage
 * goes back to the homepage — with the feed's scroll position intact, since this is a real
 * history move — while the same thread opened from a shared link, where there's nothing
 * behind it, falls back to `href` (the player's page, or home).
 *
 * `children` labels that fallback, so it can name the destination ("← Bijan"); a genuine
 * back move is labelled "← Back", because naming a player we're not going to would be a lie.
 */
export function BackLink({
  href,
  className,
  backLabel = "← Back",
  children,
}: {
  href: string;
  className?: string;
  backLabel?: string;
  children: ReactNode;
}) {
  const router = useRouter();
  // The *label* is read once, at mount: a client-side navigation renders this component
  // fresh in the browser so it sees the real count, and a cold load reads 0 on the server
  // and 0 again on the client, so there's nothing for hydration to disagree about. The
  // *destination* is read again on click, because the count can grow while you sit here —
  // flipping the comment sort adds a history entry that back has to step over too.
  const [hasHistory] = useState(() => backSteps() > 0);

  if (!hasHistory) {
    return (
      <Link href={href} className={className}>
        {children}
      </Link>
    );
  }

  return (
    <a
      href={href}
      className={className}
      onClick={(e) => {
        // Leave modified clicks alone — "open in a new tab" should get the real href.
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        const steps = backSteps();
        if (steps === 0) {
          router.push(href);
          return;
        }
        // Tell the tracker first: a jump we made ourselves shouldn't read as the browser's
        // back button, which is the one move we can't place and therefore stop trusting.
        noteBackJump(steps);
        window.history.go(-steps);
      }}
    >
      {backLabel}
    </a>
  );
}
