@AGENTS.md

# WhatNow — notes for AI assistants

Read [README.md](README.md) (layout, scripts) and [DESIGN_NOTES.md](DESIGN_NOTES.md)
(product decisions) before changing anything substantial.

## Commands

- `npm run dev` — dev server on :3000. `npm run build` runs `prisma generate` first.
- `npm run lint && npm run typecheck && npm test` — all three must pass before finishing.
- `npm run sync [players|news|trending]` — run the seeding jobs locally. Sleeper's
  `/players/nfl` dump should be fetched at most once a day; `news`/`trending` are cheap.
- Schema change → edit `prisma/schema.prisma` → `npm run db:migrate:dev -- --name <what>`
  (interactive). In a non-interactive shell use
  `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script`
  to write `prisma/migrations/<timestamp>_<name>/migration.sql`, then `npm run db:migrate`.
  Never edit an already-applied migration.

## Conventions

- Reads live in `src/lib/queries/*`, writes in `src/lib/actions/*` (`"use server"` files).
  Pages and `/api` routes stay thin and reuse them.
- Every Server Action checks `getCurrentUser()` itself; never trust the client for identity.
- Sync jobs (`src/lib/sync/*`) must not import `server-only` (they also run via tsx from
  `scripts/sync.ts`). Seed builders in `seeds.ts` are pure — add tests when adding one.
- Every auto-created thread needs a unique `seedKey`; inserts go through `insertSeeds()`.
- UI colors come from the tokens in `src/app/globals.css` (`bg-card`, `text-muted`,
  `border-edge`, `text-accent`, `text-up`/`text-down`, …). Don't introduce raw `gray-*`
  classes — they break dark mode.
- Client components are the exception, not the rule: only forms, vote buttons, the
  player list filter, avatar fallback, and the user menu need `"use client"`.
- Validation schemas live in `src/lib/validation.ts` (zod v4) and are shared by actions.

## Environment

- `.env` holds the live Supabase `DATABASE_URL`; `.env.example` documents every variable.
- Node is at `C:\Program Files\nodejs` on this machine; it may not be on PATH in every
  shell.
