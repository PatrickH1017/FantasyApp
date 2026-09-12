import { requireFantasyAdmin } from "@/lib/fantasy/gate";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CopyButton, DeleteLeagueButton, InviteForm, RegenerateCodeButton, RevokeInviteButton, VisibilityForm } from "@/components/fantasy/FantasyControls";
import { env } from "@/lib/env";
import { visibilityLabel } from "@/lib/fantasy/membership";
import { STAT_GROUPS, STAT_LABELS } from "@/lib/fantasy/scoring";
import { getLeague, listPendingInvites } from "@/lib/queries/fantasy";
import { leagueViewer } from "@/lib/fantasy/viewer";

type Props = { params: Promise<{ leagueId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireFantasyAdmin();
  const league = await getLeague((await params).leagueId);
  return { title: league ? `Settings · ${league.name}` : "Settings" };
}

/** Commissioner settings: who can see and join, invites, scoring, roster construction, and the delete button. */
export default async function LeagueSettingsPage({ params }: Props) {
  const user = await requireFantasyAdmin();
  const { leagueId } = await params;
  const [league, invites] = await Promise.all([getLeague(leagueId), listPendingInvites(leagueId)]);
  if (!league) notFound();
  const { canRun } = await leagueViewer(user, { commissionerId: league.commissioner.id });
  const s = league.slots;
  const inviteLink = `${env.baseUrl}/fantasy/join/${league.id}?code=${league.inviteCode}`;

  return (
    <main>
      <header className="mb-6">
        <h1 className="text-2xl font-bold">Settings</h1>
        <p className="mt-1 text-sm text-muted">
          {league.name} · {visibilityLabel(league)} · up to {league.maxTeams} teams
        </p>
      </header>

      {!canRun && <p className="mb-6 rounded-xl border border-dashed border-edge px-4 py-3 text-sm text-muted">Read-only — the commissioner sets these.</p>}

      {canRun && (
      <section className="mb-8 rounded-xl border border-edge bg-card p-4">
        <h2 className="mb-3 text-sm font-semibold">Visibility &amp; size</h2>
        <VisibilityForm leagueId={league.id} isPublic={league.isPublic} openJoin={league.openJoin} maxTeams={league.maxTeams} teamCount={league.teams.length} />
      </section>
      )}

      {canRun && (
      <section className="mb-8 rounded-xl border border-edge bg-card p-4">
        <h2 className="mb-3 text-sm font-semibold">Members &amp; invites</h2>
        <div className="space-y-4">
          <div>
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Invite link</div>
            <div className="flex flex-wrap items-center gap-2">
              <code className="max-w-full truncate rounded bg-hover px-2 py-1 text-xs">{inviteLink}</code>
              <CopyButton text={inviteLink} />
              <RegenerateCodeButton leagueId={league.id} />
            </div>
            <p className="mt-1 text-xs text-muted">Anyone with the link can claim a franchise while there&apos;s room. Text it to the group.</p>
          </div>
          <div>
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Invite someone</div>
            <InviteForm leagueId={league.id} />
            {invites.length > 0 && (
              <ul className="mt-2 divide-y divide-edge overflow-hidden rounded-lg border border-edge text-sm">
                {invites.map((i) => (
                  <li key={i.id} className="flex items-center gap-3 px-3 py-2">
                    <span className="min-w-0 flex-1">
                      {i.user ? (
                        <Link href={`/u/${i.user.id}`} className="font-medium hover:underline">
                          {i.user.displayName}
                        </Link>
                      ) : (
                        <span className="font-medium">{i.email}</span>
                      )}
                      <span className="ml-2 text-xs text-muted">{i.user ? "invited" : "invited by email — shows up once they sign up with it"}</span>
                    </span>
                    <RevokeInviteButton inviteId={i.id} />
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="text-xs text-muted">
            Franchises (add, remove, who owns what) are on the{" "}
            <Link href={`/fantasy/${league.id}`} className="text-accent hover:underline">
              league hub
            </Link>
            .
          </p>
        </div>
      </section>
      )}

      <section className="mb-8">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Scoring</h2>
        <div className="space-y-3 rounded-xl border border-edge bg-card p-3 text-sm">
          {STAT_GROUPS.map((g) => (
            <div key={g.label}>
              <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">{g.label}</div>
              <div className="grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-3">
                {g.keys
                  .filter((k) => league.rules[k] !== undefined)
                  .map((k) => (
                    <div key={k} className="flex justify-between gap-2">
                      <span className="text-muted">{STAT_LABELS[k]}</span>
                      <span className="tabular-nums">{league.rules[k]}</span>
                    </div>
                  ))}
              </div>
            </div>
          ))}
        </div>
        <p className="mt-1 text-xs text-muted">Points per unit: 0.04 per passing yard is 1 point per 25. Set when the league was created.</p>
      </section>

      <section className="mb-8">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Roster &amp; schedule</h2>
        <div className="grid grid-cols-2 gap-x-6 gap-y-1 rounded-xl border border-edge bg-card p-3 text-sm sm:grid-cols-3">
          {(
            [
              ["QB", s.qbSlots],
              ["RB", s.rbSlots],
              ["WR", s.wrSlots],
              ["TE", s.teSlots],
              ["FLEX (RB/WR/TE)", s.flexSlots],
              ["Bench", s.benchSlots],
              ["K", s.kSlots],
              ["D/ST", s.defSlots],
              ["IR", s.irSlots],
              ["Regular-season weeks", league.regularSeasonWeeks],
              ["Playoff teams", league.playoffTeams],
              ["Playoff weeks", league.playoffWeeks],
            ] as const
          ).map(([label, n]) => (
            <div key={label} className="flex justify-between gap-2">
              <span className="text-muted">{label}</span>
              <span className="tabular-nums">{n}</span>
            </div>
          ))}
        </div>
        <p className="mt-1 text-xs text-muted">Set when the league was created; a league that wants different settings starts a new one.</p>
      </section>

      {canRun && (
        <div className="border-t border-edge pt-4">
          <DeleteLeagueButton leagueId={league.id} name={league.name} />
        </div>
      )}
    </main>
  );
}
