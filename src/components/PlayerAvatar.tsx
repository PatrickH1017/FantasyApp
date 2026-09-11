"use client";

import Image from "next/image";
import { useState } from "react";
import { initials } from "@/lib/format";

type Props = {
  name: string;
  photoUrl: string | null;
  /** Pixel size (square). */
  size?: number;
  className?: string;
};

/**
 * Sleeper headshot with an initials fallback. Sleeper's CDN returns 403 for players
 * without a photo, so the fallback is driven by the image error event.
 */
export function PlayerAvatar({ name, photoUrl, size = 40, className = "" }: Props) {
  const [failed, setFailed] = useState(false);
  const showImage = photoUrl && !failed;

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent-soft text-accent font-semibold ${className}`}
      style={{ width: size, height: size, fontSize: Math.max(10, size * 0.36) }}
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
  );
}
