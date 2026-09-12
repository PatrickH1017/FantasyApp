"use client";

import { useEffect } from "react";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto max-w-md px-4 py-16 text-center">
      <h1 className="text-2xl font-bold">Something went wrong</h1>
      <p className="mt-2 text-sm text-muted">
        {process.env.NODE_ENV === "development"
          ? "Usually this means the database isn't reachable. Check DATABASE_URL and try again."
          : "That's on us, not you. Give it a moment and try again."}
      </p>
      {error.digest && (
        <p className="mt-1 text-xs text-muted" title="Quote this if you contact us">
          Error id: {error.digest}
        </p>
      )}
      <button
        type="button"
        onClick={reset}
        className="mt-6 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-fg hover:opacity-90"
      >
        Try again
      </button>
    </main>
  );
}
