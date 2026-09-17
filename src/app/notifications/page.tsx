import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MarkNotificationsRead } from "@/components/MarkNotificationsRead";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { RelativeTime } from "@/components/RelativeTime";
import { getCurrentUser } from "@/lib/auth";
import { listNotifications } from "@/lib/queries/notifications";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/welcome?next=/notifications");

  const items = await listNotifications(user.id);
  const unread = items.filter((n) => n.readAt === null).length;

  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <MarkNotificationsRead unread={unread} />
      <div className="mb-4 flex items-baseline justify-between">
        <h1 className="text-xl font-bold">Notifications</h1>
        <Link href={`/u/${user.id}?tab=players`} className="text-xs text-muted hover:underline">
          manage team alerts
        </Link>
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-edge px-4 py-10 text-center text-sm text-muted">
          <p>Nothing yet.</p>
          <p className="mt-1">
            Turn on alerts from the 🔔 button on any player page, or for all your players from
            your profile.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
          {items.map((n) => (
            <li key={n.id} className={n.readAt === null ? "bg-accent-soft/40" : ""}>
              <Link href={n.url} className="flex items-start gap-3 px-3 py-3 hover:bg-hover">
                {n.player ? (
                  <PlayerAvatar name={n.player.name} photoUrl={n.player.photoUrl} size={36} />
                ) : (
                  <span className="text-xl" aria-hidden="true">🔔</span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{n.title}</span>
                    {n.readAt === null && (
                      <span className="rounded bg-accent px-1 py-px text-[10px] font-bold uppercase text-accent-fg">
                        new
                      </span>
                    )}
                  </div>
                  {n.body && <div className="mt-0.5 truncate text-sm text-muted">{n.body}</div>}
                  <div className="mt-1 text-xs text-muted">
                    <RelativeTime date={n.createdAt} />
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
