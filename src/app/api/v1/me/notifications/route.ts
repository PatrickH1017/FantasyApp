// GET  /api/v1/me/notifications (bearer) → { notifications, unreadCount }
// POST /api/v1/me/notifications/read      → { unreadCount: 0 }   (see read/route.ts)
import { api, intParam, requireApiUser } from "@/lib/api";
import { countUnreadNotifications, listNotifications } from "@/lib/queries/notifications";

export const dynamic = "force-dynamic";

export const GET = api(async (request) => {
  const user = await requireApiUser();
  const limit = intParam(new URL(request.url), "limit", 50, 200);
  const [notifications, unreadCount] = await Promise.all([
    listNotifications(user.id, limit),
    countUnreadNotifications(user.id),
  ]);
  return Response.json({ notifications, unreadCount });
});
