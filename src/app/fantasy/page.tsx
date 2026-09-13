import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { canModerate } from "@/lib/permissions";
import { showcaseLeagueId } from "@/lib/fantasy/gate";
import { requireFantasyAdmin } from "@/lib/fantasy/gate";
import type { Metadata } from "next";
import Link from "next/link";
import { CreateLeagueForm } from "@/components/fantasy/FantasyControls";
import { plural } from "@/lib/format";
import { listMyLeagues } from "@/lib/queries/fantasy";

export async function generateMetadata(): Promise<Metadata> {
  return { title: "Fantasy leagues" };
}

const STATUS_LABEL: Record<string, string> = {
  SETUP: "setting up",
  DRAFTING: "drafting",
  IN_SEASON: "in season",
  PLAYOFFS: "playoffs",
  COMPLETE: "complete",
};

export default async function FantasyHomePage() {
  // A visitor has no leagues of their own to list — send them straight to the demo.
  const viewer = await getCurrentUser();
  if (!viewer || !canModerate(viewer)) {
    const demo = await showcaseLeagueId();
    if (demo) redirect(`/fantasy/${demo}`);
  }
  const user = await requireFantasyAdmin();
  const leagues = await listMyLeagues(user.id);
  return (
    <main>
      <h1 className="text-2xl font-bold">Fantasy leagues</h1>
      <p className="mt-1 mb-6 text-sm text-muted">
        Real hosting — draft, schedule, standings, playoffs, franchise history — built on the data
        model that ships next season. Create a league and run a season through to a champion.
      </p>

      <section className="mb-8">
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Your leagues</h2>
          <Link href="/fantasy/join" className="text-sm font-medium text-accent hover:underline">
            Join a league →
          </Link>
        </div>
        {leagues.length === 0 ? (
          <p className="rounded-xl border border-dashed border-edge px-4 py-8 text-center text-sm text-muted">
            You&apos;re not in a league yet — join one, or create your own below.
          </p>
        ) : (
          <ul className="divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
            {leagues.map((l) => (
              <li key={l.id}>
                <Link href={`/fantasy/${l.id}`} className="flex items-center gap-3 px-3 py-3 hover:bg-hover">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{l.name}</div>
                    <div className="text-xs text-muted">
                      {plural(l.teamCount, "franchise")}
                      {l.seasons.length > 0 && ` · ${l.seasons.map((s) => `${s.year} ${STATUS_LABEL[s.status] ?? s.status}`).join(", ")}`}
                    </div>
                  </div>
                  <span className="text-sm text-accent">open →</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Create a league</h2>
        <CreateLeagueForm />
      </section>
    </main>
  );
}
