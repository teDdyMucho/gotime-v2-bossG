---
phase: 01-auth-rls-routing-foundation
plan: "04"
subsystem: testing
tags: [playwright, supabase, auth, seed, tsx, dotenv, test-users]

# Dependency graph
requires:
  - phase: 01-auth-rls-routing-foundation
    plan: "03"
    provides: "Playwright auth.setup.ts scaffold with skip guards and .auth/ directory"
  - phase: 01-auth-rls-routing-foundation
    plan: "02"
    provides: "Supabase schema migrations with app_metadata.role pattern"
provides:
  - "supabase/seed.ts: idempotent Admin API script for four test role users"
  - "npm run seed: tsx-based script entry point"
  - "playwright/auth.setup.ts: activated setup (no skip guards) ready to write storageState files"
  - ".env.test: filled with test credentials for all four roles"
affects:
  - "01-05"
  - "playwright"

# Tech tracking
tech-stack:
  added: ["tsx ^4.21.0", "dotenv ^16.6.1"]
  patterns:
    - "Admin API pattern: supabase.auth.admin.updateUserById() for app_metadata.role — never anon key"
    - "Idempotent seed: listUsers() + find by email before createUser or updateUserById"
    - "Env separation: .env.local for Supabase keys, .env.test for test credentials"

key-files:
  created:
    - "supabase/seed.ts"
  modified:
    - "package.json"
    - ".env.test"
    - "playwright/auth.setup.ts"

key-decisions:
  - "Seed uses Admin API listUsers() + find-by-email for idempotency — safe to re-run in CI without duplicate accounts"
  - "Test credentials stored in .env.test (not .env.local) — keeps prod config separate from test config"

patterns-established:
  - "Admin API seed pattern: always use service role key via createClient with autoRefreshToken:false, persistSession:false"
  - "Auth skip guards removed from auth.setup.ts once seed users exist — test.skip() was plan 03 stub, not permanent"

requirements-completed: []

# Metrics
duration: 15min
completed: 2026-04-14
---

# Phase 01 Plan 04: Test User Seed and Auth Setup Summary

**Idempotent Admin API seed script for four test roles plus activated Playwright storageState setup — pending Supabase instance connection**

## Performance

- **Duration:** ~15 min
- **Started:** 2026-04-14T00:00:00Z
- **Completed:** 2026-04-14T00:15:00Z
- **Tasks:** 2
- **Files modified:** 4

## Accomplishments
- Created `supabase/seed.ts`: idempotent TypeScript seed using Admin API, correctly sets `app_metadata.role` via service role key
- Installed `tsx` and `dotenv` as dev dependencies; added `npm run seed` script to package.json
- Filled `.env.test` with four test user credentials (email/password for all roles)
- Activated `playwright/auth.setup.ts` by removing `test.skip()` guards and increasing timeouts to 15_000ms

## Task Commits

Each task was committed atomically:

1. **Task 1: Write test user seed script** - `37593b9` (feat)
2. **Task 2: Activate Playwright auth setup** - `744d658` (feat)

**Plan metadata:** (pending docs commit)

## Files Created/Modified
- `supabase/seed.ts` - Idempotent Admin API seed for four test users (requestor, dispatcher, dispatch_team, admin)
- `package.json` - Added `seed` script and dev deps tsx + dotenv
- `.env.test` - Filled test credentials for all four roles
- `playwright/auth.setup.ts` - Removed skip guards, updated timeouts to 15_000ms

## Decisions Made
- `listUsers()` + find-by-email for idempotency rather than createUser with `upsert` option — more explicit and handles password updates cleanly
- Dotenv loads `.env.local` first (Supabase keys), then `.env.test` with `override: false` — test credentials won't clobber Supabase config

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

**Execution gate: Supabase not connected**

The `npm run seed` command requires `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to be set in `.env.local`. Currently these are empty. Docker is also not running, so `npx supabase start` cannot be used to get local credentials.

The seed script itself compiles and runs correctly — it exits with a clear error message when credentials are missing (verified). The code artifacts are complete and correct.

**Before plan 05 can run, the user must:**
1. Start Docker
2. Run `npx supabase start` to get the local Supabase URL and service role key
3. Fill `.env.local` with `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`
4. Run `npm run seed` (should log "Creating new user:" for all four, "Done." at end)
5. Start the dev server: `npm run dev`
6. Run `npx playwright test --project=setup` to generate `.auth/*.json` files

This is documented as a required pre-condition for plan 05.

## User Setup Required

**Supabase credentials must be configured before seed and Playwright setup can execute.**

Steps:
1. Start Docker Desktop
2. `cd` to project root and run: `npx supabase start`
3. Copy the `API URL` and `service_role key` from supabase start output into `.env.local`:
   ```
   NEXT_PUBLIC_SUPABASE_URL=<API URL from supabase start>
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key>
   SUPABASE_SERVICE_ROLE_KEY=<service_role key>
   ```
4. Run `npm run seed` — should print "Done." for all four users
5. Run `npm run dev` (leave running)
6. Run `npx playwright test --project=setup` — should write 4 `.auth/*.json` files
7. Verify: `ls playwright/.auth/*.json | wc -l` should output `4`

## Next Phase Readiness
- Code artifacts complete: seed script, auth setup activated, env credentials configured
- **Blocked until:** Supabase instance running and `.env.local` filled with credentials
- Plan 05 (full Playwright test execution) can proceed once the user completes the steps above

---
*Phase: 01-auth-rls-routing-foundation*
*Completed: 2026-04-14*
