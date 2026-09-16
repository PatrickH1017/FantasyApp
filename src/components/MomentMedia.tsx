"use client";

// The one picture/GIF a Moment can carry. The link was allowlisted when the Moment was
// saved (src/lib/media.ts), so anything reaching here is from a host we trust to draw
// inline; if it 404s later the box simply disappears rather than showing a broken image.

import { useState } from "react";

type Props = {
  url: string;
  /** "row" caps the height for lists; "full" lets the detail page show the whole thing. */
  variant?: "row" | "full";
};

export function MomentMedia({ url, variant = "row" }: Props) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <div className={`mt-2 overflow-hidden rounded-lg border border-edge bg-hover ${variant === "row" ? "max-h-72" : ""}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- allowlisted third-party media; next/image would need every host configured */}
      <img
        src={url}
        alt=""
        loading="lazy"
        onError={() => setFailed(true)}
        className={`w-full object-contain ${variant === "row" ? "max-h-72" : "max-h-[32rem]"}`}
      />
    </div>
  );
}
