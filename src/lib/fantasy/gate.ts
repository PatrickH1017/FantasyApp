// The fantasy preview's one gate. Every page under /fantasy calls this FIRST — before any
// data is fetched — because a layout-only check isn't enough: Next streams layout and page
// in parallel, so a page that fetched data would still ship it in the response even while
// the layout shows the 404.
//
// Two ways in. Staff (admins and moderators) get the whole preview, and the write actions
// check the admin again on their own. Everyone else — signed in or not — gets the one
// league flagged `showcase`, read-only: a public demo of what hosting looks like. Nothing
// enforces that read-only-ness here, and nothing needs to: every fantasy Server Action
// starts with requireAdmin(), so a visitor has nothing to press.
import "server-only";

import { cache } from "react";
import { notFound } from "next/navigation";
import { getCurrentUser, type SessionUser } from "@/lib/auth";
import { canModerate } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

export async function requireFantasyAdmin(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user || !canModerate(user)) notFound();
  return user;
}

export type FantasyViewer = {
  /** Null for a signed-out visitor reading the demo. */
  user: SessionUser | null;
  /** Staff: this is the preview, and they can drive it. */
  staff: boolean;
  /** The public demo, seen by someone who can only look. */
  demo: boolean;
};

/** Staff anywhere, anyone at all in the demo league. Used by the read-only league pages. */
export async function requireLeagueView(leagueId: string): Promise<FantasyViewer> {
  const user = await getCurrentUser();
  if (user && canModerate(user)) return { user, staff: true, demo: false };
  const league = await prisma.fantasyLeague.findUnique({ where: { id: leagueId }, select: { showcase: true } });
  if (!league?.showcase) notFound();
  return { user, staff: false, demo: true };
}

/** The public demo league, if there is one. Cached per request: the header and the tab bar both ask. */
export const showcaseLeagueId = cache(async (): Promise<string | null> => {
  const league = await prisma.fantasyLeague.findFirst({ where: { showcase: true }, orderBy: { createdAt: "asc" }, select: { id: true } });
  return league?.id ?? null;
});
