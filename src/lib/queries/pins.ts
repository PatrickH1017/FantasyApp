// Read side of staff pins (DESIGN_NOTES §11): the posts pinned to a surface, in the order
// they were pinned, through the same threadSelect every list uses.
import "server-only";

import { prisma } from "@/lib/prisma";
import { pinKey, PINS_PER_SURFACE, type PinScope } from "@/lib/pins";
import { threadSelect, toSummary, type ThreadSummary } from "@/lib/queries/threads";

export async function listStaffPins(scope: PinScope, viewerId: string | null = null): Promise<ThreadSummary[]> {
  const rows = await prisma.staffPin.findMany({
    where: { key: pinKey(scope) },
    orderBy: { createdAt: "asc" },
    take: PINS_PER_SURFACE,
    select: { thread: { select: threadSelect(viewerId) } },
  });
  return rows.map((r) => toSummary(r.thread));
}
