# WaiverTag JSON API (`/api/v1`)

The contract the mobile app is built against. Every route lives under
`src/app/api/v1/` and reuses the same queries and actions as the website, so the app and
the site can never disagree about what a thread, a pick, or a roster looks like.

## Basics

- **Base URL:** `https://<your-domain>/api/v1` (locally `http://localhost:3000/api/v1`).
- **Format:** JSON in, JSON out. Dates are ISO-8601 strings.
- **Errors:** `{ "error": "human-readable message" }` with a status you can branch on:
  `400` bad input · `401` sign in first · `403` not allowed · `404` not found ·
  `409` conflict (e.g. your list of players is full) · `500` our fault.
- **Auth:** `Authorization: Bearer <token>`. Get a token from sign-in/sign-up, store it
  securely on the device (Keychain / Keystore), send it on every request. Reads work
  without a token; writes need one. Tokens last a year and are renewed while in use — the
  same sessions the website's cookie uses, so signing out on the site's account page
  ("sign out everywhere") also signs out the app.
- **No CORS headers yet.** A native app doesn't need them; if the app is ever run as a
  website (Expo web) on a different origin, add them in `src/lib/api.ts`.
- **Cookie writes must be same-origin.** The routes also accept the website's session
  cookie; a non-GET request carrying it from another `Origin` gets `403 Cross-site request
  refused.` Bearer requests are never affected.

## Auth

| Method & path | Body | Returns |
| --- | --- | --- |
| `POST /auth/sign-up` | `{ username, email, password }` | `201 { token, expiresAt, user }` |
| `POST /auth/sign-in` | `{ email, password }` | `{ token, expiresAt, user }` |
| `POST /auth/sign-out` 🔒 | — | `204` (revokes this token only) |
| `POST /auth/forgot` | `{ email }` | `{ sent: true }` — emails a link to the website's reset page |

`user` is `{ id, username, email, hasPassword, role, actualRole }` where `role` is `USER`,
`MODERATOR` or `ADMIN`. `actualRole` is the account's real role; on the website an admin or
moderator can browse "as" a lower role, which lowers `role` but never `actualRole`. Bearer
requests carry no such cookie, so for the app the two are always equal. Sign-in/sign-up are rate-limited per email and per IP like the
website; a suspended account gets `400 "This account has been suspended."`.

## Me 🔒

| Method & path | Body | Returns |
| --- | --- | --- |
| `GET /me` | — | `{ user, unreadCount }` |
| `PATCH /me` | `{ email?, newPassword?, currentPassword? }` | `{ user }` |
| `GET /me/roster` | — | `{ roster: Player[], isRosterPublic }` |
| `PATCH /me/roster` | `{ isRosterPublic }` | `{ isRosterPublic }` |
| `PUT /me/roster/:playerId` | — | `{ onRoster: true, rosterSize }` (idempotent add) |
| `DELETE /me/roster/:playerId` | — | `{ onRoster: false, rosterSize }` |
| `GET /me/notifications?limit=` | — | `{ notifications, unreadCount }` |
| `POST /me/notifications/read` | — | `{ unreadCount: 0 }` |
| `GET /me/rules?playerId=` | — | `{ kinds, rules }` (omit `playerId` for the rules covering all your players) |
| `PUT /me/rules` | `{ playerId: string \| null, type, enabled, threshold? }` | `{ enabled, threshold }` |

`kinds` describes every alert type (`type`, `label`, `description`, optional `threshold`
default) so the app can render the settings panel without hard-coding it.

## Screens (one call each)

| Method & path | Returns |
| --- | --- |
| `GET /home?top=day\|week\|all&limit=` | `{ trending, top: { window, threads }, news, season }` + `{ roster, rosterFeed, following }` when signed in |
| `GET /players?q=&position=&limit=&untracked=1` | `{ players, rosteredIds }` — `untracked=1` also searches the fantasy draft pool |
| `GET /players/:id?sort=top\|recent&t=day\|week\|all` | `{ player, threads: { sort, window, items }, rosteredBy, onRoster, rules, leagueWinner: { picks, titles, seasonYear } }` |
| `GET /communities?q=&limit=` | `{ communities: [{ id, slug, name, description, createdAt, creator, memberCount, threadCount, recentThreads, viewerJoined }] }` — most popular first (DESIGN_NOTES §11) |
| `GET /communities/:slug?sort=&t=&feed=moments&limit=` | `{ community, threads: { sort, window, moments, items } }` |
| `GET /teams` | `{ divisions: [{ conference, division, teams: [{ id, name, city, nickname, conference, division, color, altColor, logoUrl, record: { wins, losses, ties }, favoriteCount, viewerFavorite }] }] }` — AFC then NFC, East → North → South → West, standings order within a division (DESIGN_NOTES §14) |
| `GET /teams/:id?view=discussion\|news\|roster\|schedule&sort=top\|recent&t=&feed=moments&limit=` | `{ team, seasonThreads, threads?, news? }` — `team` always carries the record, `next` game, `roster` (tracked players) and the season's `schedule` rows; `threads` (`{ sort, window, moments, items }`) comes with `view=discussion` (the default), `news` with `view=news`. `seasonThreads` are the per-season team threads, newest year first, each with a `year` |
| `GET /threads/:id` | `{ thread }` — includes `body` and `comments` |
| `GET /users/:id?tab=threads\|comments\|players\|followers\|following` | `{ profile, <tab> }` — `players` (the watchlist; `tab=team` still accepted) is `null` when private. `profile` carries `bannerUrl` (may be null) and `bannerFocus` (0–100, the vertical object-position) alongside `avatarUrl`, `aura`, `threadCount` — the website's hover card reads this with `limit=1` |
| `GET /league-winner` | `{ season, standings, bracket, pastSeasons, callers, yourPick, eligible }` |

Every thread in every list has the same shape (`ThreadSummary` in
`src/lib/queries/threads.ts`): `id, playerId, player, title, score, createdAt,
isSystemSeeded, seedKind, sourceUrl, commentCount, author, viewerVote, poll, players, teams, mentions, staffPinKeys`. `playerId`/`player`
are the primary player (null for a general post); `players` lists every tagged player; `teams` lists every
tagged NFL team (`{ id, name, nickname, logoUrl }`, primary first — usually empty). `mentions` are the accounts the
body @-mentions (`{ userId, handle, username }` — `handle` is the token in the text, `username` the current name to show);
comments carry the same. `staffPinKeys` lists the pages staff pinned the post to (`"home"`, `"player:<id>"`, `"team:<id>"`).
`community` is `{ id, slug, name }` when the post was made in a community, else null. `excerpt` is a Thread's
full body for the preview under its title (clamp it to a couple of lines; null for Moments). `poll` is null or
`{ id, total, options: [{ id, label, playerId, votes }], viewerOptionId }`. `seedKind` is
`injury | injury-cleared | team | team-season | news | trending | intro | null` — the flair; labels and
colours are in `src/lib/seed-kinds.ts`.

## Posting & voting 🔒

| Method & path | Body | Returns |
| --- | --- | --- |
| `POST /players/:id/threads` | `{ title, body, poll?, playerIds?, teamIds?, communityId? }` — the route's player is the first tag; `playerIds` adds more; `teamIds` (≤ 3 Sleeper codes) tags NFL teams; `poll` is `{ options: [{ playerId?, label }] }` (2–5) for a start/sit poll (its players get tagged too) | `201 { threadId, playerId, path }` |
| `GET /moments?sort=recent\|top&top=day\|week\|all&playerId=&limit=` | `{ moments }` — Moments (DESIGN_NOTES §14): same shape as threads, with `kind: "MOMENT"` and `moment: { body, mediaUrl }` |
| `POST /moments` (bearer) `{ body, mediaUrl?, isHighlight?, playerIds?, teamIds?, communityId? }` | `201 { threadId, playerId, path }` — body ≤ 280 chars; `mediaUrl` must be a direct https link on an allowed host (Giphy/Tenor/Imgur/Reddit/X) or it's refused |
| `POST /threads` | same body; `playerIds` may be empty for a general post; `teamIds` optional | `201 { threadId, playerId, path }` — `path` is where the thread lives (`/players/:id/threads/:id` or `/threads/:id`) |
| `POST /threads/:id/comments` | `{ body }` | `201 { commentId, commentCount }` |
| `PUT /threads/:id/vote` | `{ value: 1 \| -1 }` | `{ score, viewerVote }` — same vote again removes it |
| `PUT /threads/:id/poll` | `{ optionId }` | `{ poll }` — vote on the start/sit poll; voting again moves it |
| `DELETE /threads/:id` | — | `204` (author, moderator or admin) |
| `DELETE /comments/:id` | — | `204` (author, moderator or admin) |
| `PUT /users/:id/follow` | `{ following: boolean }` | `{ following, followerCount }` (idempotent) |
| `PUT /teams/:id/favorite` | `{ favorite: boolean }` | `{ favorite, favoriteCount }` (idempotent) — an NFL team, not a fantasy team |
| `POST /communities` | `{ name, description? }` | `201 { id, slug }` — NFL team names are refused; one new community per account per day |
| `PUT /communities/:slug/membership` | `{ joined: boolean }` | `{ joined, memberCount }` (idempotent) |

Posting has the website's cooldowns (one thread per 20 s, one comment per 5 s) and length
limits (`src/lib/validation.ts`).

## League Winner 🔒

| Method & path | Body | Returns |
| --- | --- | --- |
| `PUT /league-winner/pick` | `{ playerId }` | `{ pick }` — refused once predictions close or for an ineligible player |
| `DELETE /league-winner/pick` | — | `204` |
| `PUT /league-winner/matches/:id/vote` | `{ playerId }` | `{ match }` with fresh tallies — refused once the round closes |

`season` (from `GET /league-winner` and `GET /home`) carries everything the app needs to
render the right phase: `status`, `isOpen`, `predictionsCloseAt`, `bracketStartsAt`,
`bracketRound`, `bracketRoundName`, `bracketRoundClosesAt`, `bracketOpen`, `winner`,
`previousWinner`, `totalPicks`.

## Not in the API (website only)

Admin and moderation controls (open a season, run the bracket, make moderators, suspend
accounts, eligibility overrides) and the password-reset *completion* page. Deleting your
own posts is in.

## Adding a route

1. Put the logic in `src/lib/queries/*` (read) or `src/lib/actions/*` / `src/lib/services/*`
   (write) so the website gets it too.
2. `export const GET = api(async (request, { params }) => { … })` — `api()` turns thrown
   `ApiError`s and zod errors into `{ error }` responses; `requireApiUser()` for 🔒 routes;
   `readJson(request, schema)` for bodies; `unwrap(actionResult)` to map `{ ok: false }`.
3. Add it to the tables above.
