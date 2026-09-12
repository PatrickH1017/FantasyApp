// Pull one NFL week of real stats from the feed into PlayerWeekStat — no web server needed.
//
//   npm run stats -- 2026 1      # season 2026, week 1
//
// Needs SPORTSDATAIO_API_KEY in .env. A trial key's numbers are scrambled and get stored
// as simulated; see DESIGN_NOTES §9. The same thing is one button on a season page.
import "dotenv/config";
import { importWeekStats } from "@/lib/stats/import";
import { prisma } from "@/lib/prisma";

const year = Number(process.argv[2]);
const week = Number(process.argv[3]);

async function main() {
  if (!Number.isInteger(year) || !Number.isInteger(week)) {
    console.error("Usage: npm run stats -- <season> <week>");
    process.exitCode = 1;
    return;
  }
  console.log(`→ importing ${year} week ${week}…`);
  console.log(await importWeekStats(year, week));
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
