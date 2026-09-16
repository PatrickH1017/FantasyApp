"use client";

import { useActionState, useState, useTransition } from "react";
import { requestEmailVerification } from "@/lib/actions/email-verification";
import { updateAccount, type AccountFormState } from "@/lib/actions/auth";
import type { SessionUser } from "@/lib/auth";
import { accountSetupGap, PASSWORD_MIN } from "@/lib/validation";

const inputClass =
  "w-full rounded-lg border border-edge bg-card px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-accent";

/** Account settings on your own profile: email and password. */
export function AccountCard({ user }: { user: SessionUser }) {
  const [state, action, pending] = useActionState<AccountFormState, FormData>(updateAccount, {});
  const gap = accountSetupGap(user);
  const needsSetup = gap !== null;

  return (
    <details
      id="account"
      open={needsSetup}
      className="mb-6 rounded-xl border border-edge bg-card p-4 [&_summary]:cursor-pointer"
    >
      <summary className="text-sm font-semibold">
        {needsSetup ? "Finish setting up your account" : "Account settings"}
        {!needsSetup && <span className="ml-2 font-normal text-muted">{user.email}</span>}
      </summary>
      <p className="mt-2 text-sm text-muted">
        {gap === "confirm"
          ? "Your email isn't confirmed yet. Confirming it is how you get back into this account if you forget your password — and it's what will let you change your username later."
          : gap === null
            ? "Change the email or password you sign in with."
            : "This account predates email sign-in. Add an email and password so you can sign in on any device — and so nobody else can take this name."}
      </p>

      {gap === "confirm" && <ConfirmEmailPrompt email={user.email ?? ""} />}

      <form key={state.success} action={action} className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-muted">Email</span>
          <input
            name="email"
            type="email"
            autoComplete="email"
            defaultValue={user.email ?? ""}
            placeholder="you@example.com"
            className={inputClass}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-muted">
            {user.hasPassword ? "New password (optional)" : "Password"}
          </span>
          <input
            name="newPassword"
            type="password"
            autoComplete="new-password"
            minLength={PASSWORD_MIN}
            placeholder={`At least ${PASSWORD_MIN} characters`}
            className={inputClass}
          />
        </label>
        {user.hasPassword && (
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-xs font-medium text-muted">Current password</span>
            <input
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              required
              className={inputClass}
            />
          </label>
        )}
        <div className="flex items-center gap-3 sm:col-span-2">
          <button
            type="submit"
            disabled={pending}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-fg hover:opacity-90 disabled:opacity-60"
          >
            {pending ? "Saving…" : "Save"}
          </button>
          {state.error && (
            <p role="alert" className="text-sm text-danger">
              {state.error}
            </p>
          )}
          {state.success && <p className="text-sm text-accent">{state.success}</p>}
        </div>
      </form>
    </details>
  );
}

/**
 * Shown while an address is unconfirmed: the link went out at sign-up, this asks for another
 * one. Rate-limited server-side, so leaning on it doesn't turn into a way to mail-bomb an
 * address someone else typed.
 */
function ConfirmEmailPrompt({ email }: { email: string }) {
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="mt-3 rounded-lg border border-edge bg-hover/40 px-3 py-2.5">
      <p className="text-sm">
        We sent a confirmation link to <span className="font-medium">{email}</span>.
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const result = await requestEmailVerification();
              setMessage(
                result.sent
                  ? { text: "Sent — check your inbox.", ok: true }
                  : { text: result.error ?? "That didn't work.", ok: false },
              );
            })
          }
          className="rounded-lg border border-edge px-3 py-1.5 text-xs font-medium hover:border-accent disabled:opacity-60"
        >
          {pending ? "Sending…" : "Send it again"}
        </button>
        {message && <p className={`text-xs ${message.ok ? "text-accent" : "text-danger"}`}>{message.text}</p>}
      </div>
      <p className="mt-2 text-xs text-muted">
        Wrong address? Change it below and we&apos;ll send the link to the new one.
      </p>
    </div>
  );
}
