import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { countUnreadNotifications } from "@/lib/queries/notifications";
import { UserMenu } from "@/components/UserMenu";

export async function SiteHeader() {
  const user = await getCurrentUser();
  const unreadCount = user ? await countUnreadNotifications(user.id) : 0;

  return (
    <header className="sticky top-0 z-10 border-b border-edge bg-card/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-3xl items-center gap-4 px-4">
        <Link href="/" className="text-lg font-bold tracking-tight">
          League<span className="text-accent">Winner</span>
        </Link>
        <span className="hidden text-xs text-muted sm:inline">
          player-by-player fantasy buzz
        </span>
        <Link
          href="/league-winner"
          className="hidden rounded-md px-2 py-1 text-sm font-medium text-muted hover:bg-hover hover:text-fg sm:inline"
        >
          🏆 League Winner
        </Link>
        <div className="ml-auto">
          <UserMenu user={user} unreadCount={unreadCount} />
        </div>
      </div>
    </header>
  );
}
