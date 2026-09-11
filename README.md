# WhatNow

Reddit-style fantasy football discussion, indexed by **NFL player** instead of by topic.
Every tracked player has a permanent page; threads under it are ranked by votes ("Top")
or time ("Recent"); the homepage shows who's trending. Pages are never empty because a
scheduled job turns Sleeper injury changes, Sleeper "most added" data, and ESPN headlines
into starter threads.

See [DESIGN_NOTES.md](DESIGN_NOTES.md) for the product thinking and the decisions behind
auth, scheduling, and scoring.

## Stack

| Layer | Choice | Notes |
| --- | --- | --- |
| App | Next.js 16 (App Router, TypeScript, Tailwind v4) | Server Components for reads, Server Actions for writes |
| Database | Postgres (Supabase) via Prisma 7 | Prisma 7 needs the explicit `@prisma/adapter-pg` driver adapter |
| Data | Sleeper public API, ESPN public news feed | No keys required |
| Jobs | Route handlers under `/api/sync/*` | Driven by Vercel Cron, GitHub Actions, or `npm run sync` |
| Tests | Vitest | Pure logic only (seed builders, validation, vote math) |

## Getting started

```bash
npm install                      # also runs `prisma generate`
cp .env.example .env             # then set DATABASE_URL
npm run db:migrate               # apply prisma/migrations to the database
npm run sync                     # pull ~100 players + trending + news from Sleeper/ESPN
npm run dev                      # http://localhost:3000
```

Sleeper asks that the full player dump (`/players/nfl`) be fetched at most once a day, so
avoid running `npm run sync players` in a loop. `npm run sync news` is cheap and safe to
repeat.

### Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` / `build` / `start` | Standard Next.js |
| `npm run lint` / `typecheck` / `test` | ESLint, `tsc --noEmit`, Vitest |
| `npm run sync [all\|players\|news\|trending]` | Run the seeding jobs from the terminal |
| `npm run db:migrate` | `prisma migrate deploy` (apply committed migrations) |
| `npm run db:migrate:dev` | `prisma migrate dev` (create a new migration after editing the schema) |
| `npm run db:studio` | Prisma Studio — browse/edit rows |

### Environment variables

Documented inline in [.env.example](.env.example). Only `DATABASE_URL` is required.
`CRON_SECRET` should be set in production so the job endpoints aren't public.

## How it's organized

```
prisma/schema.prisma          data model (comments explain each field)
prisma/migrations/            committed SQL migrations — never edit an applied one
src/app/                      routes (App Router)
  page.tsx                    homepage: trending strip + searchable player list
  players/[playerId]/         player page: header, new-thread form, Top/Recent tabs
  players/[playerId]/threads/[threadId]/   thread + flat comments
  welcome/                    "pick a name" sign-in
  api/sync/players            daily job (cron-protected)
  api/sync/news               hourly job (cron-protected)
  api/players[/id]            read-only JSON — same queries the pages use
src/components/               UI. Client components are marked "use client"; the rest are server
src/lib/
  prisma.ts                   Prisma client singleton (driver adapter)
  env.ts                      every env var the app reads, with defaults
  auth.ts                     sessions: getCurrentUser / requireUser / createSession
  validation.ts               zod schemas shared by actions and the API
  queries/                    read side (players, threads, trending) — used by pages + API
  actions/                    write side (Server Actions): auth, threads, comments, votes
  sync/                       the jobs: players.ts, trending.ts, news.ts + pure seeds.ts
  sleeper.ts, espn.ts         external API clients
  teams.ts, format.ts         pure helpers
scripts/sync.ts               CLI entry for the jobs
vercel.json                   cron schedules
.github/workflows/sync.yml    optional GitHub Actions scheduler (off until enabled)
```

Rules of thumb that keep this easy to extend:

- **Reads go through `src/lib/queries`, writes through `src/lib/actions`.** Pages and API
  routes are thin. A mobile app would call the same queries via `/api/*`.
- **Anything from Sleeper is overwritten on every sync; anything user-made is never touched
  by the sync.** Player rows are data; threads/comments/votes are content.
- **Seeds are idempotent.** Every auto-thread has a unique `seedKey`; jobs can be re-run at
  any time (or by two schedulers at once) without duplicates.
- **Auth is one function away.** Only `src/lib/actions/auth.ts` knows *how* someone signs
  in. Everything else calls `getCurrentUser()`.
- **Design tokens, not raw colors.** Components use `bg-card`, `text-muted`, `border-edge`
  etc. from `globals.css`, which is what makes dark mode work everywhere.

## Deploying (Vercel + Supabase)

1. Create a Supabase project. Copy the **transaction pooler** URI (port 6543) into
   `DATABASE_URL` and the **session/direct** URI into `DIRECT_URL`.
2. Import the repo into Vercel. Set `DATABASE_URL`, `DIRECT_URL`, and `CRON_SECRET`
   (any long random string) as environment variables.
3. Run migrations once from your machine against the production database:
   `DIRECT_URL=... npm run db:migrate` — or add `prisma migrate deploy` to the build command.
4. Deploy. `vercel.json` registers two crons: the player sync daily at 09:00 UTC and the
   news sync hourly.
   - **Hobby plan:** Vercel only allows *daily* crons. Either change the news schedule to
     daily in `vercel.json`, or keep it hourly by enabling the GitHub Actions workflow
     (`.github/workflows/sync.yml`) instead — see the comment at the top of that file.
5. Hit `https://<app>/api/sync/players` once with `Authorization: Bearer <CRON_SECRET>`
   to populate the database (or run `npm run sync` locally pointed at production).

## Adding things later

- **Nested comments:** add `parentId String?` to `Comment`, migrate, render recursively.
- **Real accounts:** add a Supabase Auth or magic-link flow that ends in
  `createSession(userId)`; `User.email` is already nullable-unique for claiming.
- **More positions / all players:** raise `TRACKED_PLAYER_LIMIT` and widen
  `TRACKED_POSITIONS` in `src/lib/sync/shared.ts`; swap `PlayerList` to server-side search
  via `/api/players?q=` once the list is too big to ship to the browser.
- **Another news source:** write a client like `src/lib/espn.ts`, a builder in
  `src/lib/sync/seeds.ts`, and call it from `syncNews` (or a new job). Give every seed a
  `seedKey` and it's automatically idempotent.
- **"Hot" ranking:** add a time-decayed score column alongside `score`, computed in the
  same transaction in `src/lib/actions/votes.ts`.
