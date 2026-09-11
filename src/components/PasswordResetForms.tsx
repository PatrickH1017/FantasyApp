"use client";

import Link from "next/link";
import { useActionState } from "react";
import {
  requestPasswordReset,
  resetPassword,
  type ResetPasswordState,
  type ResetRequestState,
} from "@/lib/actions/password-reset";
import { PASSWORD_MIN } from "@/lib/validation";

const inputClass =
  "w-full rounded-lg border border-edge bg-card px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-accent";

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState<ResetRequestState, FormData>(requestPasswordReset, {});

  if (state.sent) {
    return (
      <div className="rounded-xl border border-edge bg-card p-4 text-sm">
        <p className="font-medium">Check your email.</p>
        <p className="mt-1 text-muted">
          If there&apos;s an account for that address, a reset link is on its way. It works for
          the next hour.
        </p>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-3">
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Email</span>
        <input name="email" type="email" required autoComplete="email" autoFocus className={inputClass} />
      </label>
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-fg hover:opacity-90 disabled:opacity-60"
      >
        {pending ? "…" : "Send reset link"}
      </button>
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
          {state.error.includes("Contact us") && (
            <>
              {" "}
              <Link href="/contact" className="underline">
                Contact page
              </Link>
              .
            </>
          )}
        </p>
      )}
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<ResetPasswordState, FormData>(resetPassword, {});

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="token" value={token} />
      <label className="block">
        <span className="mb-1 block text-sm font-medium">New password</span>
        <input
          name="password"
          type="password"
          required
          minLength={PASSWORD_MIN}
          autoComplete="new-password"
          autoFocus
          placeholder={`At least ${PASSWORD_MIN} characters`}
          className={inputClass}
        />
      </label>
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-fg hover:opacity-90 disabled:opacity-60"
      >
        {pending ? "…" : "Set new password"}
      </button>
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}{" "}
          <Link href="/forgot" className="underline">
            Request a new link
          </Link>
          .
        </p>
      )}
    </form>
  );
}
