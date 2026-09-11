"use client";

import Image from "next/image";
import { useState } from "react";
import { initials } from "@/lib/format";
import { injuryStyle } from "@/lib/injury";

type Props = {
  name: string;
  photoUrl: string | null;
  /** Pixel size (square). */
  size?: number;
  /**
   * Sleeper injury designation. When set, the headshot gets a colored ring and an
   * ESPN-style letter badge on its bottom-right corner (Q, D, O, IR, …).
   */
  injuryStatus?: string | null;
  className?: string;
};

/**
 * Sleeper headshot with an initials fallback. Sleeper's CDN returns 403 for players
 * without a photo, so the fallback is driven by the image error event.
 */
export function PlayerAvatar({ name, photoUrl, size = 40, injuryStatus, className = "" }: Props) {
  const [failed, setFailed] = useState(false);
  const showImage = photoUrl && !failed;
  const injury = injuryStyle(injuryStatus);

  // Badge scales with the avatar but never gets too small to read.
  const badgeHeight = Math.max(14, Math.round(size * 0.4));
  const badgeFont = Math.max(8, Math.round(badgeHeight * 0.62));

  return (
    <span
      className={`relative inline-block shrink-0 ${className}`}
      style={{ width: size, height: size }}
      title={injury ? `${name} — ${injury.label}` : undefined}
    >
      <span
        className={`flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-accent-soft font-semibold text-accent ${
          injury ? `ring-2 ${injury.ring}` : ""
        }`}
        style={{ fontSize: Math.max(10, size * 0.36) }}
        aria-hidden="true"
      >
        {showImage ? (
          <Image
            src={photoUrl}
            alt=""
            width={size}
            height={size}
            unoptimized
            className="h-full w-full object-cover object-top"
            onError={() => setFailed(true)}
          />
        ) : (
          initials(name)
        )}
      </span>
      {injury && (
        <span
          className={`absolute -bottom-0.5 -right-1 flex items-center justify-center rounded-full px-1 font-bold uppercase leading-none tracking-tight ring-2 ring-card ${injury.badge}`}
          style={{ height: badgeHeight, minWidth: badgeHeight, fontSize: badgeFont }}
          aria-label={injury.label}
          role="img"
        >
          {injury.code}
        </span>
      )}
    </span>
  );
}
