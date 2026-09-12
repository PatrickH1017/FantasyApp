import type { Metadata } from "next";
import Link from "next/link";
import { NewTicketForm } from "@/components/ModRoomForms";
import { RoleBadge } from "@/components/ModerationControls";
import { RelativeTime } from "@/components/RelativeTime";
import { plural } from "@/lib/format";
import { requireModerator } from "@/lib/mods/gate";
import { countModTickets, listModTickets } from "@/lib/queries/mods";

export const dynamic = "force-dynamic";

// Gated like the page itself, so a visitor's 404 doesn't carry the room's title.
export async function generateMetadata(): Promise<Metadata> {
  await requireModerator();
  return { title: "Mod room", robots: { index: false, follow: false } };
}

type Props = { searchParams: Promise<{ show?: string }> };

/** The moderators' room: a private board for tickets between mods and admins. */
export default async function ModRoomPage({ searchParams }: Props) {
  await requireModerator();
  const show = (await searchParams).show === "resolved" ? "RESOLVED" : "OPEN";
  const [tickets, counts] = await Promise.all([listModTickets(show), countModTickets()]);

  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <header className="mb-5">
        <h1 className="text-2xl font-bold">🛠 Mod room</h1>
        <p className="mt-1 text-sm text-muted">Only moderators and admins can see this. Raise anything: how to handle a situation, an idea for the site, or something you need an admin to do.</p>
      </header>

      <NewTicketForm />

      <nav className="mb-3 flex gap-4 border-b border-edge" aria-label="Tickets">
        {(
          [
            ["OPEN", `Open (${counts.open})`, "/mods"],
            ["RESOLVED", `Resolved (${counts.resolved})`, "/mods?show=resolved"],
          ] as const
        ).map(([value, label, href]) => (
          <Link key={value} href={href} aria-current={show === value ? "page" : undefined} className={`-mb-px border-b-2 px-1 pb-2 text-sm font-medium ${show === value ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg"}`}>
            {label}
          </Link>
        ))}
      </nav>

      {tickets.length === 0 ? (
        <p className="rounded-xl border border-dashed border-edge px-4 py-8 text-center text-sm text-muted">{show === "OPEN" ? "Nothing open. Nice." : "Nothing resolved yet."}</p>
      ) : (
        <ul className="divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
          {tickets.map((t) => (
            <li key={t.id}>
              <Link href={`/mods/${t.id}`} className="block px-3 py-2.5 hover:bg-hover">
                <div className="font-medium">{t.title}</div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
                  {t.author ? (
                    <span className="inline-flex items-center gap-1">
                      <span className="text-fg">{t.author.displayName}</span>
                      <RoleBadge role={t.author.role === "MODERATOR" ? "MODERATOR" : "USER"} />
                    </span>
                  ) : (
                    <span>deleted user</span>
                  )}
                  <span>·</span>
                  <RelativeTime date={t.updatedAt} />
                  <span>·</span>
                  <span>{plural(t.commentCount, "reply", "replies")}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
