import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { countUnreadNotifications } from "@/lib/queries/notifications";
import { HeaderLayout, type HeaderNavItem } from "@/components/HeaderLayout";
import { SearchBox } from "@/components/SearchBox";
import { showcaseLeagueId } from "@/lib/fantasy/gate";
import { canModerate } from "@/lib/permissions";
import { SiteWordmark } from "@/components/SiteWordmark";
import { UserMenu } from "@/components/UserMenu";
import { Suspense } from "react";

/**
 * The site header (DESIGN_NOTES §11): wordmark at the left edge, the search bar on the
 * page's centreline with the section links flanking it — Fantasy and Teams before it,
 * Communities and League Winner after — and the account cluster at the right edge.
 * `HeaderLayout` does the centring: it measures the edge clusters and gives the bar the
 * room they leave, so it never drifts with the account cluster's width.
 *
 * Every tier gets this same shape. Staff (moderators and admins) differ in exactly two
 * places: a "🛠 Mods" link at the head of the left group (built here, server-side, so it
 * is simply absent from anyone else's page) and the view-as switch beside the bell in
 * `UserMenu`. The Fantasy link is the one link for everyone — staff reach hosting through
 * it, everyone else the demo.
 *
 * On a phone it stays the compact strip it was: logo left, magnifier and account button
 * right. The bottom tab bar owns navigation there, so nothing else needs to fit.
 */
export async function SiteHeader() {
  const user = await getCurrentUser();
  const [unreadCount, demo] = await Promise.all([user ? countUnreadNotifications(user.id) : 0, showcaseLeagueId()]);
  const staff = canModerate(user);
  // Staff always have somewhere to go at /fantasy (hosting); everyone else only if there is a demo to look at.
  const fantasyLink = staff || demo !== null;

  const navLeft: HeaderNavItem[] = [
    ...(staff ? [{ href: "/mods", icon: "🛠", label: "Mods", title: "The moderators' room — tickets between mods and admins" }] : []),
    ...(fantasyLink ? [{ href: "/fantasy", icon: "🏟️", label: "Fantasy" }] : []),
    { href: "/teams", icon: "🏈", label: "Teams" },
  ];
  const navRight: HeaderNavItem[] = [
    { href: "/communities", icon: "💬", label: "Communities" },
    { href: "/league-winner", icon: "🏆", label: "League Winner" },
  ];

  return (
    <header className="sticky top-0 z-10 border-b border-edge bg-card/95 backdrop-blur">
      <HeaderLayout
        left={
          <>
            <Link href="/" className="shrink-0 text-lg font-bold tracking-tight">
              <SiteWordmark />
            </Link>
            {/* Decoration, so it is the first thing to go: it only shows once the bar has room to spare. */}
            <span className="hidden whitespace-nowrap text-xs text-muted 2xl:inline">player-by-player fantasy buzz</span>
          </>
        }
        navLeft={navLeft}
        search={
          // useSearchParams needs a Suspense boundary in a server-rendered header.
          <Suspense fallback={null}>
            <SearchBox />
          </Suspense>
        }
        navRight={navRight}
        right={<UserMenu user={user} unreadCount={unreadCount} />}
      />
    </header>
  );
}
