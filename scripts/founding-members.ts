// Backfills the founding badge onto the accounts that existed before the badge did.
// Idempotent: re-running it grants nothing new, and it never takes a badge away.
//
//   npm run founding-members
import "dotenv/config";
import { prisma } from "@/lib/prisma";
import { FOUNDING_BADGE, FOUNDING_MEMBERS } from "@/lib/badges";

async function main() {
  const founders = await prisma.user.findMany({ orderBy: { createdAt: "asc" }, take: FOUNDING_MEMBERS, select: { id: true, displayName: true } });
  let granted = 0;
  for (const user of founders) {
    const badge = await prisma.userBadge.upsert({
      where: { userId_badge: { userId: user.id, badge: FOUNDING_BADGE.id } },
      update: {},
      create: { userId: user.id, badge: FOUNDING_BADGE.id, label: FOUNDING_BADGE.label },
      select: { awardedAt: true },
    });
    if (Date.now() - badge.awardedAt.getTime() < 5_000) granted++;
  }
  console.log(`${founders.length} of the first ${FOUNDING_MEMBERS} accounts exist; ${granted} newly badged.`);
}

main().finally(() => prisma.$disconnect());
