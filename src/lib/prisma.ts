import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

/**
 * Connection pool sizing. DATABASE_URL points at Supabase's pooler, which accepts a
 * limited number of clients across *everything* that connects — every Vercel function
 * instance, every local dev server, every `npm run sync`. node-postgres defaults to 10
 * connections per process and keeps them open, so a handful of processes (or a few dev
 * server restarts, which leave connections behind until Supabase reaps them) can exhaust
 * it: "(EMAXCONN) max client connections reached".
 *
 * A small pool with a short idle timeout is the fix. These queries are milliseconds long,
 * so a few connections serve plenty of concurrency, and idle ones hand their slot back
 * rather than sitting on it.
 */
const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL,
  max: Number(process.env.DATABASE_POOL_MAX ?? 5),
  idleTimeoutMillis: 10_000,
  // Fail fast instead of hanging when the pooler is full — the page shows an error and
  // the next request succeeds, rather than the request queueing forever.
  connectionTimeoutMillis: 10_000,
  // Lets a finished script (npm run sync, npm run stats) exit without waiting on the pool.
  allowExitOnIdle: true,
});

export const prisma = globalForPrisma.prisma ?? new PrismaClient({ adapter });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
