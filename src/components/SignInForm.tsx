"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signIn, signUp, type AuthFormState } from "@/lib/actions/auth";
import { DISPLAY_NAME_MAX, PASSWORD_MIN } from "@/lib/validation";

const inputClass =
  "w-full rounded-lg border border-edge bg-card px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-accent";

type Props = {
  /** Where to send the user afterwards (same-site path). */
  next: string;
  autoFocus?: boolean;
};

export function SignUpForm({ next, autoFocus = false }: Props) {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(signUp, {});

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="next" value={next} />
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Display name</span>
        <input
          name="displayName"
          type="text"
          required
          maxLength={DISPLAY_NAME_MAX}
          autoComplete="nickname"
          autoFocus={autoFocus}
          defaultValue={state.values?.displayName}
          placeholder="What people will see on your posts"
          className={inputClass}
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Email</span>
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
          defaultValue={state.values?.email}
          placeholder="you@example.com"
          className={inputClass}
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Password</span>
        <input
          name="password"
          type="password"
          required
          minLength={PASSWORD_MIN}
          autoComplete="new-password"
          placeholder={`At least ${PASSWORD_MIN} characters`}
          className={inputClass}
        />
      </label>
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-fg hover:opacity-90 disabled:opacity-60"
      >
        {pending ? "…" : "Create account"}
      </button>
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
    </form>
  );
}

export function SignInForm({ next, autoFocus = false }: Props) {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(signIn, {});

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="next" value={next} />
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Email</span>
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
          autoFocus={autoFocus}
          defaultValue={state.values?.email}
          className={inputClass}
        />
      </label>
      <label className="block">
        <span className="mb-1 flex items-baseline justify-between text-sm font-medium">
          Password
          <Link href="/forgot" className="text-xs font-normal text-muted hover:text-fg hover:underline">
            Forgot password?
          </Link>
        </span>
        <input
          name="password"
          type="password"
          required
          autoComplete="current-password"
          className={inputClass}
        />
      </label>
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg border border-edge bg-card px-4 py-2 text-sm font-medium hover:border-accent disabled:opacity-60"
      >
        {pending ? "…" : "Sign in"}
      </button>
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
    </form>
  );
}
