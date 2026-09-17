import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FavoriteTeamButton } from "@/components/FavoriteTeamButton";
import { NewMomentForm } from "@/components/NewMomentForm";
import { NewThreadForm } from "@/components/NewThreadForm";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { SortTabs } from "@/components/SortTabs";
import { TabLink } from "@/components/TabLink";
import { TeamLogo } from "@/components/TeamLogo";
import { ThreadList } from "@/components/ThreadList";
import { getCurrentUser } from "@/lib/auth";
import { plural } from "@/lib/format";
import { getTeamPage } from "@/lib/queries/teams";
import { listRecentOfficialThreads, listTeamSeasonThreads, listThreadsForTeam } from "@/lib/queries/threads";
import { listStaffPins } from "@/lib/queries/pins";
import { formatRecord, POSITIONS, readableTextOn, teamName, type TeamScheduleRow } from "@/lib/teams";
import { threadPath } from "@/lib/thread-path";
import { threadSortSchema, topWindowSchema } from "@/lib/validation";
import { z } from "zod";

export const dynamic = "force-dynamic";

const viewSchema = z.enum(["discussion", "news", "roster", "schedule"]).catch("discussion");
type View = z.infer<typeof viewSchema>;

type Props = {
  params: Promise<{ teamId: string }>;
  searchParams: Promise<{ view?: string; sort?: string; t?: string; feed?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { teamId } = await params;
  const name = teamName(teamId.toUpperCase());
  return {
    title: name,
    description: `${name} — record, roster, injury news and the fantasy conversation around the team.`,
  };
}

/**
 * A team's page (DESIGN_NOTES §14), shaped like a player's: a header in the club's
 * colours, the season thread, then one of four views — the discussion (posts tagged with
 * the team or about its players, with the same Top/Recent/Moments tabs a player page has),
 * team-scoped News & Injury, the tracked roster, and the schedule with results.
 */
export default async function TeamPage({ params, searchParams }: Props) {
  const { teamId: rawId } = await params;
  const teamId = rawId.toUpperCase();
  const sp = await searchParams;
  const view = viewSchema.parse(sp.view);
  const sort = threadSortSchema.parse(sp.sort);
  const window = topWindowSchema.parse(sp.t);
  const showMoments = sp.feed === "moments";

  const user = await getCurrentUser();
  const team = await getTeamPage(teamId, user?.id ?? null);
  if (!team) notFound();

  const viewerId = user?.id ?? null;
  const [seasonThreads, threadsAll, news, pinned] = await Promise.all([
    listTeamSeasonThreads(teamId, viewerId),
    view === "discussion"
      ? listThreadsForTeam(teamId, showMoments ? { sort: "recent", window, viewerId, limit: 30, kind: "MOMENT" } : { sort, window, viewerId })
      : Promise.resolve([]),
    view === "news" ? listRecentOfficialThreads({ viewerId, limit: 30, teamId }) : Promise.resolve([]),
    view === "discussion" && !showMoments ? listStaffPins({ kind: "team", teamId }, viewerId) : Promise.resolve([]),
  ]);
  const pinnedIds = new Set(pinned.map((t) => t.id));
  const threads = threadsAll.filter((t) => !pinnedIds.has(t.id));
  const viewer = user ? { id: user.id, role: user.role } : null;

  const basePath = `/teams/${teamId}`;
  const textColor = readableTextOn(team.color);
  const current = seasonThreads.find((t) => t.year === team.season) ?? seasonThreads[0] ?? null;
  const tagTeam = { id: team.id, nickname: team.nickname };
  const views: { value: View; label: string }[] = [
    { value: "discussion", label: "Discussion" },
    { value: "news", label: "News & Injury" },
    { value: "roster", label: `Roster · ${team.roster.length}` },
    { value: "schedule", label: "Schedule" },
  ];

  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <Link href="/teams" className="text-sm text-muted hover:underline">
        ← All teams
      </Link>

      {/* The header band wears the club's colours; the text colour is picked to read on them. */}
      <header
        className="mt-3 mb-5 overflow-hidden rounded-2xl"
        style={{ background: `linear-gradient(135deg, ${team.color} 0%, ${team.color} 60%, ${team.altColor} 100%)`, color: textColor }}
      >
        <div className="flex flex-wrap items-center gap-4 p-4 sm:p-5">
          <TeamLogo team={team} size={72} className="bg-white/90 ring-2 ring-white/60" />
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold leading-tight">{team.name}</h1>
            <p className="mt-0.5 text-sm opacity-90">
              {team.conference} {team.division} · <span className="font-semibold tabular-nums">{formatRecord(team.record)}</span>
              {team.next && (
                <>
                  {" · "}
                  <NextGame teamId={team.id} game={team.next} />
                </>
              )}
            </p>
          </div>
          <div className="w-full sm:w-auto">
            <div className="inline-block rounded-xl bg-card p-1 text-fg">
              <FavoriteTeamButton teamId={team.id} favorite={team.viewerFavorite} favoriteCount={team.favoriteCount} isSignedIn={Boolean(user)} />
            </div>
          </div>
        </div>
      </header>

      {current && (
        <section className="mb-5 rounded-xl border border-edge bg-card px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">🏟️ Season thread</div>
              <Link href={threadPath(current)} className="block truncate font-medium hover:underline">
                {current.title}
              </Link>
              <div className="text-xs text-muted">{plural(current.commentCount, "comment")}</div>
            </div>
            {/* The timeline: one pill per season thread the team has had. Grows a year at a time. */}
            {seasonThreads.length > 1 && (
              <nav className="flex flex-wrap gap-1" aria-label="Season threads">
                {seasonThreads.map((t) => (
                  <Link
                    key={t.id}
                    href={threadPath(t)}
                    className={`rounded-full px-2.5 py-0.5 text-xs ${t.id === current.id ? "bg-accent text-accent-fg" : "border border-edge text-muted hover:text-fg"}`}
                  >
                    {t.year}
                  </Link>
                ))}
              </nav>
            )}
          </div>
        </section>
      )}

      <nav className="mb-4 flex flex-wrap gap-1.5" aria-label="Team sections">
        {views.map((v) => (
          <TabLink
            key={v.value}
            href={v.value === "discussion" ? basePath : `${basePath}?view=${v.value}`}
            current={view === v.value}
            className={`rounded-full px-3 py-1 text-sm font-medium ${view === v.value ? "bg-accent text-accent-fg" : "border border-edge text-muted hover:text-fg"}`}
          >
            {v.label}
          </TabLink>
        ))}
      </nav>

      {view === "discussion" && (
        <>
          {showMoments ? <NewMomentForm player={null} team={tagTeam} isSignedIn={Boolean(user)} /> : <NewThreadForm player={null} team={tagTeam} isSignedIn={Boolean(user)} />}
          <SortTabs basePath={basePath} sort={sort} window={window} moments={showMoments} />
          {pinned.length > 0 && (
            <section className="mb-4">
              <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">📌 Pinned by staff</h3>
              <ThreadList threads={pinned} isSignedIn={Boolean(user)} showPlayer viewer={viewer} pinScope={{ kind: "team", teamId }} />
            </section>
          )}
          <ThreadList
            threads={threads}
            isSignedIn={Boolean(user)}
            showPlayer
            viewer={viewer}
            pinScope={showMoments ? undefined : { kind: "team", teamId }}
            emptyMessage={
              showMoments
                ? `No moments about the ${team.nickname} yet — what just happened?`
                : sort === "top" && window !== "all"
                  ? "Nothing in this window yet — try “All time” or start a thread."
                  : `No threads about the ${team.nickname} yet. Be the first.`
            }
          />
        </>
      )}

      {view === "news" && (
        <ThreadList
          threads={news}
          isSignedIn={Boolean(user)}
          showPlayer
          viewer={user ? { id: user.id, role: user.role } : null}
          emptyMessage={`No injury or roster news for the ${team.nickname} yet — the feeds post here as it happens.`}
        />
      )}

      {view === "roster" && <Roster players={team.roster} teamNickname={team.nickname} />}

      {view === "schedule" && <Schedule season={team.season} rows={team.schedule} />}
    </main>
  );
}

function NextGame({ teamId, game }: { teamId: string; game: { homeTeam: string; awayTeam: string; kickoff: Date; week: number } }) {
  const home = game.homeTeam === teamId;
  const opponent = home ? game.awayTeam : game.homeTeam;
  return (
    <span>
      Next: Wk {game.week} {home ? "vs" : "@"}{" "}
      <Link href={`/teams/${opponent}`} className="font-medium hover:underline">
        {opponent}
      </Link>{" "}
      <span className="opacity-80">{shortDate(game.kickoff)}</span>
    </span>
  );
}

function shortDate(d: Date): string {
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "America/New_York" });
}

type RosterPlayer = { id: string; name: string; position: string; number: number | null; photoUrl: string | null; injuryStatus: string | null; _count: { threads: number } };

/** The tracked skill players, grouped by position in depth-chart order. */
function Roster({ players, teamNickname }: { players: RosterPlayer[]; teamNickname: string }) {
  if (players.length === 0) {
    return <p className="rounded-xl border border-dashed border-edge px-4 py-8 text-center text-sm text-muted">No tracked players on the {teamNickname} right now.</p>;
  }
  const groups = POSITIONS.map((pos) => ({ pos, players: players.filter((p) => p.position === pos) })).filter((g) => g.players.length > 0);
  return (
    <div className="space-y-4">
      {groups.map((g) => (
        <section key={g.pos}>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{g.pos}</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {g.players.map((p) => (
              <li key={p.id}>
                <Link href={`/players/${p.id}`} className="flex items-center gap-3 rounded-xl border border-edge bg-card px-3 py-2 transition-colors hover:border-accent">
                  <PlayerAvatar name={p.name} photoUrl={p.photoUrl} size={36} injuryStatus={p.injuryStatus} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{p.name}</span>
                    <span className="block text-xs text-muted">
                      {p.number != null ? `#${p.number} · ` : ""}
                      {plural(p._count.threads, "thread")}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Every week: opponent (or bye), date, and the result once it's in — our score first. */
function Schedule({ season, rows }: { season: number; rows: TeamScheduleRow[] }) {
  if (!rows.some((r) => r.opponent)) {
    return <p className="rounded-xl border border-dashed border-edge px-4 py-8 text-center text-sm text-muted">The {season} schedule hasn&apos;t been synced yet.</p>;
  }
  return (
    <div className="overflow-hidden rounded-xl border border-edge bg-card">
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-muted">
          <tr>
            <th className="px-3 py-2">Wk</th>
            <th className="px-2 py-2">Opponent</th>
            <th className="px-2 py-2">Date</th>
            <th className="px-3 py-2 text-right">Result</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-edge">
          {rows.map((r) => (
            <tr key={r.week} className={r.opponent ? "" : "text-muted"}>
              <td className="px-3 py-1.5 tabular-nums">{r.week}</td>
              <td className="px-2 py-1.5">
                {r.opponent ? (
                  <Link href={`/teams/${r.opponent}`} className="hover:underline">
                    <span className="text-muted">{r.home ? "vs" : "@"}</span> {teamName(r.opponent)}
                  </Link>
                ) : (
                  "BYE"
                )}
              </td>
              <td className="px-2 py-1.5 text-muted">{r.kickoff ? shortDate(r.kickoff) : ""}</td>
              <td className="px-3 py-1.5 text-right tabular-nums">
                {r.result ? (
                  <span className={r.result === "W" ? "font-semibold text-up" : r.result === "L" ? "font-semibold text-down" : "font-semibold"}>
                    {r.result} {r.score}
                  </span>
                ) : (
                  <span className="text-muted">—</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
