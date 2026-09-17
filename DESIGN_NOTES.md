# WaiverTag — Design Notes (MVP)

## Status (September 2026)

Everything in the MVP scope below is built and running against the live Supabase
database. `npm run build`, `npm run lint`, `npm run typecheck`, and `npm test` all pass.
See [README.md](README.md) for setup, file layout, and deployment.

Built:
- Next.js 16 + TypeScript + Tailwind v4, App Router, Prisma 7 with the Postgres driver
  adapter. Twelve committed migrations under `prisma/migrations`.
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
- Homepage "Top posts": highest-scored threads across all players, 24h / week / all-time —
  with a "News & Injury" tab beside it: the official injury / clearance / team-change /
  headline posts newest-first, each carrying a kind flair (see Decisions §8).
- Roles: admins (the accounts whose emails are in `ADMIN_EMAIL`) who can make/unmake
  moderators from a profile page; mods and the admin can delete any thread or comment
  and suspend accounts;
  authors can delete their own. Badges next to names.
- Site footer (Explore / About / Contact / Legal) and starter About, Contact, Privacy,
  Terms pages. Links and contact details live in `src/lib/site.ts`.
- Notification rules per player or for "everyone on my team": new threads, injury
  updates, trending, "a thread passes N comments", "a thread passes N upvotes". Delivered
  to an in-app inbox (🔔 in the header) — see Decisions §5.
- Read-only JSON API (`/api/players`, `/api/players/:id`) that reuses the page queries.
- **League Winner** (`/league-winner`): one pick per user until the Week 4 deadline, a
  December bracket where the community votes the most-picked players head-to-head, a
  permanent `🏆 Called it` badge for everyone who picked the winner, "last year's League
  Winner" labels the following season, a past-winners list, and admin controls to run
  the whole thing — see Decisions §7.
- Password reset by email (`/forgot`, `/reset`) through Resend, printing to the terminal
  in development; database-backed rate limits on sign-in, sign-up and reset requests.
- Unit tests for the pure parts (seed builders, news matching, validation, vote math,
  League Winner eligibility/seeding/tiebreaks).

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

**Password reset** is built: `/forgot` emails a single-use link (`PasswordReset` stores only
the token's hash), `/reset` sets the new `passwordHash`, signs the user in and signs
them out everywhere else. Email goes through `src/lib/mailer.ts` — Resend when
`RESEND_API_KEY` + `EMAIL_FROM` are set, the terminal in development. The same transport
is the one emailed notifications (§5) would use.

**Abuse protection:** sign-in, sign-up and reset requests are rate-limited per email and
per IP with fixed windows stored in the `RateLimit` table (`src/lib/rate-limit.ts`), so
the limits hold across serverless instances.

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
doesn't step on Sleeper/ESPN — it's the thing that makes WaiverTag *yours*.

**Why manual instead of importing:** an import only works for one host app at a time.
Sleeper's API is public and read-only (username → leagues → rosters, no auth), so an
optional "import from Sleeper" is a small add-on later; ESPN has no public equivalent for
private leagues. Manual selection works for everyone, so it's the foundation.

**Why free:** traction first. The roster is the retention hook — the reason to open
WaiverTag on Sunday instead of the group chat — and locking the hook behind payment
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
admins are whichever accounts sign in with an email in `ADMIN_EMAIL`. That started as
"exactly one admin" (one env value); since 2026-09-12 the variable takes a comma-separated
list so the owner's business partner is an admin too — same idea, still by construction,
no bootstrap script, and handing the site over is an env change rather than a database
edit. Admins can't ban or demote each other (`canBan` refuses an ADMIN target; the stored
role of an admin is irrelevant).

**What roles do (v1):** anyone can delete their own threads/comments; moderators and the
admin can delete anyone's; only the admin grants or removes moderator (never on their own
account). All checks live in `src/lib/permissions.ts` and are enforced in the Server
Actions — the buttons are just conveniences.

**Bans:** moderators and the admin can suspend an account from its profile (`User.bannedAt`).
A suspended user is signed out everywhere, can't sign in, and reads as a visitor to every
Server Action — their content stays. Mods can't suspend mods or the admin; only the admin
can suspend a mod. Rules in `canBan()`.

**View as (built):** the header has a "👁" switch that lets an admin browse as a moderator or
user, and a moderator browse as a user. It's a cookie (`lw_view_as`) read in
`getCurrentUser()`; `canViewAs()` in `permissions.ts` only ever allows a *lower* role, so the
cookie can't escalate. `SessionUser.role` is the effective (lowered) role every check uses;
`SessionUser.actualRole` is the real one, so the switch always offers the way back. Signing
out clears it. Bearer (app) requests have no cookie and are unaffected.

**Tabs swap in place (2026-09-12):** every tab-shaped link — homepage posts tabs and window
pills, a player's Top/Recent, profile tabs, the league nav, week arrows, mod room and join
tabs — goes through `TabLink`, which renders a real `<a>` (works without JS, middle-click
still opens a tab) but on a plain click pushes inside a `startTransition` with
`scroll: false`. `<Link scroll={false}>` alone wasn't enough: the router still swaps in the
route's loading skeleton, the page briefly gets short, and the browser clamps the scroll to
the top anyway. A transition keeps the current content on screen until the new list is
ready, so the position holds.

**The moderators' room (built 2026-09-12, owner's request):** `/mods` is a private ticket
board for mods and admins — how to handle a situation, an idea for the site, a request for
an admin's help. `ModTicket` (open/resolved) + `ModTicketComment`; any mod can resolve or
reopen, the author or an admin can delete. Gated like the fantasy preview (`requireModerator()`
first on every page and in `generateMetadata`, so a visitor's 404 carries no title), excluded
from robots, linked as "🛠 Mods" in the header for mods and admins. Moderators can also open
the fantasy preview now (to look around; the write actions still check the admin).

**Staff list:** `/mods/staff` (admins only, linked from the mod room) lists everyone with
powers — admins from `ADMIN_EMAIL` first, then moderators, each with their email, join date
and activity, and a "Remove moderator" button. Admin emails with no account yet are listed
separately, since whoever signs up with one becomes an admin.

**Not yet:** an audit log of moderator actions and a moderation queue. The
natural next step is a `ModerationEvent` table written from `actions/moderation.ts`.

Mods and the admin can delete from any list (homepage Top posts, feeds, profiles, player
pages) — the row just refreshes; only the thread's own page redirects after a delete.

### 7. League Winner: predict early, decide by bracket, badge the callers

The award that gives the site its name. Every year a few players drafted late end up
starting in most leagues and winning championships; the community names one of them the
**League Winner**, and the people who saw it coming get a permanent badge.

**Decision — two phases, one page (`/league-winner`):**

1. **Predictions** (kickoff → end of Week 4). Everyone gets one pick from the *eligible*
   players and can change it until the deadline. The homepage banner and header link
   point here; "Most picked" standings are public the whole time (social proof, not a
   secret ballot).
2. **Bracket** (the fantasy playoffs, Weeks 15–17). It starts **by itself** on
   `Season.bracketStartsAt` — default the Tuesday before Week 15 — once picks are locked:
   the 8 most-picked players (`bracketMaxSize`; 4/8/16, shrinking to what the picks can
   fill) are seeded into a single-elimination bracket. One round per week
   (`bracketRoundDays` = 7): Quarterfinals in Week 15, Semis in Week 16, the Final in
   championship Week 17. One vote per user per match, changeable until the round closes.
   When the final is tallied the winner is crowned, the season is `COMPLETE`, and everyone
   whose pick matched gets the `🏆 Called it <year>` badge next to their name everywhere.
   The admin can change the schedule, start early, extend a round, or cancel — but
   nothing *requires* them to touch it.

**Eligibility — "drafted late" without draft data.** There is no league-wide ADP feed, so
the proxy is Sleeper's `searchRank` **snapshotted when predictions open**
(`Player.preseasonRank`). Eligible = outside the top `Season.minRank` (default 60, about
round 5 in a 12-team league) or unranked. Snapshotting matters: a breakout's live rank
climbs fast, and the whole point is who was cheap *before*. The admin can override any
player either way on the player page (`Player.leagueWinnerEligible`); the rule is in
`src/lib/league-winner.ts` and tested.

**Heads up (owner, 2026-09-15): the eligibility criteria above may change.** Nothing
concrete yet — the owner isn't sure what to yet, just flagging it so this isn't treated as
settled. Don't over-invest in the current `minRank`/`preseasonRank` rule as permanent;
when a direction firms up, the isolated, tested rule in `src/lib/league-winner.ts` (plus
the existing per-player admin override, which covers a lot of "the rule got one player
wrong" cases without touching the rule itself) should make swapping the actual criteria
a contained change rather than a rearchitecture.

**Seeding and tiebreaks.** Seeds = pick count; equal picks → the bigger underdog (later
preseason rank), then name — so the "Most picked" list and the bracket always agree.
Standard layout (1v8, 4v5, 2v7, 3v6) so the top two can only meet in the final. A tied
match goes to the better seed. The owner floated *average PPG* as the tiebreak; that
needs a stats source (Sleeper has a stats endpoint) and is deliberately on hold —
`decideMatch()` is the one place to change when it arrives.

**Who runs the clock.** The hourly job (`/api/sync/news` → `runBracketClock()`) does two
things: starts any bracket whose `bracketStartsAt` has passed, and tallies any round
whose `bracketRoundClosesAt` has. Round closes are anchored to the start date
(start + round × days) so a late cron tick doesn't shift the whole schedule, with a
two-day floor so catching up after an outage can't burn through rounds nobody voted in.
Each advance opens one window, so one tick moves a season on by one round, never
several. Nothing starts or advances on a page view — reads stay pure. On Vercel Hobby the
cron is daily, so a round may open up to a day late; the GitHub Actions schedule
(`.github/workflows/sync.yml`) makes it hourly for free.

**Why a bracket rather than one final vote.** A single "pick the winner" poll in December
is decided by whoever has the most fans on the site that week. A bracket spreads the
decision over a couple of weeks, gives every round something to come back for, and turns
the December lull into the most active stretch of the season. It's also why the seeding
comes from the September picks: early conviction earns you an easier road.

**The reigning champ.** Last season's winner is labelled — quietly — for the whole
following season: on the player page, in the pick list, in the standings, and a line on
the League Winner page. `titleLabel()` decides the wording ("Last year's League Winner").
Older titles just carry the year. Past seasons are listed at the bottom of the page.

**Not yet:** notifications when a bracket round opens (a new `NotificationType` + a
dispatcher call from `startBracket`/`advanceBracketRound`); the PPG tiebreak; multiple
picks per user (one is the point — it's a call, not a portfolio).

### 8. Homepage posts: a "News & Injury" tab next to Top Posts

**Decision:** Add a second tab to the homepage "Top posts" section, alongside the
existing time-window picker: **Top Posts** (unchanged — vote-ranked, all threads, 24h /
week / all-time) and **News & Injury** (new — recency-sorted, system-seeded threads
only, no window picker needed since it's already newest-first).

**Why paired with Top Posts, not the trending strip:** both Top Posts and News & Injury
are lists of individual posts rendered through `ThreadList`/`ThreadRow`; the trending
strip is a horizontally-scrolling row of *player* cards, a different shape entirely.
Swapping between two post-list views in one section is a natural tab; swapping a
post-list in for a player-card strip would not be.

**Why it's needed at all:** Top Posts today already blends real user threads and
system-seeded threads together, ranked purely by score. A genuine injury update can
lose out to popular chatter, or simply take time to accumulate votes — so the one place
that's supposed to be reliably about "what actually happened to a player" isn't. A
recency-first feed scoped to *only* official updates guarantees visibility regardless of
vote count.

**Scope — not simply `isSystemSeeded: true`.** That flag also covers two seed kinds that
aren't news and would just add noise to this feed: the one-time "season discussion"
intro thread posted when a player's page is first tracked (`seedKey` prefix `intro:`),
and the Sleeper "most added" callout (`seedKey` prefix `trending-add:`, which is a stat
blurb, not an update, and already factors into the trending strip's own scoring). This
feed should filter to the seed kinds that are actual events: `injury:`, `injury-cleared:`,
`team:`, and `espn:` (see the seed builders in `src/lib/sync/seeds.ts` — each one's
`seedKey` prefix identifies its kind, since `Thread` has no separate "kind" column).

**Built (Sept 2026).** The seed kind lives in `src/lib/seed-kinds.ts` (`seedKind()` reads the
`seedKey` prefix; `OFFICIAL_SEED_PREFIXES` is the feed's filter), the query is
`listRecentOfficialThreads()`, the tab is `?posts=news` on the homepage. Every seeded thread
now carries a kind-specific **flair** instead of the generic "auto" pill — "Official ·
Injury" (red), "Official · Cleared" (green), "Official · Team change" (indigo), "Official ·
News" (orange), plus "Trending" and "Discussion" for the two non-news seeds — so the
official posts are recognisable in every list, not just on this tab.

**How it was wired:**
- New query in `src/lib/queries/threads.ts`, e.g. `listRecentOfficialThreads(limit,
  viewerId)` — same shape as `listTopThreads`, reusing `threadSelect()`/`toSummary()`
  per the project convention (every thread list goes through those two). `where:
  { isSystemSeeded: true, seedKey: { startsWith: ... } }` OR'd across the four prefixes
  above; `orderBy: { createdAt: "desc" }`. `seedKey` *is* selected by `threadSelect()`
  (the flair needs it) but exposed on `ThreadSummary` only as the derived `seedKind`.
- UI: a small tab control in `src/app/page.tsx` next to the "Top posts" heading (same
  spot the 24h/Week/All-time links live today), styled like the Top/Recent tabs in
  `SortTabs.tsx`. The window picker only makes sense for the Top Posts tab — hide it (or
  no-op it) when News & Injury is selected.
- Rendering is otherwise free: `ThreadRow` already badges system-seeded posts ("auto" +
  bot author label) and shows the "source ↗" link when `sourceUrl` is set, so News &
  Injury needs no new row component.

**Third tab — "Top matches" (built 2026-09-12, dormant until a league goes public):**
the closest games from *public* fantasy leagues (§9), each with an upvote. Same tab row,
only rendered when `hasPublicMatchups()` is true, so today's homepage is unchanged.
`listTopMatchups()` orders by upvotes, then smallest margin, then most recent week;
`toggleMatchupUpvote()` is open to any signed-in user but refuses private leagues and
unplayed games. Rows are `MatchupCard` (optimistic ▲, "🔥 decided by X" under 5 points,
link into the league's season page — which is still admin-gated until launch). On a phone
three tabs plus the 24h/Week/All pills don't fit one row, so with this tab present the
pills drop under the bar (`WindowPills` in `page.tsx`).

### 9. Fantasy league hosting — full hosting, planned now, built for real next season

**Decision:** WaiverTag becomes an actual fantasy football host — leagues draft, set
lineups, and get scored here, not on Sleeper/ESPN/Yahoo. This is a deliberate reversal of
Decision §4 ("rosters are a watchlist, not league management"). The scope is the real
thing: draft rooms, weekly lineups, live scoring, waivers/trades, standings/playoffs —
not a stats-only layer over an imported Sleeper league (that lighter option was on the
table and explicitly turned down in favor of this).

**Status (2026-09-12): foundation built, still admin-only.** The schema below exists as
migration `20260912050000_fantasy_hosting` (with one tweak: `FantasyTeam.ownerId` is
optional, so a commissioner can create every franchise up front and members claim theirs by
invite). On top of it:
- **Pure engine, tested** (`src/lib/fantasy/`): scoring rules × stats → points with
  Standard / Half-PPR / PPR presets; snake draft order and an auto-drafter that fills
  starters first; round-robin schedule generation (odd leagues get byes); standings with a
  *deterministic* tiebreak (win pct → record against the whole tied group → points for —
  pairwise head-to-head was tried first and produced different orders from different input
  orders when three teams beat each other in a circle); playoff seeding with byes for 4/6/8
  teams and re-seeding each round; streaks; notable-game finders.
- **Season lifecycle** (`src/lib/fantasy/service.ts`): open season → lottery + draft →
  rosters + schedule → scoring (typed in, or *simulated* from roster strength until a stats
  feed exists) → playoffs → champion, with `FantasyTeamSeason` records recomputed from
  matchups, never incremented (Decision §3).
- **Admin preview at `/fantasy`** (gated per page by `requireFantasyAdmin()` — a
  layout-only gate leaked page data through streaming): create a league, add franchises,
  run a season end to end, franchise history with all-time table, champions, points
  record, head-to-head grid, notable games. Reached from "🏈 Fantasy mode" in the admin's
  user menu. Verified end to end with a 10-team demo league ("The Boys League", 2026).
- **Draft pool**: the daily player sync now also stores players ranked between
  `TRACKED_PLAYER_LIMIT` and `DRAFT_POOL_LIMIT` (default 400) as untracked rows — no pages
  promoted, no seed threads — so a 12-team, 16-round draft has enough players. A draft
  that exhausts the pool finalizes with short rosters rather than stalling.

The two hard constraints from the owner still hold:
- **No money spent.** Live scoring needs a real paid stats feed (SportsDataIO, Sportradar,
  Genius Sports — free/unofficial sources like Sleeper's or ESPN's aren't reliable enough
  to be the source of truth for someone's league). Don't integrate one. Build everything
  around an empty `PlayerSeasonStat` table (below) that a real feed fills in later.
- **Nothing user-facing before next season, at the earliest.** No public route creates or
  joins a league. The one exception, added on request: an **admin-only preview view**
  (gate with `isAdmin()` from `src/lib/permissions.ts`, `notFound()` for everyone else —
  same pattern as other admin-gated surfaces) so the owner can see the schema/data taking
  shape without it being reachable by anyone else. Build the page at its real future URL
  (e.g. `/fantasy`) rather than under an `/admin/*` prefix, so launching later is just
  deleting the gate, not moving routes.

**Why full hosting instead of importing Sleeper data:** the owner's call, made with the
tradeoffs on the table — existing leagues are sticky (nobody re-drafts an established
league onto a new platform lightly) and live scoring is the hardest, least forgiving part
to get right (wrong during the Sunday 1pm slate is a trust-ending bug, not a patch-later
one). Building the real thing is a multi-month effort with a real recurring data-feed
cost once it's time to turn scoring on — accepted knowingly, not an oversight.

**Why build the schema now instead of waiting:** the stats the owner actually wants —
head-to-head history, best/worst matchups, championships, points-forward records — are
only interesting once there's *history*. A league that starts hosting with zero past
seasons launches with an empty stats page no matter how good the stats engine is. Standing
up the schema now means a league's first hosted season already has somewhere to land, and
nothing about the "don't spend money, don't launch yet" constraint is violated by having
empty tables exist.

**Naming note:** every model below is prefixed `Fantasy` specifically to avoid confusion
with the *existing*, unrelated "League Winner" feature (§7) — that's a site-wide annual
pick-the-winner bracket game with its own `Season`/`BracketMatch` models; this is real,
private, per-group fantasy leagues. Don't reuse `Season`, `Team`, `Draft`, `League`, or
`Match` unprefixed — those names are taken or too ambiguous.

**Schema sketch (all new, nothing existing changes shape):**
```
FantasyLeague        id, name, commissionerId (User), inviteCode (unique),
                      roster slot counts (qbSlots/rbSlots/wrSlots/teSlots/flexSlots/
                      benchSlots/irSlots — plain columns; standard construction doesn't
                      need to be infinitely flexible on day one), regularSeasonWeeks,
                      playoffTeams, playoffWeeks, createdAt
FantasyScoringRule    fantasyLeagueId, statKey (String, e.g. "passingTd"), points (Float)
                      — @@id([fantasyLeagueId, statKey]). Normalized rather than fixed
                      columns so standard/PPR/half-PPR/custom scoring is just rows, no
                      schema change. Empty until someone configures a league.
FantasyLeagueSeason   fantasyLeagueId, year, status (SETUP|DRAFTING|IN_SEASON|PLAYOFFS|
                      COMPLETE) — @@unique([fantasyLeagueId, year]). One league re-runs
                      this every year; it's what lets a franchise accumulate career stats.
FantasyTeam           fantasyLeagueId, ownerId (User), createdAt —
                      @@unique([fantasyLeagueId, ownerId]). The persistent "franchise" —
                      stable across years so career/all-time stats attach to one row.
FantasyTeamSeason     fantasyTeamId, fantasyLeagueSeasonId, name (team name — this
                      changes yearly, so it lives here not on FantasyTeam), wins/losses/
                      ties, pointsFor/pointsAgainst (denormalized like Thread.score —
                      recomputed from FantasyMatchup, never incremented, per Decision §3),
                      finalRank, madePlayoffs, isChampion, draftPosition
FantasyDraft          fantasyLeagueSeasonId (unique, 1:1), type (SNAKE|AUCTION),
                      status (SCHEDULED|IN_PROGRESS|COMPLETE), scheduledAt,
                      pickClockSeconds
FantasyDraftPick      fantasyDraftId, round, pickNumber, fantasyTeamSeasonId,
                      playerId (Player), pickedAt — @@unique([fantasyDraftId,
                      pickNumber]). This is what answers "where was each player selected,"
                      independent of what the roster looks like later.
FantasyRosterEntry    fantasyTeamSeasonId, playerId (Player), acquiredVia
                      (DRAFT|WAIVER|TRADE|FREE_AGENT), acquiredAt —
                      @@id([fantasyTeamSeasonId, playerId]). Current membership; becomes
                      "last known roster" once a season ends and nothing else moves. A
                      full waiver/trade transaction log is future scope, not this pass.
FantasyMatchup        fantasyLeagueSeasonId, week, homeTeamSeasonId/awayTeamSeasonId
                      (both FantasyTeamSeason — needs named relations, e.g. "MatchupHome"/
                      "MatchupAway", same pattern as BracketMatch's home/away/winner),
                      homeScore, awayScore, isPlayoff, playoffRound
PlayerSeasonStat      playerId (Player), season (year), gamesPlayed,
                      fantasyPointsStd/fantasyPointsPpr, and a handful of base counting
                      stats (passingYards/Tds, rushingYards/Tds, receptions,
                      receivingYards/Tds) — @@id([playerId, season]). Global, one row per
                      player per year, shared by every league that rostered them — not
                      duplicated per league. Stays empty until a real stats feed exists;
                      that's the only piece "no money spent" actually blocks.
```

**How the requested stats derive from this — nothing extra to store:**
- **Previous rosters, where each player was picked:** `FantasyDraftPick` for draft slot,
  `FantasyRosterEntry` for who ended up on the roster.
- **A player's stats that season:** `PlayerSeasonStat` joined on player + year — reusable
  everywhere (player pages could show it too, not just fantasy).
- **Team record, record against each specific opponent:** both computed from
  `FantasyMatchup` rows — overall record is a simple aggregate; per-opponent record is the
  same aggregate grouped by the other `FantasyTeamSeason`'s parent `FantasyTeam`. Nothing
  needs to be stored per opponent-pair.
- **Best/worst matches:** `FantasyMatchup` ordered by combined score or by margin.
- **Playoff appearances, championships:** `FantasyTeamSeason.madePlayoffs` /
  `.isChampion` counted across every season under one `FantasyTeam`.
- **Most-points-forward-in-a-season award:** `FantasyTeamSeason.pointsFor` ordered
  descending, scoped to the league (or to one franchise for a personal-best version).
  No separate "Award" table — matches the project's existing recompute-over-store
  philosophy (Decision §3) rather than inventing redundant stored state.

**Membership (built 2026-09-12):** two separate Public/Private switches per league, set at
creation and on the league page — `isPublic` is who can *see* it (anyone, or members only;
this is also what feeds the homepage Top matches tab) and `openJoin` is who can *join* it
(anyone while there's room, or invite only). A friends league that people can spectate is
public-to-view + invite-only-to-join; the owner asked for them to be independent. Plus
`maxTeams` (≤ 12) and a
`FantasyInvite` table (by user *or* by email, so friends who haven't signed up yet can be
invited; accepted invites keep `acceptedAt`). Three ways in, decided by `joinRoute()` in
`src/lib/fantasy/membership.ts`: already a member → league page; invited → claim; invite
link `/fantasy/join/{id}?code=` (per-league `inviteCode`, regenerable) → claim; open-join
with room → claim. Claiming means picking an unowned franchise or naming a new one
(`joinLeague()` in `service.ts`, one team per user per league by unique index).
`/fantasy/join` has two tabs — **Open** (open-join leagues with room you're not in) and
**Invited** (invites addressed to you by user id or by your account email). All of it still
sits behind the admin gate until launch; the queries/actions are written for real members.

**Public leagues feed the homepage:** a public league's played games can be upvoted
(`FantasyMatchupVote`, one per user per game) and the closest/most-upvoted ones show up in
the homepage "Top matches" tab (§8). Private leagues stay private everywhere.

**The rest of the season, built 2026-09-12 (owner: "make the fantasy feel complete, just
missing the real live data"):**

- **Live draft room** (`/fantasy/{league}/{year}/draft`, `DraftRoom.tsx`). The lottery
  opens the room with a pick clock (15s–10min, chosen at start). Whose turn it is is
  derived (picks made + snake order); `FantasyDraft.clockEndsAt` is the one stored fact.
  The room polls `GET /api/fantasy/draft/{seasonId}` every 3s; that handler runs
  `runDraftClock()` — an expired clock or a team on autopilot (`FantasyTeamSeason.autoPilot`)
  gets a best-available pick right there — then returns the state. Human picks go through
  `makePick()`; a race between two pickers (or a picker and the clock) is settled by the
  unique index on (draft, pickNumber): the loser sees "that pick was just made". Pause /
  resume, per-team autopilot, and the commissioner's auto-pick / auto-draft-the-rest all
  live in the room. It's a poll, not a socket, on purpose: no extra infrastructure, and 3s
  is plenty for a draft.
- **Weekly lineups** (`FantasyLineupEntry`, `lineup.ts`). One row per rostered player per
  week with a slot (QB/RB/WR/TE/FLEX/BN/IR). No rows = the default lineup (best by rank per
  slot, ruled-out players benched) — an owner who never touches it still fields a team.
  `validateLineup()` is the whole rulebook (eligibility, slot counts, IR only for players
  ruled out); the editor runs it live and the action runs it again. The editor works the
  way ESPN's does (owner's request — no slot dropdowns): rows are laid out by slot with
  open spots shown, "Move" on a player lights up every legal landing spot (a swap or an
  open slot) and tapping one saves the move immediately. When a week is scored
  the rows are frozen with each player's points, so a box score is permanent however the
  roster changes later. Roster moves after a save leave it stale; `loadLineup()` heals
  that (newcomers to the bench, departures dropped) rather than refusing.
- **Stat-based scoring** (`PlayerWeekStat`, `simulate.ts`, `scoreWeek()`). A week is scored
  the way a real one is: each starter's stat line for that NFL week × the league's rules,
  summed. The stat lines are the only fake part — generated deterministically from Sleeper
  rank and a seed of (player, season, week), so a player has the same week in every league,
  and flagged `simulated`. A real feed writes the same rows and clears the flag; nothing
  downstream changes. Calibrated so half-PPR averages land where they do in real life
  (QB1 ≈ 26, RB1 ≈ 19, WR1 ≈ 16, TE1 ≈ 11; a starting seven ≈ 100–120).
- **Box scores** (`/fantasy/{league}/{year}/matchups/{id}`): both lineups side by side with
  points once scored ("lineups" before). Seasons scored before lineups existed (the demo
  league's 2026) show totals only.
- **Roster moves**: free agents (anyone ranked and unrostered in the season; first come,
  first served, drop-to-make-room when full) and trades executed on the spot by the
  commissioner (both rosters must fit). Waiver priority and a propose/accept trade flow are
  what member permissions bring.

**History from another platform (built 2026-09-12, owner: leagues switching from ESPN /
Sleeper shouldn't lose their history — an incentive to move):** `/fantasy/{league}/import`.
The commissioner types in a past season — one row per franchise: name that year, W-L-T,
PF/PA, final rank, playoffs, champion — and it becomes a real `FantasyLeagueSeason`
(`imported = true`, `importedFrom = "ESPN"`, status COMPLETE) with team rows and nothing
else (no draft, rosters or matchups). Anything they don't have stays blank: the record
and points columns on `FantasyTeamSeason` are nullable for exactly this (played seasons
always fill them), `madePlayoffs` too, and the UI shows N/A. Rules in `history.ts`
(`validateImportedSeason`: one champion, unique ranks, sane numbers; champion ⇒ rank 1
and playoffs). All-time sums count the seasons that have the figure and mark the rest
with an asterisk; head-to-head is seasons played here only (nothing to derive it from).
Imported seasons can be re-entered or removed; a season actually played here can't be
overwritten by hand. A departed owner's team is entered as a franchise first, then given
its past seasons.

**Team page header + waivers (2026-09-12):** a roster now opens with an ESPN-style strip —
this week's matchup (opponent badge, vs/@, score once played), next week's, and the team's
waiver position — plus explicit **+ Pick up a player** and **Drop** buttons. Waiver order is
a rolling list (`FantasyTeamSeason.waiverPriority`, rules pure in `src/lib/fantasy/waivers.ts`):
it opens in reverse draft order when the draft finalizes, and a team that picks someone up
goes to the back. Existing seasons were backfilled from their draft order. Claims are still
instant (first come, first served) — the order is the fairness signal until real waiver
processing exists.

**Week switcher, projections, badges (2026-09-12):** the lineup and scoreboard pages show
one week at a time with ‹ › arrows (`WeekSwitcher`) instead of an 18-wide pill strip — the
week is still a URL (`?week=`), so links and back/forward keep working. The lineup table
gained a **Proj** column and a "Projected —" total; both stay blank until a projections
feed exists (the column is there so the layout doesn't move when it arrives). Every
franchise has a **badge**: an emoji on a coloured disc, picked from fixed sets
(`src/lib/fantasy/logo.ts`, no uploads or storage) and derived from the team name until
someone picks one, so nothing is ever blank. Owners and the commissioner can change it from
the team page.

**Phone tab bar:** admins and moderators get a fifth "🏟️ Fantasy" tab; everyone else keeps
four, so the bar doesn't advertise a section they can't open.

**Manager view (2026-09-12):** the league nav ends with a 👁 button for the commissioner
(and the admin) — icon only, since the nav is already full; it names itself on hover and
turns into a lit "👁 Manager view" pill while the view is on, so the state is obvious and
reversible. It sets `lw_fantasy_view=manager` and the pages drop every
commissioner tool — run panel, score entry, franchise controls, invites, settings forms,
the import page 404s — while the commissioner actions refuse with "you're in manager view"
(`requireCommissioner()`) and the team actions require owning the team
(`requireTeamActor()`). An honest preview, not a cosmetic one; `src/lib/fantasy/viewer.ts`
is the one place that decides `canRun`.

**Layout inside a league (2026-09-12):** every page under `/fantasy/{league}` gets a nav bar
(`LeagueNav`, mounted by the league layout): My roster (first, when the viewer owns a team) ·
League hub · Standings · Scoreboard · Teams · Free agents · Draft · History · Settings. The
hub is seasons + all-time history + franchises; Standings is the table plus the
commissioner's run-the-season box, with a small line under each team — this week's
opponent ("vs" home / "@" away, nominal in fantasy but the schedule assigns it) and the
last result with the score (`gameLines()`); `/{year}/scoreboard` is the week's games as
cards (week pills, box-score links, score entry); `/settings` holds visibility, invites, scoring, roster and
schedule settings and the delete button; `/{year}/teams` lists every team; `/{year}/players`
is the free-agent pool (pickups go to the viewer's team; the commissioner picks a team to
act for). The lineup rows keep a fixed points column on the right — actual points once
scored, empty until then — so the Move/Swap buttons sit to its left, where projected points
will slot in later.

**Not built yet, deliberately:** a real stats feed (`PlayerWeekStat.simulated = false`),
waiver priority, trade proposals between members, and commissioner/member permissions
replacing the admin gate (the join flow and the per-team rules exist; they're just not
reachable by non-admins). Going public = those.

**Kickers and team defenses (built 2026-09-12, from the note above that used to sit here):**
both come from the same free Sleeper dump. Kickers are ordinary players (ranked, named);
defenses are not — no `full_name`, no `search_rank`, id = team abbreviation — so the sync
names them "Houston Texans", gives them a synthetic rank block after every real player
(`DEF_RANK_BASE` + alphabetical, in `src/lib/sync/shared.ts`) and the team logo as their
photo. They live in the draft pool only (`POOL_POSITIONS`); the homepage's tracked set is
still skill positions (`TRACKED_POSITIONS`), so no kicker discussion pages appear
uninvited. The pool is the top `DRAFT_POOL_LIMIT` (now 500) skill players + kickers by rank
plus all 32 defenses, every day. Leagues have `kSlots` / `defSlots` (default 1 each,
existing leagues included — their rosters grew by two, to be filled from free agents);
lineups have K and D/ST slots; the autopilot drafts them with its last picks
(`autoPick(picksLeft)`), never ahead of a skill player. Scoring follows ESPN's standard —
FG by distance, XP, missed FG; sacks, takeaways, TDs, safeties, blocked kicks, and
points-allowed tiers — with the tier a *derived* flag from the raw `pointsAllowed` on
`PlayerWeekStat`, so the rules stay linear. The migration backfilled those rule rows into
every existing league. Simulated K ≈ 8, D/ST ≈ 7 a week.

**Same root cause, still genuinely not fixable for free:** live in-game stats (blocked on
a real feed either way, per the constraint above) and same-day injury-status freshness —
Sleeper's player dump is deliberately pulled only once a day (`src/lib/sleeper.ts:4`:
Sleeper's own guidance asks callers not to poll it more often), so injury designations
here are always "as of this morning," never live. Nothing to build here until a paid feed
is actually chosen; noted so it isn't mistaken for a bug later.

**Stats feed on trial (built 2026-09-12, from the note that used to sit here):** the owner
has a SportsDataIO free trial, to see a real scored week. This doesn't reopen "no money
spent" — nothing is paid for — and it doesn't commit to SportsDataIO as the permanent feed.
What the trial answered:

- **Auth and paths are as guessed:** `https://api.sportsdata.io/v3/nfl` with the
  `Ocp-Apim-Subscription-Key` header; `/stats/json/PlayerGameStatsByWeek/{YYYY}REG/{week}`
  (every player, ~1,700 rows), `/stats/json/FantasyDefenseByGame/…` (32 team defenses) and
  `/scores/json/ScoresByWeek/…` (the schedule, with `IsOver` per game). All three are
  open on the trial.
- **The id crosswalk is a clean join, not fuzzy matching:** Sleeper's `fantasy_data_id` *is*
  SportsDataIO's `PlayerID` (FantasyData was their old name). The daily sync stores it as
  `Player.sportsDataId` (833 of 837 active players have one); defenses join on the team
  abbreviation, which both sides spell identically.
- **Trial data is scrambled** ("PassingTouchdowns: 2.7", "Sacks: 0.4"). `isScrambled()`
  spots the fractional counts and the importer stores such rows as `simulated = true` with
  `source = "sportsdataio-trial"`; a paid key's whole-number data is stored as real.
  Nothing in the app can mistake trial numbers for real ones.

**How it's wired:** `src/lib/stats/sportsdataio.ts` (fetch + pure mapping onto the
`PlayerWeekStat` columns; tested) and `src/lib/stats/import.ts` (`importWeekStats(year,
week)`: fetch players + defenses + schedule, join, upsert; reports matched/unmatched and how
many of the week's games had finished). It's the second writer next to `simulate.ts` — same
table, same shape — so `scoreWeek()` and everything downstream are untouched; players the
feed doesn't cover (deep backups outside the 537-player pool) are simulated at scoring time
as before. Reached by "Pull real stats for week N" on the Standings/Scoreboard run panel
(appears when `SPORTSDATAIO_API_KEY` is set) or `npm run stats -- 2026 1`. Box scores and
game logs carry a badge saying where the week's numbers came from. Fantasy playoff weeks
are still regular-season NFL weeks, so the same `{year}REG` path covers them.

**Game logs (owner's request, same day; reshaped on his second look):** every player page
shows all 18 weeks of the season ESPN-style — the opponent each week ("vs KC" / "@ BUF",
or BYE) from the NFL schedule, with the stat summary and points under Standard / Half / PPR
filled in only for weeks that have a line. The schedule comes from ESPN's public scoreboard
(`fetchWeekSchedule` in `src/lib/espn.ts`, 18 small requests, `NflGame` table, synced daily
after the players and by `npm run sync schedule`); ESPN's only odd code is WSH → WAS. The
log shows the most recent season that has lines (else the current one), which keeps last
season up until the new one produces a week. Real rows show to everyone; simulated ones
(the preview's, or the trial's) only to the admin, tagged. `src/lib/fantasy/gamelog.ts`
(`buildGameLog`, pure, tested), `getPlayerGameLog()`, `GameLog.tsx`.

**Player overlay inside leagues:** tapping a player anywhere in `/fantasy` opens his card
over the page (`PlayerPeek.tsx`: a native `<dialog>` — full-screen sheet on a phone, modal
on desktop — headshot, position/team/injury, the game log, and a link to the full page)
instead of navigating away; the back button never dumps someone on the homepage. The
link underneath is real, so a middle-click still opens the page. Data from
`GET /api/players/:id/card` (website-only).

**Posts are about zero, one or many players (2026-09-12).** `Thread.playerId` is now the
*primary* player (nullable) and `ThreadPlayer` holds every tag; the migration backfilled one
tag per existing thread. Every list by player reads the tags (`players: { some }`), so a
post tagged with two players shows on both pages; trending counts every tag; the roster feed
joins through the tags; notifications fan out to everyone with a rule for any tagged player.
A post with no player is a **general post** — it lives at `/threads/{id}` (a post with a
primary keeps `/players/{id}/threads/{id}`; `threadPath()` decides), shows on the homepage
(Top / Recent) and the author's profile, and carries a "General" label. Players named in a
poll are tagged automatically. The homepage has a **Recent** tab (newest user posts) and a
tiny **+ New post** pill that opens the same form as a player page: title, body, a player
tag picker (search, chips, up to 6) and the poll editor. Owner's example of why general posts
exist: "Who are you taking #1?"

**Player overlay (second pass):** the card reads top to bottom — latest official news (the
official seed kinds only), the game log, then older news and discussion, each linking to its
thread.

**Start/sit polls (owner's request, same day):** a thread can carry a poll — 2–5 options,
each a player picked from a search (the page's own player is offered first) or plain text.
One vote per person, changeable; results always visible. `Poll` / `PollOption` /
`PollVote`, rides on `threadSelect()` so every list shows "📊 poll · N votes";
`PollCard` on the thread page; `PUT /api/v1/threads/:id/poll` for the app.

**This week's line on every roster row (2026-09-12).** A lineup, a roster and the
free-agent list all show the same thing under each name: `Wk 3 · @ BUF · 8 rec, 103 yds`,
and what it scored in the points column. Before kickoff every number is a dash — a 0.0 next
to someone who hasn't played is the thing everyone misreads — and the starters' total reads
"so far" until the week is scored, "starters" once it is. One read does it:
`getWeekStats(players, season, week, rules)` joins `PlayerWeekStat` to the `NflGame`
schedule (for the opponent and whether the game is over) and scores each line under *this*
league's rules. It never writes: only `scoreWeek()` creates simulated lines, so a week
nobody has played stays honestly empty here instead of inventing numbers a roster would
then show as if they had happened. `WeekStatLine.tsx` renders it; the summary is the game
log's `summarizeLine()`, so a player reads the same way everywhere.

**Game log inside a league shows that league's scoring (owner's call).** Three columns of
Standard / Half / PPR is what a player page wants; inside a league you know what your league
pays, so the overlay shows one column — plus a **Proj** column next to it, dashes until a
projections feed exists (the same placeholder the lineup carries). `scoringStyle(rules)`
maps a league onto one of the three; custom scoring falls back to all three rather than
claiming to be something it isn't. A legend above the table lists which stats that position's
line can hold, so a dash is readable.

**Trade offers between managers (2026-09-12).** The commissioner's trade panel executes a
swap outright; a manager now *asks*. `FantasyTradeOffer` + `FantasyTradeOfferPlayer` hold
who sent it, who owes an answer, and which players go each way. An offer is a request, so the
roster rules are checked twice: when it is sent (so nobody is shown a deal that can't happen)
and again on accept, because rosters move in between — accepting runs the same
`executeTrade()` the commissioner runs by hand. Accepting also VOIDs every other pending
offer naming anyone in the deal, and so does dropping or picking up a player: a stale offer
drops out of the inbox instead of failing later. Ways in: **Trade for** on any player on
another team's roster (prefills the builder with him), **Trade with X** at the top of that
team's page, and **Propose a trade** on your own. Ways to know: a count badge on the
**Trades** tab and a "📨 N trade offers waiting" panel above your roster. The board itself
(`/fantasy/{league}/{year}/trades`) is waiting-on-you, sent, the builder, and the league's
settled deals. Actions: `sendTradeOffer` (must act for the team giving) and
`answerTradeOffer` (the receiver accepts or turns down; the sender withdraws).

**"Are you sure?" without leaving the app.** `window.confirm()` drops an unstyled system
dialog in front of the page, which on a phone reads like the browser warning you about the
site. `ConfirmButton` asks in place instead — a small card under the button, Escape or a
tap outside cancels. Dropping a player and answering a trade both use it.

**Same root cause, still genuinely not fixable for free:** live in-game stats (a paid feed
polled during games) and same-day injury freshness — Sleeper's dump is pulled once a day
by design. Nothing to build until a paid plan is chosen.

### 10. Search: one box, three lists

**Decision (2026-09-12, owner's request):** a search box in the header (a magnifying glass
on phones that expands in place) shows the closest matches in a dropdown as you type
(`GET /api/search`, four of each) and posts a plain GET to `/search?q=`, which shows players (by
name, tracked first), people (by display name) and posts (by title) as three lists —
`searchSite()` in `src/lib/queries/search.ts`, three `contains`/insensitive queries capped
at ten each. No index or search service: at this size Postgres substring search is instant,
and the page works without JavaScript. Excluded from robots.

### 11. Owner backlog (2026-09-13) — mobile, League Hub copy, profiles/badges, a Trusted role, homepage order

**Answered and built since (2026-09-13).** The list below is still the plan; these four
are settled:

- **League Hub copy — built.** The header line is now `Commissioner X · Head-to-head points
  · Half PPR · Season 2`, with the roster breakdown and the week count gone (they live in
  settings, where people configuring a league need them). Seasons are numbered from the
  league's own first one, imported history included. Under it sits a line from
  `seasonHypeLine()` (`src/lib/fantasy/history.ts`, pure and tested) that reads the
  season number against the number of champions on file — "The first season in The Boys
  League history — nobody's name is on the trophy yet", "Season 2 — one name on the
  trophy, and everyone else has a year of film on them", a flourish every fifth season. It
  never claims a champion the league hasn't had.
- **Notifications on mobile — updated 2026-09-14: build real push now, don't wait for the
  native app.** Superseded from the original plan (fix the in-app bell first, defer push
  to the eventual Expo app) — the owner confirmed directly: real push, phone buzzes even
  with the app closed. This is a genuine multi-piece build, not a toggle:
  - A `PushSubscription` model (per browser/device: endpoint + keys, tied to `userId`,
    cascade-deleted with the user) — one person can have several (phone + laptop).
  - `web-push` (npm) on the server with a VAPID key pair as env vars
    (`VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`/`VAPID_SUBJECT`, same "add to `.env` and
    Vercel" pattern as every other key here) — the public key is what the client uses to
    create its `PushManager` subscription, the private key signs what the server sends.
  - Client: request notification permission, register a service worker, subscribe via
    `PushManager`, POST the subscription to the server. The service worker itself needs a
    `push` event handler (show the system notification) and a `notificationclick` handler
    (focus/open the right page — same `url` every `Notification` row already carries).
  - Sender: hook into the existing dispatcher (`src/lib/notifications/dispatch.ts`) —
    every place that already writes a `Notification` row should also push to that user's
    active subscriptions, wrapped in `.catch` the same way the rest of dispatch is, so a
    dead/expired subscription can't fail the write that triggered it (prune subscriptions
    that come back "410 Gone" instead).
  - **iOS caveat, worth knowing going in:** Web Push on iPhone only works for an installed
    (Add to Home Screen) PWA on iOS 16.4+, not Safari-in-a-tab — matches the "iOS is the
    stricter platform" note above. Android/Chrome works in-browser, no install required.
  - This shares its target (`Notification` rows, `dispatch.ts`) with the Expo push item
    already in the mobile roadmap ("Next open questions" #4) — building Web Push now
    means that item becomes "add an Expo sender" later, not "build push twice."
- **Analyst / Celebrity / Influencer badges — the admin grants them, nobody else.**
  (Considered and rejected: letting moderators grant them.) Admin and Moderator keep the
  gold and silver crowns; analyst gets its own "A", celebrity/influencer a check.
- **Communities → pinned threads — built, and the Community model was dropped.** The ask
  was a space a radio show could keep for on-air questions. A `Community` /
  `CommunityMember` model plus `Thread.communityId` was designed and then thrown away in
  favour of the owner's own simpler idea: a post's author can **pin** it to the top of
  their profile (`Thread.pinnedAt`, at most `MAX_PINNED_THREADS` = 3). The show posts
  "drop your on-air questions here", pins it, and listeners find it above the tabs on the
  profile and comment — which is the whole flow, with no new space to moderate, no
  membership to model, and no second home for a post to live in. Only the author pins;
  moderation powers are about removing things, not promoting them. If pinning turns out
  not to be enough — several shows, private spaces, per-space moderators — the Community
  model is the upgrade, and nothing here blocks it.

**Built in the second pass (2026-09-13).**

- **The mobile bug was the header, and it was one bug, not a feel.** Signed in at 375px the
  document measured **626px wide** — the header's right-hand row (view-as, Mods, Fantasy
  mode, bell, name, Sign out) never collapsed, so the browser widened the layout to fit it
  and let you zoom out past the screen. Signed out it fit, which is why the site "looked
  great at first". Below `sm` that row is now one ☰ button with the crown beside it,
  opening a menu with only what the bottom tab bar doesn't already carry (name, view-as,
  Mods, sign out); desktop is unchanged. Every page then measured exactly 375 with zero
  overflowing elements: home, players, a player page, notifications, mods, league hub, a
  roster, standings. **When a phone lets you zoom out past the layout, measure
  `document.documentElement.scrollWidth` against `clientWidth` before touching any CSS** —
  it names the offending element in seconds.
- **Crowns.** `RoleBadge` is now a drawn crown — gold for admin, silver for moderator —
  rather than a text pill, with the tier spelled out on the profile. It needed a read-side
  change to appear at all: ADMIN isn't stored, so a byline built from the stored role read
  as a plain user. `toSummary()` now resolves it with `resolveRole()` on the server and
  maps the email away, so the crown shows on posts and comments and no address reaches the
  client.
- **Homepage order.** Trending stays on top (the owner's call — it sets the tone); the
  posts tabs and "Your team" swapped, so what people are posting is in sight on open.
- **Profile: name, picture, bio.** `updateProfile` re-runs `toNameKey()` on a rename, so
  the sign-up uniqueness rule still holds and a taken name comes back as an error rather
  than a 500. The picture is a pasted https link (no upload pipeline yet — `PlayerAvatar`
  already falls back to initials when a link is empty or dead) and it previews live in the
  form.
- **Roster tools (asked for mid-session, not in the list above).** "⚡ Best lineup" sets the
  best lineup the week can justify — `bestLineup()` in `lineup.ts`, pure and tested: fixed
  slots first, FLEX from the best of what's left, IR untouched. It ranks by projected
  points when a feed exists, the week's real points once games are in, and Sleeper's rank
  failing both; the tooltip says which, so no number looks invented. Next to it "Playoffs:"
  hides the answer behind a tap — a green check or a red X for whether you'd be in if the
  season ended today (live standings, not a projection), tap again to put it back, and it
  only appears from week 10. Trades sit at one end of that strip and the lineup tool at the
  other.

**Built in the third pass (2026-09-13): the Trusted role and the identity marks.**

- **Trusted.** *(Redefined 2026-09-17 — see §11, "Trusted is a preview tier": it now
  sits below a moderator with no moderation powers, and what follows describes the original
  build.)* `UserRole` gained `TRUSTED` and `permissions.ts` gained a rung:
  `USER 0 · MODERATOR 1 · TRUSTED 2 · ADMIN 3`. Almost everything else fell out of that —
  "view as" offers Trusted to an admin without a line of code, and suspension became the
  general rule "you can act on anyone strictly below you", so a trusted member can suspend
  a moderator and a moderator still can't. Role changes are now `canSetRole` /
  `assignableRoles`: an admin may set anything below admin, a trusted member may only make
  and unmake moderators (the rung they sit on is handed out in person), nobody changes
  their own, and ADMIN can't be set at all because it isn't stored. The old
  `ModeratorToggle` is gone — one `RoleControls` picker on the profile and in the staff
  list, showing exactly the roles the viewer may assign. `/mods` and `/mods/staff` now list
  Admins, Trusted and Moderators in rank order.
- **The crown has three tiers**: gold for an admin, gold stones on silver for trusted,
  plain silver for a moderator — so the ladder reads in order without giving the moderator
  a demotion in appearance. *(Since 2026-09-17 trusted wears a silver shield instead — §11,
  "Trusted is a preview tier" — and the crown has two tiers again.)*
- **Identity marks: Analyst and Verified** (the owner dropped the third, "Creator", while
  we built it). They are deliberately *not* roles: an analyst has no more power than anyone
  else, so they live in `UserBadge` — the same table as "🏆 Called it 2026" — and granting
  one gives nothing away. `src/lib/badges.ts` holds the ids, the words and
  `canGrantBadge`: **admins and trusted members**, not moderators, because it is a claim
  about who someone is and a moderator's job is removing things rather than vouching.
  Analyst draws its own "A"; Verified is a check. Two pills on a profile grant and remove
  them, and `setUserBadge` checks the same rule again server-side.

**The public demo league (2026-09-13).** Fantasy was staff-only; now one league — the one
flagged `showcase` — is readable by anyone, so a visitor can see what hosting looks like
instead of taking our word for it. Three pieces: `requireLeagueView(leagueId)` in
`gate.ts` (staff get everything, everyone else gets the demo, anything else 404s), a
banner across the top of the section saying in plain words that it's made up and still
being built, and `npm run demo-league`, which builds it by *driving the real lifecycle* —
open a season, draft it, score the weeks, play the bracket out — so what people see is the
product rather than a mock-up. It runs two seasons: last year played to a champion (so the
league has history and a crown to defend) and this year three weeks in (so the standings
mean something and a week is still live).

**It is read-only by construction, not by discipline.** No page hides a button and hopes:
every fantasy Server Action begins with `requireAdmin()`, so a visitor has nothing to
press even if they find one. The nav simply stops offering the doors that are locked —
Draft and Settings only appear for staff.

**Crown on the defending champion.** `reigningChampionTeamId(leagueId, year)` finds the
most recent *earlier* season that crowned someone, and `TeamBadge champion` wears it: the
scoreboard, standings, teams list, a team's own page and the box score. A league that
skipped a year still shows the right team.

**Mini-scoreboard on a box score (owner's request).** Both teams, the score each side has
(the stored total once a week is scored, the starters added up while it's live), the
margin, and a projected line that reads as a dash until a feed exists — the shape is there
so the header doesn't move when it arrives.

**Built in the fourth pass (2026-09-13): badges people earn, and the start of MVPs.**

- **"🥇 Original" for the first hundred accounts.** Granted automatically at sign-up while
  there's room (counted after the insert, so the hundredth gets it and the hundred-and-first
  doesn't), and `npm run founding-members` backfilled the accounts that predate it. The
  number is fixed on purpose: moving it later would cheapen the ones already given.
- **A byline is a name and one mark.** Awards live on the profile — a "Badges" shelf — and
  each account picks **one** to wear next to its name, the way staff wear a crown
  (`User.displayBadge`, `bylineBadges()`). Identity marks (Analyst, Verified) always ride
  along; everything else waits its turn on the shelf.
- **Championship MVP — built.** `FantasyTeamSeason.mvpPlayerId`, with `setSeasonMvp`
  enforcing the rules (champions only, and the player has to have finished the season on
  that roster). The commissioner picks it from a select on the champion's team page; it
  then shows on that page, on the league hub's champions line ("2025 Fourth & Forever
  (MVP: Ja'Marr Chase)"), in the season recap and in the franchise's career table. Nobody
  computes it — there is no stat line honest enough for that yet.

**Recaps — built.** `/fantasy/{league}/{year}/recap` tells a season as a story: the
champion and their MVP, the three games people will bring up (highest scoring, closest,
biggest blowout — `notableMatchups` over that season's games), the best single week, and
the final table. `/fantasy/{league}/franchises/{teamId}` is the same idea down the years:
all-time record, points, titles with the years they came in, and a season-by-season table
with each year's MVP. The league hub's all-time table links every franchise to it, and the
standings page links the year's recap.

**That clears the owner's list.** The one thing left from it: a visitor can read the demo
league but can't claim a team, so there's no "My roster" for them. Two options, neither
built — let a signed-in visitor claim a demo franchise (needs a reset job, and invites
griefing), or add a read-only "manager's eye view" of an existing team (no state, nothing
to reset). The second is the recommendation.

**Built: the "installed app, not a web page" pass (2026-09-13).** All of it lives in
`globals.css` and the manifest — no component churn:

- `overscroll-behavior: none` on `html` and `body`: no rubber-band bounce past the top or
  bottom. With the sticky header and the fixed `MobileTabBar` already in place, that gives
  the locked-frame feel without restructuring the page into an `overflow: hidden` shell
  (which would have put scroll anchoring and `scroll-mt` behaviour at risk for a smaller
  gain — deliberately not done).
- `html { background: var(--bg) }`. Only `body` had it, so the first paint was white
  before body styles landed — the flash the notes were after. The manifest's
  `background_color`/`theme_color` stay `#0b0e12`: a manifest takes one colour and can't
  follow the system theme, so a light-mode install still gets a dark splash for a beat.
  That one isn't fixable from here; the white flash was, and is gone.
- No tap highlight (`-webkit-tap-highlight-color: transparent`), with a real press state
  instead: `:active` drops to 65% opacity, and only under `@media (hover: none)` so a
  mouse never sees it.
- Chrome behaves like chrome: `user-select: none` and `-webkit-touch-callout: none` on
  buttons, `[role="button"]`, `nav` and labels — **not** on content. Verified: a post body
  reads `user-select: auto`, a nav link and a button read `none`. People copy post text on
  purpose; nobody long-presses a tab bar to select the word "Players".
- Safe areas: the bottom was already handled (body padding + the tab bar's own inset); the
  sides weren't, so `body` now carries `env(safe-area-inset-left/right)` for landscape on
  a notched phone.
- `orientation: "portrait"` in the manifest — installed only; a browser tab still rotates.
- **Not done, on purpose:** pinch-zoom stays enabled (the owner's call, and the right one).

**Built 2026-09-14: bylines, comment votes, replies, comment sorting, homepage order.**

- **Avatars on bylines.** `UserAvatar` mirrors `PlayerAvatar` (image, initials when there
  isn't one or the link dies) and is fed by `avatarUrl` added once to `toAuthor()` — the
  choke point every post and comment byline already went through. The tagged player's own
  headshot sits in the "in ⟨player⟩" line too; `PlayerRef` now carries `photoUrl`, which
  it didn't, so that was a select change rather than pure plumbing.
- **Comment votes, not likes.** `CommentVote` is shaped exactly like `Vote`, and
  `Comment.score` is recomputed from it inside the same transaction as every write
  (Decision §3) rather than incremented. `CommentVoteButtons` is `VoteButtons` at comment
  size — same optimistic update, same sign-in redirect.
- **One level of replies.** `Comment.parentId` self-relation; the service refuses a reply
  to a reply and a parent from another thread, so depth can't drift past one however the
  form is driven. The schema comment that said "flat, v1 only" is gone.
- **Sorting is top-level only.** Top (default) or Recent, each with a 24h / week / all
  window; replies stay chronological under their parent and come along whatever the window
  says. The window can legitimately empty an old thread, so the page says how many comments
  are outside it and offers "Show all" rather than looking broken. `getThread` takes
  `{ sort, window }`, both thread routes parse them from the query through
  `src/lib/comment-view.ts`, and the controls are `TabLink`s — they swap the list without
  a scroll jump and still work with JavaScript off.
  - One deliberate difference from Top Posts: `topWindowSchema` falls back to "week", which
    is right for a ranked feed and wrong for a conversation, so an absent window here means
    **all**.
- **The Players list is bounded now.** It rendered all 121 tracked players in one `<ul>`,
  which is what made the homepage a long scroll to nowhere. It shows **12** and offers
  "Show 12 more" / "Show all 121", with "Show fewer" once you have opened it up; searching
  or changing a position chip starts again from the top of the new results. Chose batches
  over the bounded-height scroll box the note suggested: a nested scroll area on a phone
  fights the page scroll, and the goal — the section not dominating the page — is met
  either way. The whole set still ships to the client, so search stays instant.
- **Homepage order** (both rounds): **Posts → Your team → Trending → Players**. Round two
  pulled Trending back down so it sits directly above the player list — they are both
  "browse players", and next to each other they read as one block instead of two stops.
- **"From people you follow" is a tab now, not a section.** It was its own block near the
  bottom that vanished whenever it was empty, which is why it went unnoticed. It is now a
  **Following** tab beside Top posts / Recent / News & Injury / Top matches, shown only to
  signed-in people (a visitor follows nobody, so the tab shouldn't exist for them rather
  than sit there empty), fed by the same `listFollowingFeed` — which now runs only when
  that tab is the one being read, instead of on every homepage render. Unlike the old
  section it has a real empty state telling you to follow someone. The standalone section
  is gone.

**Status of the rest: planning only, nothing built.** Owner-submitted list, kept in the owner's own
HIGH/Moderate/Low grouping plus two items submitted separately (folded into Moderate
below, since the owner didn't tag them). Each item below is grounded against the current
code so whoever builds it isn't starting from zero, but nothing has been touched yet.

**HIGH**

- **A profanity/bad-language filter — built 2026-09-14.** Two tiers, mild bar, local word
  list, and a queue in the mod room. What shipped, against what was asked:
  - **Detection:** `src/lib/moderation/language.ts` (pure, 10 tests) wraps `obscenity`
    (MIT, zero dependencies, ~240k weekly downloads, last published Jan 2026) with its
    recommended transformers. Three outcomes, not two: **allow** (nothing recorded),
    **flag** (posts, queued), **block** (refused, queued as urgent).
  - **The mild bar, concretely.** Ordinary swearing and crude words are in the library's
    list but are *ignored outright* — "what a shit call", "you bastard", "I'm going to kill
    you this week" all post untouched and leave no trace. Only two short lists act: hate
    slurs block, and `negro`/`retard`/`spastic`/`cunt`/`rape` flag. Both lists are named
    constants at the top of the module — retuning is editing one array, not rewriting logic.
  - **Threats:** five tight patterns (`kys`, "kill yourself", "I know where you live",
    "hope you die", "kill your family"), deliberately narrow so fantasy trash talk never
    trips them. This is the honest half-measure the note predicted: a word list can't read
    intent, and these catch only the blatant phrasings. Nothing here calls a paid API.
  - **Applies to** thread title + body, comment body, display name (at sign-up *and* at
    profile edit), bio, and fantasy league/franchise names.
  - **Auto-ban: no — and that answers the open question the note left.** Blocking refuses
    the post and queues it; the ban stays a moderator pressing the button. That was the
    note's own safer default, and nothing in the app auto-punishes anyone today.
  - **The queue lives in the mod room** (`/mods?show=flagged`), a third tab beside Open and
    Resolved, where **every moderator** sees it — owner's call 2026-09-16, moved there from
    `/mods/staff`, which is admin-only and would have hidden it from the people who work it.
    `/mods/staff` is back to exactly what it was.
  - **Each item carries the answers a moderator actually has** (owner request, 2026-09-16),
    each behind the in-app confirm rather than a browser dialog: **Delete post/comment**,
    **Suspend author**, **Post it anyway**, and **No action needed**. Delete and Suspend
    reuse the existing `deleteThread`/`deleteComment`/`setBanned` actions and their
    permission checks, and each button only appears when that actor may actually do it —
    no Suspend on yourself, no Delete on something that was never written.
  - **"Post it anyway" needed a schema decision.** A refused post doesn't exist, so
    reinstating it means replaying it: `ContentFlag.payload` keeps the exact input (title,
    body, player tags — or thread, parent, body) and `reinstateFlagged()` writes it **as the
    original author**, skipping the filter (that's the point) and the posting cooldown (the
    author isn't the one posting). The queue row is deleted after. Rows created before this
    column existed simply don't offer the button.
  - **Clearing removes the row**, as decided, and deleting the content clears its flag with
    it — `clearFlagsForTargets()` runs inside the delete actions.
  - Verified end to end against throwaway accounts: trash talk posts with an empty queue; a
    slur is refused with the post genuinely never written; a flagged post goes up and
    appears in the queue with a working link; deleting it clears the flag; reinstating a
    refused comment writes it under its author and clears the queue; and a plain USER
    calling the reinstate action directly changes nothing.
  - Original ask and reasoning, kept as the record: this means
  content moderation, not multi-language/i18n support).** No filtering of any kind exists
  today; `src/lib/validation.ts` only checks length and character-set (`displayNameSchema`,
  the thread/comment/bio schemas), never word content.
  - **Where it needs to apply:** display name (username, see the item below), bio, thread
    title/body, comment body, and fantasy league/team names — anywhere free text is
    user-authored and shown to other people.
  - **Approach — revised 2026-09-15, it's two-tier, not one flat reject:** most hits
    should **flag, not block** — the post/comment still goes through, but gets queued for
    a moderator to look at, rather than auto-punishing the author. **Only a select short
    list of the most severe words, or a detected threat, should actually stop the post
    and escalate** — the owner was explicit this is about not getting people auto-banned
    over ordinary flagged language. Concretely:
    - **Tier 1 (most of the severe word-list hits): let it post, flag it.** Write a row
      to a new flagged-content queue (thread/comment id, matched term(s), timestamp) —
      **surfaced as a new tab on `/mods/staff`** (per the owner — that page already lists
      staff and already lives behind the same admin/mod gate, so this reuses an existing,
      already-restricted surface rather than building a new one). A moderator reviews and
      decides — delete, warn, or ban through the *existing* human-driven `setBanned`/
      `BanToggle` action. Nothing here should auto-ban on its own for a Tier 1 hit.
    - **Tier 2 (the select severe list, or a detected threat pattern): reject the post
      outright** (same validation-error UX as everywhere else in the app — `"That name is
      taken."`-style, not silent) **and land it in the same flagged-content tab as
      urgent**, since blocking the post doesn't remove the need for a human to actually
      look at someone making threats. **Open question, don't silently decide either way:
      should Tier 2 ever auto-ban, or does every ban still go through a moderator
      clicking "Suspend account" like today?** Every ban in this app right now is
      human-triggered — no auto-ban precedent exists anywhere in the codebase. Auto-
      banning on a word-list/pattern match risks wrongfully suspending someone on a false
      positive with no human in the loop; the safer default is reject-and-urgently-flag,
      leaving the actual ban decision human, but that's the owner's call to confirm, not
      something to assume.
    - This is, in effect, the "moderation queue" already named as future work in §6
      ("Not yet: an audit log of moderator actions and a moderation queue") — scoped
      specifically to language-filter flags rather than built as a fully general system.
      Treat this as pulling that item forward, partially, rather than a wholly separate
      feature.
    - Hook the detection itself in the same place length limits already live: a shared
      check in `validation.ts`, so it's consistent across every field it applies to
      rather than reimplemented per form; the flag-vs-reject branching and the queue
      write happen in the actions/services layer that calls it, not in validation itself.
    - **A cleared flag is removed, not archived-in-place** — once a moderator has looked
      at a queued item and decided no action is needed, it comes off the tab rather than
      sitting there marked "cleared." Mirrors the existing mod-room ticket pattern
      (`ModTicket`, "any mod can resolve or reopen," §6) more than it needs a new
      convention — reuse that resolve action/shape rather than inventing a second one.
      Content the moderator *does* act on (delete the post, ban the author) naturally
      clears too, since the flagged item it pointed at is gone or the account is banned.
  - **Keep the actual filtering local, no paid API.** A word-list-based npm package (e.g.
    `obscenity` or similar — check current maintenance before picking one, package health
    drifts) runs in-process with no external calls, no latency, no per-request cost —
    consistent with every other "no money spent" call in this project. A cloud moderation
    API (OpenAI's moderation endpoint, Perspective API, etc.) is more capable but is
    exactly the kind of ongoing external cost this project has repeatedly avoided; not
    worth it for this.
  - **Be honest about the limits, and tune deliberately rather than trust the default
    list blindly:** word-list filters have real, well-known failure modes — false
    positives on innocent words that merely contain a filtered substring (the classic
    "Scunthorpe problem"), and false negatives from leetspeak/spacing tricks
    (`sh1t`, `s h i t`).
  - **Decided 2026-09-15: mild, not strict — the bar is serious disrespect or threats,
    not ordinary swearing or fantasy-football trash talk.** Concretely: most word-list
    libraries (`obscenity` included) ship with severity tiers rather than one flat
    "profanity" bucket — configure it to only act on the severe tier (slurs, severe
    harassment language), leaving mild profanity and crude team/league names alone
    entirely. This resolves the trash-talk-culture tension from the original draft of
    this note in the owner's favor: casual crudeness is fine, only the serious stuff
    gets blocked.
  - **One honest limitation worth flagging before this gets built, not after: a
    word list is genuinely bad at catching "threats" specifically.** A threat
    ("I know where you live," "I'll find you") usually contains no individually
    "bad" word at all — it's the phrasing/intent that's the problem, not vocabulary,
    which a word-list filter fundamentally can't see. Word-list filtering covers the
    "serious disrespect" half of this ask well (slurs, severe harassment terms); the
    "threats" half really needs a smarter classifier to catch reliably — a moderation
    API (e.g. OpenAI's moderation endpoint, which has a free tier at this app's scale)
    rather than a local library. Worth deciding explicitly whether to accept that gap
    (ship the local filter, rely on human reporting/moderator action for actual threats,
    same as today) or bring in a classifier for that specific case — not something to
    silently pick either way.
- **Notifications on mobile.** As submitted this is ambiguous between two very different
  jobs — flag this with the owner before starting: (a) the existing in-app 🔔 inbox
  (`/notifications`, the header bell) doesn't render or behave well on a phone screen, a
  responsive-CSS fix, or (b) real push notifications (a phone gets a notification when the
  app isn't open) don't exist at all yet — there is no service worker, no push-subscription
  table, no Web Push integration anywhere in the codebase (confirmed by search — the only
  mobile-specific files are `MobileTabBar.tsx`/`MobileNav.tsx`, which are navigation, not
  delivery). (b) is a real, multi-day build (VAPID keys, a subscription table, a
  service worker, a sender in the hourly job) — the mobile roadmap already earmarked this
  for the eventual native app ("Expo push notifications read the same `Notification`
  rows"), so building browser Web Push now would be duplicate work if the native app
  arrives first. Don't assume which one was meant.
- **Mobile layout — "feels like a desktop site and cluttered."** This needs an actual
  device/375px-viewport pass, not a guess from reading code — `CLAUDE.md` already says
  "Check layouts at 375px" and this suggests that's regressed or was never done for the
  newer surfaces. Likely offenders worth checking first: the fantasy pages
  (`/fantasy/**`) are the newest surface and were built admin-only/functionality-first,
  so they've had the least phone polish — the League Hub page alone
  (`src/app/fantasy/[leagueId]/page.tsx`) has a wide info-dense header line, a
  horizontally-scrolling head-to-head grid, and a 3-column notable-games grid that may
  not collapse well under 375px. Compare against how much more phone-first the original
  homepage/player page are (stacked cards, `scroll-strip`/`scroll-hidden` patterns
  already used elsewhere for exactly this problem).
  - **Making it feel like an installed app, not a web page (owner discussion,
    2026-09-13), concrete techniques to apply alongside the layout pass above:**
    - `overscroll-behavior: none` on `html`/`body` — kills Safari's rubber-band bounce
      past the top/bottom, which is the single biggest visual tell that something is "a
      web page" rather than an app. Pair with a fixed header and the existing
      `MobileTabBar` bottom nav, so only the actual content area scrolls — the
      "locked frame, scrolling middle" structure native apps use.
    - Safe-area handling (`env(safe-area-inset-*)`) around the notch/home-indicator —
      per the mobile roadmap this is partly done already; confirm it's applied
      consistently on every page, not just the ones built first.
    - Remove the default mobile-browser tap highlight (`-webkit-tap-highlight-color:
      transparent`) and use real `:active` states instead; disable accidental
      text-selection/callout on buttons and nav (`-webkit-user-select: none`,
      `-webkit-touch-callout: none`) while leaving normal text selection on actual post
      content — native UI chrome doesn't let you long-press-select a button label.
    - Match the manifest's `theme_color`/`background_color` to what actually renders
      first on load, so there's no flash of the wrong color between the splash and the
      page painting.
    - Consider locking orientation to portrait in the manifest — reduces the
      "web page reflowing awkwardly on rotate" feeling most native apps don't have.
    - **Explicitly rejected: disabling pinch-zoom** (`user-scalable=no`). Owner decided
      this isn't worth it — it's a real accessibility regression (removes a feature
      people rely on) for a marginal "feels more native" gain. Don't add it.
    - **Real ceiling, not fixable by CSS — set expectations, don't chase this:** iOS
      Safari is more restrictive than Android/Chrome about what an installed web app can
      do — push notifications (see the HIGH item above), haptics, and background
      behavior all work better in a real native app than even a well-built PWA on
      iPhone. The techniques above get it very close for a content-and-forms app like
      this one; "indistinguishable from native on iPhone specifically" is not a
      realistic bar and isn't worth spending time chasing.
- **Username / display name split — built 2026-09-14, per the correction below.**
  - **The column rename happened, and no name was lost.** `displayName` → `username`,
    `nameKey` → `usernameKey`, with a new nullable, non-unique `displayName` for the
    friendly name. The migration is **hand-written** (`20260914223141_username_and_display_name`)
    because `prisma migrate diff` can't see a rename — it would have dropped the column and
    added an empty one, erasing all seven accounts' names. `ALTER TABLE … RENAME COLUMN`
    keeps the data; verified before and after, and the unique index came across (a
    look-alike insert is still refused at the database).
  - **Bylines show the username — owner's call, asked before building.** So nothing about
    posts, comments, search or fantasy invites changed visually: 203 references were renamed
    mechanically and the byline shape is untouched. The impersonation risk that a non-unique
    name in a byline would create is the reason it was worth asking rather than assuming.
  - **The profile leads with the display name and puts `@username` underneath it** (owner's
    layout). An account with no display name shows its username alone, with no stray `@`
    line, and the tab title follows the same rule.
  - **The editor now has both**, each saying what it's for: display name ("what you'd like
    to be called… doesn't have to be unique, leaving it empty means you go by your
    username") and username ("yours alone, and what every post you make is signed with").
    Both are screened by the language filter; only the username has uniqueness and a
    character rule.
  - **`/api/v1/auth/sign-up` now takes `username`, not `displayName`** — a breaking change
    to a contract nothing consumes yet (the Expo app is unbuilt), which is why it was worth
    doing now rather than after something depends on it. API.md is updated.
  - Still open, unchanged by this: **requiring a confirmation email before a username change
    takes effect.** The email-confirmation groundwork it needs now exists (see the item
    above), and the "accounts with no email" question it was blocked on turned out to be
    empty — all seven accounts have an address — so the rule can simply be "confirm your
    email first", which is what the finish-setup warning already asks for.

- **Correction 2026-09-16 — username and display name are two different things, not one
  field with a relabeled tag.** The 2026-09-14 pass below did a pure label swap (every
  "display name" string now reads "username," same single column underneath) — that
  undershoots what was actually meant. The real shape:
  - **Username**: unique, stable, the identity-critical handle. This is what the
    existing `displayName`/`nameKey` pair already is today, mechanically — keep its
    uniqueness and layer the still-open email-verification-on-change work (below) onto
    *this* field specifically.
  - **Display name**: a separate, **not unique** (confirmed by the owner explicitly —
    two people can share one), freely-changeable friendly name. This doesn't exist as
    its own concept yet — the 2026-09-14 label pass replaced every "display name"
    surface with "username" rather than keeping both around, so this needs to come back
    as a genuinely new field, not be recovered from what's there today.
  - **Naming collision this creates, worth resolving deliberately rather than
    stumbling into:** the existing schema column is literally called `displayName`, and
    it's about to conceptually *be* "username," while a **new**, separate column is
    needed for the actual "display name" concept. Keeping the old column named
    `displayName` once both exist would mean a field called `displayName` holds the
    username, and the real display name lives somewhere else with some other name —
    confusing for anyone reading the code later. Given the situation changed from "just
    a label" to "two real, differently-behaved fields," this is the moment to actually
    rename the column (`displayName` → `username`, `nameKey` → `usernameKey`) rather than
    compound the mismatch, and add a new `displayName` (or `nickname`) column for the
    genuinely new concept.
  - **Open question, not decided here: which one shows primarily in bylines, threads,
    and comments — username or display name?** Common precedent (Discord, X) shows the
    friendly display name prominently with the unique handle secondary/on the profile
    only; this app could go either way. Worth an explicit call before building the byline
    rendering, not an assumption.
  - **Still to build regardless: requiring a confirmation email before a *username*
    change takes effect**, modelled on `PasswordReset`. It needs an owner decision first,
    which is why it wasn't guessed at: an account with no email (the pre-password
    accounts from §1) can't be sent a confirmation, so either a username change is
    refused until they finish setup, or those accounts keep changing instantly. Display
    name changes, being lower-stakes and non-unique, presumably stay instant like
    avatar/bio do today — no verification needed there.

  The original note's own text, kept for the rest of the detail on the verification flow
  (now read "username" everywhere it says "name," per the correction above):
  - **Uniqueness is already there — nothing to build.** `User.nameKey` is a unique column
    (`prisma/schema.prisma:30`), enforced on both sign-up and the existing profile-edit
    action with a clear error ("That name is taken."). This requirement is already met.
  - **The label rename is cosmetic, one line:** `src/components/ProfileCard.tsx:34`,
    `<span>Display name</span>` → "Username." Check for the same string elsewhere (the
    sign-up form, profile page labels) rather than assuming this is the only spot.
  - **Email verification on change is genuinely new — there's no such flow today.**
    `updateProfile()` (`src/lib/actions/auth.ts:84-113`) currently changes the name
    **immediately**, no confirmation of any kind, alongside avatar/bio in the same
    action. The owner's ask is specifically about the *name* — avatar/bio should stay
    instant; only a username change should require confirming via an emailed link before
    it takes effect. That means splitting `updateProfile()`: avatar/bio apply right away
    as they do now, a name change instead creates a pending change and emails a
    confirmation link, applying only once clicked. Model this on the existing
    `PasswordReset` pattern (`prisma/schema.prisma`, `src/lib/actions/password-reset.ts`)
    rather than inventing a new one — same shape: a random token, only its hash stored,
    single-use, expiring, sent through `src/lib/mailer.ts`. A `PendingNameChange` table
    (or similar) holding the requested new name + token hash + expiry is the natural
    fit; re-check the name's still available at confirm-time too, not just at request
    time, since someone else could take it during the wait.
  - **Two edge cases worth deciding, not just building around silently:** accounts that
    predate email/password (nudged to "finish setup," per Decision §1) have no verified
    email to send a confirmation to — probably means requiring email setup first before
    a username change is allowed, but that's a product call, not just an implementation
    detail. Also worth considering a cooldown on repeat name changes (same spirit as the
    existing post/comment cooldowns) so verified changes can't be used to launder
    identity quickly — not requested, just flagging it as the kind of thing worth a
    decision rather than an oversight.

**Moderate**

- **A thread opened from the homepage should go "back" to the homepage, not the player's
  page — built 2026-09-14.** Implemented along the "fix direction" below, with one addition
  the diagnosis didn't anticipate: knowing whether there is history to go back to takes
  bookkeeping, because every cheap signal lies. `document.referrer` keeps whatever the
  document loaded with through every client-side navigation, and `history.length` counts
  other sites' entries. So `src/lib/nav-history.ts` (pure, 9 tests) keeps a small picture of
  the stack — `NavHistoryProbe` in the root layout reports the URL *as it renders* (an
  effect would run after the page's back link had already decided what to show), and
  `BackLink` (`src/components/BackLink.tsx`) asks it how many entries to skip. Details worth
  knowing before touching it:
  - It steps *over* query-only entries, so flipping the comment sort on the way doesn't
    become somewhere you "came from" — back still lands on the homepage, not on this thread
    with the old sort.
  - A real history move means the feed's **scroll position comes back** too, which a link
    to `/` would not do. Verified: 800px down the homepage, into a thread, back → 800px.
  - The label changes with the destination: "← Back" when it's a genuine back, the old
    "← Bijan · RB · ATL" when it's the fallback. Naming a player we aren't going to would
    be a lie, and the fallback still names where it goes.
  - The browser's own back/forward buttons make our picture guesswork, so the link quietly
    reverts to the fallback for the rest of that page's life. Our *own* jump doesn't —
    that took handling both orderings, since the router renders the new URL before our
    popstate listener runs, and scoring our own jump as "someone moved the history" broke
    the link after a single use.
  - `threadParentPath()` is now exactly what its doc comment claims: the fallback. The
    delete-redirect in `actions/moderation.ts` still uses it as a fixed destination, which
    is right — there's no history to consult on the server.

  Original diagnosis, kept for context: it's not the browser back
  button — that already works fine, since normal `Link` navigation doesn't interfere with
  real browser history. The actual culprit is the **in-app "← Bijan" link** on the thread
  page itself (`ThreadView.tsx:33-34`), driven by `threadParentPath()`
  (`src/lib/thread-path.ts:10-12`) — its own doc comment says exactly what it does:
  *"Where 'back' goes from a thread: the primary player's page, or home."* It's
  hardcoded to always point at the thread's primary player (or `/` for a playerless
  post), regardless of where the visitor actually came from — homepage, the player's own
  page, search, a notification, all get the same "← Bijan." That's what reads as "the
  back button goes to the wrong place": it's not tracking arrival context at all.
  **Fix direction:** make it context-aware instead of fixed. The standard approach is
  `router.back()` (real browser history) as the primary action when there's actual history
  to go back to, falling back to the current fixed behavior (`threadParentPath()`) only
  when there isn't one — e.g. someone opened a shared thread link directly, or refreshed
  the page, where there's nothing to go "back" to and the player's page is a reasonable
  landing spot. Don't just swap the hardcoded target to "always home" — that would break
  the case of arriving at a thread from the player's own page, which should still go back
  to the player, not skip past it to home.
- **League Hub: stop explaining the roster, add season number + scoring format, drop "N
  weeks," hype up the season number.** The line to change is
  `src/app/fantasy/[leagueId]/page.tsx:55-56` — currently
  `QB {qbSlots} · RB {rbSlots} · WR {wrSlots} · TE {teSlots} · FLEX {flexSlots} · Bench
  {benchSlots} · IR {irSlots} · {regularSeasonWeeks} weeks + {playoffTeams}-team
  playoffs`. Replace with: the scoring format via `scoringStyle(rules)` in
  `src/lib/fantasy/scoring.ts:180` (already returns "Standard"/"Half PPR"/"PPR", built for
  exactly this kind of display — falls back to something like "Custom scoring" when the
  league's rules don't match a preset), and "Season N" — the 1-based position of the
  current season among `league.seasons` sorted by year (a franchise's first-ever season
  here is Season 1, no matter what real-world year it is). Drop "N weeks" entirely from
  this line; roster construction and week count can stay on `/fantasy/{league}/settings`
  where people configuring the league actually need them — the hub is for people checking
  in on their league, not administering it.
  - **The "get amped" idea** — customized messaging keyed to season number (season 1 =
    "first championship in [League]'s history," presumably something that escalates for
    milestones later) — is a real content/copy design, not just a data lookup. Suggest a
    small `seasonHypeLine(seasonNumber, leagueName)` (or similar) helper so the copy lives
    in one place and can grow (a 5th-season line, a repeat-champion line, etc.) without
    scattering strings through the page. Exact wording is a creative call for whoever
    builds it / the owner, not something to lock in here.
- **Username change.** `toNameKey()` (used at sign-up to enforce unique display names)
  needs to run again on any change, with the same duplicate-name error path sign-up
  already has. Check whether `src/lib/actions/auth.ts` already has an account-settings
  action for this — its `displayName` field currently only appears in what looks like the
  sign-up form schema — before assuming it needs to be added from scratch.
- **Profile picture and bio — built.** `User.avatarUrl`/`User.bio` exist
  (`prisma/schema.prisma`), a pasted external URL rather than a real upload pipeline, as
  planned below this note originally. **Not yet wired everywhere it should show** — see
  the next item, since the avatar specifically isn't threaded into thread/comment bylines
  yet even though the column exists.
- **Avatars next to the name on posts and comments (owner request, 2026-09-14).** Mostly
  plumbing at this point, not new capability — `User.avatarUrl` already exists and
  `PlayerAvatar.tsx` already has the exact fallback pattern needed (an initials avatar via
  `initials()` from `src/lib/format.ts` when there's no image / it fails to load, driven
  off the `<img>` error event). The gap is a `UserAvatar` component mirroring that
  pattern, and threading `avatarUrl` through the one choke point every author already
  flows through: `toAuthor()` in `src/lib/queries/threads.ts:129`, which both
  `threadSelect()`'s author mapping (line 122) and `getThread()`'s comment mapping (line
  272) already call — add `avatarUrl` to its generic constraint and select clause once,
  every thread row and every comment byline gets it.
  **Update 2026-09-16: bylines are done — and the header now has it too, built
  2026-09-14.** `SessionUser` carries `avatarUrl`, so the header shows the picture without
  a second query: on desktop it sits inside the username link, and on a phone it replaces
  the bare hamburger on the menu trigger and appears again beside the name inside the menu.
  Checked at 375px — no overflow, which is the failure mode that header row has had before.
  The original note: `UserMenu.tsx` shows `user.displayName` + `RoleBadge` (lines 73, 132) with no
  avatar at all. Owner request: the profile picture should sit top-right next to the
  username there too, for consistency with everywhere else it now appears.
- **The tagged player's own photo next to their name on a post (owner request,
  2026-09-14).** Different from the item above — this is the *player's* headshot (already
  exists, `Player.photoUrl`), not the *author's*. The spot is `ThreadMeta`'s "in ⟨player⟩"
  line in `src/components/ThreadRow.tsx:66-74`, which currently lists up to 3 tagged
  players as plain text links. Drop a small `PlayerAvatar` (already used at this size in
  `TrendingStrip.tsx`) in front of each name — no new data needed, `thread.players`
  already carries everything `PlayerAvatar` takes.
- **Liking comments, sorting/time-window, and replies to comments — decided
  2026-09-14.** `Comment` today is just `{threadId, authorId, body, createdAt}`, flat only
  (`prisma/schema.prisma:449`: "Flat, v1 only — no parentId / nesting"), and `Vote` is
  thread-only. Three owner decisions, now settled:
  - **Votes, not one-way likes — mirror the existing thread up/down exactly.** A
    `CommentVote` table shaped like `Vote` (`value: 1 | -1`, `@@unique([commentId,
    userId])`), reusing `VoteButtons.tsx` against comments instead of a new "like" concept.
    `Comment.score` is denormalized and recomputed in the same transaction as every vote
    write — the exact `Thread.score` pattern (Decision §3), not incremented.
  - **Comments can have replies — this reverses the "flat, v1 only" decision above.**
    Update the doc comment on `Comment` in `schema.prisma:449` when this lands; it'll be
    wrong. Needs a self-relation: `parentId String?` / `parent Comment? @relation("Replies",
    ...)` / `replies Comment[] @relation("Replies")`. **Scope recommendation: one level of
    replies (reply-to-a-top-level-comment), not infinite nesting** — Reddit-style unlimited
    depth is a much bigger UI problem (indentation, collapse/expand, "load more replies")
    for comment volumes this site doesn't have yet; a reply-to-top-level-only model covers
    "someone responds to someone else's comment" with a fraction of the complexity, and the
    schema (`parentId` self-relation) doesn't have to change if it's ever loosened later.
    Confirm this scope with the owner before building if a deeper reply chain was actually
    wanted.
  - **Sorting and its time window apply to top-level comments only; replies stay
    chronological under their parent** — replies are a conversation with one other person,
    not a ranked list; only top-level comments compete for "best." Default is **Top (most
    voted)**, switchable to **Recent** — both take the window/scope filter (this is a
    deliberate difference from how threads work today, where the window picker only
    applies to Top; here it applies to both, e.g. "most recent in the last day" is a valid
    combination the owner specifically asked for). Reuse the existing `TopWindow` type
    as-is (`"day" | "week" | "all"`, `src/lib/validation.ts:143`) — "month" was the owner
    clarifying an earlier ask with an example unit, not a literal required option; no new
    window value needed, and Top Posts elsewhere is unaffected. Filtering an old thread's
    comments to "last 24 hours" can legitimately come back empty — that's correct, needs
    an empty-state message, not a bug to chase.
- **Official badges — Admin/Moderator/Analyst/Celebrity/Influencer, written-out tier +
  icon, both on the profile page and next to the name in the header.** Two genuinely
  different mechanisms here, not one:
  - **Admin/Moderator (and Trusted, below)** are already rendered next to the name in two
    places: `RoleBadge` in `src/components/ModerationControls.tsx:29` (used on threads,
    profiles, and in `UserMenu.tsx:73` right next to `user.displayName` — confirmed, this
    is already the exact "top right next to your name" spot). Today it's a plain text
    pill ("mod"/"admin"); the ask is to reskin it as an icon — gold crown for admin,
    silver crown for moderator, OSRS-inspired. This is a visual redesign of one component,
    not new plumbing, but note it needs a third tone once Trusted (below) exists.
  - **Analyst/Celebrity/Influencer are not permission roles** — they're a purely cosmetic
    distinction an admin can grant to *any* account regardless of its actual role, which
    is a different thing from `UserRole`. The existing `UserBadge` model
    (`{userId, badge, label, awardedAt}`, already used for "🏆 Called it 2026") fits this
    directly — add three known badge ids ("analyst", "celebrity", "influencer") and give
    `UserBadges` (`ModerationControls.tsx:10`, currently a generic amber pill for every
    badge) special icon treatment for these three specifically (a distinct "A" mark for
    analyst per the owner's request, a checkmark for celebrity/influencer), rather than
    inventing a new model. Needs a grant/revoke action mirroring the role setter. **Answered 2026-09-13 and built:
    admins *and* trusted members grant them, moderators don't**, and the set is Analyst and
    Verified — "Creator" was dropped.
  - Either way, "written out... on the profile page" needs the tier spelled out in text
    somewhere on `/u/[userId]`, not just the header — check whether that page currently
    shows `RoleBadge`/badges at all before assuming it needs adding.
- **A "Trusted" role, ranked between Moderator and Admin.** This extends Decision §6, not
  a new system. Concretely:
  - Add `TRUSTED` to the `UserRole` enum (`prisma/schema.prisma`) and to the `Role` union
    in `src/lib/permissions.ts` (currently `"USER" | "MODERATOR" | "ADMIN"`).
  - `ROLE_RANK` (`permissions.ts`) becomes `USER: 0, MODERATOR: 1, TRUSTED: 2, ADMIN: 3` —
    this one change is most of the feature, because `canViewAs()`/`viewableRoles()`
    already derive entirely from rank. An admin's `viewableRoles()` would then
    automatically include Trusted, which is exactly the "view as Trusted, only visible to
    admins" the owner asked for — **no new mechanism needed**, the existing "👁 view as"
    switch (Decision §6, `lw_view_as` cookie) just starts offering it once the rank exists.
  - `canModerate()` should include `TRUSTED` (same delete/suspend powers as Moderator —
    the owner said the *only* difference from Moderator is the promote/demote power below).
  - `canChangeRole()` currently only lets the admin promote/demote (`isAdmin(actor)`).
    Extend so Trusted can also flip a user between `USER` and `MODERATOR` — but **not**
    grant/revoke `TRUSTED` or `ADMIN` itself; that stays admin-only, since the owner
    described Trusted as personally vetted ("friends and family"), not something Trusted
    people hand out themselves.
  - `canBan()`: currently only the admin can suspend a moderator. With rank in place, the
    natural extension is "you can suspend anyone strictly below your rank" — so Trusted
    can suspend a Moderator (can't today) but not another Trusted or an Admin — consistent
    with the rank-based pattern rather than a one-off rule.
  - `ROLE_LABEL` gets a `"trusted"` entry (for the same `RoleBadge` used above).
  - Worth deciding alongside this: does Trusted get into `/mods` (the moderators' room,
    Decision §6) and appear on the `/mods/staff` list between Admins and Moderators? Not
    asked for explicitly, but follows naturally from "the only difference is the promote
    power" if Trusted is meant to otherwise function as a moderator day-to-day.

**Low**

- **Rename "karma" to "aura" — built 2026-09-14.** Field and label both, as advised:
  `UserProfile.aura` (the type is `UserProfile`, not `ProfileSummary`) in
  `src/lib/queries/users.ts`, the profile line now reads "4 aura", and the README's
  leaderboard note follows. Nothing else referenced it — no API field, no test. One thing
  the rename surfaced: the field's doc comment still said "Comments aren't voted on in v1",
  which stopped being true when comment votes shipped. Aura is still `SUM(Thread.score)`
  only; whether comment scores should count toward it is the owner's call, left alone here.
  Original note: same concept (sum of votes on a user's threads), just the label. Four spots: the display text and tooltip on the
  profile page (`src/app/u/[userId]/page.tsx:113` — "{profile.karma} karma", title "Sum
  of votes on this user's threads"), and the underlying field itself
  (`ProfileSummary.karma` and the local `karma` variable in
  `src/lib/queries/users.ts:26,40,82`). Rename the field along with the label rather than
  just changing the displayed word — leaving code called `karma` under a UI that says
  "aura" would be a confusing mismatch for no reason, and it's a pure find-and-replace
  across four lines either way.
- **Profile banners, and a hover-preview popup for profiles (owner request,
  2026-09-16) — BUILT 2026-09-16, exactly per the plan below.** `User.bannerUrl`
  (migration `20260916120000_profile_banner`), edited in `ProfileCard` with a live
  preview, rendered by `ProfileBanner.tsx` (gradient fallback when empty or the link
  dies) above the profile header and inside the card. The card is `UserLink.tsx`: a
  drop-in for any `<Link href="/u/…">` — used on thread bylines, comment bylines, the
  followers/following lists, search results and the League Winner "called it" list.
  Desktop-only via `matchMedia("(hover: hover) and (pointer: fine)")`, 300 ms open delay,
  one fetch per user per page (module-level cache of `GET /api/v1/users/:id?limit=1`),
  rendered through a portal with fixed positioning so `overflow-hidden` list corners
  can't clip it. Moments slot shows the real count now that §14 is built.
  **Clarified by the owner 2026-09-16:** the account tier belongs *on the card*, next to
  the name — so the card shows the crown with its word (`RoleBadge showLabel`: Admin /
  Trusted / Moderator) and the identity/award marks a byline shows (`bylineBadges`), and
  the byline's avatar is part of the trigger: hovering someone's profile picture opens it,
  not just their name (avatar + name are one `UserLink`, underline kept to the name with
  the same `group-hover` trick as the header). The original plan, kept for the reasoning:
  - **Banner:** `bannerUrl String?` on `User` (additive migration — safe to apply ahead of a
    deploy, unlike the rename was); validate like `avatarUrl` (https, length cap); add the
    input to `ProfileCard.tsx` and the field to `updateProfileSchema`/`updateProfile()`;
    render it as a wide strip above the header on `/u/[userId]`; add it to `UserProfile`.
  - **Hover card:** a small client component wrapping the existing username `<Link>` in
    bylines (`AuthorLabel` in `ThreadRow.tsx`, the byline in `CommentList.tsx`, the
    followers/following lists). On mouse-enter after ~300ms, fetch `GET /api/v1/users/:id`
    — it already returns `profile` with `aura`, `threadCount`, `avatarUrl`, `displayName`
    and `username`, so no new endpoint is needed once `bannerUrl` is added to
    `UserProfile`. Cache results in a module-level `Map` keyed by user id so a page with
    twenty bylines from one person fetches once. Desktop-only per the decision below: gate
    the listener behind `(hover: hover)` so touch devices just navigate. Layout: banner
    strip, avatar overlapping it, display name with `@username` under it (matching the
    profile page), then aura · threads · moments, with **moments rendered as "—" until
    §14 exists** — the slot is reserved, not skipped, as the owner asked.
  Two related asks, the second depends on the first existing:
  - **Banner image on the profile itself.** A new field, same pattern as `avatarUrl`/
    `bio` when those were added — a pasted external URL, no upload pipeline (no image
    hosting infra exists in this codebase; that's a separate, bigger add if ever wanted).
    `bannerUrl` on `User`, editable alongside avatar/bio in the existing profile-edit
    form (`ProfileCard.tsx`), shown on `/u/[userId]`.
  - **A hover card showing banner, avatar, username, aura, thread count, and moments
    count.** Triggered from anywhere a profile is linked — bylines on threads/comments,
    followers/following lists, wherever a username links to `/u/[userId]`. Aura already
    exists (`UserProfile.aura`, `src/lib/queries/users.ts`); thread count is a simple
    addition to that same query. **Moments count: build the card's layout with a slot
    for it now (owner: "account for it being in the UI"), populate the real number once
    Moments (§14) exists.** Not "skip the field" — reserve the space so the card doesn't
    need a layout change later, show it as 0/blank/omitted-gracefully until there's real
    data to put there.
  - **Decided 2026-09-16: desktop-only hover is fine here, deliberately overriding the
    project's general "no hover-only affordances" rule for this one feature.** Reasoning
    discussed with the owner, worth keeping since it explains *why* this is an exception
    and not a precedent for ignoring that rule elsewhere: (1) real, direct precedent —
    X/Twitter's own profile hover card, the closest analog to this feature, is itself
    desktop-only; tapping a username on their mobile app just navigates straight to the
    profile, no popup. (2) Nobody loses information on mobile — tapping through to
    `/u/[userId]` already shows everything the hover card would (and more), so mobile
    isn't missing a capability, just a shortcut desktop happens to get. The general
    phone-first rule still holds for anything load-bearing (primary actions, core
    navigation); this is a supplementary preview, which is the category where "different
    on mobile" is a reasonable design choice rather than a broken one.
  - **Performance note:** fetching banner/avatar/aura/counts shouldn't happen for every
    byline on a busy page just in case someone hovers — fetch on the actual hover/tap
    (or share one cached result per user across a page with many mentions of the same
    person), not eagerly for everything rendered.
- **Fun/award badges** (e.g. an "original user" badge for the first N accounts). Same
  `UserBadge` model as the tier badges above — a one-time script granting a badge id like
  `"founding-member"` to the first N users by `createdAt`, no new schema.
- **Crown on the defending champion** on the scoreboard/matchup pages, "maybe a cinematic"
  on opening a matchup. Defending champion = whichever `FantasyTeamSeason` has
  `isChampion` for the *immediately preceding* season in that league (already computed for
  `history.champions` in `src/lib/fantasy/history.ts`) — render it on `TeamBadge.tsx` and
  wherever scoreboard/matchup cards show a team name. The "cinematic" is a fun animation
  on the matchup detail page — pure polish, no data needed, scope it last.
- **Championship MVP per season, remembered in history.** `FantasyTeamSeason` has no MVP
  field today. Start with a commissioner-assigned MVP (a nullable `mvpPlayerId` on
  `FantasyTeamSeason`, set by the commissioner after the season, like the existing history
  import flow) rather than auto-computing it from stats — auto-computing depends on real
  (non-simulated) `PlayerWeekStat` data, which per Decision §9 doesn't exist yet.
- **A yearly recap.** A presentation page over data that already exists once the MVP field
  above is added: record, points for/against, best/worst matchup (`history.notable` already
  computes highest-scoring/closest/biggest-blowout games), MVP. Mostly a design/layout task,
  not new data.
- **A career recap.** The franchise-level equivalent, over the same `getLeagueHistory()`
  data already powering the League Hub's "All-time" table (`page.tsx:96-216`) — a
  dedicated per-franchise page rather than one row in a shared table.

**Also folded in here, submitted without a priority tag:**

- **Homepage order — round one built, round two requested 2026-09-14.** "Posts above
  trending" (previous entry) is live: `src/app/page.tsx` currently renders Posts (line
  113), then Trending (line 188), then Your team (199), then From people you follow (220),
  then Players + search (233).
  - **New ask: pull Trending back down so it sits directly above the Players section,
    not near the top.** Reasoning given: Trending and the player list/search are both
    fundamentally "browse players" — putting them next to each other should read as one
    smoother block instead of two separate stops. Minimal-change reading (nothing said
    about "From people you follow," so its position stays as-is): move the Trending
    `<section>` to right before the Players `<section>`, everything else unchanged.
    **Resulting section order: Posts → Your team → Trending → Players (with search).**
    ("From people you follow" drops out of this list — see the next item, it's folding
    into Posts as a tab rather than staying its own section.) Same as before — a pure
    `<section>` reorder, no data/schema involved, cheap to try and cheap to undo if it
    doesn't read right.
- **Fold "From people you follow" into the Posts tabs, as a tab (owner request,
  2026-09-14) — not built, doc only.** Today it's its own standalone section
  (`src/app/page.tsx:219`, `{user && feed.length > 0 && (...)}` — invisible whenever
  you're signed out or follow nobody with recent posts, which is why the owner didn't
  realize it existed). The owner's reasoning after seeing that: it belongs with the other
  post views (Top/Recent/News & Injury/Top matches), not off on its own. To fold it in:
  - Add `"following"` to `homePostsTabSchema` (`src/lib/validation.ts:147`, currently
    `"top" | "recent" | "news" | "matches"`).
  - **Only show the tab when signed in** — mirrors how the `matches` tab already only
    appears when `showMatches` is true (`page.tsx`'s tab array is already built
    conditionally; add `following` to it gated on `user`, same idea). The tab shouldn't
    exist for a signed-out visitor at all, not just be empty.
  - Wire it into the same fetch switch the other tabs already use (`postsTab === "news"
    ? listRecentOfficialThreads(...) : postsTab === "recent" ? ... : ...` in `page.tsx`) —
    the data source is already `listFollowingFeed(user.id, ...)`, already imported,
    already used by the section being removed; this is re-plumbing, not a new query.
  - **Unlike the standalone section (which just disappeared when empty), the tab needs a
    real empty state** — something like "Follow people to see their posts here," in the
    same `emptyMessage` slot `ThreadList` already takes for the other tabs (`page.tsx`'s
    existing `postsTab === "news" ? "..." : postsTab === "recent" ? "..." : ...`
    ternary). A signed-in user with nobody followed yet should see *why* the tab is
    empty and what to do about it, not nothing.
  - Once this is in, delete the standalone section entirely (`page.tsx:219-232`ish) —
    don't leave both.
- **Homepage Players section: bound it and add "show more," not one long page (owner
  request, 2026-09-14) — not built, doc only.** `PlayerList.tsx` currently renders every
  filtered player (up to `TRACKED_PLAYER_LIMIT`, 100 by default) in one `<ul>` with no cap
  and no scroll container (`PlayerList.tsx:93-131`) — that's what's making the homepage a
  long page. The search box and position chips already filter client-side instantly
  (`PlayerList.tsx:46-60`, the whole tracked set is small enough to ship to the client per
  its own doc comment), so the fix is presentation, not new data-fetching:
  - Put the list in a bounded-height scrollable container (`max-h-[…] overflow-y-auto`)
    instead of letting it grow the page, with a "Show more" control — exact mechanics
    (does "show more" raise the container's height, or reveal the next batch inside a
    fixed height, or both) is a small UX call left to whoever builds it, not specified
    here. **Corrected 2026-09-14 — not one relabeling button, two:** clicking "Show more"
    expands the list *and* a separate "Show less" button appears (rather than "Show more"
    changing its own label in place) — most sensibly placed at the bottom of the now-expanded
    content, so "Show more" can stay put near the top while "Show less" lets you collapse
    back without scrolling back up to find it. Both exist at once once expanded.
  - **Escape hatch, owner's call:** if the bounded-scroll-box + two-button pattern above
    turns out awkward at phone width, it's fine to make it a **desktop-only** treatment —
    phones fall back to the current plain long-scrolling list rather than forcing the
    same mechanism everywhere. Not a requirement to make it work identically on both;
    ship whichever reads better per screen size rather than fighting mobile for parity.
  - **"Swipable on mobile" — retracted 2026-09-14, not a separate requirement.** The
    owner had asked for this thinking it'd need special handling, then realized normal
    touch-scroll already works for free on any `overflow-y-auto` box on a touchscreen —
    the bounded scroll container above already covers it, nothing extra to build. (If a
    horizontal card-by-card swipe style is ever actually wanted later, that's a bigger,
    separate redesign — not implied by this item.)

- **Header profile link: hover underline bleeds onto the avatar (owner report, 2026-09-16)
  — FIXED 2026-09-16, exactly as prescribed below** (`group` on the link,
  `group-hover:underline` on a span around the name; the phone menu was left alone). The
  original diagnosis, kept: In the desktop user menu, `UserMenu.tsx:74` wraps both the avatar and the
  username in one `inline-flex` `<Link>` carrying `hover:underline`:
  ```
  <Link href={`/u/${user.id}`} className="inline-flex items-center gap-1.5 font-medium text-fg hover:underline">
    <UserAvatar name={user.username} avatarUrl={user.avatarUrl} size={22} />
    {user.username}
  </Link>
  ```
  Putting `text-decoration: underline` on a flex container doesn't draw a line under just
  the text glyphs the way it would on a plain inline element — flex items aren't part of
  the same "line" the decoration paints along, so browsers stretch the underline across
  the whole flex box, avatar included. On hover it currently reads as a line under the
  profile picture as well as the username, which isn't intended — only the name should
  underline. Fix: drop `hover:underline` from the `Link` itself and put it only on a
  `<span>` wrapping `{user.username}`, using Tailwind's `group`/`group-hover:underline`
  pattern (`group` on the `Link`, `group-hover:underline` on the span) so hovering
  anywhere on the link still triggers it, but the line only ever renders under the text.
  The phone menu's equivalent link (`UserMenu.tsx:139-142`) has no `hover:underline` today
  and doesn't show the bug — leave it alone unless the same underline-on-hover is wanted
  there too.

- **Header profile link should also show identity badges (owner request, 2026-09-16) —
  BUILT 2026-09-16.** `SessionUser` now carries `badges` (`bylineBadges()` applied to the
  account's badges + `displayBadge`, fetched in the same session lookup — no extra query),
  and `UserMenu` renders `<UserBadges badges={user.badges} />` right next to the crown, on
  desktop and on the phone menu button — the same component a byline uses. "Verified" here
  is the existing cosmetic identity mark, not `User.emailVerifiedAt`.

- **Header, second pass (owner request, 2026-09-17): the search bar exactly centred, with
  the section links placed around it — BUILT.** `HeaderLayout` (client) now positions the
  bar on the page's centreline and the links beside it — 🏟️ Fantasy · 🏈 Teams to its
  left, 💬 Communities · 🏆 League Winner to its right — with the wordmark at the left
  edge and the account cluster at the right edge. The two edge clusters are measured
  (ResizeObserver + a resize listener), and the bar takes whatever the wider one leaves,
  160–480px, so a staff account's wide cluster shrinks the bar instead of pushing it off
  centre; below ~760px of centre room the links drop to their icons (title/aria-label keep
  the names). The tagline shows only at `2xl`. Phones are unchanged (logo, magnifier,
  account). This replaces the flex "centred in the leftover" layout below, which drifted
  with the account cluster's width.
- **Header redesign — more Reddit-like: centered search, account cluster further right,
  logo/tagline and Fantasy pinned left (owner request, 2026-09-16) — BUILT 2026-09-16, then
  superseded by the second pass above.**
  `SiteHeader.tsx` is now three clusters in one flex row from `sm` up: left = wordmark,
  tagline (`2xl` and up only — a staff account's right cluster is wide, and the bar keeps its width on a 1280px laptop), then the section links with
  **Fantasy first, hard against the logo**, then Teams, then League Winner; middle = the
  search bar, a pill with the magnifier inside it, `flex-1` up to 38rem and `mx-auto` so it
  centres itself in whatever the two clusters leave over; right = `UserMenu` alone at the
  edge. A three-column grid was tried first and rejected: on a 1024px laptop the fixed
  outer columns couldn't hold the nav and the bar overlapped it, whereas the flex version
  degrades by shrinking the bar (min 10rem) and is exactly centred once the viewport is
  wide enough to fit the max bar — the same trade-off Reddit's own header makes. The
  header container widened from `max-w-5xl` to `max-w-screen-2xl` so "far right" means the
  edge on a laptop without stranding the clusters on an ultra-wide. The dropdown is now as
  wide as the bar. **Phone: unchanged** — the compact strip (logo left, magnifier and
  account button right), exactly as the beat of thought below concluded. The original ask,
  kept for the record: Today's layout (`SiteHeader.tsx:17-46`) was one flex row: logo (`SiteWordmark`) + tagline, then
  "🏆 League Winner", then (staff/demo) "🏟️ Fantasy", then `ml-auto` pushes `SearchBox` and
  `UserMenu` together at the far right — so search and the account menu are already
  neighbors today, not separated. The ask:
  - **Search becomes the visual centerpiece** — a wide bar, roughly centered in the header,
    not a small right-hugging box. `SearchBox` (`components/SearchBox.tsx`) is the component;
    this is a sizing/positioning change to it and its container, not new search behavior —
    `searchSite()` (Decision §10) is unaffected.
  - **Account cluster (`UserMenu`) moves further right**, i.e. it and the search bar stop
    being adjacent — search centered, account pinned to the far right edge on its own.
  - **Logo + tagline stay left** (already true today — just don't let the centered search
    bar's layout push them anywhere).
  - **The Fantasy link shifts further left** — read as: further left within the left-side
    nav cluster than it sits today (currently second, after League Winner); exactly where
    (ahead of League Winner, right against the logo, etc.) is a small call left to whoever
    builds it, same as other undercooked layout specifics in this doc.
  - Not addressed by the owner, worth a beat of thought when building: how this collapses
    on a phone. The header already hides the tagline below `md` and the two nav links below
    `sm` (`hidden ... sm:inline`); a full-width centered search bar at 375px has very
    different math than at desktop width, and the mobile bottom tab bar (`MobileTabBar`)
    already owns primary navigation on phones — so the phone header likely keeps today's
    compact treatment rather than literally centering a big bar into a 375px viewport.

- **A persistent left-edge vertical tab rail — fantasy rosters (live/projected points) and
  a Communities tab, more tabs later (owner request, 2026-09-16) — container + roster tab
  BUILT 2026-09-16; Communities NOT built (needs its design pass — questions below still
  open for the owner).** What exists: `SideRail` (server, in the root layout — renders
  nothing for a visitor with no tabs, so the site is unchanged for everyone else) →
  `SideRailClient` (`hidden lg:flex`, a 3.5rem strip pinned under the header at the left
  edge, one round badge per tab; clicking opens a 20rem drawer beside it with that tab's
  panel, click again or Esc closes). `RailTab` in `src/lib/queries/rail.ts` is a
  discriminated union and the drawer switches on `kind`, so **adding a tab later is one
  union member plus one panel component** — the "build the container so a tab is cheap"
  requirement. Panel data loads when a tab is first opened (`GET /api/rail/roster/:id`,
  website-only like `/api/search`, owner-or-staff only) and is cached for the page's
  life; it re-polls once a minute only while a starter's game is live.
  **Calls made on the two open points:** (a) **one tab per fantasy team**, not a switcher
  — the owner's phrasing read that way and the badge-per-team strip is what makes the rail
  legible at a glance; a person with several leagues gets several badges. Teams shown are
  the ones the viewer *owns* in a season that is IN_SEASON or PLAYOFFS. (b) **Projections
  were not faked.** The row's right-hand figure reads as a projection slot before kickoff
  ("— proj"), switches to the live number once the game is on ("● live", polled) and to
  the final one after; the total is the starters' points so far with "N of M started". The
  projection stays "—" until a real feed exists — inventing one from Sleeper rank the way
  `simulate.ts` fakes stat lines would show fans made-up numbers on a surface that looks
  authoritative, and the notes below correctly call that a product decision for the
  owner, not one to assume. The moment a feed lands, `LineupEntryView.projected` is the
  only thing to fill; the rail already renders it.

  **Correction (owner, same day): the container shape isn't quite right — panel content is
  good, chrome needs to change.** What got built is an icon dock: a 3.5rem strip of
  round team badges (`SideRailClient.tsx:33-49`), and clicking one opens a 20rem *overlay*
  drawer on top of the page (`SideRailClient.tsx:51-59`, `fixed`, `left-14`) — closed by
  default, one click to reveal. What the owner actually pictured is closer to a Reddit-style
  sidebar widget: a persistent, always-visible rectangular panel sitting directly in the
  page's own empty margin beside the centered content column — no icon dock, no click to
  open, just there — "in the part we don't have anything currently" (the content column is
  `max-w-5xl`, so wide viewports already have unused space on both sides today). The roster
  panel's actual content (rows, live/projected points, the total) isn't in question — only
  the interaction model and where it lives on screen.
  **Resolved (owner, same day): keep the panel at today's 20rem (320px), gate it by
  viewport width instead of shrinking it.** The drawer's existing 320px sizing is exactly
  the size to keep for the persistent version — don't redesign the panel's own dimensions.
  What changes is *when* it's a permanent margin fixture versus the icon-dock-with-drawer
  fallback: above a wide breakpoint (roughly 1600px+, where the margin beside a `max-w-5xl`
  column is comfortably 250px+ per side) the panel sits open and persistent in the margin,
  no click required; below that (common laptop widths, ~1280-1366px, where the margin is
  only ~130-170px per side and 320px genuinely won't fit) it falls back to exactly what's
  built today — the icon strip + click-to-open overlay drawer, unchanged. Standard
  progressive-enhancement pattern (a persistent sidebar on wide monitors, a collapsed/icon
  version on anything narrower); today's `SideRailClient` already has all the working parts
  (the icon strip, the drawer, the panel content), so this is a layout/breakpoint change to
  that component, not new panel work.
  **Built (same day).** `SideRailClient` now has the two shapes: from Tailwind's `2xl`
  (1536px) up, the 320px panel is a persistent card in the left margin, anchored to the
  content column rather than the window edge (`left: calc(50vw − 45.5rem)` = 1.5rem left of
  the 48rem column; the owner asked for it closer to the middle), no dock and nothing to click, with a row of team badges at its
  top as the switcher when there is more than one team (first team shown by default);
  below `2xl` down to `lg` it is exactly the icon dock + overlay drawer as before. One
  correction to the arithmetic above: every content column is `max-w-3xl` (768px), not
  `max-w-5xl` (only the header and phone tab bar are wider), so at 1536px the margin is
  already 384px a side and the 320px card fits with ~48px to spare — which is why the
  breakpoint is `2xl` rather than a custom ~1600px one. Both shells are CSS-gated so the
  first paint is right before hydration; a `matchMedia` hook decides which shell mounts
  the panel content, so nothing is fetched twice.

  The original ask, kept for context: A new, scrollable, vertical strip of tabs pinned to the left edge of the
  screen (distinct from `LeagueNav`'s in-league top nav and from the phone's bottom
  `MobileTabBar`) — this reads as desktop-only by nature: a persistent side rail has no
  room at 375px, and the bottom tab bar already covers primary phone navigation, so treat
  this as another desktop-only surface unless told otherwise. Only one tab's content is
  specified now; the rest are explicitly undecided:
  1. **Fantasy team roster/points (specified).** For a fantasy team you're on, a compact
     list: each row is position, player headshot + name, and a points figure — before that
     player's game starts it should read as a projection, once the game starts it switches
     to that player's live/actual points — plus a total row. The owner's own comparison is
     "similar to how it worked on a normal matchup page," which is close but not quite
     built yet: the closest existing machinery is `getWeekStats()`
     (`src/lib/queries/fantasy.ts:646`, joins `PlayerWeekStat` to `NflGame` for the
     opponent + whether the game is over) and `LineupEditor`'s total row pattern
     (`LineupEditor.tsx:97,134,148`, `TotalRow`) — **but today's "Proj" column is always
     blank** (`LineupEditor.tsx:97`: "null until a projections feed exists";
     `MatchupScoreBox.tsx:80`: `Proj {projected === null ? "—" : ...}`), because there is
     no real projections feed, per the "no money spent" constraint in §9. So the specific
     behavior asked for — a total that's live points for already-started players plus
     *projected* points for not-yet-started players, continuously — is blocked on the same
     missing piece §9 already documents, not a new gap. Building this now means either (a)
     waiting on a real projections source, or (b) faking a projection the way `simulate.ts`
     already fakes stat lines (deterministic from Sleeper rank), which is a product call for
     the owner, not an implementation detail to assume. Also unresolved: whether a user with
     several fantasy teams gets one tab per team or one tab with an in-panel team switcher —
     the owner's phrasing ("tabs... that will take your rosters from your leagues") reads
     like the former but isn't pinned down.
  2. **Communities — genuinely new, user-created topic groups, plus a "Popular
     communities" tab (added same day, owner request; clarified same day: "someone makes a
     community for Home Run lovers or something") — v1 BUILT 2026-09-16, once the owner's
     follow-ups below settled the shape.** What exists (migration `20260916200000_communities`):
     - **Schema:** `Community` (name, `nameKey` — the username-style normalized key that
       uniqueness and the reserved-name check run on — `slug` for the URL, description,
       creator) and `CommunityMember` (join/leave). A post belongs to **one** community
       (`Thread.communityId`, like a Reddit post and its subreddit) and carries its player and
       team tags independently — the "both at once" answer from the picker follow-up.
     - **Names:** `src/lib/communities.ts` (pure, tested) — 3–32 characters, and **every form of
       every NFL team's name is reserved** (code, nickname, full name, normalized), per the
       owner's decision; player names are not. One new community per account per day, and
       the same language screen a post gets.
     - **Creation and moderation (the open questions, decided for v1):** anyone signed in can
       start one — the free, no-tier posture everywhere else. Moderation is the site's
       (mods and the admin delete anything, as today); a creator has no special powers yet —
       that is item 5 of the six-item batch below (scoped staff roles), unbuilt on purpose.
     - **Discovery, treated as core:** `/communities` is a searchable directory ranked by
       activity (posts this week) then members, with "Your communities" on top and "Start a
       community" right there; the left rail's **Communities panel** (yours, then popular,
       for every visitor) is the second tab the original rail ask described; a
       "💬 Communities" link sits in the header nav and the footer.
     - **Posting:** `CommunityPicker` is the third sibling beside the player and team pickers
       in both composers, and posting from `/c/[slug]` fixes that community, exactly like a
       player page fixes its player. Rows show a "c/slug" chip; the detail page's "back" goes
       to the community.
     - **API:** `GET/POST /api/v1/communities`, `GET /api/v1/communities/:slug`,
       `PUT /api/v1/communities/:slug/membership`; `communityId` on the two create routes.
     - **Not in v1:** community-scoped moderators/kicks (item 5), pinning inside a community
       (item 4 said it depends on this landing — now it can be a fourth `StaffPin` key when
       wanted), editing a community's name/description after creation, and deleting one.
     The original note, kept: Not player pages — this is a real
     subreddit-style feature that doesn't exist anywhere in the codebase today: any user can
     start a named community around an arbitrary interest, unrelated to any single player.
     **The owner's underlying reasoning (follow-up), worth keeping in mind while shaping the
     open questions below:** the value of a community feature is people finding others who
     share a specific interest — Reddit's whole draw is discovering the subreddits you
     enjoy, not just posting in ones you already know about. That weighs discovery (the
     "Discovery beyond 'popular'" question further down) as core to whether this feature
     actually works, not a nice-to-have polish item to defer — a communities feature nobody
     can find their way into is a communities feature that doesn't deliver what it's for. A
     bigger, mostly-undefined feature, closer in scope to Fantasy hosting (§9) or Moments
     (§14) than a UI tweak — needs its own real design pass before Opus builds it, not just
     this paragraph. Open questions worth settling first, none answered by the owner yet:
     - **Schema.** Presumably a `Community` (or similar) model — name/slug, description,
       creator, created date — and something that ties a `Thread` to a community the way
       `ThreadPlayer` ties one to players today. Does a thread belong to at most one
       community, or can it also carry player tags at the same time (a "Home Run lovers"
       post about a specific player, tagged both ways)? Does joining/subscribing exist as a
       concept (needed for a real "popular by members" signal), or is popularity purely
       activity-based like player trending already is?
     - **Posting into a community (owner, follow-up, with a second reference — r/nfl this
       time, a sport-wide community rather than a fandom or a team): mirror the existing
       tagging UX, don't invent a new one.** Two ways in, same shape as how player and team
       tags already work today: a **dropdown/picker to choose a community**, placed directly
       alongside the existing `PlayerTagPicker.tsx` and `TeamTagPicker.tsx` in the post form
       — a third sibling selector next to those two, not a replacement for either, and not
       tucked somewhere else in the layout — and **posting directly from a community's own
       page**, which should associate that community automatically the way starting a post
       from a player's own page already defaults that player without needing to re-pick it
       from the general form. Reusing the established pattern rather than a new one also
       answers half of the "does a thread carry both a community and player tags" question
       above: since the
       existing form already composes a title/body with a player-tag picker, adding a
       community selector alongside it (not instead of it) is the natural shape if a post
       is meant to be able to carry both at once.
     - **Creation and moderation.** Can any signed-in user create one (parallels the free,
       no-paid-tier posture elsewhere in this doc), or is there a threshold (Trusted+, like
       some identity marks)? Who moderates a community's content — the creator, site mods,
       both? This is new moderation surface beyond the existing global mod/admin model
       (Decision §6), not a drop-in reuse of it.
     - **Discovery beyond "popular."** A directory/search for communities, or is "Popular
       communities" (this sidebar tab) the only way to find one at first?
     - **Naming collision with the existing metaphor.** DESIGN_NOTES' own framing describes
       every *player* page as already functioning like a subreddit/community. Introducing a
       second, literal `Community` concept alongside that needs care so the two don't read
       as the same thing with different names — worth the owner explicitly stating how they
       relate (e.g., is a player page technically a special built-in community, or a wholly
       separate system that happens to share the metaphor?).
     - **Reference points given (owner, follow-up): r/FreeFolk (a Game of Thrones fan community —
       broad topic/fandom, not tied to one specific thing in the source material) and a team
       subreddit like r/nyjets.** Useful for calibrating scope and tone (large,
       meme-and-discussion-heavy, loosely moderated fan spaces — not a narrow utility
       feature), but the team example sharpens the naming-collision question right above it
       into something concrete: this app already has real, built `/teams/[teamId]` pages
       (Decision, §14 — `Team` rows, team tags, a `team-season:` seed kind). A "Jets
       community" along the r/nyjets model is exactly what a WaiverTag team page already
       is, in miniature. So same question as the player-page one, now with a real example
       forcing the answer: does a favorite team's existing page **become** its community
       (gain subscribing, its own moderators, its own pinned posts — item 4/5 in the
       six-item batch above are exactly this) rather than a user creating a *separate*
       "Jets" community alongside it? If users can also freely create their own team-themed
       community that competes with the built-in team page, that's a confusing duplicate
       namespace, not two options — worth the owner settling this specific case before
       design work starts, since it's the one place a reference example maps onto something
       that already exists rather than something purely new (a "Home Run lovers" community
       has no existing app equivalent to collide with; a Jets one does).
     - **Resolved (owner, follow-up): the two stay separate — team pages are not absorbed
       into Communities — but a community may never take a name that collides with an
       official team.** So no user-created "Jets" (or "New York Jets," or "NYJ") community
       alongside the real `/teams/NYJ` page; that name is reserved the moment a name is
       checked at creation. Validate against every form a team name takes in
       `src/lib/teams.ts`'s `TEAMS` list — the abbreviation (`id`, e.g. `"NYJ"`), the
       nickname alone (`"Jets"`), and the full name (`city + " " + nickname`, e.g.
       `"New York Jets"`) — normalized the same way existing uniqueness checks in this app
       already normalize names (`toNameKey`/`toUsernameKey`-style: case/spacing-insensitive),
       not a raw exact-string match, so "jets", "Jets ", and "JETS" are all still caught.
       Player names aren't part of this rule — only the 32 team names are reserved, since
       those are the only ones with a real, built page of their own to collide with.
     Once shaped, "Popular communities" itself is the easy part — same style of
     activity-ranked list as `getTrendingPlayers()` (`src/lib/queries/trending.ts:41`)
     already produces for players, just over the new `Community` rows instead.
  3. **Scoreboard and/or Chat — floated, not decided, not built.** The owner is explicit
     these are maybes for later, not part of this pass. Build the tab container so adding a
     tab later is cheap, but don't stub these two out now.

- **Post rows should preview the body text, cut off at the fold, not just the title —
  comments should get the same treatment (owner request, 2026-09-16; payload concern
  checked and settled same day) — BUILT 2026-09-16.** Exactly as decided below:
  `ThreadSummary.excerpt` is a Thread's full body (null for Moments, whose body is already
  the row), `ThreadRow` renders it under the title with `line-clamp-2` inside the same
  link, and the `threadSelect()` comment that said the body is dropped was rewritten. The
  profile's comment-history rows got `line-clamp-3`; `CommentList` (a thread's own
  comments) deliberately stays full-length, per the per-surface call below. API.md notes
  the new field. The original ask, kept: Today a regular Thread's row was
  (`ThreadRow.tsx:46-48`) is title only:
  ```
  <Link href={threadPath(thread)} className="block font-medium leading-snug hover:underline">
    {thread.title}
  </Link>
  ```
  There's no body preview because the body is deliberately kept out of list payloads —
  `threadSelect()`'s own comment says why (`queries/threads.ts:109-111`): "Fetched for every
  row because a Moment's body is its content; a Thread's body is dropped again in
  `toSummary`, so list payloads stay the size they were." (`ThreadSummary`, `queries/
  threads.ts:25-52`, has no body/excerpt field today — only `title`.)

  **Checked the actual size of that concern before deciding: it's negligible here.**
  `THREAD_BODY_MAX` is 5,000 characters, `COMMENT_BODY_MAX` 2,000 (`validation.ts:12-14`);
  the largest list size in the app is 50 rows. Worst case — every single row maxed out,
  which real posts never do — is ~250KB of raw text on a page that also already loads
  several player photos of comparable or greater size; text also compresses 70-80% over
  gzip/brotli in practice. **Decision: send the full body and clamp it visually
  (`line-clamp-2` or similar) rather than truncating server-side.** That's a straight
  reversal of the "drop the body" comment in `threadSelect()` — update that comment when
  this is built so it doesn't mislead the next reader — and matches "cut off what doesn't
  fit" literally, since line-clamp truncates to however much actually renders, not a fixed
  character count.
  - **Threads:** add `excerpt` (or just stop dropping `body`) to `ThreadSummary`, render it
    under the title in `ThreadRow.tsx` with `line-clamp-2`-ish styling.
  - **Comments — same ask, and further along than it looks.** `listUserComments()`
    (`queries/users.ts:143-157`) already selects the *full* `body`, and the profile's
    comment-history tab already renders all of it, completely untruncated
    (`u/[userId]/page.tsx:301`: `whitespace-pre-wrap`, no clamp at all) — so this one is a
    pure CSS fix, no query changes needed: add the same `line-clamp-N` treatment there.
    Worth checking whether any other comment listing (e.g. inside `CommentList.tsx`, for a
    thread's own comment section) should stay full-length rather than clamped — a comment
    read in its native thread context arguably shouldn't truncate the way a cross-thread
    history list should; that's a per-surface call, not a blanket rule.
  - **Moments are unaffected.** A Moment's body already *is* the row's content in full
    (`ThreadRow.tsx:36-44`, `thread.moment.body`) — this ask is about giving Threads
    (title + body) and comment-history rows the preview they currently lack.

- **Banner reposition control; PNG for the banner and avatar (owner request, 2026-09-16) —
  not built, and the PNG half may already be a non-issue.** Two asks, worth separating
  because they land very differently on the "how much work is this" scale:
  - **Repositioning the banner is a real, currently-missing feature.** Today
    `ProfileBanner.tsx:26` renders the image with `object-cover` and the browser's default
    centering (`object-position: 50% 50%`) — there's no stored position anywhere (`User`
    has no `bannerPosition`/`bannerOffsetY` column) and no control to set one. Building this
    means: a stored offset (most banners are wide-and-short, so in practice this is usually
    just a vertical percentage, not full 2D positioning — worth confirming that's enough
    before building 2D), an editing control on the profile settings page (the common pattern,
    Twitter/X-style, is drag-to-reposition inside the fixed-height crop window, save one
    number), and rendering with that value as `object-position` instead of the default. Exact
    control mechanics (drag vs. a slider) are a small UX call left to whoever builds it.
  - **PNG likely already works — worth confirming what's actually being asked for.** Both
    `avatarUrl` and `bannerUrl` are pasted links, not uploaded files
    (`ProfileBanner.tsx:3-5`'s own comment: "A pasted link"; `updateProfileSchema` in
    `validation.ts:114-119` uses `imageLinkSchema`, which only checks `https://` + a length
    cap — `validation.ts:104-111` — no format/extension restriction at all). A link to a
    `.png` renders exactly the same as a `.jpg` through a plain `<img>` tag today, so if the
    ask is literally "let me use a PNG," there's nothing to build. What's more likely
    actually wanted — worth asking the owner before Opus builds the wrong thing, same as the
    Analyst/Agent and Communities/player-page mixups earlier in this section — is **real
    file upload** (pick an image from your device) rather than needing it already hosted
    somewhere else with a link first. That's a materially bigger feature: there's no
    upload/storage pipeline for avatar or banner images anywhere in the codebase today (only
    Moments have anything upload-adjacent, and even `src/lib/media.ts`'s allowlist is a
    validator over URLs, not a file-storage mechanism) — building real uploads means picking
    a storage provider (Vercel Blob is the natural fit given the rest of the stack), an
    upload endpoint, and probably server-side resizing so a phone photo doesn't ship at full
    resolution. Confirm which of these two is actually wanted; they're not the same ask.

- **A right-edge counterpart to the rail: live scoreboard on top, standings below (owner
  request, 2026-09-16) — BUILT 2026-09-16, with two refinements from the owner the same
  day.** How each point below was resolved:
  - **The rule conflict:** resolved exactly as suggested — one architecture, two mirrored
    instances. The chrome moved into `src/components/rail/RailShell.tsx` (`side`, `layout`,
    a list of `RailPanel`s); `SideRailClient` composes a left shell (`layout="tabs"`, one
    roster panel per fantasy team) and a right shell (`layout="stack"`). The CLAUDE.md rule
    now reads "never a third shell". Both sides share the same responsive shape (persistent
    from `2xl`, dock + drawer from `lg`), the right one anchored to the right of the column
    (`right: calc(50vw − 45.5rem)`) and its dock on the right edge.
  - **Composition:** two stacked cards, as specified, each `flex-1 min-h-0` inside the same
    `top-[4.5rem]`–`bottom-4` footprint the roster card uses, so the pair splits the height
    evenly and scrolls internally; a visitor with only the scoreboard gets it full height.
    Width stays 320px.
  - **Scoreboard:** built on the good find. `fetchWeekScoreboard()` in `src/lib/espn.ts` now
    also reads ESPN's live `state` ("pre"/"in"/"post") and `shortDetail` ("10:32 - 3rd",
    "Final") — `fetchWeekSchedule()` is derived from it, so the nightly sync is unchanged.
    `getScoreboard()` (`src/lib/queries/scoreboard.ts`) picks the current NFL week
    (`currentNflWeek()`, pure, tested), reads that week's `NflGame` rows, and while any game
    is inside its window refreshes them from ESPN — throttled to once per 30 s per server
    instance however many people are looking — and writes changed scores back to
    `NflGame`, so team records and pages see finals without waiting for the nightly job.
    The panel polls every 30 s while live, every 2 min otherwise. **Every game this week**,
    not just games with a rostered player: the scoreboard is the NFL's public one, so
    every visitor gets the card, signed in or not (a Reddit-style "what's on" widget);
    filtering to "your" games would be a small follow-up if wanted.
  - **Standings — the owner redirected this (same day): not the fantasy league's table,
    the records and *seeding* of your favourite NFL teams.** Built as the "Your teams"
    card: each favourite's record, its playoff seed in the conference (#1–#7: the four
    division winners in record order, then three wild cards) or its conference rank
    outside the field, its division place, and its next game. `conferenceSeeding()` in
    `src/lib/teams.ts` is pure and tested; it orders by winning percentage, then wins, then
    name — **not** the NFL's full tiebreaker procedure (head-to-head, division record…),
    which the card says in a footnote. The note above that "no team win/loss is tracked
    anywhere" was stale: records have been computed from `NflGame` since the team pages
    shipped. **Also at the owner's request: an "+ Add team" control on the card** (filters
    the 32 teams, picking one favourites it through `toggleFavoriteTeam`, the same action
    as the team page's star) and a hover-revealed × on each row to drop one — so the card
    is self-sufficient, no trip to /teams needed. Routes: `GET /api/rail/scoreboard`
    (public) and `GET /api/rail/favorites` (signed in), website-only like the rest of
    `/api/rail`.
  The original ask, kept for context: One rule conflict to resolve, one genuinely good find.
  - **Conflict with an existing rule, worth resolving explicitly rather than picking
    silently.** The convention written for the left rail says "never a second rail" —
    meaning don't fork the tab/panel system into a second, divergent one. "Duplicated to
    the right" is exactly a second rail in the literal sense. Read charitably, that rule was
    written when the only known need was "more tabs for the left side," not "something on
    the other edge entirely" — so the sensible resolution is to treat this as *one*
    rail architecture rendered as two mirrored instances (left and right), not a fork: same
    `RailTab`-style discriminated union, same responsive shell (persistent card from `2xl`,
    icon dock + drawer from `lg` to `2xl`, per `SideRailClient.tsx`'s own comment), just
    anchored to the right of the content column instead of the left. Whether that's
    literally the same component parameterized by a `side` prop or a sibling component
    sharing the same panel-registration pattern is an implementation detail; the point to
    settle with the owner is that this is an intentional *second instance* of the pattern,
    not a violation of the rule that pattern was protecting.
  - **Composition is different from the left rail, worth being precise about.** The left
    rail is one card with a badge-switcher between per-team tabs. This ask reads as **two
    separate stacked cards** on the right — Scoreboard on top, Standings below it — not one
    card with an internal switcher between "Scoreboard" and "Standings." Build it as two
    panels stacked in the right margin, each its own card, not a tabbed pair.
  - **Sizing (owner, same day; refined twice — height, not width, and the reason is that
    both cards need to fit together).** The roster panel stretches to fill the whole
    available vertical space (`top-[4.5rem]` to `bottom-4`, `SideRailClient.tsx:98`); the
    point of making Scoreboard and Standings shorter is so the two of them **stacked
    together stay within that same vertical footprint**, rather than each growing to fit
    its content independently and the pair overflowing past where the roster panel ends.
    In practice that likely means each card gets its own bounded height (roughly splitting
    the available space) with internal scrolling for whatever doesn't fit — the same
    `overflow-y-auto` treatment the roster panel's own list already uses — rather than the
    page growing taller than the rail itself. Width stays whatever the shared shell already
    uses (320px today) so the three cards still line up as a tidy column; the exact height
    split between the two is an implementation call, not specified further here.
  - **Scoreboard — good news, this is more buildable than the projections/live-stats gaps
    elsewhere in this doc, not blocked by the same "no money spent" constraint.** Real,
    live-updating game scores (not player-level stats) are a coarser thing than what's
    blocked: `NflGame` (`schema.prisma:1053-1066`) already has `homeScore`/`awayScore`
    columns, and `fetchWeekSchedule()` (`src/lib/espn.ts:73,103`) already pulls them from
    ESPN's free public scoreboard endpoint — the same one many hobby scoreboards run on,
    and it does update during live play, not just at final. Today that sync only runs once
    a day (alongside the player sync), which is fine for a schedule but not for "live" —
    building this tab mostly means polling that same endpoint on a short interval during
    live windows, the same pattern the roster panel already uses (`LIVE_REFRESH_MS`,
    `SideRailClient.tsx:29,155`), not sourcing new data from nowhere. Worth deciding: every
    game this week, or just games involving a rostered/tracked player (closer to the
    rail's existing "your stuff" framing)?
  - **Standings — likely means the active fantasy league's standings, worth confirming.**
    Two real readings: (a) the fantasy league's own standings for whichever team-tab is
    active — buildable today, reusing the existing standings engine
    (`src/lib/fantasy/*`, deterministic tiebreaks, Decision §9) and the `/fantasy/
    {league}/{year}` standings page's data, just condensed into a card; or (b) real NFL
    division/conference standings — not buildable from anything in the schema today (no
    team win/loss is tracked anywhere; `Team`, `schema.prisma`, has none). Given the rail is
    entirely "your fantasy team(s)" in scope today, (a) is the natural fit and the cheap
    build; (b) is a real, separate feature (new data + modeling) if that's actually what's
    wanted. Same as the Scoreboard/Communities/Analyst mixups earlier in this section:
    confirm before building rather than guessing past it a fourth time.

- **Add/remove-from-team toggle directly on search results (owner request, 2026-09-16) —
  BUILT 2026-09-16, to the spec below.** `RosterToggle` (`src/components/RosterToggle.tsx`)
  is the compact "+ Add" / "✓ On team" pill: `toggleRosterPlayer` with optimistic state, no
  navigation on success, `/welcome?next=…` when signed out, and a three-second "Full" state
  in place of the error line there is no room for. In the header dropdown each player row
  is now a row button (→ profile) with the toggle as a *sibling* control — a button inside
  a button is invalid HTML, so the row was restructured rather than nested; the wrapper
  swallows mousedown so the input keeps focus and the dropdown stays open through the
  click. The same pill sits beside each player on the /search results page. Plumbing:
  `searchSite()` returns `rosteredIds` for the viewer and `/api/search` puts `onRoster` on
  each player plus a top-level `signedIn`. The original ask, kept: So people can add a player to their team straight from the search dropdown
  without opening the profile page first. Fully specified after a few follow-ups, worth
  restating as one clear spec since it came in pieces:
  - This is the free watchlist roster (Decision §4 — `RosterEntry`, "My team"), not a
    fantasy league roster; search is global and fantasy hosting is still staff-only, so
    that's the only "team" this could sensibly mean. Flagging it anyway rather than
    assuming silently, per this section's own habit.
  - Each player row in the search dropdown (`SearchBox.tsx:106-118`) gets a button that
    reads "+ Add" or "✓ On team" depending on current membership, and toggles either way —
    exactly `RosterButton.tsx`'s existing add/remove pattern (`toggleRosterPlayer`,
    optimistic local state, no navigation on success), reused rather than reinvented.
  - **Explicitly must not redirect to the profile page** — the whole point is avoiding a
    trip there. `RosterButton.tsx` already behaves this way (it only navigates if the
    visitor isn't signed in, to `/welcome?next=...`, which is fine and should carry over
    unchanged) — the new button should match that, not introduce a new redirect.
  - **Clicking the rest of the row should still go to the player's profile, unchanged** —
    the owner was explicit that's still a needed option, not something this replaces. Today
    the whole row is one `onSelect` button (`SearchBox.tsx:108-116`); adding an inner button
    means giving it its own click handler (stop the event from bubbling to the row's
    `onSelect`) so both coexist — click the row body → profile page, click the new button →
    toggle team membership in place.
  - **Plumbing gap:** `/api/search`'s player results don't currently say whether the viewer
    already has that player on their team, so the button doesn't know its starting state.
    That needs adding to whatever `searchSite()`/the player suggestion shape returns for a
    signed-in viewer (parallel to how other viewer-scoped flags already ride along on
    similar list shapes elsewhere in the app, e.g. `ThreadSummary.viewerVote`).
  - Signed-out visitors: same fallback as `RosterButton.tsx` today, a click sends them to
    `/welcome?next=...` rather than silently failing.

- **Header button positions shouldn't shift by role — reserve the space, don't remove the
  element (owner request, 2026-09-16) — BUILT 2026-09-16, with one deliberate change to
  the fix below.** The space is reserved, but **not** by keeping the staff links in the DOM
  as `invisible` elements: the owner ruled that out the same day (no hidden staff controls
  in a member's page, however inert). Instead `UserMenu`'s desktop row has three
  fixed-width *slots* — view-as, Mods, Fantasy mode — that hold the real control for
  staff and an empty, `aria-hidden` `<span>` of the same size for everyone else: nothing
  to read, focus, follow or discover. Widths are pinned to the admin's own controls (116 /
  64 / 116px, measured), so the admin's header — which the owner had signed off on — is
  unchanged, and a member's row is the same width as the admin's; the view-as box gets a
  `min-w` rather than a fixed width so a moderator's longer label never clips. The
  `ViewAsSwitch` question below was checked: it did return `null` for a non-staff viewer,
  and it is covered by the same slot. "Finish setup" stays conditional — it reflects an
  account's state, not a role, and disappears once the account is set up. Phone menu
  untouched, as scoped. The original note, kept: The owner likes where the universal buttons sit
  (bell, avatar/username + badges, sign out) and specifically doesn't want the search bar
  dragged around by role. Root cause: `UserMenu.tsx:50-59` and `:60-71` conditionally
  render the "🛠 Mods" and "🏈 Fantasy mode" links with `{isStaff && (...)}` — normal JSX
  omission, which removes the element from the flex row entirely rather than hiding it in
  place. Since `SiteHeader.tsx` groups `SearchBox` and `UserMenu` together under `ml-auto`
  (this section, header redesign entry above), `UserMenu`'s total width changes with role —
  wider for staff (two extra links), narrower for everyone else — and because the pair is
  right-anchored as a group, that width change visibly shifts where `SearchBox` sits. This
  is exactly backwards from a stable layout: the buttons *everyone* has should be fixed,
  and the ones only some people have should vanish without moving anything else.
  **Fix: reserve the space instead of omitting the element.** Keep the "🛠 Mods" and
  "🏈 Fantasy mode" links in the DOM unconditionally, and toggle `invisible` (Tailwind's
  visibility-only hide, which keeps the layout box) rather than conditionally rendering
  them — non-staff sees the exact same header shape as staff, just with those two slots
  blank, so the bell/avatar/sign-out cluster and the search bar never move regardless of
  role. Needs `aria-hidden="true"` and `tabIndex={-1}` alongside `invisible` for a
  non-staff viewer, since `invisible` alone still leaves an element keyboard-focusable and
  visible to screen readers — an invisible button someone can still Tab into is worse than
  the current behavior, not better.
  **Worth checking:** `ViewAsSwitch` (`UserMenu.tsx:49`) is rendered unconditionally
  already — if it internally returns `null` for a viewer with no lower role to switch to
  (rather than an invisible-but-space-holding placeholder), it has the exact same
  space-collapsing problem and needs the same treatment; not confirmed here since that
  component wasn't read for this note.
  **Scope: the desktop row only (`UserMenu.tsx:48-98`), not the phone dropdown
  (`PhoneMenu`, `UserMenu.tsx:122-171`).** A vertical dropdown list doesn't have a "things
  shift position in a row" problem the same way a horizontal bar does, and blank reserved
  gaps in a dropdown menu would look like a bug rather than fix one — the phone menu's
  existing conditional rendering is fine as-is unless told otherwise.

  **Gap the above fix didn't cover (owner, follow-up) — a second, separate Fantasy link
  still varies the header's width for non-staff.** The header has since been rebuilt as a
  three-zone layout (logo+nav left, search centered in whatever room is left, account
  cluster right — `SiteHeader.tsx`'s own comment: "the bar... centres itself in whatever
  the two clusters leave over"), which means a *left*-cluster width change shifts the
  centered search box too, not just a right-cluster one. And there is exactly such a
  left-cluster variable: `SiteHeader.tsx:39`, `{demoLink && <NavLink href="/fantasy">🏟️
  Fantasy</NavLink>}` — a plain, non-reserved link shown to a signed-in-or-not non-staff
  visitor only when a public showcase league exists (`demoLink = !canModerate(user) &&
  demo !== null`, `SiteHeader.tsx:25`). That's a second, structurally different "Fantasy"
  entry point from staff's reserved-slot one in `UserMenu` (`FANTASY_SLOT`,
  `UserMenu.tsx:71-82,122`), living in a different cluster, unreserved, so its
  presence/absence still moves the centered search box exactly the way the original fix
  was meant to prevent.
  **Fix: fold it into the existing reserved slot instead of a separate left-cluster
  link.** For a non-staff visitor, `FANTASY_SLOT` should show "🏟️ Fantasy" → `/fantasy`
  (today's demo-link behavior) when a showcase league exists, and stay the blank spacer
  otherwise — the same slot staff's "🏈 Fantasy mode" already occupies, just different
  content depending on role, never a different position. `SiteHeader.tsx`'s separate
  `demoLink`/`NavLink` should go away once this moves, since it becomes redundant and is
  the actual source of the remaining shift. This means `UserMenu` needs the demo-league
  fact passed down to it (today only `SiteHeader` knows it, via `showcaseLeagueId()`) —
  a new prop, not a new query.

  **Superseded (owner, follow-up, 2026-09-17) — both the slot fix above and the gap fix
  just above it were overtaken by a better architecture, and the slots should now be
  removed rather than extended.** What actually got built is `HeaderLayout`
  (`src/components/HeaderLayout.tsx`): it *measures* the left and right edge clusters live
  (`ResizeObserver` on `leftRef`/`rightRef`) and sizes/positions the centered search bar
  from their real widths, rather than relying on either cluster having a fixed width. The
  owner confirmed this centering is exactly right and should stay untouched. But it also
  means `UserMenu`'s slot system (`VIEW_AS_SLOT`, `MODS_SLOT`, `FANTASY_SLOT`, the
  `Slot` placeholder — `UserMenu.tsx:52-82,116-128`) is now solving a problem that no
  longer exists at that layer: `HeaderLayout` already keeps the bar centered no matter
  what width `UserMenu` renders at, staff or not. The demo-league fold-in above is also
  moot — `SiteHeader.tsx` already places that link as a normal `navLeft` item (its own
  icon, 🏟️, distinct from staff's 🏈 "Fantasy mode" inside `UserMenu` — **keep those two
  icons different, not unified**), which works fine under the new measurement-based
  layout and needs no further change.
  **What to actually do: strip `UserMenu`'s slot system back to plain conditional
  rendering** — `{isStaff && <Link>...}` for Mods and Fantasy mode, `{canViewAs &&
  <ViewAsSwitch .../>}` for the view-as switch, no `Slot` spacers, no fixed/min widths.
  This is what "the other buttons should go back to their old style" means concretely:
  the forced pixel widths (116px / 64px / 116px, `UserMenu.tsx:119-122`) are why they look
  different now, and removing them restores natural button sizing for everyone, which is
  strictly simpler code than what's there today, not a trade-off against anything.
  **This also very likely explains a second, related complaint (owner, same follow-up):
  the flanking nav links (Fantasy/Teams left, Communities/League Winner right of the
  bar — placement itself confirmed correct, don't change it) are rendering compact
  (icon-only, no label) more than expected.** `HeaderLayout` drops nav labels below a
  measured threshold (`COMPACT_BELOW = 760`, `HeaderLayout.tsx:28,48`) computed from the
  space left after both edge clusters. Today, even a signed-in *non-staff* visitor's right
  cluster carries ~296px of pure invisible spacer (`116+64+116`) on top of their actual
  bell/avatar/sign-out content — width that directly shrinks the measured `centre` value
  and pushes `compact` to trigger at wider windows than it otherwise would. Removing the
  slots (above) frees exactly that width back up, which should raise `centre` and make
  compact mode trigger less often — very plausibly resolving this on its own. Flagging it
  as "should very plausibly fix it" rather than "will fix it," since this wasn't verified
  by running the app: if nav links still go compact too eagerly after the slots are gone,
  `COMPACT_BELOW` (`HeaderLayout.tsx:28`) is the number to revisit next.

  **BUILT 2026-09-17, then reshaped the same day by the owner watching it on the dev
  server.** The slots went as written — plain conditional rendering, no spacers, no fixed
  widths, `ViewAsSwitch` lost its `className` prop. The measurement then showed the
  compact-nav complaint was *not* the spacers: for the admin (the owner) the right cluster
  held real controls (~535px), and `HeaderLayout`'s symmetric rule (`centre = inner − 2 ×
  the wider cluster`) doubled that, so the links were icon-only at every width — the
  container caps at 1536px — and at 1280px the cluster overlapped the bar. Two changes fix
  it, both the owner's calls:
  - **One header shape for every tier ("all tiers have that setup").** The account cluster
    is now the same row for everyone — bell, name, sign out — with one staff addition, the
    view-as switch, at its outer end *right beside the bell*, so the buttons everyone has
    sit in the same spot whatever the role (the cluster is right-anchored; staff-only
    things go on the outside). "🛠 Mods" moved out of the cluster into the header's left
    group, ahead of Fantasy — between the tagline and the Fantasy link, as asked — built
    server-side in `SiteHeader` for moderators and admins only, so it is absent from
    everyone else's page rather than hidden. The separate "🏈 Fantasy mode" link is gone:
    the one "🏟️ Fantasy" link serves everyone (staff → hosting, others → the demo when
    there is one), which retires the "keep the two icons different" note — there is only
    one icon now. Nav links show `aria-current` and light up for the section you're in.
  - **Labels are decided per side, from real widths, not a constant.** `COMPACT_BELOW` is
    gone. `HeaderLayout` remembers each nav group's width *with labels* (the first render
    always shows them) and keeps that side's labels as long as the group plus at least the
    minimum bar (160px) fit between its cluster and the centreline; only the crowded side
    drops to icons, so a long username or "Finish setup" on the right never costs the left
    group its labels. The remembered width is what stops a group that just lost its
    labels from flipping straight back. The bar is still exactly centred and still sized
    from the tighter side (160–480px). Measured on the dev server: at 1536px+ the admin
    now gets full labels on both sides with a ~300px bar; a member at 1280px keeps labels
    on the left and icons on the right; the phone strip is unchanged.
  - **The view-as list reads down the ladder — admin (you), mod, trusted, user** (owner).

- **Trusted is a preview tier, not a moderation tier (owner, 2026-09-17, in a run of
  follow-ups: "remove the mods page from trusted" → "trusted should not have pinning
  capabilities" → "Trusted should strictly be for viewing developmental features that need
  user feedback"; it may still pin on its own profile) — BUILT 2026-09-17.** The ladder is
  now `USER 0 · TRUSTED 1 · MODERATOR 2 · ADMIN 3` (`permissions.ts`), which is the whole
  change, because nearly every rule is "outrank": a trusted member no longer moderates
  (no mod room, no staff pins, no deleting others' posts, no suspending — a moderator can
  suspend *them*), no longer makes or unmakes moderators (`canSetRole` is the admin's
  alone; the "trusted may appoint mods" special case is deleted), and no longer grants the
  identity marks (`canGrantBadge` is admin-only — a tester doesn't vouch for who someone
  is). "View as" follows the ladder: admin → mod, trusted, user; mod → trusted, user;
  trusted → user. Profile pins are unchanged — any author pins their own posts to their
  own profile, so trusted keeps that. What the role *is* for has a name: `canPreview(actor)`
  (trusted and up) is the gate for a feature in development that wants feedback before it
  opens to everyone. Nothing uses it yet — fantasy hosting is still the staff preview
  (`fantasy/gate.ts`, `canModerate`), and opening its read-only pages to trusted members
  is a one-line switch there once the owner wants their feedback on it. Cosmetics followed:
  trusted's mark is now a **silver shield**, not a crown — the owner liked the silver crown
  with gold tips but it made a moderator look the lower of the two, and a different shape
  keeps testers off the crown ladder altogether (admin gold crown, moderator silver crown
  as before); `/mods/staff` lists admins, moderators, then trusted with a blurb saying what
  the role is. Trusted rows are still listed there — they
  are the owner's picks, even if they are not staff.
- **Rename the homepage "Your team" section to "Your players" (owner request, 2026-09-16) —
  BUILT 2026-09-16, internals included.** Visible copy: the homepage heading, "edit players"
  / "add players", the profile tab ("Players"), the roster editor heading, the alerts
  subject ("all my players"), the player-page button ("+ Add to my players"), the search
  pill ("+ Add" / "✓ Added"), the privacy and welcome copy, and "added by N" on a player
  page in place of "on N teams". Internals: `TeamFeed` → `PlayersFeed`, `TeamTab` →
  `PlayersTab`, `?tab=team` → `?tab=players` (the old value is still accepted and mapped,
  one line, so a bookmark keeps working), and the API's `tab=team` → `tab=players` with the
  response key `players` (`team` accepted as an alias; API.md updated). Left alone on
  purpose: the `"team"` string in `NotificationRule.playerKey` (stored data — renaming it
  is a migration, and it is invisible), `RosterEntry`, and the two other "team[s]" surfaces
  this note says not to touch. The original note, kept: Reasoning: the left rail now shows an actual fantasy roster (this section),
  so "team" reads as a name already spoken for elsewhere on the same page; and the
  watchlist this homepage section is actually built on (Decision §4 — up to 30 manually
  picked players) is realistically going to hold a handful of favorites for most people,
  not a full 30-player "team" — "Your players" matches that lighter, more likely usage.
  **What to touch:** `(home)/page.tsx:253` (`<h2>Your team</h2>`) and the link text at
  `:255` ("edit team" / "build your team" → presumably "edit players" / "add players," or
  similar — exact wording not dictated here). The empty-state copy at `:263` ("Add the
  players you've got…") is already player-centric and needs no change.
  **Resolved (owner, same day): rename the internals too, not just the visible copy.**
  `TeamFeed` (component), the `?tab=team` query param on `/u/[userId]`, and any matching
  variable/id names should all move to "players" wording, not just the `<h2>` and link
  text. Reasoning: the app already has three overloaded "team" concepts (see below), so
  leaving internal names mismatched with the visible label is the kind of small
  inconsistency that compounds into real confusion for whoever touches this code next. The
  "safer diff" concern (breaking a bookmarked `?tab=team` link) doesn't carry much weight
  pre-launch, when there's no real base of external links depending on that exact URL
  shape yet — and this is presentation-layer only, no schema involved (the underlying model
  is already `RosterEntry`, not `Team`), so it's a cheap rename, not a migration.
  **Don't confuse with, or accidentally touch:** `/teams/page.tsx:32` (`<h2>Your teams</h2>`,
  plural — that's the *fantasy* leagues list, an unrelated page) and the rail's own roster
  panel (also "your fantasy team," a third, separate surface). Three different "team[s]"
  labels already coexist across the app for three different things; this request is
  specifically about the homepage watchlist section, not the other two.
  **The deeper reasoning (owner, same day) — this is a statement about what this section
  should stay, not just what it's called.** Someone can be on several *fantasy* teams
  (multiple leagues), and even if this homepage section ever grew a similar per-team
  switcher, showing every player from every team combined in one place would be cluttered
  and work against the feature's whole point. So this isn't only a rename: it's deciding
  that this section stays a single flat list of favorite players, full stop — never a
  team-grouped or team-switchable view the way the rail is. "Your players" is the more
  durable name because it describes what the feature actually is and should keep being,
  not just what today's build happens to look like.

- **@-mentions between users (owner request, 2026-09-16) — BUILT 2026-09-16, along the
  lines below.** Migration `20260916170000_mentions`: `ThreadMention` and `CommentMention`
  (`userId` + `handle`, the token as typed) mirror `ThreadPlayer`, and `MENTION` joined the
  `NotificationRuleType` enum as a delivered-only type (never a rule anyone sets — the
  settings UI and the rule validator exclude it). **How a mention works:** the composer
  (`MentionTextarea`, now the textarea in the thread, moment and comment forms) offers
  suggestions from `/api/search` after "@" + two letters and inserts the token
  `@Their_Name` (spaces become underscores; `toUsernameKey()` ignores them, so the token
  still resolves). At write time `createThreadFor`/`createMomentFor`/`createCommentFor`
  extract the tokens (`src/lib/mentions.ts`, pure, tested — word boundaries, emails
  ignored, trailing punctuation dropped), resolve them by username key, cap them at
  `MENTION_MAX = 5`, store the join rows, and `notifyMentions()` delivers to everyone named
  except the author. A token nobody matches just stays text. **Rendering:** `MentionText`
  turns stored handles into `UserLink`s showing each account's *current* username (a
  renamed account stays the same person; a reused handle can't be hijacked because the
  join holds the id) — on the thread page, moment page, comment list and the profile's
  comment history; inside list rows (which are links themselves) mentions are only marked.
  **The limit question:** anyone can @ anyone, as everywhere; the brakes are the per-post
  cap of five, the existing posting cooldowns and the language filter, and no notification
  for naming yourself. A block/mute list would hook into `resolveMentions()` if that ever
  becomes a problem. `reinstateFlagged()` (a moderator restoring blocked text) doesn't
  resolve mentions — reinstated text is rare and a mention there would notify late.
  The original note, kept: Nothing exists here today — no parsing, no notification kind, no
  storage. Closest existing analogs to follow rather than invent fresh:
  - **Store resolved references, not raw text — same reasoning as player tags.** The app
    already solved "reference another entity from inside free text" once, for players:
    `PlayerTagPicker.tsx` is a type-to-search, pick-from-a-list control, and the result is
    stored as a resolved id (`ThreadPlayer`/`ThreadTeam`), never inferred by re-scanning
    text for a name match at render time. Mentions should work the same way — a picker that
    resolves to a `userId`, stored in a new join (`ThreadMention`/`CommentMention`,
    parallel shape to `ThreadPlayer`), not literal `@username` text matched later. This
    matters more here than it did for players: `username` is user-editable
    (`updateProfileSchema`, `validation.ts`), so text-matching a stored `@oldname` would
    break silently after a rename, or worse, silently point at a *different* person if that
    old handle gets reused later (`usernameKey` is unique but not permanently reserved).
    Resolving to an id at write time and rendering the *current* username at read time
    avoids both failure modes.
  - **Needs a new notification kind, and it behaves differently from the existing ones.**
    Every rule kind today (`NEW_THREAD`, `INJURY_UPDATE`, `TRENDING`, `COMMENTS_OVER n`,
    `SCORE_OVER n` — Decision §5) is something a user opts into per player or for their
    team via `NotificationRule`. A mention is the opposite shape: it's not a standing
    subscription, it's "this specific person was named in this specific post/comment,"
    which should probably notify regardless of any configured rule (matching how mentions
    work everywhere else) rather than needing the mentioned person to have pre-configured
    anything. Fits the existing dispatcher (`src/lib/notifications/dispatch.ts` — new
    thread/comment/vote/seed are the four call sites today; resolving mentions at
    thread/comment creation would be a fifth), just not the same rule-matching path the
    other four use.
  - **Rendering:** a mention in a rendered body should link to the mentioned profile —
    `UserLink` (`src/components/UserLink.tsx`) is already the standard component for that,
    per CLAUDE.md's own convention ("never a bare `<Link href="/u/…">`").
  - **Not specified here, left for whoever builds it:** whether mentioning someone who
    isn't in the conversation is unrestricted (anyone can @ anyone) or has some limit to
    discourage spam/harassment (e.g. only people who've interacted, or a per-post cap on
    how many mentions one post can carry) — worth a beat of thought given this is a
    harassment vector on every platform that has it, not called out by the owner but worth
    at least a conscious decision rather than an oversight.

- **Staff can see who voted for which poll option (owner request, 2026-09-16) — BUILT
  2026-09-16 exactly as below.** `getPollVoters(pollId)` in `queries/threads.ts` (option →
  voters, id + username + avatar), reached only through the `revealPollVoters` Server Action
  which checks `canModerate()` first; `PollCard` shows a "🛠 Who voted (staff only)" link
  under the poll when `ThreadView` passes `canReveal` (itself `canModerate(user)`), and the
  names go through `UserLink`. Regular users see the aggregate they always did. The
  original note, kept: mostly a query/UI feature, not a schema change; data already exists. `PollVote`
  (`schema.prisma:540-550`) already stores `userId` per vote — it always has, since "one
  vote per person, changeable" (the poll feature's own spec) requires knowing who voted to
  enforce that. Nothing needs migrating. What's actually missing: every read path
  (`toPollView()`, `queries/threads.ts:192-195`) collapses votes down to an aggregate count
  per option (`PollView.options[].votes: number`) and the viewer's own pick
  (`viewerOptionId`) — nobody, staff included, can currently see the full per-voter
  breakdown anywhere. Reasoning given: support cases where a user needs help and proof of
  who voted for what is genuinely necessary, not idle curiosity — this is a
  moderation/support tool, not a public feature; regular users should keep seeing only the
  aggregate they see today.
  - **Build it as a staff-only reveal on the existing poll display, gated by
    `canModerate()`** (`src/lib/permissions.ts:23`) — the same pattern already used for
    every other staff-only affordance on regular content (`ModerationControls.tsx`,
    `DeleteButton`, etc.), not a new page. A moderator looking at the thread a poll lives on
    is already the natural place to need this; no separate lookup tool required.
  - **New query needed:** something like `getPollVoters(pollId)` returning each option
    alongside the list of users who picked it (id + username, so it can go through
    `UserLink`) — a straightforward join over `PollVote`/`User`, gated at the query or the
    calling Server Action/route so a non-staff request can't reach it even if someone finds
    the endpoint.

- **League Hub should be the current-season dashboard; most of today's Hub belongs in
  History instead (owner request, 2026-09-16) — BUILT 2026-09-16, then reshaped the same
  day to the owner's ESPN-style brief: scoreboard and standings side by side on top,
  recent activity underneath.** History is a real route now, `/fantasy/{league}/history`:
  Seasons and All-time (table, champions line, head-to-head, notable games, "Add a past
  season") moved there verbatim, and `LeagueNav`'s History tab points at it. The Hub keeps
  its header and Franchises and is otherwise this season's page:
  - **Top, split in two (stacked on a phone):** left, an **in-league scoreboard** — the
    week being played (or the last one once the season is over), each game as two team
    lines with scores ("—" until scored), the viewer's own game marked, a box-score link per
    game and "Full scoreboard →"; right, the **standings** with W-L-T and **GB** (games
    behind the leader — the baseball formula, a tie counting half each way;
    `gamesBehind()`/`formatGamesBehind()` in `src/lib/fantasy/standings.ts`, tested), the
    playoff line marked in accent, and "Full standings →".
  - **Below: recent activity** — waiver and free-agent pickups and trades (completed or
    pending), newest first, from `listLeagueActivity()`. Drafted players aren't activity,
    a traded player shows through the trade rather than his roster row, and drops don't
    show because nothing records them (a full transaction log stays future scope, as the
    `FantasyRosterEntry` comment already says). Scored weeks carry no timestamp, so they
    live on the scoreboard, not in the feed.
  - **The overlap call:** the Hub is the at-a-glance page; the Standings tab keeps the full
    table (PF/PA, streaks, next/last games) and the commissioner's controls, and serves any
    year. GB is the figure only the Hub shows.
  The original note, kept: explicitly "if there is time," lower priority than
  everything else in this section, and more a design review than a fixed spec. The owner's read: the page looks great, but what it's showing isn't what a "Hub"
  should show — everything except Franchises feels like it belongs somewhere else, and the
  Hub itself should be where you go for *this season's* live picture: standings, seeding,
  points for/against, etc.
  **Current structure, precisely, since it's a bit different from what "Hub" and "History"
  as separate nav items suggests:** `/fantasy/{league}/page.tsx` (the Hub) renders three
  sections top to bottom — **Seasons** (a list linking into each year), **All-time**
  (career stats table, head-to-head grid, notable games — `page.tsx:110-234`), and
  **Franchises** (`page.tsx:236-261`). **"History" in `LeagueNav.tsx:67` isn't a separate
  page at all** — it's `${base}#history`, an anchor link that scrolls down to the All-time
  section on this *same* Hub page. So "move most of it to History" isn't a content move
  between two existing tabs, it's turning History into an actual separate route for the
  first time — Seasons and All-time would move to a new page (e.g.
  `/fantasy/{league}/history`), `LeagueNav.tsx`'s History link would point there instead of
  an anchor, and Hub would keep only Franchises plus whatever new current-season content
  gets added.
  **Real overlap to be aware of before building: the Standings tab already shows most of
  the requested figures.** `/fantasy/{league}/{year}/page.tsx` (nav label "Standings") is a
  per-season table with W-L(-T), **PF, PA**, and streak per team
  (`[year]/page.tsx:82-138`), plus the commissioner's run-the-season panel — i.e. points
  forward and points against, specifically called out in the request, are already a
  full tab elsewhere. Only **seeding** looks like a genuinely new figure not shown anywhere
  today. Worth Opus's own judgment call rather than a rule laid down here: does Hub become
  a condensed summary of the current season (record/seed at a glance, linking to the full
  Standings tab for detail), or does something about Standings-vs-Hub actually get
  reconciled so the same numbers aren't presented twice in two different places under two
  different nav labels? Not resolved in this note on purpose — this whole item is a "take a
  look and use judgment" ask, not a locked spec, per how the owner framed it.

- **Season MVP: every historical team should have one, picked by that team's own manager
  (owner request, 2026-09-16, corrected same day — not auto-computed from stats, still a
  manual pick) — BUILT 2026-09-16.** `setSeasonMvp()` no longer requires `isChampion`;
  `nameSeasonMvp()` gates on `requireTeamActor(teamSeasonId)` instead of the commissioner
  — the team's own manager picks, and **the commissioner keeps the override** (in
  commissioner view that gate allows any team; the quick decision the note asked for). The
  roster-membership check is untouched; still a human pick. The team season page shows the
  picker to the owner (or commissioner) for any team, labelled "Season MVP" ("Championship
  MVP" for the champion), and the franchise history table's existing MVP column now fills
  in for non-champion seasons too — that answers the display question without a new line.
  The original note, kept: Two real changes to what exists, not a new feature from scratch:
  - **Today it's champion-only.** `setSeasonMvp()` (`src/lib/fantasy/service.ts:766-778`)
    refuses outright unless `team.isChampion` ("Only the champion gets an MVP."), and the
    query comment at `queries/fantasy.ts:200` says the same: "the champion's MVP rides
    along here; every other season has none." The ask is to drop that restriction — any
    team's season, championship-winning or not, can have an MVP.
  - **Today it's the commissioner's call, for every team.** `nameSeasonMvp()`
    (`src/lib/actions/fantasy.ts:333-339`) gates on `requireCommissioner()`. The ask is
    each team's *own* manager should pick their own team's MVP, not the commissioner
    picking on everyone's behalf — swap that gate for something like `requireTeamActor
    (teamSeasonId)`, the exact pattern already used for a team's own manager acting on
    their own team elsewhere (e.g. `answerTradeOffer`, `actions/fantasy.ts:327`). Whether
    the commissioner should *also* retain the ability to set any team's MVP (an override,
    same shape as the League Winner eligibility override in §7) isn't specified — worth a
    quick decision, not assumed here.
  - **Still a manual pick from that team's own final roster, not computed from stats** —
    the existing roster-membership check (`!team.roster.some(...)`) stays exactly as is;
    only *who* can make the pick and *which* seasons are eligible change. "Their season MVP
    aka their best player that year" describes the *idea* behind the pick (this is
    genuinely who the manager thought carried their team), not an instruction to derive it
    from `PlayerWeekStat` totals — confirmed directly by the owner after an initial
    back-and-forth, noting it here so a future reader doesn't reintroduce an auto-computed
    version thinking it's a more faithful reading of "best player that year."
  - **Display scope, left open:** today the MVP only shows next to a champion in the
    All-time "Champions" line (`page.tsx:150-152`, `${year} ${name} (MVP: ${mvp.name})`).
    Whether every team-season's (non-champion included) MVP should show somewhere in
    history once it's possible to set one — and if so, where, given non-champion seasons
    don't currently have a dedicated line in that table — isn't decided here; picking a
    reasonable spot is left to whoever builds it.

- **Six-item owner batch (2026-09-16) — checked against current code before writing
  anything down; several need a decision more than they need code.** **Status after the
  build pass the same day:** 1, 3, 4 and 6 built; 2 built in the additive reading (see its
  entry — the NFL favourites card was *not* removed); 5 not built (depends on Communities).
  - **1 — BUILT:** `RailTab.record` (wins/losses/ties, null for an imported season) rides
    along from `listRailTabs()`; the roster panel header shows "3-1" beside the team name.
  - **2 — resolved by the owner (2026-09-17) and BUILT: it is a right-rail panel, on the
    League Hub only.** While someone is on a league's pages (`/fantasy/{league}/…`), the
    right rail's lower card is the **League panel** instead of the NFL favourites card —
    favourites are unchanged everywhere else. The panel (`src/components/rail/LeaguePanel.tsx`,
    data from `GET /api/rail/league/:id` with the same gate as the pages: staff anywhere,
    anyone in the demo) has three sections: **Polls** — commissioner polls, a new thing:
    `LeaguePoll`/`LeaguePollOption`/`LeaguePollVote` (migration `20260917100000_league_polls`),
    opened and closed from the panel in commissioner view (`createLeaguePoll`,
    `closeLeaguePoll`), one changeable vote per league member (`voteLeaguePoll` — someone who
    owns a team in the league, or its commissioner; a demo visitor can look, not vote),
    results always visible; **Members** — every franchise with its owner or "unclaimed";
    **Settings** — scoring, lineup, roster, season and access at a glance, with the settings
    page a click away. The roster panel keeps its league link pills; the members list moved
    here from there. `SideRailClient` reads the pathname to know it is on a league.
  - **3 — reproduced by reading, and it was this session's own regression.** The Hub
    rewrite earlier today rendered "Open the {year} season" only when a league had *no*
    season, so a league whose latest season is complete lost the button, and "Add a past
    season" had moved to History with the Seasons list. Both are back on the Hub in a
    "The {year} season is complete" strip (commissioner only, hidden while a season is
    under way — that part is by design: the next season opens once this one is done).
  - **4 — BUILT** (migration `20260916190000_staff_pins`): `StaffPin` is its own join
    (thread + `key` = "home" | "player:<id>" | "team:<id>", plus the player/team FKs so a
    deleted one takes its pins with it), never a second meaning on `Thread.pinnedAt`.
    `toggleStaffPin` checks `canModerate()`; at most `PINS_PER_SURFACE` (3) per page.
    Staff see "🛠 pin here" / "🛠 unpin" in a row's meta line on the homepage Threads feed,
    a player page and a team page; pinned posts show under a "📌 Pinned by staff" heading at
    the top of that surface and drop out of the list below. Communities: no surface to pin
    to yet, as the note says.
  - **5 — not built.** Scoped staff powers need Communities and the decisions listed below
    (scope, who appoints, what "kick" means); nothing to build ahead of them.
  - **6 — BUILT** (migration `20260916180000_banner_focus`): `User.bannerFocus` (0–100,
    default 50) is the vertical `object-position`; the profile settings card previews the
    banner in the same fixed-height window the profile uses, with **drag to reposition**
    (pointer events) and a range slider as the keyboard/touch control and the form field.
    `ProfileBanner` renders it on the profile and the hover card. One number, vertical
    only — banners are wide and short, as the earlier item guessed.

  1. **Show each team's record in the left rail's roster panel — not built, straightforward.**
     `RosterPanel.tsx:53-63`'s header shows the team badge, team name, league name and week —
     no W-L(-T) anywhere. The figure already exists (`FantasyTeamSeason.wins/losses/ties`,
     already surfaced elsewhere — the Hub's franchise table, the Standings page); this is
     adding it to `RailRoster`/`RailTab` (`src/lib/queries/rail.ts`) so the panel has it, and
     rendering it next to the team name in that header. Small, no open questions.

  2. **The right rail's "Your teams" card → league polls/settings/members — flagging a real
     mismatch before this gets built as stated.** What's actually there today
     (`FavoritesPanel.tsx`) is titled "Your teams," but it's **favorite NFL teams**
     (records + conference seeding, the thing §11's Scoreboard/Standings item above resolved
     into) — nothing to do with fantasy leagues. Read literally, "Fantasy Your teams... turns
     into league polls/settings/members" would delete that NFL-favorites feature (just built,
     same week) and replace the card with fantasy-league admin/social tools instead. Worth
     confirming that's really the intent before it's gone: is the NFL favorites card being
     deliberately retired in favor of this, or was "Your teams" here mistaken for something
     fantasy-related (there's a genuinely different "your teams" concept on the *left* rail —
     the per-fantasy-team roster tabs) and the ask is actually for a **new**, separate
     panel/tab for league utilities, leaving favorites alone? Also, if it does become
     fantasy-scoped: which league's polls/settings/members, for someone in more than one? The
     left rail already solved "which of several teams" with a tab-per-team switcher
     (`RailShell`, `layout="tabs"`) — the same question applies here if this becomes
     per-league rather than per-user.

  3. **"Add season" button on the League Hub, reported not working — needs reproducing, not
     guessed at.** The button exists: `OpenSeasonButton` (`FantasyControls.tsx:233-239`) →
     `openLeagueSeason()` (`actions/fantasy.ts:189-195`), shown on the Hub when `canRun &&
     !openSeason && league.teams.length >= 2` (`[leagueId]/page.tsx:96`). Nothing jumped out
     reading the code cold — same lesson as §12's own methodology note: confirm a bug by
     exercising it before writing down a diagnosis. Whoever picks this up should first
     reproduce it (does the button not appear when it should, does clicking it error, does it
     appear to succeed but nothing changes?) with the exact league/season state that showed
     the problem, then trace from there.

  4. **Staff pinning on the homepage, player pages, and team pages — a real new capability,
     not an extension of what exists.** The only pin today is author-pins-their-own-post-to-
     their-own-profile: `PinButton.tsx` ("Pin your own post to the top of your profile"),
     `toggleThreadPin`, and `Thread.pinnedAt` is a single field already meaning exactly that
     ("When the author pinned it to their profile. Null for everything else" — `ThreadMeta`).
     Staff pinning to *other* surfaces is a different thing pointed at different places, so
     reusing `pinnedAt` would conflate two unrelated meanings on one column. Cleaner shape,
     matching how the app already handles "this thing needs to attach to several possible
     places" elsewhere (`ThreadPlayer`/`ThreadTeam` rather than more columns on `Thread`): a
     `PinnedPost` (or similar) join keyed on thread + scope (`HOME` / a `playerId` / a
     `teamId`), gated by `canModerate()` to write, read by whatever list renders that surface.
     "Team pages" (`/teams/[teamId]`, real and built) is clear; **"communities" is not** —
     that's the still-unbuilt, separate feature from earlier in this section (user-created
     topic groups), so a "pin to a community" surface doesn't exist to pin to yet and depends
     on that feature landing first.

  5. **In-thread/community-scoped staff powers (pin, kick users) — depends on the same
     unbuilt thing, and needs real scoping before it's buildable.** Today's permission model
     (Decision §6) is global and flat: `ADMIN`/`MODERATOR`/`TRUSTED` act everywhere or
     nowhere, there's no concept of a moderator whose power is scoped to one player page or
     one community. This request — plus item 4's "communities" surface, plus the "Trusted"
     role work referenced earlier in this section — all point at the same underlying gap: a
     *local*, scoped staff role, distinct from site-wide moderation. Real open questions
     before this is a spec rather than an idea: scoped to what exactly (a player page? a
     community, once that exists? both)? Who grants local-mod status for a given scope — the
     site admin, or does a community have its own "owner" who can appoint mods the way a
     fantasy league's commissioner can? What does "kick" mean concretely — banned from
     posting/commenting in that one scope only (their account and posts elsewhere are
     untouched), which is a real, buildable idea, versus a site-wide ban (already exists,
     `canBan`/`User.bannedAt`, Decision §6)? This is design work, not a small add — flagging
     it as connected to Communities rather than writing a fake-precise spec for something
     that depends on a feature that doesn't exist yet.

  6. **"Move banner picture to center photo" — resolved (owner, follow-up): the banner
     image's own crop/focus position, not the avatar's placement.** The ask is exactly the
     "Repositioning the banner" item earlier in this section — a control so the part of the
     photo someone actually wants visible isn't cropped out by the fixed-height banner
     window — restated with the concrete motivation (cropping is cutting off the part of the
     picture they want shown). Nothing new to spec beyond what's already written there: a
     stored offset, a drag-to-reposition control on the settings page, rendered as
     `object-position` instead of today's uncontrolled default center-crop
     (`ProfileBanner.tsx:26`). The avatar-overlap reading is ruled out — today's layout
     (avatar and banner as separate, non-overlapping blocks, `u/[userId]/page.tsx:84-87`)
     stays as it is; this item doesn't touch it.

### 12. Security testing plan (owner request, 2026-09-14)

**Second pass (owner request, 2026-09-17: "make sure it is completely safe from any threats…
extremely secure") — a full read of the auth, session, permission, API and validation code
plus everything built since the 2026-09-14 run (teams, mentions, communities, staff pins,
league polls, rails, banner focus, the header), with each fix exercised against the dev
server.** One real hole, closed; the rest is hardening and the CSP that was on the list.

- **Fixed — an unclaimed admin address was a free admin account.** `resolveRole()` made
  anyone whose `email` was in `ADMIN_EMAIL` an admin, and sign-up stores an address before
  anyone has proved they own it. So a second address on the list that hadn't registered yet,
  or the owner's own after an email change (which frees the old address), could be
  registered by a stranger who would be admin the moment the form submitted — no link
  clicked. Now ADMIN requires `emailVerifiedAt` as well (`src/lib/auth.ts`); an email
  change already un-confirms, and `confirmEmailVerification` only stamps the address the
  link was sent to. Checked before shipping that the owner's account is confirmed, so
  nothing changed for them. Every byline/role select now carries `emailVerifiedAt` — the
  compiler enforces it.
- **Hardened — cross-site writes on `/api/v1`.** The JSON routes accept the website's
  cookie as well as the app's bearer token. `SameSite=Lax` already keeps the cookie off
  cross-site POSTs, but nothing said so in code: `api()` now refuses any non-GET request
  that carries the session cookie with an `Origin` other than our host (403 "Cross-site
  request refused."). Bearer requests and reads are untouched. Verified with curl: cookie +
  evil Origin → 403, cookie + our Origin → through to the handler, bearer + evil Origin →
  through, GET + cookie + evil → 200.
- **Hardened — emailed links can't be pointed elsewhere.** `getAppUrl()` built the origin
  of password-reset and confirmation links from `x-forwarded-host`/`host` when `APP_URL`
  was unset — the "host header poisoning" trick, where an attacker asks for a reset of
  *your* address with a Host they control and your inbox gets a link to their site. On
  Vercel the platform routes on Host so the practical risk was low; regardless, production
  now uses `APP_URL` or, failing that, only `Host` over https and logs a warning once.
  **Set `APP_URL` in production** (README checklist, `.env.example`).
- **Hardened — sign-in timing.** "No such email" returned before running scrypt, so a
  stopwatch could tell it from "wrong password" even though the message can't.
  `authenticate()` now verifies against a decoy hash when there's no account, so both
  paths cost the same.
- **Hardened — a new password signs out every other device** (`revokeOtherSessions`,
  keeping the session that made the change); password *reset* already did. Expired
  sessions and spent or expired reset/confirmation links are now pruned by the news cron
  (`pruneExpiredAuth`) — they were only ever growing.
- **Hardened — search terms are capped at 80 characters** (`SEARCH_MAX`, site search and
  the players list) before they reach an ILIKE.
- **Content-Security-Policy — shipped (item 14 below).** `next.config.ts` sends one on every
  response: `default-src 'self'`, scripts only from us (plus `'unsafe-inline'`, because
  Next's bootstrap is inline and a nonce-strict policy only works on dynamically rendered
  pages — forcing every page dynamic isn't worth it while React escapes everything and
  there is no `dangerouslySetInnerHTML`), styles from us, images from any https origin
  (avatars, banners and Moments are pasted links), fonts and fetches only from us,
  `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`.
  Dev adds `'unsafe-eval'` and the HMR websocket. Verified the header on the dev server
  with the whole site rendering and no CSP violations in the console. Adding a third-party
  script or stylesheet later means adding its origin here first.
- **Checked and fine, no change:** every Server Action resolves the caller itself (all 100+
  listed by script; the three that don't are sign-in/up and the token-bearing reset/confirm
  flows); every fantasy write is admin-gated so the demo is read-only by construction; poll
  and league-poll votes check the option belongs to the poll; notifications, rules, roster
  and favourites are scoped by the session's user id, never a path parameter; rail routes
  check ownership (`getRailRoster`) or the league gate; `/mods` and `/mods/staff` 404 for
  trusted members and users; emails never leave the server except to the account itself
  and the staff list; `safeNextPath` still rejects every open-redirect shape; external
  `sourceUrl` links are `rel="noopener noreferrer"`; profile picture links are https-only
  and Moment media is allowlisted by host at write time; password hashes are scrypt with
  per-hash salt; session tokens are 32 random bytes stored as SHA-256; cron routes compare
  the secret in constant time; `.env` has never been committed; `npm audit` is unchanged
  (the four highs are `mysql2` under the Prisma CLI, not runtime — still don't
  `--force`).
- **Accepted, on purpose:** sign-up says when an address is taken (rate-limited to 5 an
  hour per IP; the alternative — silently succeeding — costs more in support than it buys);
  the client IP comes from `x-forwarded-for`, which Vercel sets and a client can't spoof
  there, but a different host would need its own trusted-proxy rule; a pasted avatar link
  is fetched by every viewer's browser, so its host learns viewer IPs the way any pasted
  image does — a proxy/upload pipeline would fix that when there is one; `/api/search`
  has no per-IP limit (three small indexed queries; adding a database-backed limiter would
  cost more than it saves).
- **Still open, for the owner:** set `APP_URL` and `CRON_SECRET` in production if they
  aren't; the nonce-strict CSP is the one hardening deliberately not taken.

**Correction (2026-09-14): sign-in rate limiting already exists — the "one confirmed bug"
at the top of this list was a false alarm, and nothing needs fixing here.** The grep that
found it looked only in `src/lib/actions/auth.ts`, but that action does no work itself: it
delegates to `authenticate()` in `src/lib/services/accounts.ts`, which calls the limiter on
both `signin:email:` and `signin:ip:` before it ever touches a password hash (and
`registerAccount()` limits `signup:ip:` the same way). That's the layer the convention asks
for — services hold the logic the website and `/api/v1` share — and it means the mobile API
is covered by the same limits rather than needing its own.

Verified live rather than by reading, since that's what got this wrong the first time: 12
POSTs to `/api/v1/auth/sign-in` with a bad password for one address returned "Email or
password didn't match" ten times, then "Too many sign-in attempts. Wait 15 minutes and try
again." on the 11th and 12th — exactly `LIMITS.signInPerEmail` (10 per 15 minutes). Tune
the numbers in `LIMITS` (`src/lib/rate-limit.ts`) if they ever feel wrong; the wiring is
there. **General lesson for this list: grep the whole call chain, not the file the button
appears to call, and confirm a security claim by exercising it before writing it down as a
bug.**

**Context: this list already caused one real incident.** While rotating credentials that
had appeared in this session's tool output (the database password and Resend key,
flagged under "hygiene" below), the new database password got hand-edited into the
connection string incorrectly, which took production down for a stretch (server error on
every page — anything touching the database) until traced to a bad connection string and
fixed by copying Supabase's ready-made connection string fresh rather than hand-editing
one. Lesson for next time a credential needs rotating: **always copy the whole connection
string fresh from Supabase's dashboard, never hand-edit just the password segment into an
existing one** — Supabase pooler connections use `postgres.<project-ref>` as the
username, not plain `postgres`, and a hand-assembled string is an easy way to get that
(or URL-encoding of special characters in the password) subtly wrong. The database
password and Resend key are already rotated as of this incident; nothing outstanding
there.

**Results — the list was run 2026-09-14.** Against the local dev server and a local
production build, with two throwaway accounts on the reserved `@probe.invalid` domain (both
deleted afterwards; the seven real accounts were verified untouched — same roles, same
session counts, same content). The only live-production traffic was anonymous GETs. Nothing
exploitable was found. Two things worth fixing, neither a hole:

- **Soft 404 on staff-only pages — fixed 2026-09-14.** `/mods`, `/mods/staff` and
  `/mods/[ticketId]` now answer a real **404** to anyone who isn't staff, in dev and in a
  production build. The cause turned out to be one file: **`src/app/loading.tsx` at the
  root**. A root-level `loading.tsx` wraps *every* route in a Suspense boundary, so Next
  flushes a 200 shell immediately and streams the page into it — after which `notFound()`
  can't change the status any more. The gates were never the problem; they already ran in
  both `generateMetadata` and the page body. Proof it was structural rather than a race: a
  page whose entire body was `notFound()`, no awaits at all, still answered 200 with that
  file present and 404 without it.

  The fix keeps the skeleton where it earns its keep instead of deleting it: the markup
  moved to `src/components/PageSkeleton.tsx`, and each public area opts in with its own
  one-line `loading.tsx` — `(home)` (a route group, so the homepage keeps a boundary that
  doesn't cover its siblings), `players/[playerId]`, `threads/[threadId]`, `u/[userId]`,
  `search`, `league-winner`, `notifications`. `/mods` and `/fantasy` deliberately have
  none. Verified both directions: a deliberately slowed homepage still streams the
  skeleton first, and the gated pages 404.

  Bonus from the same change: `/fantasy` now sends a real **307** to the demo league
  instead of a 200 shell with a client-side redirect inside it, and the demo still opens
  fine for a signed-out visitor.

  **The landmine to remember: don't reintroduce a root `src/app/loading.tsx`**, and don't
  put a new staff-gated area underneath a segment that has one — either brings the soft 404
  back everywhere it covers. This is now a bullet in CLAUDE.md.

  Original finding: `/mods` and `/mods/staff` answer **200** to an
  anonymous visitor and to a signed-in plain user, where a genuinely missing URL answers
  404. The body is the site's own not-found page and carries *none* of the moderator data
  (checked the whole streamed response, not just the shell, for emails, names, role labels
  and ticket text), and `lw_view_as=ADMIN` forged on the cookie lifts nothing. The status is
  wrong because the page starts streaming before the gate resolves, so `notFound()` can no
  longer set the code. **This predates the back-link work — the live deploy behaves the same
  way**, so it isn't something the root-layout Suspense boundary introduced. Cost is
  crawlers and caches treating a non-page as a page, not disclosure. Fix, if it's worth it:
  resolve the gate before anything streams (a `generateMetadata` or a non-streaming parent),
  or accept it and keep the robots.txt exclusion.
  **Decided 2026-09-15: patch it, don't just accept it — whichever of the two fixes above
  is most efficient to land is fine, the owner has no preference between them.**
- **A user with comments can't be deleted — fixed 2026-09-14, `SetNull` as decided.**
  Migration `20260914205709_comment_author_set_null`: `Comment.authorId` is nullable and
  the relation is `onDelete: SetNull`, matching `Thread.author`. `CommentView.author` is
  nullable in `src/lib/queries/threads.ts` (`toComment` no longer asserts non-null), and
  `CommentList` renders the same "deleted user" byline `AuthorLabel` already used for
  threads, with the reply placeholder and the delete check both null-safe (`canDelete`
  already took `string | null`). Verified end to end against a throwaway account: it
  posted a comment, the account deleted without the foreign-key error that used to block
  it, the comment stayed with `authorId = null`, and the thread page rendered it under
  "deleted user".

  Original decision: `SetNull`, not
  `Cascade`.** `Comment.author` should behave like `Thread.author` already does: a
  deleted account's comments stay (byline reads "[deleted]"), rather than disappearing
  with the account. Reasoning from the owner: an account getting removed (including for
  spam) shouldn't take otherwise-good comments down with it — moderators already have a
  separate, deliberate way to remove a *specific* bad comment (`DeleteButton` /
  `deleteComment`); account deletion shouldn't be a backdoor bulk-delete for content that
  was never individually flagged. Change `Comment.author`'s relation in
  `prisma/schema.prisma` to `onDelete: SetNull` (matching `Thread.author`) and make
  `authorId` nullable if it isn't already.

What passed, and how:

1. **Sign-in brute force** — 10 wrong passwords accepted, 11th and 12th throttled (see the
   correction above). Per-email and per-IP limits are separate keys.
2. **Privilege escalation, tested at the Server Action itself** — action ids pulled from the
   client bundle and POSTed straight at the endpoint with `Next-Action`, no UI in the way.
   As a plain USER: `setUserRole(victim, "ADMIN")` → "You can't change that account's role";
   `setUserRole(self, "ADMIN")` → refused; `setBanned(victim, true)` → "You can't suspend
   that account"; `deleteThread(someone else's)` → "You can't delete that";
   `setDisplayBadge("analyst"|"celebrity"|"moderator"|"../admin")` → refused for every badge
   not actually held. Database state confirmed unchanged after each. The `lw_view_as` cookie
   set to ADMIN by hand changed nothing on `/mods`, `/mods/staff` or `/fantasy`.
3. **IDOR** — deleting another user's thread and comment through `/api/v1` → 403 both. A
   private roster (`isRosterPublic: false`) returned `team: null` to another signed-in user
   and to an anonymous one, while still showing to its owner. The `/api/v1/me/*` routes take
   their identity from the token, never a path parameter, so there's no id to swap.
4. **Suspended accounts** — banned mid-session, then, on the session that was already open:
   posting, commenting, voting and following all refused ("Sign in first."), the website
   header read as a visitor, and no rows were written. Blocking happens per request rather
   than by deleting sessions, which is why the open session is harmless.
5. **Session integrity** — signing out deleted the session row, and replaying the old bearer
   token afterwards returned 401. (Cookie flags on production still want a live look; the
   code sets httpOnly/secure/sameSite=lax in `session-cookie.ts`.)
6. **XSS** — `<script>alert(1)</script><img src=x onerror=...>` posted into a title and body
   came back HTML-escaped in the page and as plain data through the JSON API. No
   `dangerouslySetInnerHTML` anywhere in the codebase.
7. **Open redirect** — `safeNextPath()` rejects `https://evil`, `//evil`, `///evil`,
   `javascript:`, and every backslash variant (`/evil`, `/evil`), which is the bypass
   that usually gets missed. `/%2f%2fevil` and `/ /evil` pass through but stay same-origin.
8. **Password reset** — run end to end in a browser: a valid token set the password, signed
   the user in, marked itself used, and deleted every other session (an "old phone" session
   was gone afterwards). Re-using that token and using a pre-expired one both got "That
   reset link is invalid or has expired."
9. **Mass assignment** — `authorId`, `score`, `pinnedAt` and `id` sent alongside a new post
   were all ignored; the post came out owned by its actual author with score 0, unpinned.
10. **Cooldowns** — three rapid posts: one through, two rejected ("Slow down — you just
    posted a thread"); same for comments. Six repeat votes on one thread left the score at 0
    with no stray vote rows, because votes are recomputed rather than incremented (§3).
11. **Staff-only pages** — no data leak (see the soft-404 finding for the status code).
12. **CORS** — no `access-control-allow-origin` on `/api/v1` with a hostile `Origin`, so a
    stolen bearer token still can't be used from another site's JavaScript.
13. **`npm audit`** — 4 high advisories, all in `mysql2`, which arrives only under the
    `prisma` CLI package and never runs in this app (Postgres via `@prisma/adapter-pg`, and
    no mysql2 code in the built server output). The offered fix downgrades Prisma 7 → 6.19.3,
    a breaking change for no benefit here. **Don't run `npm audit fix --force`**; re-check
    when Prisma updates the dependency.
14. **CSP** — still absent, as the note below says. Everything else is set:
    `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`,
    `Permissions-Policy`, HSTS with a two-year max-age.
15. **Secret rotation** — nothing new was exposed by this run.
16. **`.env` in git history** — `git log --all -- .env` returns nothing, and `.gitignore`
    covers `.env*`. Never committed.

**Method note for whoever repeats this:** probe accounts used the reserved `@probe.invalid`
domain so they can't receive mail or collide with a real address, and cleanup deleted only
accounts matching that domain. Two probe "failures" were the probe's own fault, not the
app's — the wrong HTTP verb (vote/follow are PUT, not POST), and a badge test that assumed
the account didn't hold "original" when the first-100 rule had just granted it. Re-check a
failure before believing it.

**Critical — test these first:**
1. **Sign-in brute force**, once rate-limiting is added above: script 20+ rapid
   wrong-password attempts against one account from one IP and confirm it's throttled.
   Test per-email and per-IP limits independently — per-email should stop someone hammering
   *your* account, per-IP should stop someone spraying many emails from one source.
2. **Privilege escalation — test the Server Action directly, not the button.** CLAUDE.md's
   own rule is "buttons are just conveniences, the Server Action check is what counts," so
   verify that by calling actions directly, bypassing the UI: can a `USER` invoke
   `setModerator`/`setBanned`? Can a `MODERATOR` promote another mod or touch an `ADMIN`?
   Once Trusted exists (§11), can Trusted grant `TRUSTED`/`ADMIN` itself (it shouldn't —
   admin-only)? Also test the `lw_view_as` cookie directly: manually set it to a *higher*
   role than your real one via devtools/curl and confirm the server still enforces
   "only lower," regardless of what the cookie claims.
3. **IDOR — reach someone else's stuff by changing an ID.** Delete/edit another user's
   thread or comment by crafting the request. View a private roster
   (`isRosterPublic: false`) via the profile page or `/api/v1` directly. Read a private
   fantasy league's data as a non-member. Use your own bearer token but swap in someone
   else's user id in a path param (roster, notifications, votes) and see whether the
   server checks ownership or just trusts the path.
4. **Suspended accounts enforced everywhere, not just at sign-in.** Ban a test account,
   then — using its *already-open* session, don't sign out first — try posting, voting,
   commenting, joining a fantasy league. Docs say a banned user "reads as a visitor to
   every Server Action"; verify that holds for every write path, not just login.
5. **Session integrity.** On the live site, inspect the session cookie in devtools and
   confirm `httpOnly`, `secure`, `sameSite=lax` are actually set in production (the code
   has them — `session-cookie.ts` — verify deployed behavior matches). Sign out, then
   replay the *old* cookie value manually (curl with the old `Cookie:` header) and confirm
   the server-side session row is actually gone, not just the client cookie cleared.

**High:**
6. **XSS in every free-text field** — thread/comment body and title, display name, bio,
   fantasy league/team names. Post `<script>alert(1)</script>` and raw HTML tags into
   each and confirm they render as literal text. No `dangerouslySetInnerHTML` exists
   anywhere in the codebase (checked directly), so this should hold — worth verifying live
   anyway since it's cheap and definitive.
7. **Open redirect** via the sign-in flow's `?next=` param — try
   `?next=https://evil.example.com` and confirm it's rejected or forced to a relative
   path, not followed.
8. **Password reset token handling.** Request a reset, confirm the token can't be reused
   after consumption, confirm it expires, confirm using it signs out every other session
   (as documented) — actually run this, don't just read the code.
9. **Mass-assignment on write actions.** Try sending extra fields a form shouldn't include
   (e.g. a `role` or `id` tacked onto a profile-update request) and confirm the server
   ignores anything it didn't explicitly ask for.

**Medium:**
10. **Spam/abuse cooldowns are server-enforced, not just UI-disabled buttons.** Script
    rapid-fire thread/comment/vote requests and confirm the stated cooldowns (one
    thread/20s, one comment/5s) actually reject the extras server-side.
11. **Admin/mod-only pages return a real 404 to outsiders, not a revealing "forbidden."**
    `/mods` and `/fantasy` are excluded from `robots.txt`, which is crawler etiquette, not
    a security control — confirm a signed-out visitor *and* a signed-in plain user both
    get an honest `notFound()` on direct navigation.
12. **CORS stays closed.** `API.md` states no CORS headers are set (native-app-only,
    intentional) — confirm that's still true. A permissive CORS header here would let a
    malicious website make bearer-authenticated requests using a visitor's stored token
    from JS running in their browser.

**Hygiene — do these once, then periodically, not just this one time:**
13. `npm audit` for known dependency vulnerabilities; re-run periodically.
14. **Add a Content-Security-Policy.** `next.config.ts` already sets solid baseline
    headers (`X-Frame-Options: DENY`, HSTS, nosniff, etc.) but its own comment says no CSP
    yet. Nothing found here needs it urgently, but it's real defense-in-depth against
    whatever XSS bug testing doesn't catch.
15. **Rotate any secret ever displayed outside its vault** — done for the database
    password and Resend key (see the incident note above); treat this as standing
    practice going forward, not a one-time cleanup.
16. **Confirm `.env` was never committed to git history**, not just gitignored now —
    `git log --all -- .env`; if it ever appears, every value in it needs treating as
    compromised regardless of current `.gitignore` status.

**Addendum (owner-submitted checklist, 2026-09-16) — mapped against the pass above rather
than re-added wholesale.** The owner sent a generic 7-point website-security checklist
(the kind written for a general audience, with WordPress-specific tooling suggestions).
Checked each point against the actual stack (Next.js on Vercel, Prisma/Postgres via
Supabase, no CMS) before adding anything, since a chunk of it is already done — sometimes
more rigorously than the checklist even asks for — and a chunk doesn't apply here at all:

- **Already covered, no new test needed:** brute-force/rate-limiting (item 1 above, already
  verified live), input validation/XSS (item 6, verified live, no
  `dangerouslySetInnerHTML` anywhere), secrets hygiene (the rotation incident + `.env`
  history check, both above), dependency auditing (`npm audit`, item 13 above).
- **Doesn't apply — not this stack:** the WordPress-specific tools named in the checklist
  (Wordfence, MalCare, UpdraftPlus, Duplicator) — there's no CMS here to scan or patch.
  "Prune unused plugins/themes" is the same non-issue.
- **SQL injection — checked fresh for this, not previously covered explicitly.** Prisma's
  own query builder parameterizes everything by construction, so classic SQLi mostly
  doesn't apply the way the checklist assumes — but the app does drop to raw SQL in three
  places for things Prisma's builder can't express (`src/lib/queries/roster.ts:32`, a
  top-N-per-group window function; `src/lib/rate-limit.ts:15`, an atomic upsert;
  `src/lib/actions/league-winner.ts:167`, a bulk update with no user input at all). All
  three use Prisma's **safe** tagged-template form (`$queryRaw`/`$executeRaw` with
  interpolation, which Prisma parameterizes automatically), never `$queryRawUnsafe`/
  `$executeRawUnsafe` — grepped for `RawUnsafe` across `src`, zero hits outside the
  generated Prisma client's own type definitions. Worth re-running this exact grep any
  time a new raw-SQL call site is added, since that's the one place a future contributor
  could reintroduce real injection risk by reaching for the `Unsafe` variant instead.
- **The raw-SQL grep is now a lint rule (2026-09-16):** `eslint.config.mjs` fails the build
  on any `$queryRawUnsafe` / `$executeRawUnsafe` call in `src` or `scripts` (the generated
  client is excluded), so the "re-run this grep whenever raw SQL is added" step can't be
  forgotten. Verified to fire on both variants and not on the tagged-template form.
- **Real gaps, worth adding to the test/build list — still open, none are app code this
  pass could close:** MFA/2FA is a product decision (scope and method) before it's a build;
  the backup restore drill and the external scan are things for the owner to run against
  Supabase and the live URL. Listed for the record:
  1. **MFA/2FA — not built, genuinely absent.** Sign-in is email + scrypt password only
     (Decision §1); there's no second factor for any account, staff included. Worth a
     product decision from the owner on scope (all accounts, or just admin/moderator) and
     method (TOTP is the standard free option — an authenticator app, no per-user cost —
     versus SMS, which has a real per-message cost and would need picking a provider) before
     anyone builds it; not a small add given it touches the sign-in flow, the session model,
     and account settings.
  2. **Backup/disaster-recovery restore drill — never done, not documented anywhere.** The
     existing security work is all about *access* (who can reach what); nothing here tests
     *data survival* if Supabase itself has an incident. Worth confirming which Supabase
     plan this project is on and what backup/point-in-time-recovery it actually includes
     (this varies by tier), and then actually attempting a restore onto a throwaway/staging
     project rather than assuming backups work because they're configured. This is a Supabase
     dashboard exercise, not an app-code change.
  3. **An external automated scan against the live URL — cheap, hasn't been run.** A free
     scanner (e.g. Mozilla Observatory, or a free tier of one of the paid scanners) pointed
     at the production Vercel URL is a reasonable low-effort hygiene check for things the
     manual pass might not think to try — misconfigured headers, exposed source maps, etc.
     Low priority given how much the manual pass already covered, but cheap enough to be
     worth doing once.
- **Not app work — infrastructure/ops decisions for the owner, not something Opus builds
  in code:** the checklist's WAF/Cloudflare recommendation is a DNS/hosting-layer choice
  (routing the domain through Cloudflare, or relying on whatever DDoS mitigation Vercel's
  platform already provides), not a code change; and "require staff to use a password
  manager" is a personal/organizational practice, not a testable feature. Flagging both so
  they're not lost, but they don't belong on an implementation list.

### 13. Rebrand: LeagueWinner → WaiverTag (owner request, 2026-09-15) — done 2026-09-14

**Landed.** The brand is "WaiverTag" everywhere the site names itself; the League Winner
award game is untouched — same route, same component and file names, same badge ids, same
"🏆 League Winner" copy in the header, footer "Explore" column, phone tab bar and privacy
page. The map below held up; three things it didn't have turned up in the pass:

- **The wordmark is split across JSX**, which is why a grep for "LeagueWinner" missed it:
  the header and the footer each spelled out `League<span className="text-accent">Winner</span>`
  by hand. That is now one component, `src/components/SiteWordmark.tsx`, and it takes the
  split from the name's own second capital ("WaiverTag" → Waiver + Tag), so the logo can't
  drift from `SITE.name` and the next rename stays one line.
- **The app icon is a wordmark too** — `public/icon.svg` drew "L" + "W" in the site's two
  colours. It now draws "W" + "T", and `npm run icons` regenerated `icon-192.png`,
  `icon-512.png` and `apple-icon.png`.
- **`src/app/players/[playerId]/page.tsx`** had a hardcoded "How many LeagueWinner teams
  have this player" tooltip. Like the sign-in heading and the bot byline, it reads
  `SITE.name` now rather than a literal, so `site.ts` really is the choke point the map
  wanted it to be.

Everything else went as mapped: `SITE.name`, the footer's own column heading (the
neighbouring "League Winner" *link* left alone), the sign-in heading, the "WaiverTag bot"
byline, `package.json`'s name, the doc titles in README/CLAUDE/API and this file, and the
site-naming code comments in `manifest.ts`, `nav-history.ts`, `queries/trending.ts`,
`sleeper.ts`, `sync/players.ts` and the example URL in `env.ts`.

**Domain and mail, as instructed, were not touched** beyond text: `EMAIL_FROM`'s display
name now reads `WaiverTag <no-reply@fleaguewinner.com>` in `.env` (and the same shape in
`.env.example`) — the address, `APP_URL`, Vercel domains, DNS and Resend verification are
all untouched and still the owner's separate task. **Two follow-ups for the owner, both
outside the code:** set the same `EMAIL_FROM` in the Vercel dashboard (production reads it
there, not from `.env`), and decide whether `NEXT_PUBLIC_CONTACT_EMAIL`
(`getleaguewinner@gmail.com`) should move with the brand — it's a real mailbox, so that's
an account decision, not a rename.

**Decided 2026-09-15: yes, it moves — `NEXT_PUBLIC_CONTACT_EMAIL` becomes
`waivertag@gmail.com`.** This one isn't in local `.env` at all (checked — it's set only
in Vercel's Environment Variables, never mirrored locally), so update it there directly.
**Timing: bundle this with tomorrow's domain/email work, not today's rebrand deploy —
the owner said explicitly this doesn't need doing right now.** One thing worth flagging
for whenever it does happen, since it's easy to get bitten by: `NEXT_PUBLIC_*` variables
are baked in at **build time**, not read live like the server-only ones, so saving the
new value in Vercel's dashboard does nothing until the *next* deployment actually runs —
set it before triggering tomorrow's deploy, not after, or the contact page will keep
showing the old address until yet another deploy goes out.

A final case-insensitive re-grep was run: every remaining "league winner"/"league-winner"
hit belongs to the game, and no "LeagueWinner" remains outside the quotes in this section.

The map that drove it, kept as the record:



**Decision: the site's brand/name changes to "WaiverTag." The "League Winner" award
game does not** — the owner was explicit: "the award can stay, that's the only thing I
believe, anything related to the brand should change." Those are two different things
that happen to share a word today, not one rename:

- **Brand — changes.** The site's own identity: its name in titles, metadata, the footer,
  the PWA manifest, `package.json`, the sign-in page, doc headers, and the seeded-post
  bot's display name.
- **The League Winner game — stays exactly as-is.** The annual predict-then-bracket
  award at `/league-winner` (Decision §7): the route path, `LeagueWinner*` component and
  file names, the `league-winner-*` badge ids, "🏆 Called it `<year>`" copy, and every
  place a 🏆 trophy emoji already marks it as the game rather than the site (e.g. the
  header nav link and the "Explore" footer link both read "League Winner" with a trophy —
  that's the game, leave it). Don't rename files/functions/badges just because they
  contain the word "league-winner" — check whether it's naming the site or the game
  before touching it.

**Domain: not part of this pass.** `fleaguewinner.com` stays for now — the owner is
switching domains separately (mentioned doing so "tomorrow," i.e. this is his own task,
not Opus's, and its timing is decoupled from the code rename below). Don't touch
`APP_URL`, Vercel domain settings, GoDaddy DNS, or Resend's domain verification as part
of this — that's a repeat of the earlier domain-setup dance and belongs with whatever
domain the owner actually lands on, separately. One small exception worth doing now
since it's just text, not infrastructure: `EMAIL_FROM`'s *display name* portion
(currently `fleaguewinner <no-reply@fleaguewinner.com>`) can read `WaiverTag
<no-reply@fleaguewinner.com>` — the display name is brand; the address after `@` is the
untouched domain.

**What's actually brand and needs changing — found by grepping the repo
case-insensitively for "leaguewinner"/"league winner" (excluding `node_modules`,
`.next`, and `src/generated`), then sorting each hit by the rule above:**
- `src/lib/site.ts:6` — `SITE.name: "LeagueWinner"`. This is the one real choke point:
  most page titles, the manifest, and metadata description already read from `SITE.name`/
  `SITE.description` rather than hardcoding the string, so fixing it here propagates
  widely. Verify that propagation rather than assuming it's total — a few spots build
  their own copy by hand (see below).
- `src/lib/site.ts:33` — the *second* footer column's heading is literally `"LeagueWinner"`
  (holding the About/Contact links) — this is brand, unlike the neighboring "Explore"
  column's `"League Winner"` *link* a few lines above it, which points at `/league-winner`
  and is the game. Same word, adjacent lines, different thing — easy to fix one and miss
  the other, or fix both and break the game's footer link label.
- `src/components/SiteHeader.tsx:30` — `🏆 League Winner` in the header nav: the trophy
  means this is the game link, not the site logo. Leave it; find where the header
  actually renders the site's own name/logo (likely already via `SITE.name`) and confirm
  that's the piece that changes.
- `src/app/welcome/page.tsx:41` — "Sign in to LeagueWinner" is hardcoded text, not a
  `SITE.name` reference — won't update just from fixing `site.ts`.
- `src/components/ThreadRow.tsx` — the seeded-thread byline reads "LeagueWinner bot" for
  system-seeded posts. Brand, needs an actual replacement name (e.g. "WaiverTag bot," or
  something better — the owner's call, not specified here).
- `package.json:2` (`"name": "leaguewinner"`) and the doc titles/headers in `README.md`,
  `CLAUDE.md`, `API.md`, and this file's own title — cosmetic/internal, not user-facing,
  but worth sweeping for consistency since the owner called this "very important."
  `package-lock.json` regenerates on its own from `package.json` after `npm install`;
  don't hand-edit it.
- Scattered code **comments only** (no user-facing effect either way, low priority but
  cheap to sweep in the same pass): `src/lib/nav-history.ts:1`, `src/lib/sleeper.ts:11`,
  `src/lib/sync/players.ts:1`, `src/lib/env.ts:52` (an example URL in a doc comment,
  `https://leaguewinner.app`).
- **Everything under `src/app/league-winner/`, `src/components/LeagueWinner*.tsx`,
  `src/lib/league-winner.ts`/`.test.ts`, `src/lib/queries/league-winner.ts`,
  `src/lib/actions/league-winner.ts`, `src/lib/bracket.ts`, `scripts/league-winner.ts`,
  and every `/api/v1/league-winner/*` route** — the game. Don't touch names here; touch
  the *copy* only if a specific line turns out to be talking about the site rather than
  the game (spot-check `src/lib/actions/moderation.ts` and `src/lib/queries/trending.ts`,
  both flagged by the grep but not yet read closely enough here to sort with confidence).

**Not investigated closely enough to promise completeness — treat the list above as a
strong starting map, not a final one.** A rename this size deserves a final
case-insensitive re-grep after the pass to confirm nothing brand-related got missed and
nothing game-related got wrongly touched, rather than trusting this list alone.

### 14. Moments, Team pages, and a real Team entity (owner request, 2026-09-16) — Moments BUILT 2026-09-16; Team entity + team pages BUILT 2026-09-16

**Built 2026-09-16 — the Team entity and team pages, along the path recommended below.
What exists now, and the calls made where the notes left room:**
- **Schema (migration `20260916150000_teams`):** `Team` (id = Sleeper abbreviation;
  name/city/nickname/conference/division, primary + secondary brand colours, Sleeper CDN
  logo), `ThreadTeam` (the team-side twin of `ThreadPlayer`, `order 0` = primary) and
  `FavoriteTeam` (userId + teamId, uncapped). `Player.team` stays a plain string on
  purpose: it is whatever Sleeper says on each sync, and a code the table doesn't know
  must not break the daily job — joins are string matches. Nothing about `Team` assumes
  the row is read-only (the claimable-profile future below stays open).
- **Seed data:** `TEAMS` in `src/lib/teams.ts` (32 entries, tested for four-per-division and
  valid hex) is the single source; `TEAM_NAMES` is now derived from it. `syncTeams()`
  (`src/lib/sync/teams.ts`) upserts the rows and runs first inside the daily players job
  and as `npm run sync teams`. A fresh database needs one run before any post can tag a
  team; the app degrades to an empty index with a hint until then.
- **Pages:** `/teams` (standings-shaped: AFC then NFC, one card per division, records from
  `NflGame`, favourite stars in place) and `/teams/[teamId]` — header band in the club's
  colours (text colour chosen by `readableTextOn()`), record, next game, favourite button
  with fan count, the season thread, then four views: **Discussion** (composer with the
  team fixed as a tag, Top/Recent/Moments like a player page), **News & Injury**
  (`listRecentOfficialThreads({ teamId })`, as recommended), **Roster** (tracked players
  grouped by position in depth-chart order) and **Schedule** (every week with byes,
  dates, and W/L results, our score first).
- **"About this team" means two things, deliberately.** A team's discussion and news are
  posts tagged with the team *or* tagged with a player who plays for it today
  (`aboutTeam()` in `queries/threads.ts`). The second half is what makes a team page lively
  on day one — every Mahomes thread is Chiefs talk — and since `Player.team` moves with a
  player, old posts follow him rather than the club. Explicit team tags are for posts
  about the team as a whole (a trade rumour tags two clubs).
- **Season thread:** `team-season:<teamId>:<year>`, one per team per year, seeded by
  `syncTeams()` (`buildTeamSeasonSeed`), tagged with the team and no player, kind
  `team-season` in `seed-kinds.ts` (a discussion, not "official"). The page shows the
  current one in its own card and, once there is more than one year, a row of year pills —
  that is the timeline. It is kept out of the discussion feed so it can't be voted around.
- **Team tags on posts and Moments:** `thread.teams` mirrors `thread.players` everywhere
  (`threadSelect`/`ThreadSummary.teams`, at most 3 per post, validated against the table);
  `TeamTagPicker` on both composers (static list, no fetch), rows show "in 🏈 Chiefs" next
  to the player chips, the detail page shows "Also about", and a post with a team but no
  player lives at `/threads/:id` with "back" going to the primary team's page. Team-change
  seeds tag both clubs, as the wrinkle below asked.
- **Favourites:** `toggleFavoriteTeam` action + `PUT /api/v1/teams/:id/favorite`; a strip of
  logos on the profile; "Your teams" at the top of `/teams`. Not on the homepage yet (the
  notes call that the obvious next step, not a request).
- **Elsewhere:** teams in search (header dropdown matches them locally, results page has a
  Teams group), the player page's team name links to the team page, a "🏈 Teams" header
  link (the Reddit-style relayout in §11 will reposition it) and a footer link;
  `GET /api/v1/teams` and `GET /api/v1/teams/:id` documented in API.md.
- **Not built, by design:** favourite teams feeding the homepage; a Teams tab in the phone
  bottom bar (five tabs is the limit; phones reach teams via search, player pages and the
  footer); an FK from `Player.team`.

**Built 2026-09-16 — Moments, exactly along the "extend Thread" path recommended below,
with the owner's three answers folded in (asked, not assumed):** 280 characters; desktop
shows the Threads | Moments toggle *with the flat sort row* underneath (mobile gets the
toggle + one dropdown, as specified); and Moments shipped *before* the Team entity, so
they carry player tags and the Highlight tag now and team tags arrive with §14's Team work.
- **Schema (migration `20260916130000_moments`):** `Thread.kind` (`PostKind`: THREAD |
  MOMENT), `Thread.isHighlight`, `Thread.mediaUrl`. `title` stays NOT NULL: a Moment
  stores the first line of its body there (`momentTitle()` in validation.ts), so every
  consumer of a title — search, notifications, mod tickets, the page `<title>` — kept
  working without a rewrite. Nothing user-facing shows that title for a Moment.
- **Writing:** `createMomentFor()` in `src/lib/services/posts.ts` (the `createMoment`
  action and `POST /api/v1/moments` both call it): body 1–280, player tags, Highlight
  flag, and one media link. The link is normalized against `src/lib/media.ts`'s
  allowlist (Giphy, Tenor, Imgur, Reddit's image hosts, X's image CDN, Unsplash) — a Giphy
  *page* link is turned into its media file; anything else is refused with a clear
  message rather than silently dropped. Same language screening and flagging as threads;
  an 8 s cooldown instead of a thread's 20 s.
- **Reading:** one `listMoments()` (recent/top, window, player, author, followed-by)
  behind every Moments list; `ThreadSummary` gained `kind`, `isHighlight` and
  `moment: { body, mediaUrl } | null`. Every existing thread list now filters
  `kind: "THREAD"` explicitly (homepage tabs, player page, profile Threads, Following,
  Your team, pins), so nothing that used to be a threads list quietly grew moments.
- **Where they show:** the homepage's second feed (`/?feed=moments`, sorts Recent /
  Top moments / Following — Following is its own list, independent of the Threads tab's,
  per the decision below); a Moments tab on every player page (`?feed=moments`); a
  Moments tab and `momentCount` on profiles — which is the number the hover card's
  reserved slot was waiting for. Rows and the detail page render a Moment body-first
  with the picture under it and a 🎬 Highlight pill in the meta line (`ThreadRow` /
  `ThreadView` branch on `thread.moment`; nothing else in the list pipeline changed).
- **Highlight** is a checkbox on both composers — threads can be highlights too.
- **Not done, by design:** team tags (needs the Team entity); the mobile tab bar was
  left alone (the feed toggle lives inside the home page, as specified).

**Vision, in the owner's own words: "almost as if Reddit, Twitter, and Sleeper had a
baby."** Reddit is already the shape of Threads (long-form, upvoted, discussed). Twitter
is the shape of the new "Moments" concept below (short, quick, live-reaction posts).
Sleeper is the shape of the Team-centric asks (favorite teams, team pages, team-tagged
posts) — treating an NFL team as a followable, page-having thing the way a fantasy app
treats your roster, not just a label on a player. Keep that framing in mind for tone —
this is about adding two new *dimensions* (quick reactions, teams) to a site that's so
far been entirely thread-and-player shaped, not just more thread features.

**The one foundational decision underneath most of this: a real `Team` entity needs to
exist.** Today, `Player.team` is just a plain string (a Sleeper abbreviation like `"SF"`),
and `TEAM_NAMES` (`src/lib/teams.ts`) is a static abbreviation → full-name lookup object —
there is no `Team` row anywhere to attach a favorite, a tag, or a season's worth of
discussion to. Favorite teams, team pages, team-tagged posts, and team-season discussion
threads all need *something* to foreign-key against. Recommend a real `Team` model
(id = the Sleeper abbreviation, so `Player.team` can eventually reference it directly;
name/conference/division seeded once from the existing `TEAM_NAMES` map, which becomes
the seed data rather than the live source of truth). This is the single biggest
underlying change in this whole request — worth calling out on its own rather than
letting it get lost inside four separate-sounding feature asks.

**Team pages — "similar to a player['s]" (the owner's own words).** A permanent page per
team, the same structural idea as `/players/[playerId]`: header (logo/colors, name,
record if available), an injury-report-style roster list (tracked players where
`Player.team` matches, reusing the existing player-list rendering), and a discussion feed
scoped to that team — mirroring how a player page is "the player's info + the player's
threads" today, just one level up.

**Update 2026-09-16 — a team page also needs its own News & Injury section, same idea
as the homepage's.** Not a new content pipeline: reuse `listRecentOfficialThreads()`
(§8, `src/lib/queries/threads.ts`) with an added team filter — official
injury/clearance/team-change/headline threads where any tagged player's `Player.team`
matches, same seed-kind filtering already built, just scoped down from "every tracked
player" to "this team's roster." One real wrinkle worth designing for up front rather
than discovering later: a **team-change** seed (a player signing/traded/released,
`buildTeamChangeSeed` in `src/lib/sync/seeds.ts`) is news for *both* the team a player is
leaving and the team they're joining — that thread should get tagged with both teams
(using the multi-team tagging from the item below), not just whichever team happens to
be current when the seed is created, or the losing team's fans never see it in their
team's feed.

**Future consideration, explicitly not for now — the owner wants teams to eventually be
able to "make their own profiles."** Not scoped or designed here, just flagged so the
foundation doesn't get built in a way that forecloses it: today, a Team page (like a
Player page) is entirely derived/read-only — nobody "owns" it. The owner's future idea
implies a verified team (or team-authorized person) could eventually claim and actively
manage a team's profile — custom bio/branding, official posts distinct from community
discussion — which is closer to a claimable business page than a wiki-style info page.
When that's actually designed, the natural mechanism already has a precedent in this
codebase: the admin-granted distinction pattern from §11 (Analyst/Celebrity/Influencer —
an admin grants a status to a specific account) extends naturally to "admin verifies this
account as the official manager of Team X." Nothing to build now — just don't design the
`Team` model as unchangeably read-only when this is on the eventual roadmap.

**Official team thread discussion, with a timeline per season.** Not a single eternal
thread — organized by season, browsable back through past ones, the same shape the
fantasy-hosting side already uses for `FantasyLeagueSeason`. Cheapest path: reuse the
existing seeded-thread machinery rather than inventing a new model — one auto-created,
`isSystemSeeded` official discussion thread per team per year, idempotent via a `seedKey`
exactly like the existing per-player "intro" thread (`buildIntroSeed`,
`src/lib/sync/seeds.ts`), e.g. `team-season:<teamId>:<year>`. The "timeline" is just that
team's list of these threads across years, newest first — doesn't need a bespoke
timeline UI component, a season picker like the one already built for `/fantasy/{league}`
would do.

**Team tag for posts/Moments.** Lets a post be *about* a team broadly, not tied to a
specific player — distinct from and additional to the existing player-tagging
(`thread.players`, plural, already supports tagging several players per post).
Recommend mirroring that exact pattern for teams (`thread.teams`, one or more) for
consistency rather than inventing a different tagging shape for teams vs. players. This
is also what makes a team page's discussion feed possible to query — "everything tagged
with this team," same idea as a player page's feed today.

**Favorite teams.** A lighter version of the existing player watchlist (`RosterEntry`) —
`FavoriteTeam` (or similar), `userId` + `teamId`, no cap needed the way rosters are capped
at 30, since realistically nobody has more than a handful of teams they actually care
about. Feeds team pages/personalization the same way rostered players already feed
"Your team" on the homepage — a natural pairing, not explicitly requested for the
homepage yet, but worth having in mind as the obvious next step once it exists.

**Highlight tag, for posts and Moments.** A simple label a poster chooses at
creation — not a media-upload feature. "Post a highlight/video of a play" almost
certainly means pasting a link (a clip, a tweet, a YouTube link) into the body the way
any link works in a post today, with the tag just marking "this one's a highlight" for
display (a badge/pill, similar visual treatment to the existing seed-kind flair pills)
and eventual filtering. Don't read this as "build video hosting" — that's a much bigger,
unrequested feature; keep it to a label.

**Moments — the new content type, and the UI restructure it implies.**
- **What it is:** short, quick, fun reactions to live plays — Twitter-shaped, not
  Reddit-shaped. The clearest structural difference from a Thread: a Moment likely has
  **no title**, just body text (a Thread requires one today). Voting, comments, and both
  new tags (Highlight, Team) still apply to a Moment the same way they apply to a Thread.
- **Recommend extending `Thread` rather than building a fully parallel model** — a Moment
  overlaps almost entirely with what a Thread already is (author, votes, comments,
  tagging, moderation) except for the title requirement and probably a tighter length
  cap. A `postType` column (or a boolean) with `title` made nullable keeps one set of
  infrastructure (`threadSelect()`/`toSummary()`, already the shared choke point every
  list goes through) rather than duplicating voting/commenting/tagging machinery in a
  second model. A fully separate model is defensible if Moments diverge further later
  (media attachments, a different UI card shape) — flagging the reuse path as the
  recommendation, not a mandate.
- **A character limit on the text body (owner request, 2026-09-16) — number not yet
  decided.** Follow the existing constant convention (`THREAD_BODY_MAX = 5000`,
  `COMMENT_BODY_MAX = 2000`, `src/lib/validation.ts:12-13`) and add a `MOMENT_BODY_MAX`
  well below both, matching the "short, quick, fun" framing. Given Moments is already
  described as "Twitter-shaped" throughout this section, 280 is the obvious default to
  float — not a decision made here, just the natural number given the comparison already
  in use.
- **GIFs, images, and "safe/legal" URLs are allowed — as embedded links, not uploads.**
  Consistent with how every other media field in this app works (`avatarUrl`,
  `bannerUrl`, `Player.photoUrl`): a pasted link that gets displayed, never a file the
  server stores. No upload/hosting pipeline exists anywhere in this codebase, and
  introducing one is a much bigger, separate piece of infrastructure than this request
  implies — don't build that as a side effect of this.
  - **"Safe/legal" is doing real work in that sentence — don't render arbitrary URLs as
    inline media.** Recommend an allowlist of known, reputable media hosts for anything
    actually *embedded* as an image/GIF (Giphy/Tenor for GIFs; a small set of trusted
    image CDNs) — the same pattern `next.config.ts`'s `images.remotePatterns` already
    uses to restrict Sleeper's headshot CDN as the only allowed external image source.
    A URL to anywhere else can still be *shared as a plain link* (already how links work
    in a post body today, unrestricted) — the allowlist only governs what gets rendered
    inline as a picture, not what can be typed.
  - **This does not close the moderation gap it sounds like it might.** The
    profanity/threat flagging system designed above (§11) is text-only — a word-list
    filter has nothing to say about the contents of an image or GIF. Restricting embeds
    to reputable platforms (which run their own content moderation) is real risk
    reduction, and not hosting the media yourself reduces direct liability versus
    storing it — but neither is a substitute for human moderation of what actually gets
    posted. Don't treat "we only allow Giphy" as "images are handled"; the same
    report-and-review path everything else relies on still applies here.
- **The tab UI, per the owner's own refinement of the idea (worth preserving verbatim
  reasoning, this took a couple of passes to land on) — clarified 2026-09-16 as a
  mobile-specific design, not necessarily desktop's too.** The owner realized after the
  fact that the compact three-button version below was really aimed at phone width,
  where a flat five-plus-option tab row (about to grow further with Moments' own sort
  options on top of Threads') stops fitting. **What desktop should look like instead is
  genuinely undecided — "we'll see," the owner's own words, not a decision to fill in.**
  Desktop has the horizontal room a flat row doesn't need to compromise on; don't assume
  it should copy the compact mobile pattern just because that's what's written down, and
  don't invent a desktop-specific alternative here either — ask, or treat it as a
  separate small design pass once Moments exists to actually look at. The mobile design
  itself, worth keeping as specified: three controls — **Button A "Threads"**,
  **Button B "Moments"** — the primary content-type switch — and a small **Button C**, a
  dropdown holding the *sort* options, contextual to whichever of A/B is active:
  - Threads selected → Button C offers what the tab row already has today: Top posts,
    Recent, News & Injury, Top matches (`homePostsTabSchema`,
    `src/lib/validation.ts:147`, currently `top | recent | news | matches | following`).
  - Moments selected → Button C offers Recent, Top moments, **and Following** — News &
    Injury (official seeded content is a Thread concept) and Top matches (fantasy-game
    highlights, also Thread-side) are the only two that drop out, since neither has a
    Moments equivalent.
  - **Decided 2026-09-16: Following lives in both dropdowns, independently.** Threads
    keeps its own Following filter exactly as today; Moments gets a *separate* Following
    option in its own dropdown — following the same person surfaces their Threads under
    one tab and their Moments under the other, rather than one shared "Following" mixing
    both content types together in one list.
- This restructures, rather than simply adds to, the current homepage posts-tab area
  (§11's "fold following into tabs" item and the existing `homePostsTabSchema` both
  predate Moments — revisit them together rather than building Moments as a bolt-on
  after the fact, since the tab-row shape itself is changing.

### 15. New logo/brand assets — final vector logo in the repo (owner, 2026-09-16)

**Status: resolved — the vector artwork itself is good.** A real vector SVG of the
chosen logo is saved at `public/brand/logo-final.svg` (622×359, transparent background,
two fill colors: `#00F08A` green and `#FFFFFF` white). This is genuine vector artwork —
actual paths, not a raster trace pretending to be one — and the owner confirmed it looks
right once actually rendered against the right background.

**A false alarm worth recording, since it'll happen again to whoever opens this file
next:** the SVG has a transparent background by design (built to sit on the site's dark
theme). Opening it directly in a plain browser tab — which is what happens automatically
when a file gets written in this workflow — renders "transparent" as white, and the
white/light-green shapes nearly disappear against white the same way they'd look wrong
on any wrong-colored background. **That's a viewing artifact, not a flaw in the file.**
Preview it against a dark background (the site's own `#0b0e12`, or any dark surface)
before judging it, not in a bare browser tab.

1. **Design confirmed 2026-09-16.** (a) The mascot/character face — sunglasses, a cap
   with a "W" and an upward arrow, holding a green price tag, shown in a few pose
   variants — is a **secondary asset**: a character for mascot-style appearances (empty
   states, error pages, that kind of personality touch) and social media graphics, not
   the site's primary icon/logo. (b) The "WT" monogram mark (the T's crossbar doubling
   as an upward arrow) paired with a small tag icon, in a vertical lockup with "WAIVER"
   (white) + "TAG" (green) beneath it — is the **confirmed final logo**, both the
   direction and the exact composition — this is what `logo-final.svg` is.
   - **One thing to get right when this becomes the actual favicon/app icon: crop to
     just the icon mark, not the full lockup.** The confirmed design includes the
     "WAIVERTAG" wordmark underneath the circular icon — right for a header or marketing
     use, but a favicon/app icon is typically square/circular and far too small to read
     text at that size. `public/icon.svg` (the actual source `scripts/icons.ts`/
     `npm run icons` rasterizes into `icon-192.png`, `icon-512.png`, `apple-icon.png` —
     the set built during the §13 rebrand) should be built from the icon mark alone,
     isolated from the wordmark below it.

2. **Done 2026-09-16 — the icon mark is split out and in use.** Two derived files, both
   generated from `logo-final.svg` by taking every path above the wordmark band (y < 275
   — paths 3–10 and 17–18; the band from y 280 down is "WAIVER" in white and "TAG" in green):
   - `public/icon.svg` — the mark centred at 76% on the dark rounded square (`#0b0e12`,
     `rx=112`), the same tile convention the previous icon used. `npm run icons` was re-run,
     so `icon-192.png`, `icon-512.png` and `apple-icon.png` are the new emblem. Checked
     rendered: WT, arrow and tag are all legible at 192px; no wordmark text.
   - `public/brand/mark.svg` — the mark alone, transparent, tight square viewBox, for use
     on the page rather than on a tile.
   **Wordmark decision, made as the middle path rather than either extreme the note
   offered:** `SiteWordmark.tsx` keeps the name as *text* (scales cleanly, no request,
   follows the theme) and now puts the emblem (`mark.svg`, 24px, a plain `<img>`) beside it
   — so the header and footer carry the real brand mark without giving up a text wordmark.
   Verified at 375px signed out: header fits, no overflow. If the owner would rather have
   the full image lockup in the header, that's a swap inside `SiteWordmark` only.
   The mascot/character is still a secondary asset with no use in the app yet.

   The original instructions for the split, kept for the record: `logo-final.svg`
   combines both the icon and the wordmark as one set of paths — it needs splitting
   before it can feed the icon pipeline. Rough map to speed that up: the icon mark is
   the upper region, roughly `y=30` to `y=270`; the "WAIVERTAG" wordmark sits in a band
   underneath, roughly `y=280` to `y=327` ("WAIVER" in the white paths, "TAG" in three
   green paths at the start of the file). Extract the upper-region paths, re-fit the
   viewBox tightly around them (square, for an app icon), and likely add back a dark
   rounded-square background rect to match the current icon's app-icon convention (the
   extracted paths alone have a transparent background, per the file's own `<desc>` —
   see the false-alarm note above for why that matters when previewing it).

**Also provided: horizontal lockups (icon + "WaiverTag" wordmark) in color and
monochrome** — potentially relevant beyond just the favicon. `SiteWordmark.tsx` (built
during the §13 rebrand to stop the logo text from being hand-split in JSX) currently
renders the wordmark as styled text, not an image — worth a decision on whether that
stays text-based (scales cleanly, no image request, matches how it's built now) or
switches to one of these image lockups once a final design is picked, rather than
assuming either way.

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
- `/league-winner` — the award: your pick, standings, the bracket (vote in the live round), past winners; admin panel at the top
- `/forgot`, `/reset` — password reset (emailed link)
- `/api/sync/players` — daily job: Sleeper dump → tracked players + injury/team seeds
- `/api/sync/news` — hourly job: Sleeper trending counts + ESPN headline seeds; also prunes
  rate-limit windows and advances any League Winner bracket round whose clock has run out
- `/api/players`, `/api/players/[playerId]` — read-only JSON

## Validation plan (before building further)

Seed pages for players your own friend group has rostered, live during an actual NFL
Sunday, and see whether people check WaiverTag instead of texting the group chat about a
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
2. **Email provider.** Password reset is wired to Resend (set `RESEND_API_KEY` +
   `EMAIL_FROM`); emailed alerts (§5) still need a sender that reads unread `Notification`
   rows. Bracket-round notifications (§7) are the obvious first one to add.
3. **ESPN dependency.** The news feed is unofficial. If it changes, `SEED_ESPN_NEWS=false`
   turns it off with no other effect; the Sleeper-only seeds keep running.
4. **Mobile app — the next big push.** The owner wants the product molded around an app;
   most users will be on phones. Done so far (Sept 2026): a web app manifest + icons
   (`src/app/manifest.ts`, `npm run icons`), theme colours and safe-area viewport so "Add
   to Home Screen" opens WaiverTag full-screen with its own icon, and a fixed bottom
   tab bar on phones (`MobileTabBar`: Players / Winner / Alerts / You) so the main
   surfaces are one thumb away. Every new screen is designed phone-first.

   **JSON API + token auth — done (Sept 2026), see [API.md](API.md).** `getCurrentUser()`
   accepts `Authorization: Bearer <token>` ahead of the cookie; tokens are ordinary
   `Session` rows, so one identity model serves both clients and "sign out everywhere"
   covers the app. `/api/v1/*` exposes one route per screen (home, player, thread, profile,
   League Winner — each a single call) and one per action, reusing the website's queries
   and actions. The four actions that redirected or only took `FormData` (sign-in, sign-up,
   new thread, new comment) were split into `src/lib/services/*`, which the actions and the
   API both call; everything else was already plain-args-in / result-out. Admin and
   moderation stay website-only.

   Remaining path, in order:
   1. **React Native / Expo app** against API.md, sharing `src/lib/validation.ts`, the
      response types, and the design tokens. Expo push notifications read the same
      `Notification` rows (a `PushToken` table + a sender in the hourly job).
   2. **Polish the installed web experience** meanwhile — an "Install WaiverTag" hint
      for iOS Safari (no install prompt there) and moving the header's sign-in/user menu
      into the "You" tab on phones.
   3. **CORS** only if the app is ever served as a website from another origin (Expo web).
5. **League Winner tiebreak.** Ties in a bracket match go to the better seed. The owner's
   preferred tiebreak is average PPG; that needs a stats feed — see §7.
6. **"News & Injury" homepage tab.** Built — see §8. Possible follow-up: the same tab on
   player pages (a "News" filter next to Top/Recent), if people want it there too.
7. **Fantasy league hosting.** Foundation built — schema, tested engine, season lifecycle,
   and the admin-only `/fantasy` preview (see §9 for the status list and what going public
   still needs). Constraints unchanged: no paid stats feed, nothing user-facing this season.
8. **Owner backlog (mobile, League Hub copy, profiles/badges, Trusted role, homepage
   order).** Planned, nothing built — see §11. Two things in it need an answer from the
   owner before starting: whether "notifications on mobile" means fixing the existing
   in-app inbox's mobile layout or building real push notifications from scratch, and
   whether Analyst/Celebrity/Influencer badges should be grantable by Trusted or
   admin-only.
9. **Rebrand to WaiverTag.** Not built — see §13 for the full scope: brand changes,
   the League Winner game keeps its name, the domain stays `fleaguewinner.com` for now
   (the owner is moving domains separately, on his own timeline). The doc includes a
   starting map of every file that needs a look, sorted into brand-vs-game, but flags
   itself as not exhaustively verified — re-grep after the pass to confirm completeness.
10. **Moments, Team pages, and a real Team entity.** Both built 2026-09-16 — see §14.
    `Team` is a real model now (seeded from `src/lib/teams.ts` by `syncTeams()`), with
    `/teams` and `/teams/[teamId]`, team tags on posts/Moments, favourites and a per-season
    team thread; Moments is the Twitter-shaped content type alongside Threads.
11. **New logo/brand assets — final logo confirmed and vectorized 2026-09-16.** See §15.
    Real vector source is saved at `public/brand/logo-final.svg` (the icon-over-wordmark
    lockup); the mascot is a secondary asset for mascot appearances and social posts.
    Still needed: extracting just the icon-mark paths from that file into
    `public/icon.svg` (a rough y-coordinate map for the split is in §15) — the file as
    saved is the full lockup, not yet isolated down to an icon-only source.
