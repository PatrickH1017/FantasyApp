// POST /api/v1/me/notifications/read (bearer) → { unreadCount: 0 }. Marks the whole inbox read,
// the same thing opening the website's inbox does.
import { api, requireApiUser } from "@/lib/api";
import { markAllNotificationsRead } from "@/lib/actions/notifications";

export const dynamic = "force-dynamic";

export const POST = api(async () => {
  await requireApiUser();
  await markAllNotificationsRead();
  return Response.json({ unreadCount: 0 });
});
