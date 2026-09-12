// Read side for the moderators' room.
import "server-only";

import { prisma } from "@/lib/prisma";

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
