"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toggleFollow } from "@/lib/actions/follows";
import { plural } from "@/lib/format";

type Props = {
  userId: string;
  following: boolean;
  followerCount: number;
  isSignedIn: boolean;
};

/** Follow / Following toggle with an optimistic follower count. */
export function FollowButton({ userId, following, followerCount, isSignedIn }: Props) {
  const [state, setState] = useState({ following, followerCount });
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const pathname = usePathname();

  function click() {
    if (!isSignedIn) {
      router.push(`/welcome?next=${encodeURIComponent(pathname)}`);
      return;
    }
    const previous = state;
    setState({
      following: !state.following,
      followerCount: state.followerCount + (state.following ? -1 : 1),
    });
    startTransition(async () => {
      const result = await toggleFollow(userId);
      if (result.ok) {
        setState({ following: result.following, followerCount: result.followerCount });
      } else {
        setState(previous);
        if (result.error === "unauthorized") {
          router.push(`/welcome?next=${encodeURIComponent(pathname)}`);
        }
      }
    });
  }

  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={click}
        disabled={pending}
        aria-pressed={state.following}
        className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-colors disabled:opacity-60 ${
          state.following
            ? "border border-edge bg-card text-fg hover:border-danger hover:text-danger"
            : "bg-accent text-accent-fg hover:opacity-90"
        }`}
      >
        {state.following ? "Following" : "Follow"}
      </button>
      <span className="text-sm text-muted">{plural(state.followerCount, "follower")}</span>
    </div>
  );
}
