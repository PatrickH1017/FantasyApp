// Run the sync jobs from a terminal — no web server needed.
//
//   npm run sync            # players + trending + news
//   npm run sync players    # just the daily player/injury sync
//   npm run sync news       # trending + ESPN headlines
//   npm run sync schedule   # the NFL schedule (opponents, byes, finals) for game logs
//   npm run sync teams      # the 32 Team rows + this season's team threads (players runs it too)
//
// This is also the "separate worker" path from DESIGN_NOTES.md: anything that can run
// `npm run sync` on a schedule (GitHub Actions, a Raspberry Pi, a cron on a VPS) can
// drive seeding without Vercel Cron.
import "dotenv/config";
import { syncNews, syncPlayers, syncSchedule, syncTeams, syncTrending } from "@/lib/sync";
import { prisma } from "@/lib/prisma";

const which = (process.argv[2] ?? "all").toLowerCase();

async function main() {
  if (which === "teams") {
    console.log("→ syncing teams…");
    console.log(await syncTeams());
  }
  if (which === "all" || which === "players") {
    console.log("→ syncing players…");
    console.log(await syncPlayers());
  }
  if (which === "all" || which === "schedule") {
    console.log("→ syncing schedule…");
    console.log(await syncSchedule());
  }
  if (which === "all" || which === "news" || which === "trending") {
    console.log("→ syncing trending…");
    console.log(await syncTrending());
  }
  if (which === "all" || which === "news") {
    console.log("→ syncing news…");
    console.log(await syncNews());
  }
  if (!["all", "players", "schedule", "news", "trending", "teams"].includes(which)) {
    console.error(`Unknown job "${which}". Use: all | players | schedule | news | trending | teams`);
    process.exitCode = 1;
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
