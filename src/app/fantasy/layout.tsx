// Fantasy league hosting (Decision §9). Two audiences: staff, who get the whole preview,
// and everyone else, who get the one league flagged `showcase` — a read-only demo of what
// hosting looks like. Each page still gates itself (a layout check alone leaks page data
// through streaming); this only decides which banner to show and who may be here at all.
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { showcaseLeagueId } from "@/lib/fantasy/gate";
import { canModerate } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function FantasyLayout({ children }: LayoutProps<"/fantasy">) {
  const user = await getCurrentUser();
  const staff = user !== null && canModerate(user);
  const demoId = staff ? null : await showcaseLeagueId();
  if (!staff && !demoId) notFound();

  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      {staff ? (
        <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-dashed border-accent px-3 py-2 text-xs">
          <span className="font-semibold uppercase tracking-wide text-accent">Fantasy mode · preview</span>
          <span className="text-muted">Admins and moderators only, apart from the demo league. Scores are simulated until a stats feed exists.</span>
          <Link href="/fantasy" className="ml-auto font-medium text-muted hover:text-fg">
            All leagues
          </Link>
        </div>
      ) : (
        <div className="mb-5 rounded-lg border border-dashed border-accent px-3 py-2 text-xs">
          <span className="font-semibold uppercase tracking-wide text-accent">Demo league · under development</span>{" "}
          <span className="text-muted">
            A made-up league so you can see how hosting works — the teams, names and scores aren&apos;t real, and this part of the site is still being
            built. Your own leagues come next season.
          </span>
        </div>
      )}
      {children}
    </div>
  );
}
