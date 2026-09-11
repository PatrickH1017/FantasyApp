"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "@/lib/actions/auth";
import type { SessionUser } from "@/lib/auth";

/** Right side of the site header. Client component only so it knows the current path for ?next=. */
export function UserMenu({ user }: { user: SessionUser | null }) {
  const pathname = usePathname();

  if (!user) {
    return (
      <Link
        href={`/welcome?next=${encodeURIComponent(pathname)}`}
        className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-fg hover:opacity-90"
      >
        Pick a name
      </Link>
    );
  }

  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="text-muted">
        Posting as <span className="font-medium text-fg">{user.displayName}</span>
      </span>
      <form action={signOut}>
        <input type="hidden" name="next" value={pathname} />
        <button type="submit" className="text-muted underline-offset-2 hover:text-fg hover:underline">
          Sign out
        </button>
      </form>
    </div>
  );
}
