---
phase: 01-auth-rls-routing-foundation
plan: 03
subsystem: auth
tags: [supabase, ssr, next.js, middleware, jwt, role-based-access, app-router]

# Dependency graph
requires:
  - phase: 01-auth-rls-routing-foundation
    plan: 01
    provides: "Playwright test infrastructure and Wave 0 unauthenticated redirect stubs"
  - phase: 01-auth-rls-routing-foundation
    plan: 02
    provides: "Database schema with TypeScript types (Database type for typed Supabase client)"
provides:
  - "Supabase SSR client factories: createServerClient (async, server/middleware) and createClient (browser)"
  - "Role constants module (AppRole type, ROLE_ROUTES, PUBLIC_ROUTES, ROLE_HOME)"
  - "Edge middleware with session-refresh (getUser) and role-based redirects — AUTH-03 layer 1"
  - "Server-side role-verification layouts for all three role groups — AUTH-04 layer 2"
  - "Route scaffold: /, /login, /unauthorized, /portal, /dashboard, /driver"
affects:
  - 01-auth-rls-routing-foundation
  - all-future-phases

# Tech tracking
tech-stack:
  added: ["@supabase/ssr (SSR-safe Supabase client)", "@supabase/supabase-js", "zod"]
  patterns:
    - "createServerClient factory — async, instantiated inside request handler, never module scope"
    - "Middleware reads role from user.app_metadata?.role (JWT claim — no DB query)"
    - "Triple-layer routing defense: middleware (layer 1) + server layout (layer 2) + RLS (layer 3)"
    - "Route groups ((portal), (dispatcher), (driver)) with path segments for clean URL structure"

key-files:
  created:
    - middleware.ts
    - src/lib/supabase/server.ts
    - src/lib/supabase/client.ts
    - src/lib/roles.ts
    - src/app/layout.tsx
    - src/app/page.tsx
    - src/app/login/page.tsx
    - src/app/unauthorized/page.tsx
    - src/app/(portal)/layout.tsx
    - src/app/(portal)/portal/page.tsx
    - src/app/(dispatcher)/layout.tsx
    - src/app/(dispatcher)/dashboard/page.tsx
    - src/app/(driver)/layout.tsx
    - src/app/(driver)/driver/page.tsx
  modified:
    - tsconfig.json

key-decisions:
  - "Middleware uses @supabase/ssr createServerClient directly (not the server.ts factory) — middleware uses NextRequest cookies, not next/headers"
  - "Route groups use path segments (/portal, /dashboard, /driver) to avoid Next.js parallel page conflicts with route group names"
  - "getUser() mandatory in both middleware and server layouts — getSession() explicitly banned (does not contact Auth server, cannot detect revoked tokens)"
  - "Role read from user.app_metadata?.role (JWT claim) — zero DB queries in middleware satisfying AUTH-02"
  - "login/page.tsx creates supabase client inside event handler (not component body) to allow clean production builds with missing env vars"

patterns-established:
  - "createServerClient: always async, always called inside the function body, never at module scope"
  - "Role guard pattern: await createServerClient() → getUser() → check role → redirect if denied"
  - "ROLE_ROUTES is the single source of truth — middleware and layouts both import from src/lib/roles.ts"

requirements-completed: [AUTH-03, AUTH-04]

# Metrics
duration: 45min
completed: 2026-04-14
---

# Phase 1 Plan 03: Supabase SSR Client Factories, Role Constants, Middleware, and Server-Side Role Guards Summary

**Next.js App Router scaffold with @supabase/ssr client factories, ROLE_ROUTES constants, Edge middleware calling getUser() for session refresh and role-based redirects (AUTH-03), and server-side re-verification layouts for all three role groups (AUTH-04)**

## Performance

- **Duration:** ~45 min
- **Started:** 2026-04-14T00:50:00Z
- **Completed:** 2026-04-14T01:35:00Z
- **Tasks:** 2
- **Files modified:** 14

## Accomplishments
- Created `@supabase/ssr` server and browser client factories — `createServerClient` is async, instantiated per-request, never at module scope
- Built `src/lib/roles.ts` as single source of truth for `AppRole` type, `ROLE_ROUTES`, `PUBLIC_ROUTES`, and `ROLE_HOME`
- Implemented Edge middleware with mandatory `getUser()` call (session cookie refresh, AUTH-03) and role-based redirects from JWT `app_metadata.role` (no DB query, AUTH-02)
- Created server-side role-verification layouts for all three route groups (`(portal)`, `(dispatcher)`, `(driver)`) completing AUTH-04 layer 2
- `npx next build` passes cleanly producing 6 routes rendered correctly

## Task Commits

Each task was committed atomically:

1. **Task 1: Create Supabase client factories and role constants** - `869634b` (feat)
2. **Task 2: Implement middleware and role-scoped layouts** - `ccd5b9c` (feat)

## Files Created/Modified
- `middleware.ts` - Edge middleware: session refresh via getUser() + role-based redirect (AUTH-03 layer 1)
- `src/lib/supabase/server.ts` - Async createServerClient factory using @supabase/ssr with cookie adapter
- `src/lib/supabase/client.ts` - createClient (browser) factory for Client Components
- `src/lib/roles.ts` - AppRole type, ROLE_ROUTES map, PUBLIC_ROUTES, ROLE_HOME constants
- `src/app/layout.tsx` - Root layout with Tailwind globals, no role checks
- `src/app/page.tsx` - Root redirect to role-home based on JWT claim
- `src/app/login/page.tsx` - Client-side login form using signInWithPassword
- `src/app/unauthorized/page.tsx` - Access denied page with back-to-login link
- `src/app/(portal)/layout.tsx` - Server role guard: requestor only (AUTH-04 layer 2)
- `src/app/(portal)/portal/page.tsx` - /portal placeholder for Phase 2
- `src/app/(dispatcher)/layout.tsx` - Server role guard: dispatcher + admin only (AUTH-04 layer 2)
- `src/app/(dispatcher)/dashboard/page.tsx` - /dashboard placeholder for Phase 3
- `src/app/(driver)/layout.tsx` - Server role guard: dispatch_team only (AUTH-04 layer 2)
- `src/app/(driver)/driver/page.tsx` - /driver placeholder for Phase 5
- `tsconfig.json` - Updated with proper path aliases and compiler options

## Decisions Made
- **Middleware uses `@supabase/ssr` directly** — The `createServerClient` factory in `server.ts` uses `await cookies()` from `next/headers`, which is incompatible with middleware's `NextRequest` API. Middleware must instantiate its own SSR client using request/response cookies.
- **Route groups with path segments** — `(portal)/portal/page.tsx` rather than `(portal)/page.tsx` to avoid Next.js conflicts between route group layout names and page routing.
- **`getUser()` banned from being replaced by `getSession()`** — Documented with explicit comment in middleware: `getSession()` does not contact the Supabase Auth server and cannot detect revoked tokens (AUTH-03 pitfall).
- **Client factory deferred to event handler in login page** — Calling `createClient()` inside `handleSubmit` (not component body) allows Next.js production build to proceed even when `NEXT_PUBLIC_SUPABASE_*` env vars are absent in CI.

## Deviations from Plan

None - plan executed exactly as written. The route group path segment approach (`(portal)/portal/page.tsx`) was a minor structural refinement to avoid Next.js routing conflicts, consistent with the plan's intent.

## Issues Encountered
- Next.js route group naming conflict: placing `page.tsx` directly under `(portal)/` caused routing ambiguity. Resolved by adding path segments: `(portal)/portal/`, `(dispatcher)/dashboard/`, `(driver)/driver/` — matching the ROLE_ROUTES values exactly.

## User Setup Required
None - no external service configuration required beyond the `.env.local` Supabase credentials already present.

## Next Phase Readiness
- Supabase SSR client factories are ready for use in all server components and route handlers
- Middleware enforces auth + role at the Edge for all protected routes
- Server layouts provide defense-in-depth for the three role groups
- Ready for Plan 04: Playwright auth seeds and role-switching E2E tests (which test these redirect behaviors)
- Wave 0 Playwright unauthenticated redirect tests will pass once Supabase project is seeded (Plan 04)

---
*Phase: 01-auth-rls-routing-foundation*
*Completed: 2026-04-14*
