"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { SessionUser } from "@/lib/auth";

type Props = {
  user: SessionUser | null;
  unreadCount: number;
  /** Whether /fantasy has anything to show this person — staff, or a public demo. */
  fantasy: boolean;
};

/**
 * Phone navigation: a fixed bottom tab bar, the way apps do it. Hidden from `sm` up, where
 * the header carries the same links. Sits above the home indicator on notched phones.
 */
export function MobileTabBar({ user, unreadCount, fantasy }: Props) {
  const pathname = usePathname();
  const signInHref = `/welcome?next=${encodeURIComponent(pathname)}`;

  // Fantasy shows for anyone who has something to open: staff get the preview, everyone
  // else the demo league.
  const canSeeFantasy = fantasy;
  const tabs: { href: string; label: string; icon: string; active: boolean; badge?: number }[] = [
    { href: "/", label: "Players", icon: "🏈", active: pathname === "/" || pathname.startsWith("/players") },
    ...(canSeeFantasy ? [{ href: "/fantasy", label: "Fantasy", icon: "🏟️", active: pathname.startsWith("/fantasy") }] : []),
    { href: "/league-winner", label: "Winner", icon: "🏆", active: pathname.startsWith("/league-winner") },
    {
      href: user ? "/notifications" : signInHref,
      label: "Alerts",
      icon: "🔔",
      active: pathname.startsWith("/notifications"),
      badge: unreadCount,
    },
    {
      href: user ? `/u/${user.id}` : signInHref,
      label: user ? "You" : "Sign in",
      icon: "👤",
      active: user ? pathname.startsWith(`/u/${user.id}`) : pathname.startsWith("/welcome"),
    },
  ];

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-edge bg-card/95 backdrop-blur sm:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <ul className={`mx-auto grid max-w-5xl ${tabs.length === 5 ? "grid-cols-5" : "grid-cols-4"}`}>
        {tabs.map((t) => (
          <li key={t.label}>
            <Link
              href={t.href}
              aria-current={t.active ? "page" : undefined}
              className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                t.active ? "text-accent" : "text-muted"
              }`}
            >
              <span className="text-xl leading-none" aria-hidden="true">
                {t.icon}
              </span>
              {t.label}
              {t.badge != null && t.badge > 0 && (
                <span className="absolute left-1/2 top-1.5 ml-1.5 min-w-4 rounded-full bg-accent px-1 text-center text-[10px] font-bold leading-4 text-accent-fg">
                  {t.badge > 99 ? "99+" : t.badge}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
