"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toggleCommunityMembership } from "@/lib/actions/communities";
import { plural } from "@/lib/format";

type Props = { communityId: string; joined: boolean; memberCount: number; isSignedIn: boolean; compact?: boolean };

/** Join / Joined toggle with an optimistic member count — FollowButton for communities. */
export function JoinCommunityButton({ communityId, joined, memberCount, isSignedIn, compact = false }: Props) {
  const [state, setState] = useState({ joined, memberCount });
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const pathname = usePathname();

  function click() {
    if (!isSignedIn) {
      router.push(`/welcome?next=${encodeURIComponent(pathname)}`);
      return;
    }
    const previous = state;
    setState({ joined: !state.joined, memberCount: state.memberCount + (state.joined ? -1 : 1) });
    startTransition(async () => {
      const result = await toggleCommunityMembership(communityId);
      if (result.ok) setState({ joined: result.joined, memberCount: result.memberCount });
      else {
        setState(previous);
        if (result.error === "unauthorized") router.push(`/welcome?next=${encodeURIComponent(pathname)}`);
      }
    });
  }

  const pad = compact ? "px-2.5 py-0.5 text-xs" : "px-4 py-1.5 text-sm";
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={click}
        disabled={pending}
        aria-pressed={state.joined}
        className={`rounded-lg font-medium transition-colors disabled:opacity-60 ${pad} ${
          state.joined ? "border border-edge bg-card text-fg hover:border-danger hover:text-danger" : "bg-accent text-accent-fg hover:opacity-90"
        }`}
      >
        {state.joined ? "Joined" : "Join"}
      </button>
      {!compact && <span className="text-sm text-muted">{plural(state.memberCount, "member")}</span>}
    </div>
  );
}
