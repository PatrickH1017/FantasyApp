import { getCurrentUser } from "@/lib/auth";
import { listRailTabs } from "@/lib/queries/rail";
import { SideRailClient } from "@/components/SideRailClient";

/**
 * The page's rails (DESIGN_NOTES §11) — desktop only by nature: a side strip has no room
 * at 375px, and the bottom tab bar owns phone navigation. The left rail exists only for
 * someone with a fantasy roster to show; the right rail's scoreboard is the NFL's public
 * scoreboard, so every visitor gets it, and a signed-in one also gets their favourite
 * teams. The lists are decided here on the server (one cheap query); a panel's content
 * loads when it first shows.
 */
export async function SideRail() {
  const user = await getCurrentUser();
  const tabs = user ? await listRailTabs(user.id) : [];
  return <SideRailClient tabs={tabs} signedIn={user !== null} />;
}
