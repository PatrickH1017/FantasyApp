"use client";

// Run a Server Action from a button: one pending flag, one error message, and a refresh
// when it worked. Every roster move and trade on these pages behaves the same way.

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export function useAction() {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const run = (action: () => Promise<{ ok: boolean; error?: string }>, after?: () => void, onError?: () => void) => {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        setError(result.error ?? "Something went wrong.");
        // Optimistic controls hand back a way to undo themselves when the server says no.
        onError?.();
      } else {
        after?.();
        router.refresh();
      }
    });
  };
  return { error, pending, run };
}
