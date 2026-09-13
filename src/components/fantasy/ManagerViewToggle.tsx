"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { setFantasyView } from "@/lib/actions/auth";

/**
 * Commissioner ⇄ manager view, at the end of the league nav. Just the eye — the nav is
 * already full — with the explanation on hover and for screen readers. When manager view
 * is on it turns into a lit pill, because that state has to be obvious and reversible.
 */
export function ManagerViewToggle({ managerView }: { managerView: boolean }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const title = managerView
    ? "You're seeing this league as a manager — commissioner tools are hidden. Click to switch back."
    : "See the league the way a manager does: commissioner tools hidden";
  return (
    <button
      type="button"
      disabled={pending}
      title={title}
      aria-label={title}
      aria-pressed={managerView}
      onClick={() =>
        startTransition(async () => {
          await setFantasyView(managerView ? "commissioner" : "manager");
          router.refresh();
        })
      }
      className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-1 text-xs font-medium transition-colors disabled:opacity-60 ${
        managerView ? "border-accent bg-accent-soft text-accent" : "border-edge text-muted hover:border-accent hover:text-fg"
      }`}
    >
      <span aria-hidden="true">👁</span>
      {/* Only the active state spells itself out — an unlabelled eye would be a trap to get out of. */}
      {managerView && <span>Manager view</span>}
    </button>
  );
}
