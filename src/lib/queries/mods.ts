// Read side for the moderators' room.
import "server-only";

import type { ContentFlagAction, ContentFlagKind } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { env } from "@/lib/env";
import { resolveRole } from "@/lib/auth";
import type { Role } from "@/lib/permissions";

const authorSelect = { select: { id: true, username: true, role: true } } as const;

export type ModTicketSummary = {
  id: string;
  title: string;
  status: "OPEN" | "RESOLVED";
  createdAt: Date;
  updatedAt: Date;
  author: { id: string; username: string; role: string } | null;
  commentCount: number;
};

export async function listModTickets(status: "OPEN" | "RESOLVED", limit = 50): Promise<ModTicketSummary[]> {
  const rows = await prisma.modTicket.findMany({
    where: { status },
    orderBy: { updatedAt: "desc" },
    take: limit,
    select: { id: true, title: true, status: true, createdAt: true, updatedAt: true, author: authorSelect, _count: { select: { comments: true } } },
  });
  return rows.map(({ _count, ...r }) => ({ ...r, commentCount: _count.comments }));
}

export async function countModTickets(): Promise<{ open: number; resolved: number }> {
  const [open, resolved] = await Promise.all([prisma.modTicket.count({ where: { status: "OPEN" } }), prisma.modTicket.count({ where: { status: "RESOLVED" } })]);
  return { open, resolved };
}

export type ModTicketDetail = ModTicketSummary & {
  body: string;
  comments: { id: string; body: string; createdAt: Date; author: { id: string; username: string; role: string } | null }[];
};

export async function getModTicket(id: string): Promise<ModTicketDetail | null> {
  const t = await prisma.modTicket.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      body: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      author: authorSelect,
      comments: { orderBy: { createdAt: "asc" }, select: { id: true, body: true, createdAt: true, author: authorSelect } },
    },
  });
  if (!t) return null;
  return { ...t, commentCount: t.comments.length };
}

export type StaffMember = {
  id: string;
  username: string;
  email: string | null;
  role: "ADMIN" | "TRUSTED" | "MODERATOR";
  createdAt: Date;
  bannedAt: Date | null;
  threadCount: number;
  commentCount: number;
  ticketCount: number;
};

/**
 * Everyone with powers: the stored moderators plus the accounts whose email is in
 * ADMIN_EMAIL (admin is never stored — see resolveRole). Admins first, then mods by name.
 */
const STAFF_ORDER: Record<StaffMember["role"], number> = { ADMIN: 0, MODERATOR: 1, TRUSTED: 2 };

export async function listStaff(): Promise<StaffMember[]> {
  const rows = await prisma.user.findMany({
    where: { OR: [{ role: { in: ["MODERATOR", "TRUSTED"] } }, ...(env.adminEmails.length ? [{ email: { in: env.adminEmails } }] : [])] },
    orderBy: { username: "asc" },
    select: {
      id: true,
      username: true,
      email: true,
      emailVerifiedAt: true,
      role: true,
      createdAt: true,
      bannedAt: true,
      _count: { select: { threads: true, comments: true, modTickets: true } },
    },
  });
  return rows
    .map((u) => ({
      id: u.id,
      username: u.username,
      email: u.email,
      role: resolveRole(u),
      createdAt: u.createdAt,
      bannedAt: u.bannedAt,
      threadCount: u._count.threads,
      commentCount: u._count.comments,
      ticketCount: u._count.modTickets,
    }))
    .filter((u): u is StaffMember => u.role !== "USER")
    .sort((a, b) => STAFF_ORDER[a.role] - STAFF_ORDER[b.role] || a.username.localeCompare(b.username));
}

/** Admin emails that have no account yet — they become admins once they sign up *and confirm the address*. */
export async function pendingAdminEmails(): Promise<string[]> {
  if (env.adminEmails.length === 0) return [];
  const existing = await prisma.user.findMany({ where: { email: { in: env.adminEmails } }, select: { email: true } });
  const have = new Set(existing.map((u) => u.email));
  return env.adminEmails.filter((e) => !have.has(e));
}

export type ContentFlagView = {
  id: string;
  kind: ContentFlagKind;
  action: ContentFlagAction;
  /** The thread/comment this is about. Null for refused content, which was never written. */
  targetId: string | null;
  /** True when a refused post can be written after all (see ContentFlag.payload). */
  reinstatable: boolean;
  terms: string[];
  excerpt: string;
  path: string | null;
  createdAt: Date;
  /** Null once the account is deleted — the flag outlives it, like a thread's byline does. */
  author: { id: string; username: string; role: Role; bannedAt: Date | null } | null;
};

/**
 * The language filter's queue: what it refused first (a human still needs to see a threat),
 * then what it let through, newest first. Cleared items are deleted, so everything here is
 * outstanding by definition.
 */
export async function listContentFlags(limit = 100): Promise<ContentFlagView[]> {
  const rows = await prisma.contentFlag.findMany({
    orderBy: [{ action: "asc" }, { createdAt: "desc" }],
    take: limit,
    select: {
      id: true,
      kind: true,
      action: true,
      targetId: true,
      payload: true,
      terms: true,
      excerpt: true,
      path: true,
      createdAt: true,
      author: { select: { id: true, username: true, email: true, emailVerifiedAt: true, role: true, bannedAt: true } },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    action: row.action,
    targetId: row.targetId,
    reinstatable: row.payload !== null && row.action === "BLOCKED",
    terms: row.terms,
    excerpt: row.excerpt,
    path: row.path,
    createdAt: row.createdAt,
    author: row.author
      ? { id: row.author.id, username: row.author.username, role: resolveRole(row.author), bannedAt: row.author.bannedAt }
      : null,
  }));
}

/** How many items are waiting, for the tab's count. */
export function countContentFlags(): Promise<number> {
  return prisma.contentFlag.count();
}
