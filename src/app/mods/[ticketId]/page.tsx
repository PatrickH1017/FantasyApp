import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TicketCommentForm, TicketControls } from "@/components/ModRoomForms";
import { RoleBadge } from "@/components/ModerationControls";
import { RelativeTime } from "@/components/RelativeTime";
import { plural } from "@/lib/format";
import { requireModerator } from "@/lib/mods/gate";
import { isAdmin } from "@/lib/permissions";
import { getModTicket } from "@/lib/queries/mods";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ ticketId: string }> };
type Author = { id: string; displayName: string; role: string } | null;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireModerator();
  const ticket = await getModTicket((await params).ticketId);
  return { title: ticket ? `${ticket.title} · Mod room` : "Ticket", robots: { index: false, follow: false } };
}

function AuthorLine({ author }: { author: Author }) {
  if (!author) return <span>deleted user</span>;
  return (
    <span className="inline-flex items-center gap-1">
      <Link href={`/u/${author.id}`} className="font-medium text-fg hover:underline">
        {author.displayName}
      </Link>
      <RoleBadge role={author.role === "MODERATOR" ? "MODERATOR" : "USER"} />
    </span>
  );
}

export default async function ModTicketPage({ params }: Props) {
  const user = await requireModerator();
  const ticket = await getModTicket((await params).ticketId);
  if (!ticket) notFound();

  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <Link href="/mods" className="text-sm text-muted hover:underline">
        ← Mod room
      </Link>
      <article className="mt-3 rounded-xl border border-edge bg-card p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <span className={`rounded px-1.5 py-px text-[10px] font-bold uppercase tracking-wide ${ticket.status === "OPEN" ? "bg-accent-soft text-accent" : "bg-hover text-muted"}`}>
              {ticket.status === "OPEN" ? "Open" : "Resolved"}
            </span>
            <h1 className="mt-1 text-xl font-bold leading-snug">{ticket.title}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted">
              <AuthorLine author={ticket.author} />
              <span>·</span>
              <RelativeTime date={ticket.createdAt} />
            </div>
          </div>
          <TicketControls ticketId={ticket.id} status={ticket.status} canDelete={ticket.author?.id === user.id || isAdmin(user)} />
        </div>
        <div className="mt-4 whitespace-pre-wrap text-[15px] leading-relaxed">{ticket.body}</div>
      </article>

      <section className="mt-6">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">{plural(ticket.comments.length, "reply", "replies")}</h2>
        {ticket.comments.length > 0 && (
          <ul className="mb-4 divide-y divide-edge rounded-xl border border-edge bg-card">
            {ticket.comments.map((c) => (
              <li key={c.id} className="px-4 py-3">
                <div className="mb-1 flex items-center gap-2 text-xs text-muted">
                  <AuthorLine author={c.author} />
                  <span>·</span>
                  <RelativeTime date={c.createdAt} />
                </div>
                <div className="whitespace-pre-wrap text-[15px] leading-relaxed">{c.body}</div>
              </li>
            ))}
          </ul>
        )}
        <TicketCommentForm ticketId={ticket.id} />
      </section>
    </main>
  );
}
