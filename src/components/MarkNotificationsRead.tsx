"use client";

import { useEffect } from "react";
import { markAllNotificationsRead } from "@/lib/actions/notifications";

/**
 * Fires once when the inbox mounts. The action revalidates the route, which re-renders
 * the header (badge → 0) and the list (new → read) together, so they never disagree.
 */
export function MarkNotificationsRead({ unread }: { unread: number }) {
  useEffect(() => {
    if (unread > 0) void markAllNotificationsRead();
  }, [unread]);
  return null;
}
