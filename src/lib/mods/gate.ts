// The moderators' room's gate: mods and admins only — not trusted members, who sit below
// a moderator on the ladder; everyone else gets a 404 (the room shouldn't be
// discoverable). Called first thing on every /mods page.
import "server-only";

import { notFound } from "next/navigation";
import { getCurrentUser, type SessionUser } from "@/lib/auth";
import { canModerate } from "@/lib/permissions";

export async function requireModerator(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user || !canModerate(user)) notFound();
  return user;
}
