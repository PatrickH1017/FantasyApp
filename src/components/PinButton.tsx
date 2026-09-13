"use client";

// Pin your own post to the top of your profile. The standing-thread pattern: a show posts
// "drop your on-air questions here", pins it, and listeners find it on the profile instead
// of digging through a feed.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toggleThreadPin } from "@/lib/actions/threads";

export function PinButton({ threadId, pinned }: { threadId: string; pinned: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            const result = await toggleThreadPin(threadId, !pinned);
            if (!result.ok) setError(result.error);
            else router.refresh();
          });
        }}
        className="text-xs text-muted hover:text-accent hover:underline disabled:opacity-60"
      >
        {pending ? "…" : pinned ? "unpin" : "pin"}
      </button>
      {error && (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      )}
    </span>
  );
}
