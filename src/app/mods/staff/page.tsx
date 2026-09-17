import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RelativeTime } from "@/components/RelativeTime";
import { RoleControls, RoleBadge } from "@/components/ModerationControls";
import { plural } from "@/lib/format";
import { requireModerator } from "@/lib/mods/gate";
import { assignableRoles, isAdmin, type Role } from "@/lib/permissions";
import { listStaff, pendingAdminEmails } from "@/lib/queries/mods";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  // Admins only, like the page — otherwise a moderator's 404 would carry this title.
  if (!isAdmin(await requireModerator())) notFound();
  return { title: "Staff · Mod room", robots: { index: false, follow: false } };
}

/** Who has powers: admins, trusted members and moderators, with the role picker. Admins only. */
export default async function StaffPage() {
  const user = await requireModerator();
  // Moderators can see the room; the staff list is the admins' own view.
  if (!isAdmin(user)) notFound();
  const [staff, pending] = await Promise.all([listStaff(), pendingAdminEmails()]);
  const admins = staff.filter((s) => s.role === "ADMIN");
  const trusted = staff.filter((s) => s.role === "TRUSTED");
  const mods = staff.filter((s) => s.role === "MODERATOR");
  const actor = { id: user.id, role: user.role };

  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <Link href="/mods" className="text-sm text-muted hover:underline">
        ← Mod room
      </Link>
      <header className="mt-1 mb-5">
        <h1 className="text-2xl font-bold">Staff</h1>
        <p className="mt-1 text-sm text-muted">
          {plural(admins.length, "admin")} · {plural(mods.length, "moderator")} · {plural(trusted.length, "trusted member")}. Roles are set here or from a profile page; admins come from the <code className="rounded bg-hover px-1">ADMIN_EMAIL</code> setting, so they can&apos;t be changed here.
        </p>
      </header>

      <Section title="Admins" people={admins} actor={actor} />
      {pending.length > 0 && (
        <p className="mb-6 rounded-xl border border-dashed border-edge px-4 py-3 text-sm text-muted">
          Also in <code className="rounded bg-hover px-1">ADMIN_EMAIL</code> with no account yet: {pending.join(", ")} — whoever signs up with {pending.length === 1 ? "that address" : "those addresses"} becomes an admin.
        </p>
      )}
      <Section title="Moderators" people={mods} actor={actor} empty="No moderators yet — promote someone from their profile." />
      <Section title="Trusted" people={trusted} actor={actor} empty="Nobody yet — trusted members get to see features still in development, and have no moderator powers." />
    </main>
  );
}

function Section({
  title,
  people,
  actor,
  empty,
}: {
  title: string;
  people: Awaited<ReturnType<typeof listStaff>>;
  actor: { id: string; role: Role };
  empty?: string;
}) {
  return (
    <section className="mb-8">
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">{title}</h2>
      {people.length === 0 ? (
        <p className="rounded-xl border border-dashed border-edge px-4 py-6 text-center text-sm text-muted">{empty ?? "Nobody."}</p>
      ) : (
        <ul className="divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
          {people.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/u/${p.id}`} className="font-medium hover:underline">
                    {p.username}
                  </Link>
                  <RoleBadge role={p.role} />
                  {p.bannedAt && <span className="rounded-md bg-hover px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-danger">suspended</span>}
                </div>
                <div className="text-xs text-muted">
                  {p.email ?? "no email"} · joined <RelativeTime date={p.createdAt} /> · {plural(p.threadCount, "post")} · {plural(p.commentCount, "comment")} · {plural(p.ticketCount, "ticket")}
                </div>
              </div>
              <RoleControls userId={p.id} role={p.role} options={assignableRoles(actor, { id: p.id, role: p.role })} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
