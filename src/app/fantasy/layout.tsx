// Fantasy league hosting — admin-only preview (Decision §9). Every page under /fantasy
// (and this layout) calls requireFantasyAdmin() before touching data, so nothing here is
// discoverable or leaks. Launching later means changing that one gate, not moving routes.
import Link from "next/link";
import { requireFantasyAdmin } from "@/lib/fantasy/gate";

export const dynamic = "force-dynamic";

export default async function FantasyLayout({ children }: LayoutProps<"/fantasy">) {
  await requireFantasyAdmin();

  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-dashed border-accent px-3 py-2 text-xs">
        <span className="font-semibold uppercase tracking-wide text-accent">Fantasy mode · preview</span>
        <span className="text-muted">Admins and moderators only. Nothing here is visible to other users. Scores are simulated until a stats feed exists.</span>
        <Link href="/fantasy" className="ml-auto font-medium text-muted hover:text-fg">
          All leagues
        </Link>
      </div>
      {children}
    </div>
  );
}
