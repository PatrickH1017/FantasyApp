"use client";

// The wide picture across the top of a profile (and its hover card). A pasted link, so it
// can fail like any avatar does — the fallback is a quiet gradient strip rather than a
// broken image, and the layout keeps the same height either way.

import { useState } from "react";

type Props = {
  url: string | null;
  /** Vertical focus, 0 (top) to 100 (bottom) — the part of the picture the window shows (DESIGN_NOTES §11). */
  focus?: number;
  /** Height and spacing come from the caller: e.g. "h-32 sm:h-40 mb-4" or "h-16". */
  className?: string;
};

export function ProfileBanner({ url, focus = 50, className = "" }: Props) {
  const [failed, setFailed] = useState(false);
  const show = url !== null && url !== "" && !failed;

  return (
    <div
      aria-hidden="true"
      className={`w-full overflow-hidden rounded-xl bg-gradient-to-r from-accent-soft via-hover to-accent-soft ${className}`}
    >
      {show && (
        // eslint-disable-next-line @next/next/no-img-element -- user-pasted link; next/image would need every host allowlisted
        <img src={url} alt="" className="h-full w-full object-cover" style={{ objectPosition: `50% ${focus}%` }} onError={() => setFailed(true)} />
      )}
    </div>
  );
}
