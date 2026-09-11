# LeagueWinner — Design Notes (MVP)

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
- Profiles at `/u/[userId]`: post history (threads + comments), karma (sum of thread
  scores), followers/following lists, and a Follow button. Following feeds a "From people
  you follow" section on the homepage.
- "My team" rosters: pick the players you've got (manual, up to 30), public or private
  per user. Drives a "Your team" section on the homepage (injury badges at a glance + the
  latest threads about those players), a ★ marker and "My team" filter in the player list,
  an "Add to my team" button on player pages, and "on N teams" as a social signal.
- Homepage "Your team" is a filter, not a link list: tap a player chip to see only their
  posts, tap again to clear, tap several for the union. Client-side over a payload of the
  latest 5 threads per rostered player, so it's instant.
- Homepage "Top posts": highest-scored threads across all players, 24h / week / all-time.
- Roles: one admin (the account whose email is `ADMIN_EMAIL`) who can make/unmake
  moderators from a profile page; mods and the admin can delete any thread or comment;
  authors can delete their own. Badges next to names.
- Site footer (Explore / About / Contact / Legal) and starter About, Contact, Privacy,
  Terms pages. Links and contact details live in `src/lib/site.ts`.
- Notification rules per player or for "everyone on my team": new threads, injury
  updates, trending, "a thread passes N comments", "a thread passes N upvotes". Delivered
  to an in-app inbox (🔔 in the header) — see Decisions §5.
- Read-only JSON API (`/api/players`, `/api/players/:id`) that reuses the page queries.
- Unit tests for the pure parts (seed builders, news matching, validation, vote math).

Deliberately not built (out of scope for v1, see below): nested comments, reputation
systems beyond simple karma, notifications, league import, mobile app, full 500+ player
database.

## Decisions on the open questions

### 1. Auth: email + password, only needed to write

**Decision:** Reading is completely open — no account, no cookie, nothing. An account
(display name + email + password) is required only to post, vote, comment, build a team,
or set alerts. Passwords are hashed with Node's built-in scrypt (`src/lib/password.ts`);
sessions are a random token in an HTTP-only cookie with its SHA-256 hash in the
`Session` table.

**Why email + password rather than magic links or a "sign-in key":** it's what every
consumer already understands. An earlier iteration used a generated sign-in key to avoid
email entirely; it worked but read as strange to a non-technical user, which is the
audience. Magic links would need an email provider from day one.

Things that keep an identity durable, because the goal is for people to build a name:

- **Names are unique.** `User.nameKey` (letters+digits, lower-cased) is unique, so
  "FantasyMike", "Fantasy Mike" and "fantasy_mike" are one name and nobody can shadow it.
- **Sessions never expire while you're active.** `src/proxy.ts` re-issues the cookie on
  every page visit and `getCurrentUser()` pushes the row's expiry out past the halfway
  point, so "logged out after a year" only happens after a year of *not visiting*.
- **Account settings on the profile** let a user change email or password (current
  password required). Accounts created before email sign-in existed are nudged to
  "finish setup" and can set both without a current password.

**Known gap — password reset.** "Forgot my password" needs to send an email, and there is
no email provider configured yet. When one is added (Resend, Postmark, SES…), the flow
is: `PasswordReset` table (userId, tokenHash, expiresAt) → email a link → page that
sets a new `passwordHash` and calls `createSession()`. Nothing else needs to change.
The same provider unlocks email delivery of notifications (§5).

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

### 4. Rosters are free, manual, and a watchlist — not league management

**Decision:** Every user can build a team by picking players; nothing about it is paid.
The roster is a *watchlist* ("players I care about"), not lineups or scoring, so it
doesn't step on Sleeper/ESPN — it's the thing that makes LeagueWinner *yours*.

**Why manual instead of importing:** an import only works for one host app at a time.
Sleeper's API is public and read-only (username → leagues → rosters, no auth), so an
optional "import from Sleeper" is a small add-on later; ESPN has no public equivalent for
private leagues. Manual selection works for everyone, so it's the foundation.

**Why free:** traction first. The roster is the retention hook — the reason to open
LeagueWinner on Sunday instead of the group chat — and locking the hook behind payment
starves the thing being validated. If a paid tier ever exists it should cover things that
cost real money to deliver (push/SMS notifications, premium data), never the core loop.

**Notifications:** the *content* for "tell me about my players" already exists — every
injury change, trending spike and headline is a seeded thread — so the homepage feed is
the v1 notification. Delivery (web push / email) is the missing piece and the natural
next step; `RosterEntry` is exactly the "who wants to know about this player" table it
needs.

### 5. Notifications: rules + an inbox now, delivery channels later

**Decision:** Users choose what they want to hear about, per player or for their whole
team (`NotificationRule`). Events are turned into `Notification` rows by one dispatcher
(`src/lib/notifications/dispatch.ts`) called from the four places things happen: a
thread is created, a comment lands, a vote changes a score, and the sync jobs seed
threads. The in-app inbox is the v1 channel.

**Rule kinds:** `NEW_THREAD`, `INJURY_UPDATE`, `TRENDING` (fire on matching threads —
seeded threads carry their kind in `seedKey`), `COMMENTS_OVER n` and `SCORE_OVER n`
(fire when a thread crosses the threshold). `dedupeKey = type:threadId:userId` means a
user hears about a given event once even if both a player rule and a team rule match.

**Why an inbox first:** email/push need a provider and opt-in UX; the rules, matching
and storage are the same either way. A delivery worker would read unread
`Notification` rows for users with an email/push preference and send them — no change
to how they're produced. That is also the natural first paid-tier candidate, since it's
the first thing that costs money per user.

### 6. Roles: one admin by construction, moderators by grant

**Decision:** `User.role` stores `USER` or `MODERATOR`. There is no stored `ADMIN` —
the admin is whichever account signs in with the email in `ADMIN_EMAIL`. That makes
"exactly one admin" true by construction (one env value), needs no bootstrap script, and
handing the site to someone else is an env change rather than a database edit.

**What roles do (v1):** anyone can delete their own threads/comments; moderators and the
admin can delete anyone's; only the admin grants or removes moderator (never on their own
account). All checks live in `src/lib/permissions.ts` and are enforced in the Server
Actions — the buttons are just conveniences.

**Not yet:** an audit log of moderator actions, user bans, and a moderation queue. The
natural next step is a `ModerationEvent` table written from `actions/moderation.ts`.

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
- Reputation systems (badges, weighted votes). Basic profiles + karma + follows exist.
- Notification *delivery* (push/email). Rules and the in-app inbox are in; sending is not.
- League import or lineup/scoring management (not competing with Sleeper on that). A
  manual "my team" watchlist is in — see Decisions §4.
- Nested comment threads.
- Native mobile app (web-first; React Native reuse comes after the web MVP is validated).

## Data model

The source of truth is `prisma/schema.prisma` (every field is commented). Summary:

```
User      id, email? (unique), passwordHash?, displayName, nameKey (unique), role (USER|MODERATOR),
          isRosterPublic, createdAt
Session   id, tokenHash (unique), userId, createdAt, expiresAt
Follow    followerId, followingId, createdAt                — pk (followerId, followingId)
RosterEntry userId, playerId, createdAt                    — pk (userId, playerId)
NotificationRule id, userId, playerId? (null = whole team), playerKey, type, threshold?
Notification     id, userId, threadId?, playerId?, type, title, body?, url, dedupeKey (unique), readAt?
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
- `/welcome` — sign in / create account (`?next=` returns you where you were, `?mode=signup`)
- `/notifications` — in-app inbox; opening it marks everything read
- `/about`, `/contact`, `/privacy`, `/terms` — static info pages (route group `(info)`)
- `/u/[userId]` — profile: threads / team / comments / followers / following tabs, Follow button
- `/api/sync/players` — daily job: Sleeper dump → tracked players + injury/team seeds
- `/api/sync/news` — hourly job: Sleeper trending counts + ESPN headline seeds
- `/api/players`, `/api/players/[playerId]` — read-only JSON

## Validation plan (before building further)

Seed pages for players your own friend group has rostered, live during an actual NFL
Sunday, and see whether people check LeagueWinner instead of texting the group chat about a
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
2. **Email provider.** The one missing piece behind both password reset and emailed
   alerts. Pick one (Resend is the least setup on Vercel), then wire the two flows
   described in §1 and §5.
3. **ESPN dependency.** The news feed is unofficial. If it changes, `SEED_ESPN_NEWS=false`
   turns it off with no other effect; the Sleeper-only seeds keep running.
