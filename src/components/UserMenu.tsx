"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { signOut } from "@/lib/actions/auth";
import type { SessionUser } from "@/lib/auth";
import { RoleBadge, UserBadges } from "@/components/ModerationControls";
import { viewableRoles } from "@/lib/permissions";
import { accountSetupGap } from "@/lib/validation";
import { UserAvatar } from "@/components/UserAvatar";
import { ViewAsSwitch } from "@/components/ViewAsSwitch";

type Props = {
  user: SessionUser | null;
  unreadCount: number;
};

/**
 * Right side of the site header. Client component only so it knows the current path for
 * ?next=.
 *
 * Two layouts, because a signed-in staff account has six things here and a phone is 375px
 * wide: from `sm` up they sit in a row, and below that they collapse into one button. The
 * row was quietly forcing the *whole page* wider than the screen on a phone — the browser
 * then lets you zoom out past the layout, which reads as "the mobile site is broken".
 * Anything the bottom tab bar already carries (alerts, profile, fantasy) is left out of the
 * phone menu rather than repeated.
 */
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

  const needsSetup = accountSetupGap(user) !== null;
  const isStaff = user.role === "ADMIN" || user.role === "MODERATOR";
  // The view-as switch keys on the *real* role: while staff are previewing the site as a
  // user, `user.role` says USER, and the switch is their only way back.
  const canViewAs = viewableRoles(user.actualRole).length > 0;

  return (
    <>
      {/* The three staff-only controls have fixed-width slots (DESIGN_NOTES §11). For staff
          the slot holds the control; for everyone else an empty blank of the same size —
          not the control hidden, nothing in the DOM to find — so the bell, name and sign-out,
          and the search bar this cluster pushes against, sit in the same place whatever
          the role. Widths match the admin's own controls, so that view is unchanged. */}
      <div className="hidden items-center gap-3 text-sm sm:flex">
        {canViewAs ? <ViewAsSwitch actual={user.actualRole} current={user.role} className={VIEW_AS_MIN} /> : <Slot className={VIEW_AS_SLOT} />}
        {isStaff ? (
          <Link
            href="/mods"
            title="The moderators' room — tickets between mods and admins"
            aria-current={pathname.startsWith("/mods") ? "page" : undefined}
            className={`${STAFF_LINK} ${MODS_SLOT} ${pathname.startsWith("/mods") ? "text-accent" : "text-muted hover:text-fg"}`}
          >
            🛠 Mods
          </Link>
        ) : (
          <Slot className={MODS_SLOT} />
        )}
        {isStaff ? (
          <Link
            href="/fantasy"
            title="Fantasy league hosting — preview for admins and moderators, not visible to anyone else"
            aria-current={pathname.startsWith("/fantasy") ? "page" : undefined}
            className={`${STAFF_LINK} ${FANTASY_SLOT} ${pathname.startsWith("/fantasy") ? "text-accent" : "text-muted hover:text-fg"}`}
          >
            🏈 Fantasy mode
          </Link>
        ) : (
          <Slot className={FANTASY_SLOT} />
        )}
        <NotificationBell unreadCount={unreadCount} />
        <span className="inline-flex items-center gap-1 text-muted">
          {/* `group`/`group-hover:underline`: an underline on the flex container would stretch
              under the avatar too, so it lives on the name alone and still fires from anywhere
              on the link. */}
          <Link href={`/u/${user.id}`} className="group inline-flex items-center gap-1.5 font-medium text-fg">
            <UserAvatar name={user.username} avatarUrl={user.avatarUrl} size={22} />
            <span className="group-hover:underline">{user.username}</span>
          </Link>
          <RoleBadge role={user.role} />
          <UserBadges badges={user.badges} />
        </span>
        {needsSetup && (
          <Link
            href={`/u/${user.id}#account`}
            title={
              accountSetupGap(user) === "confirm"
                ? "Confirm your email address — it's how you get back in if you forget your password"
                : "Add an email and password so you can sign in on any device"
            }
            className="rounded-md border border-edge px-2 py-1 text-xs text-muted hover:border-accent hover:text-fg"
          >
            Finish setup
          </Link>
        )}
        <SignOutForm user={user} pathname={pathname} needsSetup={needsSetup} className="text-muted underline-offset-2 hover:text-fg hover:underline" />
      </div>

      <PhoneMenu user={user} pathname={pathname} needsSetup={needsSetup} isStaff={isStaff} canViewAs={canViewAs} />
    </>
  );
}

// Slot widths: measured on the admin's own controls ("Admin (you)" 115px, "🛠 Mods" 63px,
// "🏈 Fantasy mode" 115px), so a member's row is the width of the admin's. The view-as
// box gets a minimum rather than a fixed width: a moderator's longer label must not clip.
const VIEW_AS_SLOT = "w-[7.25rem]";
const VIEW_AS_MIN = "min-w-[7.25rem]";
const MODS_SLOT = "w-16";
const FANTASY_SLOT = "w-[7.25rem]";
const STAFF_LINK = "inline-block shrink-0 whitespace-nowrap rounded-md px-2 py-1 text-center text-xs font-medium hover:bg-hover";

/** An empty blank the size of a control someone else would have here. Nothing to read, focus or follow. */
function Slot({ className }: { className: string }) {
  return <span aria-hidden="true" className={`inline-block shrink-0 ${className}`} />;
}

function NotificationBell({ unreadCount }: { unreadCount: number }) {
  return (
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
  );
}

/** Everything the bottom tab bar doesn't already carry, behind one tap. Phones only. */
function PhoneMenu({ user, pathname, needsSetup, isStaff, canViewAs }: { user: SessionUser; pathname: string; needsSetup: boolean; isStaff: boolean; canViewAs: boolean }) {
  const [open, setOpen] = useState(false);
  const item = "block rounded-lg px-2 py-2 text-sm hover:bg-hover";
  return (
    <div className="relative sm:hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={`Account menu for ${user.username}`}
        className="flex items-center gap-1 rounded-md px-1.5 py-1 text-sm text-muted hover:bg-hover hover:text-fg"
      >
        <UserAvatar name={user.username} avatarUrl={user.avatarUrl} size={22} />
        <span aria-hidden="true">☰</span>
        <RoleBadge role={user.role} />
        <UserBadges badges={user.badges} />
      </button>
      {open && (
        <>
          <button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="fixed inset-0 z-30 cursor-default" />
          <div className="absolute right-0 top-full z-40 mt-1 w-56 rounded-xl border border-edge bg-card p-2 text-left shadow-lg" onClick={() => setOpen(false)}>
            <Link href={`/u/${user.id}`} className={`${item} flex items-center gap-2 font-medium`}>
              <UserAvatar name={user.username} avatarUrl={user.avatarUrl} size={22} />
              {user.username}
            </Link>
            {/* The switch keys on the real role — it is the way back from previewing as a user. */}
            {canViewAs && (
              <div className="px-2 py-2">
                <ViewAsSwitch actual={user.actualRole} current={user.role} />
              </div>
            )}
            {isStaff && (
              <Link href="/mods" className={`${item} ${pathname.startsWith("/mods") ? "text-accent" : ""}`}>
                🛠 Mods
              </Link>
            )}
            {needsSetup && (
              <Link href={`/u/${user.id}#account`} className={`${item} text-accent`}>
                Finish setup
              </Link>
            )}
            <div className="mt-1 border-t border-edge pt-1">
              <SignOutForm user={user} pathname={pathname} needsSetup={needsSetup} className={`${item} w-full text-left text-muted`} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function SignOutForm({
  user,
  pathname,
  needsSetup,
  className,
}: {
  user: SessionUser;
  pathname: string;
  needsSetup: boolean;
  className: string;
}) {
  return (
    <form
      action={signOut}
      onSubmit={(e) => {
        // Without an email + password there is no way back into this name.
        if (
          needsSetup &&
          !window.confirm(
            `Sign out? This account has no email/password yet, so you won't be able to sign back in as "${user.username}". Finish setup from your profile first if you want to keep it.`,
          )
        ) {
          e.preventDefault();
        }
      }}
    >
      <input type="hidden" name="next" value={pathname} />
      <button type="submit" className={className}>
        Sign out
      </button>
    </form>
  );
}
