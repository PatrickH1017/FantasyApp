// Read side for the moderators' room.
import "server-only";

import { prisma } from "@/lib/prisma";
import { env } from "@/lib/env";
import { resolveRole } from "@/lib/auth";

const authorSelect = { select: { id: true, displayName: true, role: true } } as const;

export type ModTicketSummary = {
  id: string;
  title: string;
  status: "OPEN" | "RESOLVED";
  createdAt: Date;
  updatedAt: Date;
  author: { id: string; displayName: string; role: string } | null;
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
  comments: { id: string; body: string; createdAt: Date; author: { id: string; displayName: string; role: string } | null }[];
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
  displayName: string;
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
const STAFF_ORDER: Record<StaffMember["role"], number> = { ADMIN: 0, TRUSTED: 1, MODERATOR: 2 };

export async function listStaff(): Promise<StaffMember[]> {
  const rows = await prisma.user.findMany({
    where: { OR: [{ role: { in: ["MODERATOR", "TRUSTED"] } }, ...(env.adminEmails.length ? [{ email: { in: env.adminEmails } }] : [])] },
    orderBy: { displayName: "asc" },
    select: {
      id: true,
      displayName: true,
      email: true,
      role: true,
      createdAt: true,
      bannedAt: true,
      _count: { select: { threads: true, comments: true, modTickets: true } },
    },
  });
  return rows
    .map((u) => ({
      id: u.id,
      displayName: u.displayName,
      email: u.email,
      role: resolveRole(u),
      createdAt: u.createdAt,
      bannedAt: u.bannedAt,
      threadCount: u._count.threads,
      commentCount: u._count.comments,
      ticketCount: u._count.modTickets,
    }))
    .filter((u): u is StaffMember => u.role !== "USER")
    .sort((a, b) => STAFF_ORDER[a.role] - STAFF_ORDER[b.role] || a.displayName.localeCompare(b.displayName));
}

/** Admin emails that have no account yet — they'd become admins the moment they sign up. */
export async function pendingAdminEmails(): Promise<string[]> {
  if (env.adminEmails.length === 0) return [];
  const existing = await prisma.user.findMany({ where: { email: { in: env.adminEmails } }, select: { email: true } });
  const have = new Set(existing.map((u) => u.email));
  return env.adminEmails.filter((e) => !have.has(e));
}
