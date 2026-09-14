"use client";

// A person's picture next to their name. Same shape as PlayerAvatar — an image when
// there's a usable one, their initials when there isn't — but for accounts rather than
// players, and small enough to sit in a byline without pushing the line around.
//
// The picture is a link someone pasted, so it can 404, go private, or stop being an image
// at any time; the error event is what drives the fallback, exactly as it does for
// Sleeper's headshots.

import Image from "next/image";
import { useState } from "react";
import { initials } from "@/lib/format";

type Props = {
  name: string;
  avatarUrl: string | null;
  /** Pixel size (square). Bylines use 18–20; a profile header is much larger. */
  size?: number;
  className?: string;
};

export function UserAvatar({ name, avatarUrl, size = 18, className = "" }: Props) {
  const [failed, setFailed] = useState(false);
  const showImage = avatarUrl !== null && avatarUrl !== "" && !failed;
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent-soft font-semibold text-accent ${className}`}
      style={{ width: size, height: size, fontSize: Math.max(8, Math.round(size * 0.42)) }}
    >
      {showImage ? (
        <Image
          src={avatarUrl}
          alt=""
          width={size}
          height={size}
          unoptimized
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        initials(name)
      )}
    </span>
  );
}
