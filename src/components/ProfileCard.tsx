"use client";

import { useActionState, useState } from "react";
import { BannerFocusPicker } from "@/components/BannerFocusPicker";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { updateProfile, type AccountFormState } from "@/lib/actions/auth";
import type { SessionUser } from "@/lib/auth";
import { BIO_MAX, DISPLAY_NAME_MAX, USERNAME_MAX } from "@/lib/validation";

const inputClass =
  "w-full rounded-lg border border-edge bg-card px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-accent";

/**
 * "Edit profile" on your own page: your two names, a picture, and a line about yourself.
 * The picture is a link you paste — there's no upload pipeline yet — and it previews live
 * so a dead link is obvious before saving.
 *
 * Two names, because they do different jobs: the username is unique and is what every post
 * is signed with, while the display name is just what you'd like to be called and can be
 * the same as somebody else's.
 */
export function ProfileCard({
  user,
  displayName,
  avatarUrl,
  bannerUrl,
  bannerFocus,
  bio,
}: {
  user: SessionUser;
  displayName: string | null;
  avatarUrl: string | null;
  bannerUrl: string | null;
  bannerFocus: number;
  bio: string | null;
}) {
  const [state, action, pending] = useActionState<AccountFormState, FormData>(updateProfile, {});
  const [preview, setPreview] = useState(avatarUrl ?? "");
  const [bannerPreview, setBannerPreview] = useState(bannerUrl ?? "");
  const [name, setName] = useState(displayName || user.username);

  return (
    <details id="profile" className="mb-4 rounded-xl border border-edge bg-card p-4 [&_summary]:cursor-pointer">
      <summary className="text-sm font-semibold">
        Edit profile
        <span className="ml-2 font-normal text-muted">names, picture, bio</span>
      </summary>

      <form key={state.success} action={action} className="mt-3 space-y-3">
        <div className="flex items-start gap-3">
          <PlayerAvatar name={name || user.username} photoUrl={preview.trim() || null} size={56} />
          <div className="min-w-0 flex-1 space-y-3">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-muted">Display name</span>
              <input
                name="displayName"
                type="text"
                maxLength={DISPLAY_NAME_MAX}
                defaultValue={displayName ?? ""}
                placeholder={user.username}
                onChange={(e) => setName(e.target.value || user.username)}
                className={inputClass}
              />
              <span className="mt-1 block text-xs text-muted">
                What you&apos;d like to be called, on your profile. Doesn&apos;t have to be unique, and
                leaving it empty just means you go by your username.
              </span>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-muted">Username</span>
              <input
                name="username"
                type="text"
                required
                maxLength={USERNAME_MAX}
                defaultValue={user.username}
                className={inputClass}
              />
              <span className="mt-1 block text-xs text-muted">
                Yours alone, and what every post you make is signed with.
              </span>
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
          <span className="mb-1 block text-xs font-medium text-muted">Banner (link)</span>
          <input
            name="bannerUrl"
            type="url"
            inputMode="url"
            defaultValue={bannerUrl ?? ""}
            onChange={(e) => setBannerPreview(e.target.value)}
            placeholder="https://… (a wide picture for the top of your profile)"
            className={inputClass}
          />
          {/* The preview is the crop window itself: drag the picture to choose what shows. */}
          {bannerPreview.trim() && <BannerFocusPicker key={bannerPreview.trim()} url={bannerPreview.trim()} initialFocus={bannerFocus} />}
        </label>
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
