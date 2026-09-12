"use server";

// The moderators' room: tickets and their comments. Every action checks canModerate()
// itself; the pages' gate is only the front door.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canModerate, isAdmin } from "@/lib/permissions";
import { firstIssueMessage, THREAD_BODY_MAX, THREAD_TITLE_MAX } from "@/lib/validation";

export type ModFormState = { error?: string; values?: { title?: string; body?: string } };
export type ModResult = { ok: true } | { ok: false; error: string };

const ticketSchema = z.object({
  title: z.string().trim().min(3, "Give it a title.").max(THREAD_TITLE_MAX, `Titles are at most ${THREAD_TITLE_MAX} characters.`),
  body: z.string().trim().min(1, "Say what it's about.").max(THREAD_BODY_MAX, `Keep it under ${THREAD_BODY_MAX} characters.`),
});
const commentSchema = z.object({ body: z.string().trim().min(1, "Write something.").max(THREAD_BODY_MAX) });

async function requireMod() {
  const user = await getCurrentUser();
  return canModerate(user) ? user : null;
}

export async function createModTicket(_prev: ModFormState, formData: FormData): Promise<ModFormState> {
  const values = { title: String(formData.get("title") ?? ""), body: String(formData.get("body") ?? "") };
  const user = await requireMod();
  if (!user) return { error: "Moderators only.", values };
  const parsed = ticketSchema.safeParse(values);
  if (!parsed.success) return { error: firstIssueMessage(parsed.error), values };
  const ticket = await prisma.modTicket.create({ data: { authorId: user.id, ...parsed.data }, select: { id: true } });
  revalidatePath("/mods");
  redirect(`/mods/${ticket.id}`);
}

export async function commentOnModTicket(ticketId: string, _prev: ModFormState, formData: FormData): Promise<ModFormState> {
  const values = { body: String(formData.get("body") ?? "") };
  const user = await requireMod();
  if (!user) return { error: "Moderators only.", values };
  const parsed = commentSchema.safeParse(values);
  if (!parsed.success) return { error: firstIssueMessage(parsed.error), values };
  const ticket = await prisma.modTicket.findUnique({ where: { id: ticketId }, select: { id: true } });
  if (!ticket) return { error: "That ticket is gone.", values };
  await prisma.$transaction([
    prisma.modTicketComment.create({ data: { ticketId, authorId: user.id, body: parsed.data.body } }),
    // A comment bumps the ticket to the top of the list.
    prisma.modTicket.update({ where: { id: ticketId }, data: { updatedAt: new Date() } }),
  ]);
  revalidatePath(`/mods/${ticketId}`);
  revalidatePath("/mods");
  return {};
}

/** Any mod can resolve or reopen — it's a shared board, not a personal inbox. */
export async function setModTicketStatus(ticketId: string, status: "OPEN" | "RESOLVED"): Promise<ModResult> {
  if (!(await requireMod())) return { ok: false, error: "Moderators only." };
  await prisma.modTicket.update({ where: { id: ticketId }, data: { status } });
  revalidatePath(`/mods/${ticketId}`);
  revalidatePath("/mods");
  return { ok: true };
}

/** The author or an admin can delete a ticket outright. */
export async function deleteModTicket(ticketId: string): Promise<ModResult> {
  const user = await requireMod();
  if (!user) return { ok: false, error: "Moderators only." };
  const ticket = await prisma.modTicket.findUnique({ where: { id: ticketId }, select: { authorId: true } });
  if (!ticket) return { ok: false, error: "Already gone." };
  if (ticket.authorId !== user.id && !isAdmin(user)) return { ok: false, error: "Only the author or an admin can delete this." };
  await prisma.modTicket.delete({ where: { id: ticketId } });
  revalidatePath("/mods");
  redirect("/mods");
}
