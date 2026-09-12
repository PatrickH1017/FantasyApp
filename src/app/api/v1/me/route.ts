// GET   /api/v1/me         (bearer) → { user, unreadCount }
// PATCH /api/v1/me         { email?, newPassword?, currentPassword? } → { user }
import { z } from "zod";
import { api, readJson, requireApiUser } from "@/lib/api";
import { updateAccount } from "@/lib/actions/auth";
import { loadSessionUser } from "@/lib/auth";
import { countUnreadNotifications } from "@/lib/queries/notifications";

export const dynamic = "force-dynamic";

export const GET = api(async () => {
  const user = await requireApiUser();
  const unreadCount = await countUnreadNotifications(user.id);
  return Response.json({ user, unreadCount });
});

const patchSchema = z.object({
  email: z.string().optional(),
  newPassword: z.string().optional(),
  currentPassword: z.string().optional(),
});

export const PATCH = api(async (request) => {
  const user = await requireApiUser();
  const body = await readJson(request, patchSchema);
  const form = new FormData();
  form.set("email", body.email ?? user.email ?? "");
  form.set("newPassword", body.newPassword ?? "");
  form.set("currentPassword", body.currentPassword ?? "");
  const result = await updateAccount({}, form);
  if (result.error) return Response.json({ error: result.error }, { status: 400 });
  return Response.json({ user: await loadSessionUser(user.id) });
});
