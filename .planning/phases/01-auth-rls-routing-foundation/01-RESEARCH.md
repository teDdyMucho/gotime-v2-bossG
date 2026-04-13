# Phase 1: Auth, RLS & Routing Foundation — Research

**Researched:** 2026-04-13
**Domain:** Supabase Auth + PostgreSQL RLS + Next.js 15 App Router middleware + Playwright role-switching E2E
**Confidence:** HIGH

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| AUTH-01 | System supports four Supabase Auth roles: `requestor`, `dispatcher`, `dispatch_team`, `admin` | Roles stored in `app_metadata.role` via Supabase Admin API; read via `auth.user_role()` helper in RLS |
| AUTH-02 | Role stored in `app_metadata.role` (JWT claim) — no DB round-trip in middleware | `user.app_metadata.role` readable from `getUser()` result in middleware; JWT carries it without extra query |
| AUTH-03 | Middleware refreshes session cookie on every request (prevents 401s mid-shift) | `@supabase/ssr` `createServerClient` + `supabase.auth.getUser()` in middleware is the canonical refresh pattern |
| AUTH-04 | Triple-layer routing defense: middleware redirect + server layout re-verification + RLS backstop | Documented triple-layer pattern: middleware (Edge), server layout check, RLS policy |
| AUTH-09 | Role-switching Playwright test suite passes: each role cannot access another role's data | Playwright `storageState` per role + `test.use()` per role group enables precise role-isolation assertions |
| DB-01 | `requestor_accounts` table created with RLS | Standard Supabase table + `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` |
| DB-02 | `drivers` table created with RLS | Standard Supabase table + RLS |
| DB-03 | `trip_assignments` table created with reassignment history (active/reassigned/completed) and RLS | Append-style history with `status` enum; RLS dispatcher/driver scoped |
| DB-04 | `trip_status_updates` table — immutable, Realtime-enabled, indexed, with RLS | `ALTER PUBLICATION supabase_realtime ADD TABLE trip_status_updates` enables postgres_changes |
| DB-05 | `trip_requests` gets additive columns: `field_status`, `submitted_via`, `requestor_account_id` | Additive `ALTER TABLE` migrations |
| DB-06 | `users` gets additive column: `role` enum updated to include `dispatch_team` | Additive `ALTER TYPE` migration |
| DB-07 | Supabase Realtime enabled on `trip_status_updates` and `trip_assignments` | `ALTER PUBLICATION supabase_realtime ADD TABLE ...` for both tables |
| DB-08 | INSERT policy on `trip_status_updates` includes trip ownership check via `trip_assignments` join | EXISTS subquery against `trip_assignments WHERE driver_id = auth.uid() AND status = 'active'` |
| DB-09 | `auth.user_role()` helper function reads from `app_metadata` — used in all RLS policies | `CREATE FUNCTION auth.user_role() RETURNS TEXT ... SELECT auth.jwt() -> 'app_metadata' ->> 'role'` |
</phase_requirements>

---

## Summary

Phase 1 lays the security foundation for all subsequent phases. The work divides into three tightly coupled areas: (1) database schema and RLS policies, (2) Next.js 15 App Router scaffold with `@supabase/ssr` middleware, and (3) a Playwright role-switching test suite that proves isolation before any feature work begins.

The most consequential technical decisions — and the ones most likely to go wrong — are the RLS policies. Silent data leaks are the failure mode: a bad RLS policy does not error, it just returns wrong rows or allows wrong writes. Two specific bugs must be explicitly prevented: using a `users` table subquery in policies instead of the JWT `app_metadata` claim (causes N subqueries per row + potential nulls), and writing an INSERT policy on `trip_status_updates` that checks only role, not active trip ownership.

Middleware correctness is the second critical concern. Supabase's `@supabase/ssr` package requires a specific cookie adapter pattern in `middleware.ts`. The pattern must call `supabase.auth.getUser()` on every request — this both validates the JWT and triggers refresh of the access token cookie. Any deviation (skipping the call, using `getSession()` instead, or partially implementing the cookie adapter) produces intermittent 401s mid-shift that are hard to reproduce and debug.

**Primary recommendation:** Write `auth.user_role()` first, write all RLS policies using it, then write the Playwright tests that enforce them — before writing any UI code. The test suite is the Phase 1 acceptance gate.

---

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Next.js | 15.x | App Router framework, middleware, route groups | App Router is the current stable default; Route Groups scope dashboards cleanly |
| @supabase/supabase-js | 2.x (latest) | Supabase client: DB, Auth, Realtime | v2 is current stable; v1 patterns are incompatible |
| @supabase/ssr | 0.x (latest) | SSR-safe cookie adapter for Next.js App Router | Replaced deprecated `auth-helpers-nextjs`; provides `createServerClient` + `createBrowserClient` |
| TypeScript | 5.x | Static typing | Non-negotiable for four-role medical system |
| Playwright | 1.x | Role-switching E2E test suite | Required for AUTH-09; `storageState` per role enables precise isolation tests |
| Tailwind CSS | 3.x | Utility styling | shadcn/ui is built against v3; do not use v4 |
| shadcn/ui | Latest (copy-paste) | UI component base | Full code ownership; accessible primitives |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| Supabase CLI | Latest | Migrations + TypeScript type generation | Run `supabase gen types typescript` after every schema change |
| Zod | 3.x | Validation schemas | Shared between client forms and API route handlers |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `@supabase/ssr` | `@supabase/auth-helpers-nextjs` | auth-helpers-nextjs is deprecated; mixing causes intermittent auth failures |
| `getUser()` in middleware | `getClaims()` in middleware | getClaims() is faster (local JWT only) but docs are in flux; getUser() contacts Supabase Auth server for full revocation support — safer choice until getClaims() guidance is finalized |
| JWT claim (`app_metadata.role`) | `users` table column | Table column requires subquery per RLS row evaluation — N+1 performance problem and null-result security gap |

**Installation:**
```bash
npx create-next-app@latest gotime --typescript --tailwind --app --src-dir --import-alias "@/*"
npm install @supabase/supabase-js @supabase/ssr zod
npm install -D supabase playwright @playwright/test
npx shadcn@latest init
```

---

## Architecture Patterns

### Recommended Project Structure
```
src/
├── app/
│   ├── layout.tsx              # Root layout
│   ├── page.tsx                # Root redirect (role-based)
│   ├── login/page.tsx          # Unified login page
│   ├── unauthorized/page.tsx
│   ├── (portal)/               # Route group: requestor role
│   │   └── layout.tsx          # Verifies role === 'requestor' server-side
│   ├── (dispatcher)/           # Route group: dispatcher + admin roles
│   │   └── layout.tsx          # Verifies role in ['dispatcher','admin'] server-side
│   ├── (driver)/               # Route group: dispatch_team role
│   │   └── layout.tsx          # Verifies role === 'dispatch_team' server-side
│   └── api/v1/                 # All write operations go through API routes
├── lib/
│   ├── supabase/
│   │   ├── server.ts           # createServerClient factory
│   │   └── client.ts           # createBrowserClient factory
│   └── roles.ts                # ROLE_ROUTES map, role constants
├── middleware.ts                # Session refresh + role-based redirect
└── supabase/
    └── migrations/             # All schema migrations (Supabase CLI)
        └── 0001_initial_schema.sql
playwright/
├── auth.setup.ts               # Authenticates all four roles, writes storageState files
├── .auth/                      # storageState JSON files (gitignored)
│   ├── requestor.json
│   ├── dispatcher.json
│   ├── dispatch_team.json
│   └── admin.json
└── tests/
    └── rls-role-switching.spec.ts
```

### Pattern 1: Middleware Session Refresh + Role Routing
**What:** `middleware.ts` runs on every request, refreshes the session cookie via `supabase.auth.getUser()`, redirects unauthenticated users to `/login`, and redirects role-mismatched users to `/unauthorized`.
**When to use:** Always — this is the UX gate and first layer of the triple-layer defense.
**Example:**
```typescript
// Source: https://supabase.com/docs/guides/auth/server-side/nextjs
// middleware.ts
import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

const ROLE_ROUTES: Record<string, string[]> = {
  requestor:     ['/portal'],
  dispatcher:    ['/dashboard'],
  dispatch_team: ['/driver'],
  admin:         ['/admin', '/dashboard'],
}

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return request.cookies.getAll() },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            request.cookies.set(name, value)
            response.cookies.set(name, value, options)
          })
        },
      },
    }
  )

  // MUST call getUser() — triggers session cookie refresh
  const { data: { user } } = await supabase.auth.getUser()

  const pathname = request.nextUrl.pathname

  if (!user && pathname !== '/login') {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  if (user) {
    const role = user.app_metadata?.role as string | undefined
    const allowed = ROLE_ROUTES[role ?? ''] ?? []
    const hasAccess = allowed.some(prefix => pathname.startsWith(prefix))
    if (!hasAccess && pathname !== '/login') {
      return NextResponse.redirect(new URL('/unauthorized', request.url))
    }
  }

  return response
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.json|icons).*)'],
}
```

### Pattern 2: Server Layout Re-Verification (Layer 2)
**What:** Each role-scoped route group layout performs a server-side role check. If the role is wrong, redirects to `/unauthorized`. This is the second layer — it catches anyone who reaches a server component despite the middleware.
**When to use:** In every `(portal)/layout.tsx`, `(dispatcher)/layout.tsx`, `(driver)/layout.tsx`, `(admin)/layout.tsx`.
**Example:**
```typescript
// Source: Pattern from Supabase docs + ARCHITECTURE.md
// app/(dispatcher)/layout.tsx
import { redirect } from 'next/navigation'
import { createServerClient } from '@/lib/supabase/server'

export default async function DispatcherLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  const role = user?.app_metadata?.role

  if (!user || !['dispatcher', 'admin'].includes(role)) {
    redirect('/unauthorized')
  }

  return <>{children}</>
}
```

### Pattern 3: `auth.user_role()` Helper + RLS Policies (Layer 3)
**What:** A stable SQL helper function reads the role from the JWT `app_metadata` claim. All RLS policies call this function — never a subquery against the `users` table.
**When to use:** In every single RLS policy on every table.
**Example:**
```sql
-- Source: Adapted from Supabase PITFALLS.md + https://supabase.com/docs/guides/database/postgres/custom-claims-and-role-based-access-control-rbac
-- Create once, use everywhere
CREATE OR REPLACE FUNCTION auth.user_role()
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(
    auth.jwt() -> 'app_metadata' ->> 'role',
    'anonymous'
  )
$$;

-- Example SELECT policy
CREATE POLICY "dispatchers_read_all_trips"
  ON trip_requests FOR SELECT
  TO authenticated
  USING (auth.user_role() IN ('dispatcher', 'admin'));

-- Example requestor reads own trips only
CREATE POLICY "requestors_read_own_trips"
  ON trip_requests FOR SELECT
  TO authenticated
  USING (
    auth.user_role() = 'requestor'
    AND requestor_account_id = (
      SELECT id FROM requestor_accounts WHERE user_id = auth.uid()
    )
  );
```

### Pattern 4: `trip_status_updates` INSERT with Ownership Check
**What:** The INSERT policy on `trip_status_updates` checks role AND that the driver has an active assignment for the specific trip. Role check alone allows any driver to corrupt another driver's trip record.
**When to use:** Exclusively on `trip_status_updates` INSERT policy — this is DB-08.
**Example:**
```sql
-- Source: PITFALLS.md Pitfall 12 — critical security requirement
CREATE POLICY "drivers_insert_own_status"
  ON trip_status_updates FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.user_role() = 'dispatch_team'
    AND driver_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM trip_assignments
      WHERE trip_id = trip_status_updates.trip_id
        AND driver_id = auth.uid()
        AND status = 'active'
    )
  );
```

### Pattern 5: Playwright Multi-Role storageState
**What:** A Playwright setup project authenticates each of the four roles once per test run, writes the session cookie state to `.auth/*.json` files. Individual test files use `test.use({ storageState })` to load the correct session.
**When to use:** AUTH-09 role-switching test suite — the Phase 1 acceptance gate.
**Example:**
```typescript
// Source: https://playwright.dev/docs/auth (Multiple Roles pattern)
// playwright/auth.setup.ts
import { test as setup } from '@playwright/test'

setup('authenticate requestor', async ({ page }) => {
  await page.goto('/login')
  await page.fill('[name="email"]', process.env.TEST_REQUESTOR_EMAIL!)
  await page.fill('[name="password"]', process.env.TEST_REQUESTOR_PASSWORD!)
  await page.click('[type="submit"]')
  await page.waitForURL('/portal')
  await page.context().storageState({ path: 'playwright/.auth/requestor.json' })
})

setup('authenticate dispatcher', async ({ page }) => {
  await page.goto('/login')
  await page.fill('[name="email"]', process.env.TEST_DISPATCHER_EMAIL!)
  await page.fill('[name="password"]', process.env.TEST_DISPATCHER_PASSWORD!)
  await page.click('[type="submit"]')
  await page.waitForURL('/dashboard')
  await page.context().storageState({ path: 'playwright/.auth/dispatcher.json' })
})
// ... repeat for dispatch_team, admin

// playwright/tests/rls-role-switching.spec.ts
import { test, expect } from '@playwright/test'

test.describe('Requestor cannot access dispatcher data', () => {
  test.use({ storageState: 'playwright/.auth/requestor.json' })

  test('redirected from /dashboard', async ({ page }) => {
    await page.goto('/dashboard')
    await expect(page).toHaveURL('/unauthorized')
  })

  test('API returns no dispatcher-only rows', async ({ page }) => {
    const response = await page.request.get('/api/v1/trips?role=dispatcher')
    expect(response.status()).toBe(403)
  })
})
```

### Anti-Patterns to Avoid
- **RLS subquery on users table:** `(SELECT role FROM users WHERE id = auth.uid())` in policies causes N+1 performance and null-result security gaps. Use `auth.user_role()` helper exclusively.
- **`getSession()` in middleware:** `supabase.auth.getSession()` does not contact Supabase Auth server and cannot detect revoked sessions. Use `getUser()` in middleware.
- **Module-level Supabase client:** `const supabase = createServerClient()` at module scope leaks session cookies between requests. Always instantiate inside the request handler.
- **Client-side role routing only:** Middleware redirects are UX, not security. All three layers (middleware + layout + RLS) must be present.
- **Channel filter as security:** A Realtime channel filter (`filter: 'driver_id=eq.xxx'`) is a bandwidth optimization, not an access control. RLS is the security layer.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Session cookie refresh on expiry | Custom JWT refresh logic | `@supabase/ssr` `createServerClient` + `getUser()` in middleware | Supabase handles the refresh token rotation, cookie scoping, and HttpOnly flags correctly |
| Role-based JWT claims | Storing role in a `users` table column | `app_metadata.role` set via Supabase Admin API | app_metadata is server-only writable, tamper-proof, already in the JWT |
| DB type generation | Manual TypeScript interfaces for DB tables | `supabase gen types typescript --project-id` | Auto-generated from live schema; eliminates drift |
| Realtime table publication | Custom CDC / polling | `ALTER PUBLICATION supabase_realtime ADD TABLE ...` | Supabase manages WebSocket broadcast; no infrastructure to run |
| E2E auth session management | Logging in on every test | Playwright `storageState` per role | Saves authenticated cookie state; one login per role per run |

**Key insight:** The Supabase + `@supabase/ssr` ecosystem handles the hard parts of session management correctly. The danger in this phase is implementing a custom approximation that looks correct locally but fails under token expiry in production.

---

## Common Pitfalls

### Pitfall 1: RLS Using `users` Table Subquery Instead of JWT Claims
**What goes wrong:** `(SELECT role FROM users WHERE id = auth.uid())` in policies causes a subquery per row evaluated. A null result (new user, deleted record) can silently pass or fail depending on policy direction.
**Why it happens:** Natural impulse to store role in your own table.
**How to avoid:** Define `auth.user_role()` as the first migration task. Run a policy audit before Phase 1 ends: scan for any policy containing `SELECT ... FROM users WHERE id = auth.uid()`.
**Warning signs:** Slow queries on tables with many rows; new users getting unexpected data access.

### Pitfall 2: Missing Trip Ownership Check on `trip_status_updates` INSERT
**What goes wrong:** Role check alone (`auth.user_role() = 'dispatch_team'`) lets any driver insert a status update for any trip_id, corrupting another driver's record.
**Why it happens:** Role check feels sufficient.
**How to avoid:** Always include the EXISTS check against `trip_assignments WHERE driver_id = auth.uid() AND status = 'active'`. Write a Playwright test: as Driver A, POST a status update for Driver B's trip — expect 403.
**Warning signs:** Status updates appearing on trips with no matching driver assignment.

### Pitfall 3: `@supabase/ssr` Middleware Not Refreshing Session Cookie
**What goes wrong:** Without `await supabase.auth.getUser()` in middleware, the access token expires after 3600 seconds. Server sees `auth.uid() = null`; RLS returns empty sets or 401s while the browser still shows the user as logged in.
**Why it happens:** Old `auth-helpers-nextjs` tutorials omit this call; mixing old and new patterns.
**How to avoid:** Copy the canonical middleware pattern exactly. Test by waiting for token expiry (or temporarily reducing JWT TTL in Supabase dashboard to 60 seconds) and confirming API routes still respond correctly.
**Warning signs:** Intermittent 401s ~1 hour after login; works fine in short dev sessions.

### Pitfall 4: Multi-Role Routing Enforced Only Client-Side
**What goes wrong:** A requestor navigates directly to `/dashboard`. Client-side redirects are cosmetic — the server component renders and executes its data fetch.
**Why it happens:** Middleware role redirects feel like security.
**How to avoid:** Implement all three layers. The Playwright test for this: log in as requestor, `page.goto('/dashboard')`, assert redirect to `/unauthorized`.
**Warning signs:** Server component data fetches running for wrong-role users (check server logs).

### Pitfall 5: `getUser()` vs `getClaims()` Documentation Flux
**What goes wrong:** Supabase docs are mid-transition between recommending `getUser()` and `getClaims()` in middleware. Using `getClaims()` skips the Auth server round-trip but cannot detect revoked sessions.
**Why it happens:** Supabase is actively updating guidance; issue #40985 in the Supabase repo is open.
**How to avoid:** Use `getUser()` in middleware (confirmed by the Next.js-specific advanced guide). Revisit after the Supabase docs stabilize. Do not mix `getClaims()` and `getUser()` patterns in the same codebase.
**Warning signs:** Any tutorial suggesting `getSession()` in middleware is outdated — reject it.

### Pitfall 6: Realtime Not Actually Enabled on Table
**What goes wrong:** `trip_status_updates` and `trip_assignments` are created but not added to the `supabase_realtime` publication. Subscriptions to `postgres_changes` silently receive no events.
**Why it happens:** RLS is enabled separately from Realtime publication.
**How to avoid:** Include `ALTER PUBLICATION supabase_realtime ADD TABLE trip_status_updates` and `ALTER PUBLICATION supabase_realtime ADD TABLE trip_assignments` in the migration. Verify in Supabase Dashboard > Database > Publications.
**Warning signs:** `channel.subscribe()` returns `SUBSCRIBED` but no events arrive on INSERT.

### Pitfall 7: `supabase_realtime` Publication Already Exists on Older Projects
**What goes wrong:** Running `CREATE PUBLICATION supabase_realtime` fails on existing Supabase projects that already have it.
**Why it happens:** Supabase creates the publication by default; migration tries to recreate it.
**How to avoid:** Use only `ALTER PUBLICATION supabase_realtime ADD TABLE ...` — never `CREATE PUBLICATION`. The publication already exists in all Supabase projects.
**Warning signs:** Migration error `publication "supabase_realtime" already exists`.

---

## Code Examples

### Supabase Server Client Factory
```typescript
// Source: https://supabase.com/docs/guides/auth/server-side/creating-a-client
// src/lib/supabase/server.ts
import { createServerClient as _createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import type { Database } from '@/types/database.types'

export async function createServerClient() {
  const cookieStore = await cookies()
  return _createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll()         { return cookieStore.getAll() },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options))
          } catch {
            // Called from Server Component — cookie writes are ignored
          }
        },
      },
    }
  )
}
```

### Supabase Browser Client Factory
```typescript
// Source: https://supabase.com/docs/guides/auth/server-side/creating-a-client
// src/lib/supabase/client.ts
import { createBrowserClient } from '@supabase/ssr'
import type { Database } from '@/types/database.types'

export function createClient() {
  return createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )
}
```

### Enable Realtime on Tables (Migration SQL)
```sql
-- Source: https://supabase.com/docs/guides/realtime/postgres-changes
-- Include in migration file; DO NOT use CREATE PUBLICATION
ALTER PUBLICATION supabase_realtime ADD TABLE trip_status_updates;
ALTER PUBLICATION supabase_realtime ADD TABLE trip_assignments;
```

### Playwright Config for Multi-Role Setup
```typescript
// Source: https://playwright.dev/docs/auth
// playwright.config.ts
import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './playwright/tests',
  projects: [
    { name: 'setup', testMatch: /.*\.setup\.ts/ },
    {
      name: 'chromium',
      use: { browserName: 'chromium' },
      dependencies: ['setup'],
    },
  ],
})
```

### Initial DB Schema (Key Tables)
```sql
-- DB-09: auth.user_role() helper — must be created FIRST
CREATE OR REPLACE FUNCTION auth.user_role()
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(
    auth.jwt() -> 'app_metadata' ->> 'role',
    'anonymous'
  )
$$;

-- DB-01: requestor_accounts
CREATE TABLE requestor_accounts (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  account_type TEXT NOT NULL DEFAULT 'per_person' CHECK (account_type IN ('per_person', 'per_facility')),
  facility_name TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE requestor_accounts ENABLE ROW LEVEL SECURITY;

-- DB-02: drivers
CREATE TABLE drivers (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  unit_number  TEXT NOT NULL,
  vehicle_type TEXT NOT NULL,
  phone        TEXT,
  license      TEXT,
  status       TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','off_duty','inactive')),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE drivers ENABLE ROW LEVEL SECURITY;

-- DB-03: trip_assignments
CREATE TABLE trip_assignments (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id     UUID NOT NULL REFERENCES trip_requests(id) ON DELETE CASCADE,
  driver_id   UUID NOT NULL REFERENCES drivers(id),
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','reassigned','completed')),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at    TIMESTAMPTZ
);
ALTER TABLE trip_assignments ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_trip_assignments_driver_trip ON trip_assignments(driver_id, trip_id, status);

-- DB-04: trip_status_updates (immutable, append-only)
CREATE TABLE trip_status_updates (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id     UUID NOT NULL REFERENCES trip_requests(id) ON DELETE CASCADE,
  driver_id   UUID NOT NULL REFERENCES drivers(id),
  status      TEXT NOT NULL,
  note        TEXT,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE trip_status_updates ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_tsu_trip_recorded ON trip_status_updates(trip_id, recorded_at DESC);
CREATE INDEX idx_tsu_driver_recorded ON trip_status_updates(driver_id, recorded_at DESC);

-- DB-07: Enable Realtime
ALTER PUBLICATION supabase_realtime ADD TABLE trip_status_updates;
ALTER PUBLICATION supabase_realtime ADD TABLE trip_assignments;
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `@supabase/auth-helpers-nextjs` | `@supabase/ssr` with `createServerClient` / `createBrowserClient` | Early 2024 | Old package deprecated; mixing causes auth failures |
| `supabase.auth.getSession()` in middleware | `supabase.auth.getUser()` in middleware | Mid-2024 | `getSession()` doesn't validate with Auth server; revoked sessions bypass it |
| `auth.jwt() ->> 'role'` reads from user_metadata (user-writable) | `auth.jwt() -> 'app_metadata' ->> 'role'` (server-only writable) | Established pattern, still current | app_metadata is tamper-proof; user_metadata is user-editable |
| Per-test Playwright login | `storageState` per role, reused across tests | Playwright 1.28+ | Login once per role per run; dramatically faster test execution |

**Deprecated/outdated:**
- `@supabase/auth-helpers-nextjs`: Replaced by `@supabase/ssr`. Do not use for new projects.
- `supabase.auth.getSession()` in server code: Insecure; use `getUser()`.
- Creating a new Supabase publication manually: `supabase_realtime` always exists. Use `ALTER PUBLICATION ... ADD TABLE` only.

---

## Open Questions

1. **`getClaims()` vs `getUser()` in middleware**
   - What we know: `getClaims()` does local JWT signature validation only; `getUser()` contacts Supabase Auth server for full revocation support. Supabase docs are mid-transition.
   - What's unclear: Whether `getClaims()` is sufficient for this use case (medical-adjacent; revocation matters if a driver account is suspended mid-shift).
   - Recommendation: Use `getUser()` for Phase 1. Monitor Supabase issue #40985 for resolution. If `getClaims()` is recommended for Next.js middleware and revocation is handled differently, this can be updated before Phase 6.

2. **`app_metadata.role` set via Supabase Admin API — Phase 1 test seed approach**
   - What we know: Setting `app_metadata.role` requires the service role key via `supabase.auth.admin.updateUserById()`.
   - What's unclear: How the Phase 1 test users (four roles) are seeded — Supabase CLI seed script or manual setup.
   - Recommendation: Create a `supabase/seed.sql` or TypeScript seed script that calls the Admin API to provision four test accounts with correct roles. Document the `.env.test` variables needed.

3. **`trip_requests` pre-existing schema**
   - What we know: DB-05 adds additive columns to `trip_requests` (`field_status`, `submitted_via`, `requestor_account_id`).
   - What's unclear: The current `trip_requests` schema (this is greenfield, so it needs to be defined in Phase 1 migrations).
   - Recommendation: Define the complete `trip_requests` table in Phase 1 migration 0001, including all Phase 1 required columns plus the additive columns from DB-05.

---

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Playwright 1.x |
| Config file | `playwright.config.ts` (Wave 0 — does not exist yet) |
| Quick run command | `npx playwright test --project=chromium tests/rls-role-switching.spec.ts` |
| Full suite command | `npx playwright test` |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| AUTH-01 | Four roles provision and log in successfully | E2E | `npx playwright test tests/auth-roles.spec.ts` | Wave 0 |
| AUTH-02 | Middleware reads role from JWT without DB query | E2E (verify redirect behavior) | `npx playwright test tests/rls-role-switching.spec.ts` | Wave 0 |
| AUTH-03 | Session active >1 hour does not receive 401 | E2E (reduced JWT TTL) | Manual-only (requires time-based test setup) | N/A |
| AUTH-04 | Wrong-role direct navigation redirects at all three layers | E2E | `npx playwright test tests/rls-role-switching.spec.ts` | Wave 0 |
| AUTH-09 | Each role cannot access another role's data | E2E (4 role pairs × data checks) | `npx playwright test tests/rls-role-switching.spec.ts` | Wave 0 |
| DB-01 | `requestor_accounts` RLS: requestor reads own, not others | E2E + SQL verify | `npx playwright test tests/rls-role-switching.spec.ts` | Wave 0 |
| DB-02 | `drivers` RLS: driver reads own, dispatcher reads all | E2E | `npx playwright test tests/rls-role-switching.spec.ts` | Wave 0 |
| DB-03 | `trip_assignments` RLS: driver reads own assignments | E2E | `npx playwright test tests/rls-role-switching.spec.ts` | Wave 0 |
| DB-04 | `trip_status_updates` Realtime: INSERT fires postgres_changes | E2E (two-tab) | `npx playwright test tests/realtime-smoke.spec.ts` | Wave 0 |
| DB-08 | Driver cannot INSERT status for unassigned trip | E2E (negative test) | `npx playwright test tests/rls-ownership.spec.ts` | Wave 0 |
| DB-09 | `auth.user_role()` function exists in DB | SQL smoke | `npx supabase db diff` or migration verification | Wave 0 |

**AUTH-03 note:** Full 1-hour session refresh validation is manual-only. The JWT TTL can be temporarily reduced to 60 seconds in the Supabase dashboard to make the test practical.

### Sampling Rate
- **Per task commit:** `npx playwright test tests/rls-role-switching.spec.ts` (fast, covers all role isolation)
- **Per wave merge:** `npx playwright test` (full suite)
- **Phase gate:** Full suite green before marking Phase 1 complete

### Wave 0 Gaps
- [ ] `playwright.config.ts` — defines setup project + storageState paths
- [ ] `playwright/auth.setup.ts` — authenticates all four roles, writes `.auth/*.json`
- [ ] `playwright/tests/rls-role-switching.spec.ts` — covers AUTH-02, AUTH-04, AUTH-09, DB-01, DB-02, DB-03
- [ ] `playwright/tests/rls-ownership.spec.ts` — covers DB-08 (trip ownership on INSERT)
- [ ] `playwright/tests/realtime-smoke.spec.ts` — covers DB-04, DB-07
- [ ] `playwright/.auth/.gitkeep` + `.gitignore` entry for `playwright/.auth/*.json`
- [ ] `.env.test` — TEST_REQUESTOR_EMAIL/PASSWORD, TEST_DISPATCHER_EMAIL/PASSWORD, etc.
- [ ] Framework install: `npm install -D playwright @playwright/test && npx playwright install chromium`

---

## Sources

### Primary (HIGH confidence)
- [Setting up Server-Side Auth for Next.js | Supabase Docs](https://supabase.com/docs/guides/auth/server-side/nextjs) — canonical middleware pattern, getUser() guidance
- [Creating a Supabase client for SSR | Supabase Docs](https://supabase.com/docs/guides/auth/server-side/creating-a-client) — createServerClient + createBrowserClient factory patterns; getClaims() mention
- [Advanced guide | Supabase Docs](https://supabase.com/docs/guides/auth/server-side/advanced-guide) — confirms getUser() over getClaims() for full revocation support; cache-control headers
- [Row Level Security | Supabase Docs](https://supabase.com/docs/guides/database/postgres/row-level-security) — RLS policy patterns
- [Custom Claims & RBAC | Supabase Docs](https://supabase.com/docs/guides/database/postgres/custom-claims-and-role-based-access-control-rbac) — authorize() function pattern, auth.jwt() -> 'app_metadata' access
- [Postgres Changes | Supabase Docs](https://supabase.com/docs/guides/realtime/postgres-changes) — ALTER PUBLICATION pattern, Realtime setup
- [Authentication | Playwright Docs](https://playwright.dev/docs/auth) — storageState per role, test.use() pattern

### Secondary (MEDIUM confidence)
- [Clarify getClaims and getUser usage | Supabase GitHub Issue #40985](https://github.com/supabase/supabase/issues/40985) — confirms documentation is in flux; getUser() is safer until resolved
- [Custom Access Token Hook | Supabase Docs](https://supabase.com/docs/guides/auth/auth-hooks/custom-access-token-hook) — alternative approach to populate role claim in JWT via hook
- PITFALLS.md (project research) — Pitfalls 1, 4, 9, 12: RLS subquery, SSR cookie, routing, ownership check

### Tertiary (LOW confidence)
- None in this phase — all critical patterns verified against official Supabase and Playwright documentation.

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — @supabase/ssr + Next.js 15 + Playwright are all current official recommendations
- Architecture patterns: HIGH — middleware, server layout, RLS triple-layer is the documented pattern
- RLS policies: HIGH — auth.user_role() via JWT app_metadata is the tamper-proof standard
- Pitfalls: HIGH — Pitfalls 1, 3, 4 are exact documented behaviors from official sources
- getClaims vs getUser: MEDIUM — documentation in active transition; getUser() is safer choice now

**Research date:** 2026-04-13
**Valid until:** 2026-05-13 (30 days) — `@supabase/ssr` is stable; getClaims() guidance may resolve sooner
