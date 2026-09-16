import type { Metadata } from "next";
import Link from "next/link";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { RosterToggle } from "@/components/RosterToggle";
import { TeamLogo } from "@/components/TeamLogo";
import { RoleBadge } from "@/components/ModerationControls";
import { ThreadList } from "@/components/ThreadList";
import { UserLink } from "@/components/UserLink";
import { getCurrentUser } from "@/lib/auth";
import { plural } from "@/lib/format";
import { positionLabel } from "@/lib/fantasy/positions";
import { searchSite, SEARCH_MIN } from "@/lib/queries/search";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ q?: string }> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const q = (await searchParams).q?.trim();
  return { title: q ? `“${q}” · search` : "Search" };
}

/** Players, people and posts matching the header search. */
export default async function SearchPage({ searchParams }: Props) {
  const q = ((await searchParams).q ?? "").trim();
  const user = await getCurrentUser();
  const results = await searchSite(q, user?.id ?? null);
  const rostered = new Set(results.rosteredIds);
  const total = results.teams.length + results.players.length + results.users.length + results.threads.length;

  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <form action="/search" method="get" role="search" className="mb-6 flex gap-2">
        <input
          name="q"
          type="search"
          defaultValue={q}
          autoFocus={!q}
          placeholder="Players, people, posts"
          aria-label="Search"
          className="min-w-0 flex-1 rounded-xl border border-edge bg-card px-4 py-2.5 text-base outline-none placeholder:text-muted focus:border-accent"
        />
        <button type="submit" className="rounded-xl bg-accent px-4 py-2 text-sm font-medium text-accent-fg hover:opacity-90">
          Search
        </button>
      </form>

      {q.length < SEARCH_MIN ? (
        <p className="text-sm text-muted">Type at least {SEARCH_MIN} characters — a player, a username, or words from a post title.</p>
      ) : total === 0 ? (
        <p className="rounded-xl border border-dashed border-edge px-4 py-8 text-center text-sm text-muted">Nothing matches &ldquo;{q}&rdquo;.</p>
      ) : (
        <div className="space-y-8">
          {results.teams.length > 0 && (
            <section>
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Teams</h2>
              <ul className="divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
                {results.teams.map((t) => (
                  <li key={t.id}>
                    <Link href={`/teams/${t.id}`} className="flex items-center gap-3 px-3 py-2 hover:bg-hover">
                      <TeamLogo team={t} size={32} />
                      <span className="min-w-0 flex-1 truncate font-medium">{t.name}</span>
                      <span className="text-xs text-muted">{t.id}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {results.players.length > 0 && (
            <section>
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Players</h2>
              <ul className="divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
                {results.players.map((p) => (
                  <li key={p.id} className="flex items-center gap-2 pr-3 hover:bg-hover">
                    <Link href={`/players/${p.id}`} className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2">
                      <PlayerAvatar name={p.name} photoUrl={p.photoUrl} size={32} injuryStatus={p.injuryStatus} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{p.name}</span>
                        <span className="text-xs text-muted">
                          {positionLabel(p.position)} · {p.team ?? "FA"}
                          {p._count.threads > 0 && ` · ${plural(p._count.threads, "thread")}`}
                        </span>
                      </span>
                    </Link>
                    <RosterToggle playerId={p.id} onRoster={rostered.has(p.id)} isSignedIn={Boolean(user)} size="sm" />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {results.users.length > 0 && (
            <section>
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">People</h2>
              <ul className="divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
                {results.users.map((u) => (
                  <li key={u.id}>
                    <UserLink userId={u.id} className="flex items-center gap-3 px-3 py-2 hover:bg-hover">
                      <span className="min-w-0 flex-1">
                        <span className="font-medium">{u.username}</span> <RoleBadge role={u.role === "MODERATOR" ? "MODERATOR" : "USER"} />
                        <span className="block text-xs text-muted">{plural(u._count.threads, "post")}</span>
                      </span>
                    </UserLink>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {results.threads.length > 0 && (
            <section>
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Posts</h2>
              <ThreadList threads={results.threads} isSignedIn={Boolean(user)} showPlayer viewer={user ? { id: user.id, role: user.role } : null} />
            </section>
          )}
        </div>
      )}
    </main>
  );
}
