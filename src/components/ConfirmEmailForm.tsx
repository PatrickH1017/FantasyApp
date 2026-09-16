"use client";

// The button behind a confirmation link. It's a submit rather than something the page does
// on load because mail scanners follow links in email: a token spent by a scanner is a token
// the person never got to use.

import Link from "next/link";
import { useActionState } from "react";
import { confirmEmail, type ConfirmState } from "@/lib/actions/email-verification";

export function ConfirmEmailForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<ConfirmState, FormData>(confirmEmail, {});

  if (state.email) {
    return (
      <div className="rounded-xl border border-edge bg-card p-4">
        <p className="text-sm font-medium">{state.email} is confirmed. That&apos;s the setup done.</p>
        <Link href="/" className="mt-3 inline-block text-sm text-accent hover:underline">
          Back to the site →
        </Link>
      </div>
    );
  }

  return (
    <form action={action}>
      <input type="hidden" name="token" value={token} />
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg hover:opacity-90 disabled:opacity-60"
      >
        {pending ? "Confirming…" : "Confirm this address"}
      </button>
      {state.error && <p className="mt-3 text-sm text-danger">{state.error}</p>}
    </form>
  );
}
