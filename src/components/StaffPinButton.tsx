"use client";

import { useState, useTransition } from "react";
import { toggleStaffPin } from "@/lib/actions/pins";
import { pinScopeLabel, pinKey, type PinScope } from "@/lib/pins";

type Props = { threadId: string; scope: PinScope; pinned: boolean };

/**
 * A moderator's "pin to this page" / "unpin" in a row's meta line (DESIGN_NOTES §11) —
 * the same quiet text-link shape as the author's own profile pin and the delete link.
 */
export function StaffPinButton({ threadId, scope, pinned: initial }: Props) {
  const [pinned, setPinned] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function click() {
    const previous = pinned;
    setPinned(!pinned);
    setError(null);
    startTransition(async () => {
      const result = await toggleStaffPin(threadId, pinKey(scope));
      if (result.ok) setPinned(result.pinned);
      else {
        setPinned(previous);
        setError(result.error);
      }
    });
  }

  return (
    <span className="inline-flex items-center gap-1">
      <button
        type="button"
        onClick={click}
        disabled={pending}
        title={pinned ? `Unpin from ${pinScopeLabel(scope)}` : `Pin to ${pinScopeLabel(scope)} (staff)`}
        className={`underline-offset-2 hover:underline disabled:opacity-60 ${pinned ? "text-accent" : ""}`}
      >
        {pinned ? "🛠 unpin" : "🛠 pin here"}
      </button>
      {error && (
        <span role="alert" className="text-danger">
          {error}
        </span>
      )}
    </span>
  );
}
