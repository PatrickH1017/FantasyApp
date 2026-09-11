"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { notifyNewThreads } from "@/lib/notifications/dispatch";
import { firstIssueMessage, threadInputSchema } from "@/lib/validation";

export type ThreadFormState = {
  error?: string;
  /** Echoed back so the form can keep what the user typed after a validation error. */
  values?: { title: string; body: string };
};

/** Minimum gap between two threads from the same user. Cheap spam brake, not real rate limiting. */
const THREAD_COOLDOWN_MS = 20_000;

export async function createThread(
  playerId: string,
  _prev: ThreadFormState,
  formData: FormData,
): Promise<ThreadFormState> {
  const values = {
    title: String(formData.get("title") ?? ""),
    body: String(formData.get("body") ?? ""),
  };

  const user = await getCurrentUser();
  if (!user) return { error: "Sign in to post.", values };

  const parsed = threadInputSchema.safeParse(values);
  if (!parsed.success) return { error: firstIssueMessage(parsed.error), values };

  const player = await prisma.player.findUnique({ where: { id: playerId }, select: { id: true } });
  if (!player) return { error: "That player no longer exists.", values };

  const recent = await prisma.thread.findFirst({
    where: { authorId: user.id, createdAt: { gte: new Date(Date.now() - THREAD_COOLDOWN_MS) } },
    select: { id: true },
  });
  if (recent) return { error: "Slow down — you just posted a thread.", values };

  const thread = await prisma.thread.create({
    data: { playerId, authorId: user.id, title: parsed.data.title, body: parsed.data.body },
    select: {
      id: true,
      playerId: true,
      title: true,
      seedKey: true,
      authorId: true,
      player: { select: { name: true } },
    },
  });
  await notifyNewThreads([thread]).catch((err) => console.error("[threads] notify failed", err));

  revalidatePath(`/players/${playerId}`);
  revalidatePath("/");
  redirect(`/players/${playerId}/threads/${thread.id}`);
}
