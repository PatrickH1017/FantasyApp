// Starting a community (DESIGN_NOTES §11), shared by the Server Action and /api/v1. Takes an
// already-authenticated user — never export from a "use server" file.
import "server-only";

import { prisma } from "@/lib/prisma";
import type { SessionUser } from "@/lib/auth";
import { ContentFlagKind } from "@/generated/prisma/client";
import { communityInputSchema, communityNameKey, communitySlug } from "@/lib/communities";
import { recordFlag } from "@/lib/moderation/flags";
import { BLOCKED_MESSAGE, screenFields } from "@/lib/moderation/language";
import { firstIssueMessage } from "@/lib/validation";

export type CreateCommunityResult = { ok: true; id: string; slug: string } | { ok: false; error: string };

/** One new community a day per account — a brake on squatting names, not a real limit. */
const CREATE_COOLDOWN_MS = 24 * 60 * 60 * 1000;

export async function createCommunityFor(user: SessionUser, input: { name: unknown; description?: unknown }): Promise<CreateCommunityResult> {
  const parsed = communityInputSchema.safeParse({ name: input.name, description: input.description ?? "" });
  if (!parsed.success) return { ok: false, error: firstIssueMessage(parsed.error) };
  const { name, description } = parsed.data;

  // The same language screen a post gets: a slur in a community name is a slur on every page it is on.
  const screening = screenFields(name, description);
  const text = `${name}\n\n${description}`;
  if (screening.action === "block") {
    await recordFlag({ kind: ContentFlagKind.PROFILE, screening, text, authorId: user.id }).catch((err) => console.error("[communities] flag failed", err));
    return { ok: false, error: BLOCKED_MESSAGE };
  }

  const recent = await prisma.community.findFirst({ where: { creatorId: user.id, createdAt: { gte: new Date(Date.now() - CREATE_COOLDOWN_MS) } }, select: { id: true } });
  if (recent) return { ok: false, error: "One new community a day — try again tomorrow." };

  const nameKey = communityNameKey(name);
  const taken = await prisma.community.findUnique({ where: { nameKey }, select: { slug: true } });
  if (taken) return { ok: false, error: `There is already a community called that: /c/${taken.slug}.` };

  // Slugs come from names, so a taken name means a taken slug too; the numeric suffix
  // covers two names that differ only in punctuation ("Home-Run" vs "Home Run").
  const base = communitySlug(name) || nameKey;
  let slug = base;
  for (let n = 2; await prisma.community.findUnique({ where: { slug }, select: { id: true } }); n++) slug = `${base}-${n}`;

  const community = await prisma.community.create({
    data: { name, nameKey, slug, description: description || null, creatorId: user.id, members: { create: { userId: user.id } } },
    select: { id: true, slug: true },
  });
  await recordFlag({ kind: ContentFlagKind.PROFILE, screening, text, authorId: user.id, targetId: community.id, path: `/c/${community.slug}` }).catch((err) =>
    console.error("[communities] flag failed", err),
  );
  return { ok: true, id: community.id, slug: community.slug };
}
