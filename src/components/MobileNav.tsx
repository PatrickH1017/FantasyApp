import { getCurrentUser } from "@/lib/auth";
import { countUnreadNotifications } from "@/lib/queries/notifications";
import { MobileTabBar } from "@/components/MobileTabBar";
import { showcaseLeagueId } from "@/lib/fantasy/gate";
import { canModerate } from "@/lib/permissions";

/** Server wrapper for the phone tab bar; shares the header's (request-cached) lookups. */
export async function MobileNav() {
  const user = await getCurrentUser();
  const [unreadCount, demo] = await Promise.all([user ? countUnreadNotifications(user.id) : 0, showcaseLeagueId()]);
  // Staff always have the preview; everyone else gets the tab once there's a demo to show.
  const fantasy = canModerate(user) || demo !== null;
  return <MobileTabBar user={user} unreadCount={unreadCount} fantasy={fantasy} />;
}
