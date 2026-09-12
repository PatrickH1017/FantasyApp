"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "@/lib/actions/auth";
import type { SessionUser } from "@/lib/auth";
import { RoleBadge } from "@/components/ModerationControls";
import { ViewAsSwitch } from "@/components/ViewAsSwitch";

type Props = {
  user: SessionUser | null;
  unreadCount: number;
};

/** Right side of the site header. Client component only so it knows the current path for ?next=. */
export function UserMenu({ user, unreadCount }: Props) {
  const pathname = usePathname();

  if (!user) {
    return (
      <Link
        href={`/welcome?next=${encodeURIComponent(pathname)}`}
        className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-fg hover:opacity-90"
      >
        Sign in
      </Link>
    );
  }

  const needsSetup = !user.email || !user.hasPassword;

  return (
    <div className="flex items-center gap-3 text-sm">
      <ViewAsSwitch actual={user.actualRole} current={user.role} />
      {(user.role === "ADMIN" || user.role === "MODERATOR") && (
        <Link
          href="/mods"
          title="The moderators' room — tickets between mods and admins"
          aria-current={pathname.startsWith("/mods") ? "page" : undefined}
          className={`rounded-md px-2 py-1 text-xs font-medium hover:bg-hover ${pathname.startsWith("/mods") ? "text-accent" : "text-muted hover:text-fg"}`}
        >
          🛠 Mods
        </Link>
      )}
      {(user.role === "ADMIN" || user.role === "MODERATOR") && (
        <Link
          href="/fantasy"
          title="Fantasy league hosting — preview for admins and moderators, not visible to anyone else"
          aria-current={pathname.startsWith("/fantasy") ? "page" : undefined}
          className={`rounded-md px-2 py-1 text-xs font-medium hover:bg-hover ${
            pathname.startsWith("/fantasy") ? "text-accent" : "text-muted hover:text-fg"
          }`}
        >
          🏈 Fantasy mode
        </Link>
      )}
      <Link
        href="/notifications"
        aria-label={unreadCount > 0 ? `${unreadCount} unread notifications` : "Notifications"}
        className="relative rounded-md px-1.5 py-1 text-muted hover:bg-hover hover:text-fg"
      >
        <span aria-hidden="true">🔔</span>
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-accent px-1 text-center text-[10px] font-bold leading-4 text-accent-fg">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </Link>
      <span className="inline-flex items-center gap-1 text-muted">
        <Link href={`/u/${user.id}`} className="font-medium text-fg hover:underline">
          {user.displayName}
        </Link>
        <RoleBadge role={user.role} />
      </span>
      {needsSetup && (
        <Link
          href={`/u/${user.id}#account`}
          title="Add an email and password so you can sign in on any device"
          className="hidden rounded-md border border-edge px-2 py-1 text-xs text-muted hover:border-accent hover:text-fg sm:inline"
        >
          Finish setup
        </Link>
      )}
      <form
        action={signOut}
        onSubmit={(e) => {
          // Without an email + password there is no way back into this name.
          if (
            needsSetup &&
            !window.confirm(
              `Sign out? This account has no email/password yet, so you won't be able to sign back in as "${user.displayName}". Finish setup from your profile first if you want to keep it.`,
            )
          ) {
            e.preventDefault();
          }
        }}
      >
        <input type="hidden" name="next" value={pathname} />
        <button type="submit" className="text-muted underline-offset-2 hover:text-fg hover:underline">
          Sign out
        </button>
      </form>
    </div>
  );
}
