import type { Metadata } from "next";
import Link from "next/link";
import { FavoriteTeamButton } from "@/components/FavoriteTeamButton";
import { TeamLogo } from "@/components/TeamLogo";
import { getCurrentUser } from "@/lib/auth";
import { listTeams } from "@/lib/queries/teams";
import { formatRecord } from "@/lib/teams";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Teams",
  description: "Every NFL team — records, rosters, news and the discussion around each one.",
};

/**
 * The 32 teams as standings: AFC then NFC, one card per division, records from the
 * schedule the daily job keeps (DESIGN_NOTES §14). The star favourites a team in place.
 */
export default async function TeamsPage() {
  const user = await getCurrentUser();
  const groups = await listTeams(user?.id ?? null);
  const favorites = groups.flatMap((g) => g.teams).filter((t) => t.viewerFavorite);

  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <h1 className="text-2xl font-bold">Teams</h1>
      <p className="mt-1 text-sm text-muted">Records, rosters, news and the talk around every club. Star the ones you follow.</p>

      {favorites.length > 0 && (
        <section className="mt-5">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Your teams</h2>
          <ul className="flex flex-wrap gap-2">
            {favorites.map((t) => (
              <li key={t.id}>
                <Link href={`/teams/${t.id}`} className="inline-flex items-center gap-2 rounded-full border border-edge bg-card py-1 pl-1 pr-3 text-sm font-medium hover:border-accent">
                  <TeamLogo team={t} size={24} />
                  {t.nickname}
                  <span className="text-xs text-muted">{formatRecord(t.record)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {groups.length === 0 ? (
        <p className="mt-6 rounded-xl border border-dashed border-edge px-4 py-8 text-center text-sm text-muted">
          No teams yet — the daily player sync fills them in (<code>npm run sync teams</code>).
        </p>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {groups.map((g) => (
            <section key={`${g.conference}-${g.division}`} className="overflow-hidden rounded-xl border border-edge bg-card">
              <h2 className="border-b border-edge px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted">
                {g.conference} {g.division}
              </h2>
              <ul className="divide-y divide-edge">
                {g.teams.map((t) => (
                  <li key={t.id} className="flex items-center gap-1 pr-1">
                    <Link href={`/teams/${t.id}`} className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2 transition-colors hover:bg-hover">
                      <TeamLogo team={t} size={32} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{t.name}</span>
                        <span className="block text-xs text-muted">{t.favoriteCount > 0 ? `${t.favoriteCount} ${t.favoriteCount === 1 ? "fan" : "fans"}` : t.id}</span>
                      </span>
                      <span className="text-sm font-semibold tabular-nums">{formatRecord(t.record)}</span>
                    </Link>
                    <FavoriteTeamButton teamId={t.id} favorite={t.viewerFavorite} favoriteCount={t.favoriteCount} isSignedIn={Boolean(user)} variant="icon" />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </main>
  );
}
