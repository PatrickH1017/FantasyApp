import type { Metadata } from "next";
import Link from "next/link";
import { JoinCommunityButton } from "@/components/JoinCommunityButton";
import { NewCommunityForm } from "@/components/NewCommunityForm";
import { UserLink } from "@/components/UserLink";
import { getCurrentUser } from "@/lib/auth";
import { plural } from "@/lib/format";
import { listCommunities, listMyCommunities, type CommunitySummary } from "@/lib/queries/communities";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Communities",
  description: "Topic groups started by members — find the ones you'd enjoy, or start your own.",
};

type Props = { searchParams: Promise<{ q?: string }> };

/**
 * The communities directory (DESIGN_NOTES §11). Discovery is the point of the feature, so
 * this is a searchable list ranked by what's active, with the ones you've joined on top
 * and a way to start one right here.
 */
export default async function CommunitiesPage({ searchParams }: Props) {
  const q = ((await searchParams).q ?? "").trim();
  const user = await getCurrentUser();
  const [all, mine] = await Promise.all([listCommunities({ q, viewerId: user?.id ?? null }), user && !q ? listMyCommunities(user.id) : Promise.resolve([])]);
  const mineIds = new Set(mine.map((c) => c.id));
  const rest = all.filter((c) => !mineIds.has(c.id));

  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Communities</h1>
          <p className="mt-1 text-sm text-muted">Topic groups started by members. Find yours, or start one.</p>
        </div>
        <NewCommunityForm isSignedIn={Boolean(user)} />
      </div>

      <form action="/communities" method="get" role="search" className="mb-6 flex gap-2">
        <input
          name="q"
          type="search"
          defaultValue={q}
          placeholder="Search communities"
          aria-label="Search communities"
          className="min-w-0 flex-1 rounded-xl border border-edge bg-card px-4 py-2 text-sm outline-none placeholder:text-muted focus:border-accent"
        />
        <button type="submit" className="rounded-xl border border-edge bg-card px-4 py-2 text-sm font-medium hover:border-accent">
          Search
        </button>
      </form>

      {mine.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Your communities</h2>
          <CommunityList items={mine} isSignedIn={Boolean(user)} />
        </section>
      )}

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">{q ? `Matching “${q}”` : "Popular communities"}</h2>
        {rest.length === 0 ? (
          <p className="rounded-xl border border-dashed border-edge px-4 py-8 text-center text-sm text-muted">
            {q ? "Nothing matches that — start it?" : all.length === 0 ? "No communities yet — be the first to start one." : "You've joined every community there is."}
          </p>
        ) : (
          <CommunityList items={rest} isSignedIn={Boolean(user)} />
        )}
      </section>
    </main>
  );
}

function CommunityList({ items, isSignedIn }: { items: CommunitySummary[]; isSignedIn: boolean }) {
  return (
    <ul className="divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
      {items.map((c) => (
        <li key={c.id} className="flex items-center gap-3 px-3 py-2.5">
          <div className="min-w-0 flex-1">
            <Link href={`/c/${c.slug}`} className="block truncate font-medium hover:underline">
              {c.name} <span className="font-normal text-muted">c/{c.slug}</span>
            </Link>
            {c.description && <p className="truncate text-sm text-muted">{c.description}</p>}
            <p className="text-xs text-muted">
              {plural(c.memberCount, "member")} · {plural(c.threadCount, "post")}
              {c.recentThreads > 0 && ` · ${c.recentThreads} this week`}
              {c.creator && (
                <>
                  {" · started by "}
                  <UserLink userId={c.creator.id} className="hover:underline">
                    {c.creator.username}
                  </UserLink>
                </>
              )}
            </p>
          </div>
          <JoinCommunityButton communityId={c.id} joined={c.viewerJoined} memberCount={c.memberCount} isSignedIn={isSignedIn} compact />
        </li>
      ))}
    </ul>
  );
}
