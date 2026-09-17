import type { Metadata } from "next";
import Link from "next/link";
import { threadPath } from "@/lib/thread-path";
import { TabLink } from "@/components/TabLink";
import { notFound } from "next/navigation";
import { FollowButton } from "@/components/FollowButton";
import { BadgeControls, BanToggle, RoleControls, RoleBadge, StaffMark } from "@/components/ModerationControls";
import { AccountCard } from "@/components/AccountCard";
import { BadgeShelf } from "@/components/BadgeShelf";
import { ProfileCard } from "@/components/ProfileCard";
import { AlertSettings } from "@/components/AlertSettings";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { ProfileBanner } from "@/components/ProfileBanner";
import { UserLink } from "@/components/UserLink";
import { RelativeTime } from "@/components/RelativeTime";
import { RosterEditor } from "@/components/RosterEditor";
import { RosterList } from "@/components/RosterList";
import { TeamLogo } from "@/components/TeamLogo";
import { MentionText } from "@/components/MentionText";
import { ThreadList } from "@/components/ThreadList";
import { getCurrentUser } from "@/lib/auth";
import { plural } from "@/lib/format";
import { assignableRoles, canBan, type Actor } from "@/lib/permissions";
import { canGrantBadge, isStaffBadge, STAFF_BADGES } from "@/lib/badges";
import { listNotificationRules } from "@/lib/queries/notifications";
import { listMoments } from "@/lib/queries/threads";
import { listPlayers } from "@/lib/queries/players";
import { getRoster } from "@/lib/queries/roster";
import { listFavoriteTeams } from "@/lib/queries/teams";
import {
  getUserProfile,
  listFollowers,
  listFollowing,
  listPinnedThreads,
  listUserComments,
  listUserThreads,
  type UserSummary,
} from "@/lib/queries/users";
import { z } from "zod";

export const dynamic = "force-dynamic";

// "players", formerly "team" (DESIGN_NOTES §11): the watchlist, not a fantasy team. The old
// value is still accepted so a bookmarked ?tab=team keeps working.
const tabSchema = z.enum(["threads", "moments", "players", "comments", "followers", "following"]).catch("threads");
const legacyTab = (value: string | undefined) => (value === "team" ? "players" : value);
type Tab = z.infer<typeof tabSchema>;

type Props = {
  params: Promise<{ userId: string }>;
  searchParams: Promise<{ tab?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { userId } = await params;
  const profile = await getUserProfile(userId);
  // The tab reads what the page leads with: the display name when there is one.
  return { title: profile ? (profile.displayName ?? profile.username) : "User not found" };
}

export default async function ProfilePage({ params, searchParams }: Props) {
  const { userId } = await params;
  const tab = tabSchema.parse(legacyTab((await searchParams).tab));

  const viewer = await getCurrentUser();
  const profile = await getUserProfile(userId, viewer?.id ?? null);
  if (!profile) notFound();

  const basePath = `/u/${userId}`;
  // Whatever this person keeps at the top of their profile — a show's standing question
  // thread, a group's rules — above the tabs, where it can't be missed.
  const [pinned, favoriteTeams] = await Promise.all([listPinnedThreads(userId, viewer?.id ?? null), listFavoriteTeams(userId)]);
  const actor: Actor = viewer ? { id: viewer.id, role: viewer.role } : null;
  const tabs: { value: Tab; label: string; count: number }[] = [
    { value: "threads", label: "Threads", count: profile.threadCount },
    { value: "moments", label: "Moments", count: profile.momentCount },
    { value: "players", label: "Players", count: profile.rosterCount },
    { value: "comments", label: "Comments", count: profile.commentCount },
    { value: "followers", label: "Followers", count: profile.followerCount },
    { value: "following", label: "Following", count: profile.followingCount },
  ];

  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <ProfileBanner url={profile.bannerUrl} focus={profile.bannerFocus} className="mb-4 h-32 sm:h-40" />
      <header className="mb-5 flex items-start gap-4">
        <PlayerAvatar name={profile.displayName ?? profile.username} photoUrl={profile.avatarUrl} size={72} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {/* The display name leads when there is one; the handle is the line underneath.
                An account without a display name simply goes by its username here. */}
            <h1 className="text-2xl font-bold leading-tight">{profile.displayName ?? profile.username}</h1>
            <RoleBadge role={profile.role} showLabel />
            {profile.badges
              .filter((b) => isStaffBadge(b.badge))
              .map((b) => (
                <span key={b.badge} title={STAFF_BADGES[b.badge as "analyst" | "celebrity"].description} className="inline-flex items-center gap-1 text-xs font-semibold text-muted">
                  <StaffMark id={b.badge as "analyst" | "celebrity"} />
                  {STAFF_BADGES[b.badge as "analyst" | "celebrity"].label}
                </span>
              ))}
            {profile.isViewer ? (
              <span className="rounded-md bg-hover px-2 py-0.5 text-xs font-medium text-muted">
                this is you
              </span>
            ) : (
              <FollowButton
                userId={profile.id}
                following={profile.viewerFollows}
                followerCount={profile.followerCount}
                isSignedIn={Boolean(viewer)}
              />
            )}
            <RoleControls userId={profile.id} role={profile.role} options={assignableRoles(actor, { id: profile.id, role: profile.role })} />
            {canGrantBadge(actor) && <BadgeControls userId={profile.id} held={profile.badges.map((b) => b.badge)} />}
            {profile.bannedAt && (
              <span className="rounded-md bg-hover px-2 py-0.5 text-xs font-medium text-danger">suspended</span>
            )}
            {canBan(viewer, { id: profile.id, role: profile.role }) && (
              <BanToggle userId={profile.id} isBanned={profile.bannedAt !== null} />
            )}
          </div>
          {profile.displayName && <p className="text-sm text-muted">@{profile.username}</p>}
          {profile.bio && <p className="mt-1 whitespace-pre-line text-sm">{profile.bio}</p>}
          <p className="mt-1 text-sm text-muted">
            Joined <RelativeTime date={profile.createdAt} /> · {plural(profile.threadCount, "thread")} ·{" "}
            {plural(profile.commentCount, "comment")} ·{" "}
            <span title="Sum of votes on this user's threads">{profile.aura} aura</span>
          </p>
        </div>
      </header>

      <BadgeShelf badges={profile.badges} displayBadge={profile.displayBadge} canChoose={profile.isViewer} />

      {favoriteTeams.length > 0 && (
        <section className="mb-5 flex flex-wrap items-center gap-2" aria-label="Favourite teams">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted">Teams</span>
          {favoriteTeams.map((t) => (
            <Link key={t.id} href={`/teams/${t.id}`} title={t.name} className="inline-flex items-center gap-1.5 rounded-full border border-edge bg-card py-0.5 pl-0.5 pr-2.5 text-xs font-medium hover:border-accent">
              <TeamLogo team={t} size={22} />
              {t.nickname}
            </Link>
          ))}
        </section>
      )}

      {profile.isViewer && viewer && (
        <>
          <ProfileCard
            user={viewer}
            displayName={profile.displayName}
            avatarUrl={profile.avatarUrl}
            bannerUrl={profile.bannerUrl}
            bannerFocus={profile.bannerFocus}
            bio={profile.bio}
          />
          <AccountCard user={viewer} />
        </>
      )}

      {pinned.length > 0 && (
        <section className="mb-5">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">📌 Pinned</h2>
          <ThreadList threads={pinned} isSignedIn={Boolean(viewer)} showPlayer viewer={actor} emptyMessage="" />
        </section>
      )}

      <nav className="mb-3 flex gap-4 border-b border-edge" aria-label="Profile sections">
        {tabs.map((t) => (
          <TabLink
            key={t.value}
            href={t.value === "threads" ? basePath : `${basePath}?tab=${t.value}`}
            current={tab === t.value}
            className={`-mb-px border-b-2 px-1 pb-2 text-sm font-medium ${
              tab === t.value ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg"
            }`}
          >
            {t.label} <span className="text-xs text-muted">{t.count}</span>
          </TabLink>
        ))}
      </nav>

      {tab === "threads" && (
        <ThreadsTab
          userId={userId}
          viewer={viewer ? { id: viewer.id, role: viewer.role } : null}
          name={profile.username}
        />
      )}
      {tab === "players" && (
        <PlayersTab
          userId={userId}
          name={profile.username}
          isOwner={profile.isViewer}
          isPublic={profile.isRosterPublic}
        />
      )}
      {tab === "moments" && (
        <ThreadList
          threads={await listMoments({ sort: "recent", viewerId: viewer?.id ?? null, limit: 50, authorId: userId })}
          isSignedIn={Boolean(viewer)}
          showPlayer
          viewer={actor}
          emptyMessage={`${profile.username} hasn't posted a moment yet.`}
        />
      )}
      {tab === "comments" && <CommentsTab userId={userId} name={profile.username} />}
      {tab === "followers" && (
        <UserListTab users={await listFollowers(userId)} empty={`Nobody follows ${profile.username} yet.`} />
      )}
      {tab === "following" && (
        <UserListTab users={await listFollowing(userId)} empty={`${profile.username} isn't following anyone yet.`} />
      )}
    </main>
  );
}

async function ThreadsTab({
  userId,
  viewer,
  name,
}: {
  userId: string;
  viewer: Actor;
  name: string;
}) {
  const threads = await listUserThreads(userId, viewer?.id ?? null);
  return (
    <ThreadList
      threads={threads}
      isSignedIn={Boolean(viewer)}
      showPlayer
      viewer={viewer}
      emptyMessage={`${name} hasn't started any threads yet.`}
    />
  );
}

async function PlayersTab({
  userId,
  name,
  isOwner,
  isPublic,
}: {
  userId: string;
  name: string;
  isOwner: boolean;
  isPublic: boolean;
}) {
  if (isOwner) {
    const [players, roster, rosterRules] = await Promise.all([
      listPlayers(),
      getRoster(userId),
      listNotificationRules(userId, null),
    ]);
    return (
      <div className="space-y-5">
        <AlertSettings
          playerId={null}
          subject="all my players"
          rules={rosterRules}
          isSignedIn
          defaultOpen
        />
        <RosterEditor
          players={players}
          initialRosterIds={roster.map((p) => p.id)}
          initialIsPublic={isPublic}
        />
      </div>
    );
  }
  if (!isPublic) {
    return (
      <p className="rounded-xl border border-dashed border-edge px-4 py-8 text-center text-sm text-muted">
        {name} keeps their players private.
      </p>
    );
  }
  const roster = await getRoster(userId);
  if (roster.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-edge px-4 py-8 text-center text-sm text-muted">
        {name} hasn&apos;t added any players yet.
      </p>
    );
  }
  return <RosterList players={roster} />;
}

async function CommentsTab({ userId, name }: { userId: string; name: string }) {
  const comments = await listUserComments(userId);
  if (comments.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-edge px-4 py-8 text-center text-sm text-muted">
        {name} hasn&apos;t commented yet.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-edge rounded-xl border border-edge bg-card">
      {comments.map((c) => (
        <li key={c.id} className="px-4 py-3">
          <div className="mb-1 flex flex-wrap items-center gap-x-2 text-xs text-muted">
            <span>on</span>
            <Link href={threadPath(c.thread)} className="truncate font-medium text-fg hover:underline">
              {c.thread.title}
            </Link>
            {c.thread.player && (
              <>
                <span>in</span>
                <Link href={`/players/${c.thread.playerId}`} className="font-medium text-fg hover:underline">
                  {c.thread.player.name}
                </Link>
              </>
            )}
            <span aria-hidden="true">·</span>
            <RelativeTime date={c.createdAt} />
          </div>
          <div className="line-clamp-3 whitespace-pre-wrap text-[15px] leading-relaxed">
            <MentionText text={c.body} mentions={c.mentions} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function UserListTab({ users, empty }: { users: UserSummary[]; empty: string }) {
  if (users.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-edge px-4 py-8 text-center text-sm text-muted">
        {empty}
      </p>
    );
  }
  return (
    <ul className="divide-y divide-edge rounded-xl border border-edge bg-card">
      {users.map((u) => (
        <li key={u.id}>
          <UserLink userId={u.id} className="flex items-center gap-3 px-3 py-2.5 hover:bg-hover">
            <PlayerAvatar name={u.username} photoUrl={null} size={36} />
            <span className="font-medium">{u.username}</span>
            <span className="ml-auto text-xs text-muted">
              joined <RelativeTime date={u.createdAt} />
            </span>
          </UserLink>
        </li>
      ))}
    </ul>
  );
}
