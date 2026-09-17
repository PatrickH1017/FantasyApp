import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JoinCommunityButton } from "@/components/JoinCommunityButton";
import { NewMomentForm } from "@/components/NewMomentForm";
import { NewThreadForm } from "@/components/NewThreadForm";
import { RelativeTime } from "@/components/RelativeTime";
import { SortTabs } from "@/components/SortTabs";
import { ThreadList } from "@/components/ThreadList";
import { UserLink } from "@/components/UserLink";
import { getCurrentUser } from "@/lib/auth";
import { plural } from "@/lib/format";
import { getCommunity } from "@/lib/queries/communities";
import { listThreadsForCommunity } from "@/lib/queries/threads";
import { threadSortSchema, topWindowSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ sort?: string; t?: string; feed?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const community = await getCommunity(slug);
  if (!community) return { title: "Community not found" };
  return { title: `c/${community.slug}`, description: community.description ?? `${community.name} — a WaiverTag community.` };
}

/**
 * A community's page (DESIGN_NOTES §11): its name and line, join/leave, then the same
 * composer, Top/Recent/Moments tabs and list a player page has — posting here puts the
 * post in this community without picking it again.
 */
export default async function CommunityPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const sp = await searchParams;
  const sort = threadSortSchema.parse(sp.sort);
  const window = topWindowSchema.parse(sp.t);
  const showMoments = sp.feed === "moments";

  const user = await getCurrentUser();
  const community = await getCommunity(slug, user?.id ?? null);
  if (!community) notFound();

  const viewer = user ? { id: user.id, role: user.role } : null;
  const threads = await listThreadsForCommunity(community.id, showMoments ? { sort: "recent", window, viewerId: user?.id ?? null, limit: 30, kind: "MOMENT" } : { sort, window, viewerId: user?.id ?? null });
  const basePath = `/c/${community.slug}`;
  const pick = { id: community.id, slug: community.slug, name: community.name };

  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <Link href="/communities" className="text-sm text-muted hover:underline">
        ← All communities
      </Link>

      <header className="mt-3 mb-5 flex flex-wrap items-start gap-4 rounded-xl border border-edge bg-card p-4">
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold uppercase tracking-wide text-accent">c/{community.slug}</div>
          <h1 className="text-2xl font-bold leading-tight">{community.name}</h1>
          {community.description && <p className="mt-1 text-sm">{community.description}</p>}
          <p className="mt-1 text-xs text-muted">
            {plural(community.memberCount, "member")} · {plural(community.threadCount, "post")} · started <RelativeTime date={community.createdAt} />
            {community.creator && (
              <>
                {" by "}
                <UserLink userId={community.creator.id} className="text-fg hover:underline">
                  {community.creator.username}
                </UserLink>
              </>
            )}
          </p>
        </div>
        <JoinCommunityButton communityId={community.id} joined={community.viewerJoined} memberCount={community.memberCount} isSignedIn={Boolean(user)} />
      </header>

      {showMoments ? <NewMomentForm player={null} community={pick} isSignedIn={Boolean(user)} /> : <NewThreadForm player={null} community={pick} isSignedIn={Boolean(user)} />}

      <SortTabs basePath={basePath} sort={sort} window={window} moments={showMoments} />

      <ThreadList
        threads={threads}
        isSignedIn={Boolean(user)}
        showPlayer
        viewer={viewer}
        emptyMessage={
          showMoments
            ? `No moments in c/${community.slug} yet — what just happened?`
            : sort === "top" && window !== "all"
              ? "Nothing in this window yet — try “All time” or start a thread."
              : `Nothing posted in c/${community.slug} yet. Be the first.`
        }
      />
    </main>
  );
}
