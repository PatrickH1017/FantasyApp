# WaiverTag

Reddit-style fantasy football discussion, indexed by **NFL player** instead of by topic.
Every tracked player has a permanent page; threads under it are ranked by votes ("Top")
or time ("Recent"); the homepage shows who's trending. Pages are never empty because a
scheduled job turns Sleeper injury changes, Sleeper "most added" data, and ESPN headlines
into starter threads.

See [DESIGN_NOTES.md](DESIGN_NOTES.md) for the product thinking and the decisions behind
auth, scheduling, and scoring, and [API.md](API.md) for the JSON API the mobile app uses.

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
npm run sync                     # pull ~100 players + the NFL schedule + trending + news from Sleeper/ESPN
npm run dev                      # http://localhost:3000
```

**Testing on your phone:** run `npm run dev` and open the "Network" URL it prints (e.g.
`http://192.168.1.x:3000`) on a phone on the same Wi-Fi. `next.config.ts` already allows
private-network addresses (`allowedDevOrigins`); without that, Next's dev server serves
the HTML but blocks the JavaScript, so nothing interactive works.

Sleeper asks that the full player dump (`/players/nfl`) be fetched at most once a day, so
avoid running `npm run sync players` in a loop. `npm run sync news` is cheap and safe to
repeat.

### Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` / `build` / `start` | Standard Next.js |
| `npm run lint` / `typecheck` / `test` | ESLint, `tsc --noEmit`, Vitest |
| `npm run sync [all\|players\|schedule\|news\|trending]` | Run the seeding jobs from the terminal (`schedule` = the NFL schedule game logs use) |
| `npm run stats -- <season> <week>` | Pull one NFL week from the stats feed (needs `SPORTSDATAIO_API_KEY`) |
| `npm run league-winner [status\|advance]` | Print the League Winner season and bracket, or tally a round whose clock has run out |
| `npm run icons` | Regenerate the PNG app icons from `public/icon.svg` |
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
  page.tsx                    homepage: trending strip, Top posts | Recent | News & Injury (| Top matches) tabs, "+ New post", searchable player list
  players/[playerId]/         player page: header, new-thread form, Top/Recent tabs
  players/[playerId]/threads/[threadId]/   thread + flat comments (a thread can be about several players; one with none lives at /threads/[id])
  threads/[threadId]/         general posts (no player)
  search/                     players, people and posts matching the header search
  mods/                       the moderators' room — private ticket board for mods and admins
  welcome/                    sign in / create account (email + password)
  notifications/              in-app inbox
  league-winner/              the League Winner award: your pick, standings, bracket voting, past winners, admin panel
  fantasy/                    fantasy league hosting — ADMIN-ONLY preview until next season (gate: src/lib/fantasy/gate.ts); per-league nav (hub, standings, my roster, teams, free agents, draft, history, settings)
  forgot/, reset/             password reset: request an emailed link, set a new password
  (info)/                     about, contact, privacy, terms — plain content, styled by the group layout
  u/[userId]/                 profile: banner, post history, team (roster editor), followers/following
  api/sync/players            daily job (cron-protected)
  api/sync/news               hourly job (cron-protected); also advances League Winner bracket rounds that have run out of time
  api/players[/id]            read-only JSON (legacy; the app uses /api/v1)
  api/v1/**                   the mobile app's JSON API — bearer-token auth, one route per screen/action; see API.md
                              (api/v1/moments: list/create the short, Twitter-shaped posts — DESIGN_NOTES §14;
                              api/v1/teams[/id]: the 32 NFL teams as standings, and one team's page)
  teams/, teams/[teamId]/     NFL team index (standings) and one team's page: record, roster, schedule, discussion (DESIGN_NOTES §14)
  communities/, c/[slug]/     the communities directory and one community's page (DESIGN_NOTES §11)
  api/v1/communities[/slug]   list/search, create, one community with its posts, join/leave
src/proxy.ts                  renews the session cookie on every visit (sliding expiry)
src/components/               UI. Client components are marked "use client"; the rest are server
  MobileTabBar.tsx            fixed bottom tabs on phones (Players / Winner / Alerts / You); hidden from `sm` up
  SideRail.tsx, SideRailClient.tsx   the desktop rails: left = your fantasy rosters with live points, right = live NFL scoreboard + your favourite teams' records and seeding
  rail/                       RailShell (the shared chrome: persistent cards from 2xl, dock + drawer below) and one file per panel
                              (roster, scoreboard, favourites, communities, and the League panel shown on a league's pages)
  HeaderLayout.tsx            the header's centred search bar with the section links flanking it (measures the edge clusters; each side keeps its labels while they fit)
  RosterToggle.tsx            "+ Add" / "✓ Added" pill for "your players" (the watchlist), used in search results
  MentionTextarea.tsx, MentionText.tsx   @-mention composer (suggestions) and renderer (links, current names)
  StaffPinButton.tsx, BannerFocusPicker.tsx   staff "pin here" for a page's list; drag-to-reposition for the profile banner
src/app/manifest.ts, robots.ts, sitemap.ts   PWA manifest ("Add to Home Screen"), crawler rules, sitemap of player pages
public/icon.svg               the app icon; `npm run icons` rasterizes it into the PNG sizes the manifest and iOS need
src/lib/
  prisma.ts                   Prisma client singleton (driver adapter)
  env.ts                      every env var the app reads, with defaults
  auth.ts                     sessions: getCurrentUser / requireUser / createSession; "view as" lowers role via the lw_view_as cookie
  session-cookie.ts, password.ts    cookie attributes; scrypt hash/verify
  mailer.ts, rate-limit.ts, request.ts   outbound email (Resend, or the terminal in dev); DB-backed rate limits; client IP
  notifications/              rules.ts (kinds, client-safe) + dispatch.ts (events → Notification rows)
  validation.ts               zod schemas shared by actions and the API
  queries/                    read side (players, threads, trending, users, roster, notifications, league-winner, fantasy)
  actions/                    write side (Server Actions): auth, password-reset, threads, comments, votes, follows, roster, notifications, moderation, league-winner, fantasy
  services/                   accounts.ts (sign-up/sign-in checks) + posts.ts (new thread/moment/comment) — shared by the actions and /api/v1; take an already-authenticated user
  api.ts, bearer.ts           /api/v1 plumbing: api() wrapper, readJson, requireApiUser, unwrap; Bearer header parsing (pure)
  permissions.ts              who may delete / moderate / change roles (pure)
  league-winner.ts            League Winner rules: eligibility, seed order, tiebreaks, round names, labels (pure, client-safe, tested)
  bracket.ts                  League Winner bracket engine: start / advance / crown (server; called by actions and the hourly job)
  fantasy/                    league hosting: scoring, draft, schedule, standings, membership, lineup, simulate, history, gamelog (pure, tested) + service.ts (lifecycle, draft room, lineups, scoring, roster moves, imported seasons) + gate.ts
  stats/                      the stats feed: sportsdataio.ts (fetch + mapping, tested) and import.ts (one NFL week → PlayerWeekStat)
  site.ts                     site name, contact email, footer links
  roster.ts                   ROSTER_MAX + lineup ordering (client-safe)
  sync/                       the jobs: players.ts, trending.ts, news.ts + pure seeds.ts
  sleeper.ts, espn.ts         external API clients
  teams.ts, format.ts, injury.ts   pure helpers (teams.ts = the 32 NFL teams as static data + record/schedule maths; injury.ts = status → ring/badge/pill styles)
  media.ts                    which pasted GIF/image links a Moment may embed inline (allowlist)
  mentions.ts                 @-mention tokens: extract, split for rendering, caret query — pure, tested
  pins.ts                     staff-pin surfaces ("home" / "player:<id>" / "team:<id>") — pure, tested
  communities.ts              community name rules (reserved NFL team names, slugs) — pure, tested
  seed-kinds.ts               seedKey prefix → kind + flair ("Official · Injury" …); which kinds the News & Injury feed shows
scripts/sync.ts               CLI entry for the jobs
scripts/league-winner.ts      CLI: inspect the season and bracket, or advance a due round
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
- **Reading needs no account.** Nothing on the read side looks at the session; only
  Server Actions do. Keep it that way — it's a product rule.
- **Auth is one function away.** Only `src/lib/actions/auth.ts` knows *how* someone signs
  in. Everything else calls `getCurrentUser()`.
- **Permissions are decided in one file.** `src/lib/permissions.ts`; Server Actions call it,
  buttons only mirror it.
- **Every event goes through the dispatcher.** New thread, comment, vote, seeded thread →
  `src/lib/notifications/dispatch.ts`. Adding a rule kind means: add it to the Prisma
  enum + `rules.ts`, and fire it from the dispatcher.
- **Design tokens, not raw colors.** Components use `bg-card`, `text-muted`, `border-edge`
  etc. from `globals.css`, which is what makes dark mode work everywhere.

## Deploying (Vercel + Supabase)

1. Create a Supabase project. Copy the **transaction pooler** URI (port 6543) into
   `DATABASE_URL` and the **session/direct** URI into `DIRECT_URL`.
2. Import the repo into Vercel. Set the build command to `npm run build:vercel` (it runs
   `prisma migrate deploy` before `next build`, so every deploy applies pending
   migrations) and add these environment variables:

   | Variable | Required | What it does |
   | --- | --- | --- |
   | `DATABASE_URL`, `DIRECT_URL` | yes | Supabase pooler / direct connections |
   | `CRON_SECRET` | yes | protects `/api/sync/*`; Vercel Cron sends it automatically |
   | `ADMIN_EMAIL` | yes | the admin account(s), comma-separated (open seasons, make mods) |
   | `APP_URL` | yes | `https://your-domain` — used in emailed links and Open Graph tags |
   | `RESEND_API_KEY`, `EMAIL_FROM` | for password reset | without them "forgot password" says it isn't available yet |
   | `NEXT_PUBLIC_CONTACT_EMAIL` | recommended | shown on the contact page |

3. Deploy. `vercel.json` registers two crons: the player sync daily at 09:00 UTC and the
   news sync hourly (which also prunes rate-limit windows and runs the League Winner
   bracket clock).
   - **Hobby plan:** Vercel only allows *daily* crons. Either change the news schedule to
     daily in `vercel.json`, or keep it hourly by enabling the GitHub Actions workflow
     (`.github/workflows/sync.yml`) instead — see the comment at the top of that file.
4. Hit `https://<app>/api/sync/players` once with `Authorization: Bearer <CRON_SECRET>`
   to populate the database (or run `npm run sync` locally pointed at production).
5. Sign in with the `ADMIN_EMAIL` account and open the season from `/league-winner`.

### Launch checklist

- [ ] Read `/privacy` and `/terms` — they're honest starter text, but they're yours now.
- [ ] `APP_URL` matches the real domain (emails and share previews use it).
- [ ] Password reset works end to end (Resend domain verified, `EMAIL_FROM` on that domain).
- [ ] `ADMIN_EMAIL` is you; make a second trusted account a moderator from their profile.
- [ ] Cron is actually firing — check the Vercel Cron log or the GitHub Actions run.
- [ ] `APP_URL` is set (again — it is also what emailed links are built from; without it
      production falls back to the request's Host header and logs a warning).
- [ ] A Content-Security-Policy ships with every response (`next.config.ts`). It allows
      inline scripts because Next's bootstrap needs them; a nonce-strict policy would mean
      rendering every page dynamically, which is the one optional hardening still open.

## Adding things later

- **Nested comments:** add `parentId String?` to `Comment`, migrate, render recursively.
- **Profile pagination:** `listUserThreads` / `listUserComments` take a `limit` (default 50);
  add a cursor param and a "load more" link when someone's history outgrows that.
- **Moderation tools:** bans are done (`User.bannedAt`, checked in `getCurrentUser`); next an audit
  log (`ModerationEvent` written from `actions/moderation.ts`), and a `/mod` queue page.
- **Push notifications:** `web-push` + a service worker + a `PushSubscription` table; a
  sender that reads unread `Notification` rows. Production of the rows is already done.
- **Rate-limit sign-in:** scrypt makes brute force slow but not impossible; add a
  per-email attempt counter (or Vercel's WAF rules) before opening to the public.
- **Import from Sleeper:** `GET api.sleeper.app/v1/user/<username>` → `/user/<id>/leagues/nfl/<season>`
  → `/league/<id>/rosters` gives player ids that map straight onto `Player.id`. Add a form on
  the Team tab that calls those and then `toggleRosterPlayer` for each. No auth needed.
- **Emailed alerts:** password reset already sends through `src/lib/mailer.ts` (Resend).
  Alerts need a job that reads unread `Notification` rows for opted-in users and sends
  them through the same `sendEmail()`.
- **League Winner extras:** notify pickers when a bracket round opens (new
  `NotificationType` + a dispatcher call from `src/lib/bracket.ts`); an "average PPG"
  tiebreak once there's a stats feed (`decideMatch()` in `src/lib/league-winner.ts` is the
  one place to change); Sleeper's stats endpoint is the likely source.
- **Mobile app:** PWA manifest first, then a JSON write API + token auth so a React
  Native/Expo client can post, vote and pick — see DESIGN_NOTES "Next open questions".
- **Leaderboard:** `getUserProfile` computes aura as `SUM(Thread.score)` per user; a
  "top contributors this week" box on the homepage is one `groupBy` away.
- **More positions / all players:** raise `TRACKED_PLAYER_LIMIT` and widen
  `TRACKED_POSITIONS` in `src/lib/sync/shared.ts`; swap `PlayerList` to server-side search
  via `/api/players?q=` once the list is too big to ship to the browser.
- **Another news source:** write a client like `src/lib/espn.ts`, a builder in
  `src/lib/sync/seeds.ts`, and call it from `syncNews` (or a new job). Give every seed a
  `seedKey` and it's automatically idempotent.
- **"Hot" ranking:** add a time-decayed score column alongside `score`, computed in the
  same transaction in `src/lib/actions/votes.ts`.
