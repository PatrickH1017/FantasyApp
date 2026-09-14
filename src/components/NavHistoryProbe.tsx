"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { noteHistoryMoved, noteUrl } from "@/lib/nav-history";

/**
 * Renders nothing. It watches the URL so BackLink can tell "you got here from somewhere on
 * this site" from "you opened this link cold" — see src/lib/nav-history.ts. Mounted once in
 * the root layout, which doesn't remount between navigations, so the count survives them.
 */
export function NavHistoryProbe() {
  const pathname = usePathname();
  const search = useSearchParams().toString();

  // Reported during render rather than from an effect, and deliberately so: this component
  // sits above the page in the tree, so its render always happens before the page's
  // BackLink reads the count, while an effect would run after BackLink had already decided
  // whether it has anywhere to go back to. noteUrl() ignores a URL it already holds, so
  // re-renders and double renders count once.
  if (typeof window !== "undefined") noteUrl(pathname, search);

  useEffect(() => {
    const onPop = () => noteHistoryMoved();
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  return null;
}
