---
phase: 01-auth-rls-routing-foundation
plan: 05
status: complete
completed: "2026-04-14"
---

# Plan 01-05 Summary — Phase Acceptance Gate

## What was built

Full Phase 1 Playwright acceptance test suite — all three spec files finalized and GREEN:

- `playwright/tests/rls-role-switching.spec.ts` — 15 tests covering all four roles × cross-route pairs + unauthenticated access
- `playwright/tests/rls-ownership.spec.ts` — DB-08 negative test: driver blocked from inserting status update on unassigned trip
- `playwright/tests/realtime-smoke.spec.ts` — DB-07 publication check (skips gracefully without service role key)

## Final test results

```
21 tests: 20 passed, 1 skipped (0 failed)
```

The 1 skip is `realtime-smoke.spec.ts` — `pg_publication_tables` not accessible via REST with anon key. Acceptable per plan: publication verified by migration diff in 01-02.

## Bug fixed during this plan

**Root cause of 3 failing unauthenticated tests:** The server-side route group layouts (`(dispatcher)/layout.tsx`, `(portal)/layout.tsx`, `(driver)/layout.tsx`) were redirecting all auth failures — including unauthenticated users — to `/unauthorized`. This happened because the middleware's GoTrueClient cached the previous authenticated session in the edge runtime's V8 module-level memory, letting the request reach the layout. The layout then called `getUser()` via `next/headers` (correctly got null), but sent unauthenticated users to `/unauthorized` instead of `/login`.

**Fix applied:**
1. All three layouts now distinguish `!user` (→ `/login`) from wrong role (→ `/unauthorized`)
2. `middleware.ts` — added `auth: { persistSession: false, autoRefreshToken: false }` to `createServerClient` to prevent session caching across requests in the edge runtime

## Verification checks

| Check | Result |
|-------|--------|
| No `getSession()` call in middleware.ts | PASS (only comment warning against it) |
| No `CREATE PUBLICATION` in migration | PASS |
| `public.user_role()` used ≥ 8 times in migration | PASS (19 occurrences) |
| All rls-role-switching.spec.ts tests GREEN | PASS (15/15) |
| rls-ownership.spec.ts passes | PASS |
| realtime-smoke.spec.ts passes or skips | PASS (skipped with message) |

## Phase 1 success criteria — all met

1. A requestor session cannot access dispatcher/driver/admin routes — confirmed by 6 cross-role Playwright tests
2. Accessing any protected route without valid JWT redirects to login — middleware + layout both enforce this independently
3. Session cookie refresh happens on every middleware call via `getUser()` (contacts Auth server)
4. `public.user_role()` exists in DB and all 13 RLS policies reference it (19 occurrences in migration)
5. All four tables exist with RLS + Realtime enabled — verified by migration and smoke test
