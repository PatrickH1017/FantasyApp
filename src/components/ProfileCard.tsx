"use client";

import { useActionState, useState } from "react";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { updateProfile, type AccountFormState } from "@/lib/actions/auth";
import type { SessionUser } from "@/lib/auth";
import { BIO_MAX, DISPLAY_NAME_MAX } from "@/lib/validation";

const inputClass =
  "w-full rounded-lg border border-edge bg-card px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-accent";

/**
 * "Edit profile" on your own page: the name people see on every post, a picture, and a
 * line about yourself. The picture is a link you paste — there's no upload pipeline yet —
 * and it previews live so a dead link is obvious before saving.
 */
export function ProfileCard({ user, avatarUrl, bio }: { user: SessionUser; avatarUrl: string | null; bio: string | null }) {
  const [state, action, pending] = useActionState<AccountFormState, FormData>(updateProfile, {});
  const [preview, setPreview] = useState(avatarUrl ?? "");
  const [name, setName] = useState(user.displayName);

  return (
    <details id="profile" className="mb-4 rounded-xl border border-edge bg-card p-4 [&_summary]:cursor-pointer">
      <summary className="text-sm font-semibold">
        Edit profile
        <span className="ml-2 font-normal text-muted">name, picture, bio</span>
      </summary>

      <form key={state.success} action={action} className="mt-3 space-y-3">
        <div className="flex items-start gap-3">
          <PlayerAvatar name={name || user.displayName} photoUrl={preview.trim() || null} size={56} />
          <div className="min-w-0 flex-1 space-y-3">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-muted">Display name</span>
              <input
                name="displayName"
                type="text"
                required
                maxLength={DISPLAY_NAME_MAX}
                defaultValue={user.displayName}
                onChange={(e) => setName(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-muted">Picture (link)</span>
              <input
                name="avatarUrl"
                type="url"
                inputMode="url"
                defaultValue={avatarUrl ?? ""}
                onChange={(e) => setPreview(e.target.value)}
                placeholder="https://…"
                className={inputClass}
              />
            </label>
          </div>
        </div>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-muted">Bio</span>
          <textarea name="bio" rows={2} maxLength={BIO_MAX} defaultValue={bio ?? ""} placeholder="Who you are, which team you suffer for…" className={`${inputClass} resize-y`} />
        </label>
        <div className="flex items-center gap-3">
          <button type="submit" disabled={pending} className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-fg hover:opacity-90 disabled:opacity-60">
            {pending ? "Saving…" : "Save profile"}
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
