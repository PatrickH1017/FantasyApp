// Entry points for the scheduled jobs. Route handlers (src/app/api/sync/*) and the CLI
// (scripts/sync.ts) both call these, so the schedule can live on Vercel Cron, GitHub
// Actions, or a laptop without touching the job code.

export { syncPlayers, type SyncPlayersResult } from "@/lib/sync/players";
export { syncTrending, type SyncTrendingResult } from "@/lib/sync/trending";
export { syncNews, type SyncNewsResult } from "@/lib/sync/news";
export { syncSchedule, type SyncScheduleResult } from "@/lib/sync/schedule";
export { syncTeams, type SyncTeamsResult } from "@/lib/sync/teams";
