// The fantasy preview's one gate. Every page under /fantasy calls this FIRST — before any
// data is fetched — because a layout-only check isn't enough: Next streams layout and page
// in parallel, so a page that fetched data would still ship it in the response even while
// the layout shows the 404. When leagues go public this becomes "member of this league".
import "server-only";

import { notFound } from "next/navigation";
import { getCurrentUser, type SessionUser } from "@/lib/auth";
import { isAdmin } from "@/lib/permissions";

export async function requireFantasyAdmin(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) notFound();
  return user;
}
