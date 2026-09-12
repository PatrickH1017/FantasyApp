// GET   /api/v1/me/roster (bearer) → { roster, isRosterPublic }
// PATCH /api/v1/me/roster { isRosterPublic: boolean } → { isRosterPublic }
import { z } from "zod";
import { api, readJson, requireApiUser, unwrap } from "@/lib/api";
import { setRosterPublic } from "@/lib/actions/roster";
import { getRoster } from "@/lib/queries/roster";
import { getUserProfile } from "@/lib/queries/users";

export const dynamic = "force-dynamic";

export const GET = api(async () => {
  const user = await requireApiUser();
  const [roster, profile] = await Promise.all([getRoster(user.id), getUserProfile(user.id, user.id)]);
  return Response.json({ roster, isRosterPublic: profile?.isRosterPublic ?? true });
});

export const PATCH = api(async (request) => {
  await requireApiUser();
  const { isRosterPublic } = await readJson(request, z.object({ isRosterPublic: z.boolean() }));
  const result = unwrap(await setRosterPublic(isRosterPublic));
  return Response.json({ isRosterPublic: result.isRosterPublic });
});
