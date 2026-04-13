---
phase: 01-auth-rls-routing-foundation
plan: 01
subsystem: testing
tags: [playwright, e2e, role-switching, storageState, rls, auth]

# Dependency graph
requires: []
provides:
  - "Playwright installed with @playwright/test and Chromium browser"
  - "playwright.config.ts with setup + chromium projects and storageState wiring"
  - "Four-role auth setup (auth.setup.ts) with env-var skip guards for all roles"
  - "rls-role-switching.spec.ts — covers AUTH-01, AUTH-04, AUTH-09 role isolation"
  - "rls-ownership.spec.ts — covers DB-08 trip ownership negative test"
  - "realtime-smoke.spec.ts — covers DB-04, DB-07 Realtime publication check"
  - "playwright/.auth/.gitkeep + gitignore wiring for session token files"
  - ".env.test template with all eight credential variable names"
affects:
  - "02-next-app-scaffold"
  - "03-rls-migration"
  - "04-test-seed-playwright-activation"

# Tech tracking
tech-stack:
  added:
    - "@playwright/test 1.x (devDependency)"
    - "Chromium browser (via playwright install)"
  patterns:
    - "Multi-role Playwright storageState: one login per role per run, reused across tests"
    - "Skip guards on setup + chromium tests when storageState files absent (Wave 0 pattern)"
    - "testDir override per project: setup project uses ./playwright/, chromium uses ./playwright/tests/"

key-files:
  created:
    - "playwright.config.ts"
    - "playwright/auth.setup.ts"
    - "playwright/tests/rls-role-switching.spec.ts"
    - "playwright/tests/rls-ownership.spec.ts"
    - "playwright/tests/realtime-smoke.spec.ts"
    - "playwright/.auth/.gitkeep"
    - ".env.test"
    - ".gitignore"
    - "package.json"
  modified: []

key-decisions:
  - "Wave 0 test stubs skip gracefully when storageState absent — tests are RED by design until plan 04"
  - "Setup project needs explicit testDir: ./playwright/ (not the global testDir) so auth.setup.ts is discoverable outside tests/"
  - "Used test.skip(!process.env.VAR, reason) pattern rather than hardcoded skip() so tests activate automatically when env vars are set"

patterns-established:
  - "Playwright setup project: set testDir to ./playwright/ and testMatch: /.*\\.setup\\.ts/ to scope auth setup separately from spec files"
  - "authFile() helper function in each spec: returns path to storageState JSON, used in both test.use() and fs.existsSync() skip guard"
  - "Wave 0 discipline: all test stubs committed in FAILING/SKIP state — never skip Wave 0 to keep infrastructure ahead of implementation"

requirements-completed:
  - AUTH-01
  - AUTH-09

# Metrics
duration: 3min
completed: 2026-04-14
---

# Phase 1 Plan 01: Playwright Wave 0 Infrastructure Summary

**Playwright installed with four-role storageState setup, three spec file stubs covering AUTH-01/04/09 and DB-01..04/07..08, gitignored auth state, and .env.test template — Wave 0 test infrastructure ready before any app code exists.**

## Performance

- **Duration:** 3 min
- **Started:** 2026-04-13T17:29:37Z
- **Completed:** 2026-04-13T17:32:42Z
- **Tasks:** 2
- **Files modified:** 9 created, 0 modified

## Accomplishments
- Installed @playwright/test and Chromium; `npx playwright test --list` exits 0 with 15 tests across 4 files
- Created four-role auth setup (auth.setup.ts) with environment-variable skip guards so tests auto-activate when credentials are present (plan 04)
- Three spec stubs cover all Phase 1 acceptance requirements (AUTH-01, AUTH-04, AUTH-09, DB-01..03, DB-04, DB-07, DB-08) and skip cleanly without storageState files

## Task Commits

Each task was committed atomically:

1. **Task 1: Install Playwright and create config** - `35e04b3` (chore)
2. **Task 2: Write four-role auth setup and three test stubs** - `0c97ad9` (feat)

**Plan metadata:** (pending — final commit)

## Files Created/Modified
- `playwright.config.ts` - Playwright config with setup + chromium projects; setup project uses testDir: ./playwright/ to find auth.setup.ts
- `playwright/auth.setup.ts` - Four-role login flows writing storageState to .auth/*.json; each setup skips if env var not set
- `playwright/tests/rls-role-switching.spec.ts` - Role isolation stubs covering AUTH-01, AUTH-04, AUTH-09, DB-01..03
- `playwright/tests/rls-ownership.spec.ts` - Trip ownership negative test stub covering DB-08
- `playwright/tests/realtime-smoke.spec.ts` - Realtime publication smoke test stub covering DB-04, DB-07
- `playwright/.auth/.gitkeep` - Tracks .auth/ directory in git while keeping JSON files gitignored
- `.env.test` - Template with BASE_URL and 8 credential variable names (no real values)
- `.gitignore` - Standard ignores plus playwright/.auth/*.json
- `package.json` - Project manifest with @playwright/test devDependency

## Decisions Made
- Setup project needs its own `testDir: './playwright/'` because the global `testDir` is `./playwright/tests/` — without this, `testMatch: /.*\.setup\.ts/` never finds `auth.setup.ts`
- Used `test.skip(!process.env.VAR, reason)` in each setup block rather than a blanket skip so tests activate automatically when credentials are present in plan 04

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Added testDir to setup project in playwright.config.ts**
- **Found during:** Task 2 (verification — `npx playwright test --list --project=setup`)
- **Issue:** The setup project config used only `testMatch: /.*\.setup\.ts/` without its own `testDir`. Since global `testDir` is `./playwright/tests/`, auth.setup.ts (at `./playwright/auth.setup.ts`) was not found — `--project=setup` showed 0 tests.
- **Fix:** Added `testDir: './playwright'` to the setup project config block so it scans the full playwright/ directory for `.setup.ts` files.
- **Files modified:** `playwright.config.ts`
- **Verification:** `npx playwright test --list --project=setup` shows 4 tests; full list shows 15 tests in 4 files.
- **Committed in:** `0c97ad9` (Task 2 commit)

---

**Total deviations:** 1 auto-fixed (Rule 1 - bug)
**Impact on plan:** Required fix for the setup project to function. No scope creep.

## Issues Encountered
None beyond the auto-fixed config bug above.

## User Setup Required
None for Wave 0. Test credentials (TEST_*_EMAIL / TEST_*_PASSWORD) must be set in `.env.test` before running tests — this is expected and documented in plan 04 (Test Seed + Playwright activation).

## Next Phase Readiness
- Wave 0 test infrastructure is complete; every subsequent plan's `<automated>` verify command will execute without "file not found" errors
- `npx playwright test --list` is the verify baseline for all remaining Phase 1 plans
- Plan 02 (Next.js app scaffold) can proceed — no test blockers
- Auth tests will remain SKIPPED until plan 04 provisions Supabase test users and removes `test.skip()` guards

## Self-Check: PASSED

All files verified present. All task commits (35e04b3, 0c97ad9) confirmed in git log.

---
*Phase: 01-auth-rls-routing-foundation*
*Completed: 2026-04-14*
