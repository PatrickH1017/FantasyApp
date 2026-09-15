import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { countUnreadNotifications } from "@/lib/queries/notifications";
import { SearchBox } from "@/components/SearchBox";
import { showcaseLeagueId } from "@/lib/fantasy/gate";
import { canModerate } from "@/lib/permissions";
import { SiteWordmark } from "@/components/SiteWordmark";
import { UserMenu } from "@/components/UserMenu";
import { Suspense } from "react";

export async function SiteHeader() {
  const user = await getCurrentUser();
  const [unreadCount, demo] = await Promise.all([user ? countUnreadNotifications(user.id) : 0, showcaseLeagueId()]);
  // Staff reach the preview from the user menu; everyone else gets a plain link to the demo.
  const demoLink = !canModerate(user) && demo !== null;

  return (
    <header className="sticky top-0 z-10 border-b border-edge bg-card/95 backdrop-blur">
      {/* Wider than the 3xl content column: the header carries more than a page does. */}
      <div className="relative mx-auto flex h-14 max-w-5xl items-center gap-3 px-4 sm:gap-4">
        <Link href="/" className="text-lg font-bold tracking-tight">
          <SiteWordmark />
        </Link>
        <span className="hidden text-xs text-muted md:inline">
          player-by-player fantasy buzz
        </span>
        <Link
          href="/league-winner"
          className="hidden rounded-md px-2 py-1 text-sm font-medium text-muted hover:bg-hover hover:text-fg sm:inline"
        >
          🏆 League Winner
        </Link>
        {demoLink && (
          <Link href="/fantasy" className="hidden rounded-md px-2 py-1 text-sm font-medium text-muted hover:bg-hover hover:text-fg sm:inline">
            🏟️ Fantasy
          </Link>
        )}
        <div className="ml-auto flex items-center gap-2 sm:gap-3">
          {/* useSearchParams needs a Suspense boundary in a server-rendered header. */}
          <Suspense fallback={null}>
            <SearchBox />
          </Suspense>
          <UserMenu user={user} unreadCount={unreadCount} />
        </div>
      </div>
    </header>
  );
}
