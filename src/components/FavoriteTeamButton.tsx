"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toggleFavoriteTeam } from "@/lib/actions/teams";
import { plural } from "@/lib/format";

type Props = {
  teamId: string;
  favorite: boolean;
  favoriteCount: number;
  isSignedIn: boolean;
  /** "full" = button + count (the team page); "icon" = a star alone (the index). */
  variant?: "full" | "icon";
};

/** ★ Favourite / Favourited toggle with an optimistic count — FollowButton for teams. */
export function FavoriteTeamButton({ teamId, favorite, favoriteCount, isSignedIn, variant = "full" }: Props) {
  const [state, setState] = useState({ favorite, favoriteCount });
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const pathname = usePathname();

  function click() {
    if (!isSignedIn) {
      router.push(`/welcome?next=${encodeURIComponent(pathname)}`);
      return;
    }
    const previous = state;
    setState({ favorite: !state.favorite, favoriteCount: state.favoriteCount + (state.favorite ? -1 : 1) });
    startTransition(async () => {
      const result = await toggleFavoriteTeam(teamId);
      if (result.ok) setState({ favorite: result.favorite, favoriteCount: result.favoriteCount });
      else {
        setState(previous);
        if (result.error === "unauthorized") router.push(`/welcome?next=${encodeURIComponent(pathname)}`);
      }
    });
  }

  if (variant === "icon") {
    return (
      <button
        type="button"
        onClick={click}
        disabled={pending}
        aria-pressed={state.favorite}
        aria-label={state.favorite ? "Remove from favourites" : "Add to favourites"}
        title={state.favorite ? "Favourite team" : "Add to favourites"}
        className={`rounded-full p-1.5 text-lg leading-none transition-colors disabled:opacity-60 ${state.favorite ? "text-amber-500" : "text-muted hover:text-amber-500"}`}
      >
        {state.favorite ? "★" : "☆"}
      </button>
    );
  }

  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={click}
        disabled={pending}
        aria-pressed={state.favorite}
        className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-colors disabled:opacity-60 ${
          state.favorite ? "border border-edge bg-card text-fg hover:border-danger hover:text-danger" : "bg-accent text-accent-fg hover:opacity-90"
        }`}
      >
        {state.favorite ? "★ Favourite" : "☆ Add to favourites"}
      </button>
      <span className="text-sm text-muted">{plural(state.favoriteCount, "fan")}</span>
    </div>
  );
}
