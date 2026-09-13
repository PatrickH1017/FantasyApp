import { requireFantasyAdmin } from "@/lib/fantasy/gate";
import type { Metadata } from "next";
import Link from "next/link";
import { TabLink } from "@/components/TabLink";
import { listInvitedLeagues, listOpenLeagues, type JoinableLeague } from "@/lib/queries/fantasy";

export async function generateMetadata(): Promise<Metadata> {
  await requireFantasyAdmin();
  return { title: "Join a league" };
}

type Props = { searchParams: Promise<{ tab?: string }> };

export default async function JoinPage({ searchParams }: Props) {
  const user = await requireFantasyAdmin();
  const tab = (await searchParams).tab === "invited" ? "invited" : "open";
  const [open, invited] = await Promise.all([listOpenLeagues(user.id), listInvitedLeagues({ id: user.id, email: user.email })]);
  const shown = tab === "open" ? open : invited;

  return (
    <main>
      <Link href="/fantasy" className="text-sm text-muted hover:underline">
        ← Fantasy leagues
      </Link>
      <h1 className="mt-1 text-2xl font-bold">Join a league</h1>
      <p className="mt-1 mb-4 text-sm text-muted">
        Leagues anyone can join while there&apos;s room, and leagues someone invited you to. You can also join straight from an invite link.
      </p>

      <nav className="mb-4 flex gap-4 border-b border-edge" aria-label="Join tabs">
        {(
          [
            ["open", `Open leagues${open.length ? ` (${open.length})` : ""}`],
            ["invited", `Invited${invited.length ? ` (${invited.length})` : ""}`],
          ] as const
        ).map(([value, label]) => (
          <TabLink
            key={value}
            href={value === "open" ? "/fantasy/join" : "/fantasy/join?tab=invited"}
            current={tab === value}
            className={`-mb-px border-b-2 px-1 pb-2 text-sm font-medium ${tab === value ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg"}`}
          >
            {label}
          </TabLink>
        ))}
      </nav>

      {shown.length === 0 ? (
        <p className="rounded-xl border border-dashed border-edge px-4 py-8 text-center text-sm text-muted">
          {tab === "open" ? "No open leagues have spots right now." : "No invitations waiting. Ask a commissioner to invite you, or use their invite link."}
        </p>
      ) : (
        <ul className="divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
          {shown.map((l) => (
            <LeagueRow key={l.id} league={l} />
          ))}
        </ul>
      )}
    </main>
  );
}

function LeagueRow({ league: l }: { league: JoinableLeague }) {
  return (
    <li>
      <Link href={`/fantasy/join/${l.id}`} className="flex items-center gap-3 px-3 py-3 hover:bg-hover">
        <div className="min-w-0 flex-1">
          <div className="font-medium">{l.name}</div>
          <div className="text-xs text-muted">
            {l.scoring} · {l.teamCount} of {l.maxTeams} teams · {l.openSpots} open spot{l.openSpots === 1 ? "" : "s"} · run by {l.commissioner.displayName}
            {l.invitedBy && <span className="text-accent"> · invited by {l.invitedBy.displayName}</span>}
          </div>
        </div>
        <span className="text-sm font-medium text-accent">Join →</span>
      </Link>
    </li>
  );
}
