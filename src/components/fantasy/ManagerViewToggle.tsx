"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { setFantasyView } from "@/lib/actions/auth";

/** Commissioner ⇄ manager view. Sits at the right end of the league nav. */
export function ManagerViewToggle({ managerView }: { managerView: boolean }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <button
      type="button"
      disabled={pending}
      title={managerView ? "You're seeing the league as a manager. Switch back to run it." : "See the league the way a manager does — commissioner tools hidden"}
      onClick={() =>
        startTransition(async () => {
          await setFantasyView(managerView ? "commissioner" : "manager");
          router.refresh();
        })
      }
      className={`ml-auto shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium ${
        managerView ? "border-accent text-accent" : "border-edge text-muted hover:text-fg"
      }`}
    >
      👁 {managerView ? "Manager view · switch back" : "View as manager"}
    </button>
  );
}
