// Who's looking at a league and what they may run. "Manager view" is a cookie a
// commissioner (or admin) sets to see the league the way a member does — commissioner
// tools disappear from the pages *and* the commissioner actions refuse, so it's an honest
// preview, not a cosmetic one. Nothing here raises anyone's powers.
import "server-only";

import { cookies } from "next/headers";
import type { SessionUser } from "@/lib/auth";
import { isAdmin } from "@/lib/permissions";
import { FANTASY_VIEW_COOKIE } from "@/lib/session-cookie";

export type LeagueViewer = {
  /** Null for a signed-out visitor reading the public demo. */
  userId: string | null;
  /** Would run the league if not in manager view: the admin, or the commissioner. */
  isCommissioner: boolean;
  managerView: boolean;
  /** Commissioner tools: shown and allowed. */
  canRun: boolean;
};

export async function managerViewOn(): Promise<boolean> {
  return (await cookies()).get(FANTASY_VIEW_COOKIE)?.value === "manager";
}

export async function leagueViewer(user: SessionUser | null, league: { commissionerId: string }): Promise<LeagueViewer> {
  const isCommissioner = user !== null && (isAdmin(user) || user.id === league.commissionerId);
  const managerView = isCommissioner && (await managerViewOn());
  return { userId: user?.id ?? null, isCommissioner, managerView, canRun: isCommissioner && !managerView };
}
