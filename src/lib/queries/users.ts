// Read-side queries for user profiles, post history, and the follow graph.
import "server-only";

import { prisma } from "@/lib/prisma";
import { threadSelect, toSummary, type ThreadSummary } from "@/lib/queries/threads";
import { resolveRole } from "@/lib/auth";
import type { Role } from "@/lib/permissions";
import { MAX_PINNED_THREADS } from "@/lib/validation";
import type { MentionRef } from "@/lib/mentions";

export type UserProfile = {
  id: string;
  /** The unique handle. Every byline shows this one. */
  username: string;
  /** The friendly name, shown above the handle on the profile. Null when they haven't set one. */
  displayName: string | null;
  role: Role;
  badges: { badge: string; label: string; awardedAt: Date }[];
  /** The award badge this account wears next to its name, if any. */
  displayBadge: string | null;
  /** A link the user pasted, or null — PlayerAvatar falls back to their initials. */
  avatarUrl: string | null;
  /** Wide picture across the top of the profile and hover card, or null for the plain strip. */
  bannerUrl: string | null;
  /** Vertical focus of the banner, 0–100 (DESIGN_NOTES §11). */
  bannerFocus: number;
  bio: string | null;
  /** Set while the account is suspended (shown to moderators; the user reads as signed out). */
  bannedAt: Date | null;
  createdAt: Date;
  threadCount: number;
  /** Moments (DESIGN_NOTES §14) — the count the hover card's reserved slot was waiting for. */
  momentCount: number;
  commentCount: number;
  /** Aura: the sum of the scores of the user's threads. Comment votes don't count toward it. */
  aura: number;
  followerCount: number;
  followingCount: number;
  rosterCount: number;
  isRosterPublic: boolean;
  /** Whether the viewer follows this user. Always false for anonymous viewers / self. */
  viewerFollows: boolean;
  isViewer: boolean;
};

export async function getUserProfile(
  userId: string,
  viewerId: string | null = null,
): Promise<UserProfile | null> {
  const [user, aura, viewerFollow, momentCount] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        displayName: true,
        email: true,
        emailVerifiedAt: true,
        role: true,
        badges: { select: { badge: true, label: true, awardedAt: true }, orderBy: { awardedAt: "desc" } },
        avatarUrl: true,
        bannerUrl: true,
        bannerFocus: true,
        bio: true,
        displayBadge: true,
        bannedAt: true,
        createdAt: true,
        isRosterPublic: true,
        _count: {
          select: {
            threads: { where: { kind: "THREAD" } },
            comments: true,
            followers: true,
            following: true,
            roster: true,
          },
        },
      },
    }),
    prisma.thread.aggregate({ where: { authorId: userId }, _sum: { score: true } }),
    viewerId && viewerId !== userId
      ? prisma.follow.findUnique({
          where: { followerId_followingId: { followerId: viewerId, followingId: userId } },
          select: { followerId: true },
        })
      : null,
    prisma.thread.count({ where: { authorId: userId, kind: "MOMENT" } }),
  ]);
  if (!user) return null;

  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: resolveRole(user),
    badges: user.badges,
    avatarUrl: user.avatarUrl,
    bannerUrl: user.bannerUrl,
    bannerFocus: user.bannerFocus,
    bio: user.bio,
    displayBadge: user.displayBadge,
    bannedAt: user.bannedAt,
    createdAt: user.createdAt,
    threadCount: user._count.threads,
    momentCount,
    commentCount: user._count.comments,
    aura: aura._sum.score ?? 0,
    followerCount: user._count.followers,
    followingCount: user._count.following,
    rosterCount: user._count.roster,
    isRosterPublic: user.isRosterPublic,
    viewerFollows: Boolean(viewerFollow),
    isViewer: viewerId === userId,
  };
}

/** The posts this person keeps at the top of their profile, newest pin first. */
export async function listPinnedThreads(userId: string, viewerId: string | null = null): Promise<ThreadSummary[]> {
  const rows = await prisma.thread.findMany({
    where: { authorId: userId, pinnedAt: { not: null } },
    orderBy: { pinnedAt: "desc" },
    take: MAX_PINNED_THREADS,
    select: threadSelect(viewerId),
  });
  return rows.map(toSummary);
}

export async function listUserThreads(
  userId: string,
  viewerId: string | null = null,
  limit = 50,
): Promise<ThreadSummary[]> {
  const rows = await prisma.thread.findMany({
    where: { authorId: userId, kind: "THREAD" },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: threadSelect(viewerId),
  });
  return rows.map(toSummary);
}

export type UserComment = {
  id: string;
  body: string;
  mentions: MentionRef[];
  createdAt: Date;
  thread: { id: string; title: string; playerId: string | null; player: { name: string } | null };
};

export async function listUserComments(userId: string, limit = 50): Promise<UserComment[]> {
  const rows = await prisma.comment.findMany({
    where: { authorId: userId },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: {
      id: true,
      body: true,
      createdAt: true,
      mentions: { select: { userId: true, handle: true, user: { select: { username: true } } } },
      thread: {
        select: { id: true, title: true, playerId: true, player: { select: { name: true } } },
      },
    },
  });
  return rows.map((c) => ({ ...c, mentions: c.mentions.map((m) => ({ userId: m.userId, handle: m.handle, username: m.user.username })) }));
}

/** Latest threads by people the viewer follows — the reason following exists. */
export async function listFollowingFeed(viewerId: string, limit = 8): Promise<ThreadSummary[]> {
  const rows = await prisma.thread.findMany({
    where: { kind: "THREAD", author: { followers: { some: { followerId: viewerId } } } },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: threadSelect(viewerId),
  });
  return rows.map(toSummary);
}

export type UserSummary = { id: string; username: string; createdAt: Date };

export async function listFollowers(userId: string, limit = 100): Promise<UserSummary[]> {
  const rows = await prisma.follow.findMany({
    where: { followingId: userId },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: { follower: { select: { id: true, username: true, createdAt: true } } },
  });
  return rows.map((r) => r.follower);
}

export async function listFollowing(userId: string, limit = 100): Promise<UserSummary[]> {
  const rows = await prisma.follow.findMany({
    where: { followerId: userId },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: { following: { select: { id: true, username: true, createdAt: true } } },
  });
  return rows.map((r) => r.following);
}
