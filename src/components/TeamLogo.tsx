"use client";

import Image from "next/image";
import { useState } from "react";

type Props = {
  team: { id: string; name?: string; logoUrl: string | null };
  /** Pixel size (square). */
  size?: number;
  className?: string;
};

/**
 * A team's logo from Sleeper's CDN, falling back to the three-letter code in a circle if
 * the image is missing or fails — the same contract PlayerAvatar has with headshots.
 */
export function TeamLogo({ team, size = 40, className = "" }: Props) {
  const [failed, setFailed] = useState(false);
  const showImage = team.logoUrl && !failed;
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent-soft font-bold text-accent ${className}`}
      style={{ width: size, height: size, fontSize: Math.max(9, size * 0.3) }}
      title={team.name}
      aria-hidden={team.name ? undefined : "true"}
      role={team.name ? "img" : undefined}
      aria-label={team.name}
    >
      {showImage ? (
        <Image src={team.logoUrl!} alt="" width={size} height={size} unoptimized className="h-full w-full object-contain p-[8%]" onError={() => setFailed(true)} />
      ) : (
        team.id
      )}
    </span>
  );
}
