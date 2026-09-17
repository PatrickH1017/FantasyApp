@AGENTS.md

# WaiverTag — notes for AI assistants

Read [README.md](README.md) (layout, scripts) and [DESIGN_NOTES.md](DESIGN_NOTES.md)
(product decisions) before changing anything substantial.

## Commands

- `npm run dev` — dev server on :3000. `npm run build` runs `prisma generate` first.
- `npm run lint && npm run typecheck && npm test` — all three must pass before finishing.
- `npm run sync [players|schedule|news|trending|teams]` — run the seeding jobs locally. Sleeper's
  `/players/nfl` dump should be fetched at most once a day; `news`/`trending` are cheap.
  `teams` upserts the 32 `Team` rows from `src/lib/teams.ts` (the players job runs it first);
  a fresh database needs it once before anything can tag a team.
- Schema change → edit `prisma/schema.prisma` → `npm run db:migrate:dev -- --name <what>`
  (interactive). In a non-interactive shell use
  `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script`
  to write `prisma/migrations/<timestamp>_<name>/migration.sql`, then `npm run db:migrate`.
  Never edit an already-applied migration.

## Conventions

- Reads live in `src/lib/queries/*`, writes in `src/lib/actions/*` (`"use server"` files).
  Pages and `/api` routes stay thin and reuse them.
- Every Server Action checks `getCurrentUser()` itself; never trust the client for identity.
  `getCurrentUser()` accepts a bearer token (the mobile app) or the cookie (the site).
  `SessionUser.badges` is the byline set (identity marks + chosen award) — anything that
  shows the signed-in user's name (the header) renders `<UserBadges>` from it.
- `src/lib/services/*` hold write logic shared by Server Actions and `/api/v1` routes. They
  take an already-authenticated `SessionUser` — never export them from a `"use server"`
  file (a client could pass any user). Routes go through `api()` in `src/lib/api.ts` and
  are documented in API.md; admin/moderation stay website-only.
- `src/proxy.ts` must stay free of database/Prisma imports — it only touches the cookie.
  Cookie attributes live in `src/lib/session-cookie.ts` so proxy and auth.ts agree.
- Two names per account: `User.username` is the unique handle (via `User.usernameKey` =
  `toUsernameKey(username)`) and is what every byline shows; `User.displayName` is an
  optional, deliberately non-unique friendly name that appears on the profile only. Never
  put a display name in a byline — that's the impersonation route the split avoids. Passwords are
  scrypt hashes (`password.ts`); emails are stored lower-cased.
- Reading never requires a session. Only Server Actions call `getCurrentUser()`.
- Roles: `ADMIN` is derived from `ADMIN_EMAIL` (comma-separated list, never stored) **and
  only once that address is confirmed** — an unverified email is never an admin, whatever
  the list says (`resolveRole`; every select that feeds it carries `emailVerifiedAt`);
  `MODERATOR` and `TRUSTED` are stored. The ladder is `USER < TRUSTED < MODERATOR < ADMIN`: staff
  (`canModerate`) means moderators and admins; a trusted member is a preview tester with no
  moderation powers — gate a feature that wants their feedback on `canPreview`, never on
  the role name. Check permissions with `src/lib/permissions.ts` inside the action, not
  just in the UI.
- Footer links, contact email and site name come from `src/lib/site.ts` / `NEXT_PUBLIC_*`.
- Anything that creates a thread, comment, or vote must call the notification dispatcher
  (`src/lib/notifications/dispatch.ts`) — wrapped in `.catch` so it can't fail the write.
- Sync jobs (`src/lib/sync/*`) must not import `server-only` (they also run via tsx from
  `scripts/sync.ts`). Seed builders in `seeds.ts` are pure — add tests when adding one.
- Every auto-created thread needs a unique `seedKey`; inserts go through `insertSeeds()`.
  The key's prefix is the thread's *kind* (`injury:`, `espn:` …) — `src/lib/seed-kinds.ts`
  maps it to the flair and decides what the homepage News & Injury feed shows. A new seed
  kind needs a prefix entry there (and a test) or it renders with the generic "auto" pill.
- Injury status is shown ESPN-style *on the headshot* (`PlayerAvatar injuryStatus` →
  colored ring + corner letter). Only use the `InjuryBadge` text pill where there is room
  for the full word (player page header). Colors/codes live in `src/lib/injury.ts`.
- UI colors come from the tokens in `src/app/globals.css` (`bg-card`, `text-muted`,
  `border-edge`, `text-accent`, `text-up`/`text-down`, …). Don't introduce raw `gray-*`
  classes — they break dark mode.
- Never add a root `src/app/loading.tsx`. A loading boundary makes Next flush a 200 shell
  before the page decides anything, so a gated page's `notFound()` can no longer set the
  404 status (DESIGN_NOTES §12). Each public area opts into `PageSkeleton` with its own
  `loading.tsx`; `/mods` and `/fantasy` have none on purpose, and a new staff-gated area
  must not sit under one either.
- A username that links to a profile goes through `UserLink` (`src/components/UserLink.tsx`),
  not a bare `<Link href="/u/…">` — it's what gives desktop the hover-preview card. It
  takes the same `className`/children, so it's a drop-in.
- Client components are the exception, not the rule: only forms, vote/follow buttons,
  the player list filter, avatar fallback, and the user menu need `"use client"`.
- The rails (DESIGN_NOTES §11) are desktop-only and one architecture: `RailShell`
  (`src/components/rail/RailShell.tsx`, `side` + `layout` + a list of `RailPanel`s) is
  rendered twice by `SideRailClient` — left (`layout="tabs"`: your fantasy rosters) and
  right (`layout="stack"`: the scoreboard above your favourite NFL teams). Persistent 320px
  cards in the page margins from `2xl`, an icon dock + drawer from `lg` to `2xl`. A new
  panel = one `RailPanel` entry in `SideRailClient` + one panel component under
  `src/components/rail/`; never a third shell. Panel data goes through a website-only
  `/api/rail/*` route, not `/api/v1`. The scoreboard's ESPN refresh lives in
  `queries/scoreboard.ts` and is throttled per instance — don't add another ESPN poller.
- Lists of threads always go through `threadSelect()` / `toSummary()` in
  `src/lib/queries/threads.ts` so every list (player page, profile, feed) has one shape.
- NFL teams are real rows (`Team`, id = Sleeper abbreviation — DESIGN_NOTES §14). Static
  facts (names, divisions, colours) live in `src/lib/teams.ts` and are *seeded* into the
  table by `syncTeams()`; never hand-edit a Team row. `Player.team` stays a plain string
  (no FK) so an unknown Sleeper code can't break the daily sync. Posts carry team tags
  (`ThreadTeam` / `thread.teams`) exactly like player tags; "about this team" queries go
  through `aboutTeam()` in `queries/threads.ts` (tagged with the team, or with a player on
  it today). Team pages are `/teams/[teamId]`; a per-season team thread is the
  `team-season:` seed kind.
- @-mentions (DESIGN_NOTES §11): a body's `@Their_Name` tokens are resolved to accounts
  *at write time* (`resolveMentions()` in `services/posts.ts`, via `src/lib/mentions.ts`,
  pure and tested) into `ThreadMention`/`CommentMention`; never re-parse text at read
  time. Render bodies with `<MentionText>` (links via `UserLink`, current username) and
  compose with `<MentionTextarea>`. `MENTION` is a Notification type, never a rule.
- Communities (DESIGN_NOTES §11): `Community` rows, one per post via `Thread.communityId`
  (player/team tags are independent). Name rules live in `src/lib/communities.ts` — NFL team
  names are reserved there; run every create through `createCommunityFor()`. Pages are
  `/communities` and `/c/[slug]`; the rail's Communities panel reads `/api/rail/communities`.
- League polls (DESIGN_NOTES §11) are `LeaguePoll` rows, opened/closed by the commissioner
  (`createLeaguePoll`/`closeLeaguePoll` in `actions/fantasy.ts`) and voted on by members
  (`voteLeaguePoll`); they show only in the right rail's League panel on `/fantasy/{league}`
  pages (`LeaguePanel`, data from `/api/rail/league/:id`). Not the site's thread polls.
- The header's centring is `HeaderLayout` (client): it measures the edge clusters and sizes
  the centred bar; section links are data (`HeaderNavItem[]`) split left/right of the bar,
  and each side keeps its labels only while they fit beside its cluster. The header is one
  shape for every tier: staff-only things are a Mods link built server-side in `SiteHeader`
  and the view-as switch at the outer end of the account cluster — never a hidden or
  space-reserving element in a member's page.
- Staff pins (DESIGN_NOTES §11) are `StaffPin` rows keyed by surface (`src/lib/pins.ts`),
  written only by `toggleStaffPin` (`canModerate`), read by `listStaffPins(scope)`. A list
  that staff may pin to passes `pinScope` to `ThreadList`; `Thread.pinnedAt` stays the
  author's own profile pin — don't reuse it.
- Raw SQL only through `prisma.$queryRaw\`…\`` / `$executeRaw\`…\`` — the `*Unsafe`
  variants are a lint error (`eslint.config.mjs`, DESIGN_NOTES §12).
- Security (DESIGN_NOTES §12): every response carries the Content-Security-Policy in
  `next.config.ts` — a third-party script, stylesheet or fetch needs its origin added there
  first, and `dangerouslySetInnerHTML` stays absent. `api()` refuses cookie-carrying writes
  from another origin; emailed links come from `APP_URL` (set it in production).
- Moments are Threads with `kind = MOMENT` (DESIGN_NOTES §14): same votes, comments,
  tags, moderation. Any query that means "threads" must say `kind: "THREAD"`; Moments
  lists go through `listMoments()`. A Moment's `title` is a derived excerpt — never show
  it; render `thread.moment.body`. Inline media only from `src/lib/media.ts`'s allowlist,
  normalized at write time in `createMomentFor()`.
- Product rule from the owner: user-facing features stay free (traction first). Don't
  gate anything behind a paid tier without asking.
- Validation schemas live in `src/lib/validation.ts` (zod v4) and are shared by actions.
- League Winner: rules (eligibility, seeding, tiebreaks, labels) are pure in
  `src/lib/league-winner.ts` and tested; the bracket engine is `src/lib/bracket.ts`
  (server, no auth — the Server Actions in `actions/league-winner.ts` check the admin and
  call it; the hourly job calls `runBracketClock()`). Never advance a round from
  a page render. `npm run league-winner` prints the state; see DESIGN_NOTES §7.
- The owner wants the product molded around a phone app — design new screens phone-first.
  Phones get a fixed bottom tab bar (`MobileTabBar`); pages need no extra bottom padding
  (the layout adds it). The manifest/icons come from `src/app/manifest.ts` + `npm run icons`.
  Stacked cards, big tap targets, no hover-only affordances. Check layouts at 375px.
- Fantasy hosting (`/fantasy`, DESIGN_NOTES §9) is staff-only *except* the one league
  flagged `showcase` — a read-only public demo. Management pages (settings, import, draft)
  call `requireFantasyAdmin()`; the read-only ones call `requireLeagueView(leagueId)`,
  which returns `{ user, staff, demo }` and 404s a visitor anywhere but the demo. Either
  way it happens *before fetching anything* (a layout-only gate leaks page data through
  streaming), and every write action still starts with the admin check, which is what makes
  the demo read-only by construction. `npm run demo-league` rebuilds the demo. Rules are pure in `src/lib/fantasy/*` with tests;
  `service.ts` is the lifecycle and must stay free of `server-only` (it runs from tsx).
  Standings tiebreaks must be deterministic — never a pairwise head-to-head comparator.
  Weekly scoring reads `PlayerWeekStat`; two writers fill it — `simulate.ts` and the stats
  feed (`src/lib/stats/import.ts`, SportsDataIO). A trial key's data is scrambled and must
  stay `simulated = true`; never mark rows real unless `isScrambled()` says they aren't.
  Lineups freeze with points when scored.
  The draft room polls `/api/fantasy/draft/[seasonId]` (which runs the clock) — never
  advance a draft from a page render.

## Environment

- `.env` holds the live Supabase `DATABASE_URL`; `.env.example` documents every variable.
- Node is at `C:\Program Files\nodejs` on this machine; it may not be on PATH in every
  shell.
