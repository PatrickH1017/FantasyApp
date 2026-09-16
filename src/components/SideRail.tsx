import { getCurrentUser } from "@/lib/auth";
import { listRailTabs } from "@/lib/queries/rail";
import { SideRailClient } from "@/components/SideRailClient";

/**
 * The persistent left-edge tab rail (DESIGN_NOTES §11) — desktop only by nature: a side
 * strip has no room at 375px, and the bottom tab bar owns phone navigation. Renders
 * nothing for a visitor with no tabs, so the site looks exactly as before until someone
 * has a fantasy roster to show. The tab list is decided here on the server (one cheap
 * query); a tab's content loads when it is opened.
 */
export async function SideRail() {
  const user = await getCurrentUser();
  if (!user) return null;
  const tabs = await listRailTabs(user.id);
  if (tabs.length === 0) return null;
  return <SideRailClient tabs={tabs} />;
}
