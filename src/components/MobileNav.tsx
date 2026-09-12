import { getCurrentUser } from "@/lib/auth";
import { countUnreadNotifications } from "@/lib/queries/notifications";
import { MobileTabBar } from "@/components/MobileTabBar";

/** Server wrapper for the phone tab bar; shares the header's (request-cached) lookups. */
export async function MobileNav() {
  const user = await getCurrentUser();
  const unreadCount = user ? await countUnreadNotifications(user.id) : 0;
  return <MobileTabBar user={user} unreadCount={unreadCount} />;
}
