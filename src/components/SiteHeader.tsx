import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { countUnreadNotifications } from "@/lib/queries/notifications";
import { SearchBox } from "@/components/SearchBox";
import { showcaseLeagueId } from "@/lib/fantasy/gate";
import { canModerate } from "@/lib/permissions";
import { SiteWordmark } from "@/components/SiteWordmark";
import { UserMenu } from "@/components/UserMenu";
import { Suspense } from "react";

/**
 * The site header, Reddit-shaped from `sm` up (DESIGN_NOTES §11): identity and the primary
 * nav on the left, a wide search bar in the middle, the account cluster pinned to the right
 * edge on its own. The bar grows to a fixed maximum and centres itself in whatever the two
 * clusters leave over (`flex-1 max-w mx-auto`), so it never overlaps a cluster on a narrow
 * laptop and reads as centred on a wide one — the same trade-off Reddit's own header makes.
 *
 * On a phone it stays the compact strip it was: logo left, magnifier and account button
 * right. The bottom tab bar owns navigation there, so nothing else needs to fit.
 */
export async function SiteHeader() {
  const user = await getCurrentUser();
  const [unreadCount, demo] = await Promise.all([user ? countUnreadNotifications(user.id) : 0, showcaseLeagueId()]);
  // Staff reach the preview from the user menu; everyone else gets a plain link to the demo.
  const demoLink = !canModerate(user) && demo !== null;

  return (
    <header className="sticky top-0 z-10 border-b border-edge bg-card/95 backdrop-blur">
      <div className="relative mx-auto flex h-14 max-w-screen-2xl items-center gap-3 px-4 sm:gap-4">
        {/* Left: the wordmark, then the section links — Fantasy first, hard against the logo. */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <Link href="/" className="shrink-0 text-lg font-bold tracking-tight">
            <SiteWordmark />
          </Link>
          {/* Decoration, so it is the first thing to go: a staff account's right cluster is wide
              and the bar should keep its width on a 1280px laptop. */}
          <span className="hidden whitespace-nowrap text-xs text-muted 2xl:inline">player-by-player fantasy buzz</span>
          <nav className="hidden items-center sm:flex" aria-label="Site sections">
            {demoLink && <NavLink href="/fantasy">🏟️ Fantasy</NavLink>}
            <NavLink href="/teams">🏈 Teams</NavLink>
            <NavLink href="/league-winner">🏆 League Winner</NavLink>
          </nav>
        </div>

        {/* Middle: search. On a phone this renders the magnifier, pushed right beside the
            account button; from `sm` up it takes the room between the clusters, up to 38rem,
            centred in what is left. useSearchParams needs a Suspense boundary in a
            server-rendered header. */}
        <div className="ml-auto sm:mx-auto sm:min-w-[10rem] sm:max-w-[38rem] sm:flex-1">
          <Suspense fallback={null}>
            <SearchBox />
          </Suspense>
        </div>

        {/* Right: the account cluster, on its own at the edge. */}
        <div className="flex shrink-0 items-center justify-end gap-2 sm:gap-3">
          <UserMenu user={user} unreadCount={unreadCount} />
        </div>
      </div>
    </header>
  );
}

function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="whitespace-nowrap rounded-md px-2 py-1 text-sm font-medium text-muted hover:bg-hover hover:text-fg">
      {children}
    </Link>
  );
}
