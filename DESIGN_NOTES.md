# WhatNow — Design Notes (MVP)

## Status (September 2026)

Everything in the MVP scope below is built and running against the live Supabase
database. `npm run build`, `npm run lint`, `npm run typecheck`, and `npm test` all pass.
See [README.md](README.md) for setup, file layout, and deployment.

Built:
- Next.js 16 + TypeScript + Tailwind v4, App Router, Prisma 7 with the Postgres driver
  adapter. Two committed migrations under `prisma/migrations`.
- Sign-in ("pick a name"), threads, flat comments, up/down votes with a denormalized
  score — all via Server Actions.
- Homepage: trending strip (activity in the last 48h, backfilled with Sleeper's most-added
  list) + searchable, position-filterable player list.
- Player page: headshot, team/position/number, depth-chart slot, injury designation with
  body part, Sleeper add/drop counts; Top (24h / week / all-time) and Recent tabs.
- Automated seeding, three jobs, all idempotent:
  - `syncPlayers` (daily): tracks the top-N skill players by Sleeper search rank ∪ current
    trending adds; posts threads for injury designations gained/cleared and team changes;
    posts a "season discussion" starter thread on any empty page.
  - `syncTrending` (hourly): refreshes add/drop counts; posts a thread for the top 5
    most-added players (once per player per day).
  - `syncNews` (hourly): posts ESPN headlines under the players they tag (ESPN id match,
    falling back to normalized-name match), max 3 players per article.
- Cron-protected route handlers, `vercel.json` schedules, a GitHub Actions alternative,
  and a CLI (`npm run sync`).
- Read-only JSON API (`/api/players`, `/api/players/:id`) that reuses the page queries.
- Unit tests for the pure parts (seed builders, news matching, validation, vote math).

Deliberately not built (out of scope for v1, see below): nested comments, profiles/karma,
notifications, league import, mobile app, full 500+ player database.

## Decisions on the open questions

### 1. Auth: name-only identity with real sessions

**Decision:** No email, no password. A user types a display name once; the server creates
a `User` row and a `Session` row and sets a year-long HTTP-only cookie. Votes are still
one-per-user (the `Vote(threadId, userId)` unique constraint holds), names show on posts,
and there is zero friction for the friend-group test — which is the point of the
validation plan.

**Why not Supabase Auth now:** the validation signal is "did people check WhatNow instead
of texting the group chat on Sunday." Magic-link email on a phone during a game is exactly
the kind of friction that would sink that test for reasons unrelated to the idea.

**Why not fully anonymous:** without a user id you can't dedupe votes or show who said
what, and the Vote/Comment tables would need to change later. Sessions cost one extra
table and give the upgrade path for free.

**Known limitation:** signing out (or a new device) means a fresh identity — names are not
claimable. That's intentional: reusing a name with no secret would let anyone post as
anyone. The upgrade path is "claim this account with an email" (Supabase Auth or magic
link) which sets `User.email` (already nullable + unique) and calls the existing
`createSession()`. Nothing outside `src/lib/actions/auth.ts` needs to change.

### 2. Scheduling: Vercel Cron by default, but the jobs don't care who calls them

**Decision:** The jobs are plain functions in `src/lib/sync/` with three callers: the
cron-protected route handlers (`/api/sync/players`, `/api/sync/news`), `npm run sync`, and
a GitHub Actions workflow that pings the routes. `vercel.json` schedules the routes.

**Why this is enough:** the daily job fetches Sleeper's ~5MB dump and upserts ~120 rows
in batched transactions — measured at ~2.5s end to end. The hourly job is two small
fetches. Both are far inside even the tightest Vercel function limit (60s), and
`maxDuration` is set explicitly so it's visible.

**The real constraint is the Vercel Hobby plan, not the timeout:** Hobby crons can only
run once a day. Options, all supported without code changes: (a) accept daily news on
Hobby, (b) enable the GitHub Actions workflow for a free hourly schedule, (c) Pro plan.
If a job ever outgrows a function (e.g. a 500-player roster with per-player API calls),
run `npm run sync` from a real worker — the code path is identical.

**Idempotency was the important part:** every seeded thread has a unique `seedKey`, so
two schedulers overlapping, a retry, or a manual run can never double-post.

### 3. Score denormalization: keep it, but recompute instead of increment

**Decision:** `Thread.score` stays as a column so "Top" is an index scan
(`@@index([playerId, score])`). But it is never incremented/decremented — every vote
write runs in a transaction that upserts/deletes the `Vote` row and then sets
`score = SUM(Vote.value)` for that thread.

**Why:** the classic argument against denormalizing is drift from partial failures or
races. Recomputing the aggregate inside the same transaction removes that failure mode
entirely, at the cost of one indexed `SUM` over a handful of rows per vote. So we get the
read performance of the column with the correctness of compute-on-read, and ~10 lines of
code. It also makes a future "Hot" (time-decayed) column trivial: compute it in the same
place.

## What this is

A Reddit-style discussion platform indexed by NFL player instead of by topic. Every
tracked player has a permanent page. Users post threads under that player's page;
threads are ranked by upvotes ("Top") with a chronological "Recent" tab alongside it.
The homepage surfaces currently-trending players. Core use case: fantasy football
players checking for real-time buzz/injury news/start-sit debate on a specific player,
replacing the habit of texting a group chat or digging through generic subreddit threads.

Closest structural analogy: a stock ticker's subreddit, or a Product Hunt product page —
content indexed by "the thing," not by whoever posted.

## Why this gap exists (context, not needed to build, but useful for tone/priorities)

- Sleeper has topic/team channels, not per-player pages.
- r/fantasyfootball is organized by poster/thread, with no persistent per-player hub.
- NFL.com player cards are official content, not user-generated discussion.
- Nothing currently combines: permanent player page + upvote ranking + recent/live tab.

Known risks to design around, and how the build addresses them:
- **Seasonality**: dead ~5 months/year unless off-season content (draft, dynasty, offseason
  moves) is deliberately supported. → Team-change seeds cover trades/signings/releases;
  ESPN headlines flow year-round. Draft/dynasty content is still a gap.
- **Cold start**: empty player pages feel dead. → Every tracked page gets a starter thread
  the moment it's tracked; injury/news/trending seeds keep arriving on a schedule.
- **Distribution**: competing for attention against Sleeper/Reddit's existing habits — the
  recent/top split needs to feel obviously better, not just differently laid out. → Top
  defaults to a 7-day window (so it's "what mattered this week," not "what mattered in
  August"), Recent is pure chronology, and the trending strip is driven by real activity.

## Stack

- **Frontend + backend**: Next.js (React, TypeScript, App Router). API routes live in the
  same app for the MVP — no separate backend service needed yet.
- **Database**: Postgres, hosted on Supabase (also gives free auth if we want it later).
- **ORM**: Prisma 7 (driver adapter required; the CLI reads `prisma7.config.ts`).
- **External data**: Sleeper's public API (`api.sleeper.app`) — no key required. Provides
  player list, team, position, injury status, and trending add/drop data. ESPN's public
  news feed (`site.api.espn.com`, unofficial) provides per-player headlines.
- **Deploy**: Vercel.
- **Mobile path (not MVP)**: React Native / Expo later, sharing types and API client code
  with the Next.js app. This is why the stack is TypeScript end-to-end rather than Java —
  Java would gain backend rigor this project doesn't need and lose the code-sharing path
  to mobile that TypeScript gives for free. The `/api/players*` JSON routes and the
  `src/lib/validation.ts` schemas are the seam a mobile client would share.

## MVP scope

### In scope (all built)
- ~100 skill-position players (QB/RB/WR/TE) to start — `TRACKED_PLAYER_LIMIT`, default
  100, plus whoever is on Sleeper's most-added list.
- Player page: name, photo, team, position, number, injury status if present.
- Threads under a player page, two sort tabs: **Top** (by net upvotes, with a time window)
  and **Recent** (chronological, newest first).
- Upvote/downvote on threads. Flat comments — no nested threading in v1.
- Homepage: a "trending now" strip (top 8 players by thread/comment/vote activity in the
  last 48h, backfilled from Sleeper trending) plus a searchable list of all tracked players.
- Automated seeding on a schedule (see Decisions §2).

### Explicitly out of scope for v1
- Full 500+ player database.
- User profiles/reputation/karma systems.
- Notifications.
- League/roster import or management (not competing with Sleeper on that).
- Nested comment threads.
- Native mobile app (web-first; React Native reuse comes after the web MVP is validated).

## Data model

The source of truth is `prisma/schema.prisma` (every field is commented). Summary:

```
User      id, email? (unique), displayName, createdAt
Session   id, tokenHash (unique), userId, createdAt, expiresAt
Player    id (Sleeper player_id), name, searchName, team, position, number, age, yearsExp,
          depthChartOrder, searchRank, espnId, status, injuryStatus, injuryBodyPart,
          injuryNotes, newsUpdatedAt, photoUrl, isTracked, trendingAdds, trendingDrops,
          trendingUpdatedAt, lastSyncedAt
Thread    id, playerId, authorId? (null when system-seeded), title, body, isSystemSeeded,
          seedKey? (unique — idempotency), sourceUrl?, score (denormalized), createdAt
Vote      id, threadId, userId, value (+1/-1), createdAt   — unique (threadId, userId)
Comment   id, threadId, authorId, body, createdAt          — flat, v1 only
```

## Core pages/routes

- `/` — homepage: trending strip + searchable player list
- `/players/[playerId]` — player page with Top/Recent tabs over Thread
- `/players/[playerId]/threads/[threadId]` — thread detail + comments
- `/welcome` — pick a display name (`?next=` returns you where you were)
- `/api/sync/players` — daily job: Sleeper dump → tracked players + injury/team seeds
- `/api/sync/news` — hourly job: Sleeper trending counts + ESPN headline seeds
- `/api/players`, `/api/players/[playerId]` — read-only JSON

## Validation plan (before building further)

Seed pages for players your own friend group has rostered, live during an actual NFL
Sunday, and see whether people check WhatNow instead of texting the group chat about a
start/sit call. That behavioral substitution — not feature count — is the real signal
this idea is working.

Practical checklist for that Sunday:
1. Deploy to Vercel with `CRON_SECRET` set; run `/api/sync/players` once.
2. Confirm the friend group's rostered players are in the tracked set (search the
   homepage). If someone important is missing, raise `TRACKED_PLAYER_LIMIT`.
3. Send the link Saturday night so everyone has picked a name before kickoff.
4. Watch the trending strip during the early window — it reflects real activity.

## Next open questions

1. **Hot vs Top.** A time-decayed "Hot" sort (Reddit's default) may beat "Top this week"
   once there is enough volume. Cheap to add — see README "Adding things later".
2. **Name collisions.** Display names aren't unique. Fine for a friend group; before
   opening up, decide between unique names + claimable accounts, or Reddit-style
   usernames at sign-up.
3. **ESPN dependency.** The news feed is unofficial. If it changes, `SEED_ESPN_NEWS=false`
   turns it off with no other effect; the Sleeper-only seeds keep running.
