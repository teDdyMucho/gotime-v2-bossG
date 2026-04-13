# Architecture Patterns

**Project:** Go Time Transportation — Three-Dashboard System
**Domain:** Multi-role dispatch PWA (Next.js + Supabase)
**Researched:** 2026-04-13
**Confidence:** HIGH (Next.js App Router + Supabase SSR patterns are stable and well-established)

---

## Recommended Architecture

A single Next.js application serves all four roles via role-scoped route segments. Supabase provides Auth, PostgreSQL, RLS, and Realtime. There is no separate backend — Next.js API routes are the server tier. n8n handles outbound webhook notifications only.

```
Browser/PWA
    │
    ├── Next.js App Router (Netlify)
    │       ├── Middleware (auth + role guard)
    │       ├── app/(portal)/          ← requestor role
    │       ├── app/(dispatcher)/      ← dispatcher role
    │       ├── app/(driver)/          ← dispatch_team role
    │       ├── app/(admin)/           ← admin role
    │       └── app/api/v1/            ← API route handlers
    │
    ├── Supabase
    │       ├── Auth (JWT, invite email, TOTP, OTP)
    │       ├── PostgreSQL + RLS
    │       └── Realtime (Postgres Changes)
    │
    └── n8n (outbound webhooks only)
```

---

## Component Boundaries

| Component | Responsibility | Communicates With |
|-----------|---------------|-------------------|
| `middleware.ts` | Refresh Supabase session cookie on every request; redirect unauthenticated users to `/login`; enforce role → route segment mapping | Supabase Auth (cookie), Next.js routing |
| `lib/supabase/server.ts` | Creates server-side Supabase client using `@supabase/ssr` `createServerClient` with cookie adapter | Called by Server Components, API route handlers |
| `lib/supabase/client.ts` | Creates browser-side Supabase client using `createBrowserClient` | Called by Client Components (Realtime subscriptions, interactive forms) |
| `app/(portal)/` | Requestor portal — trip submission, My Trips, cancel flow | API routes, Supabase server client |
| `app/(dispatcher)/` | Dispatcher dashboard — approve/assign, live field view, reassignment | API routes, Supabase Realtime (client) |
| `app/(driver)/` | Dispatch team PWA — today's trips, status buttons, issue reporting | API routes, Supabase Realtime (client) |
| `app/(admin)/` | Admin tools — driver CRUD, requestor account provisioning | API routes |
| `app/api/v1/` | Validated, role-checked route handlers; write to DB; call n8n webhooks | Supabase server client, Zod schemas, n8n |
| `lib/validators/` | Zod schemas for all API request/response shapes | API route handlers, Server Actions (if used) |
| `lib/roles.ts` | Role constants, route-to-role map used by middleware | middleware.ts |
| `components/realtime/` | Client Components that open Supabase Realtime channels and expose data via props/context | Dispatcher dashboard, Driver PWA |
| `public/manifest.json` + `next.config.js` | PWA manifest + next-pwa plugin config | Netlify deployment |

---

## Data Flow

### Standard Request Flow (non-Realtime)

```
User Action (browser)
  → Client Component or form submit
  → POST/GET/PATCH to /api/v1/[route]
  → API handler: parse body, validate with Zod
  → API handler: check session role (server Supabase client)
  → API handler: execute Supabase query (RLS enforced server-side)
  → API handler: [optional] POST to n8n webhook URL
  → Return JSON response
  → Client re-fetches or React revalidation updates UI
```

### Realtime Flow (field status + dispatcher feed)

```
Driver taps status button (browser)
  → Client Component calls POST /api/v1/trips/:id/status
  → API handler validates, writes row to trip_status_updates (Supabase)
  → Supabase Postgres triggers Realtime event on trip_status_updates table
  → Dispatcher browser: Realtime channel receives INSERT event
  → Dispatcher React state updated → UI re-renders without page reload
  → [Parallel] n8n webhook fires if status = issue_reported
```

### Realtime Subscription Setup (driver PWA + dispatcher)

```
Component mounts (useEffect)
  → supabase.channel('field-status')
      .on('postgres_changes', {
          event: 'INSERT',
          schema: 'public',
          table: 'trip_status_updates',
          filter: `trip_id=eq.${tripId}`   // driver scoped
        }, handler)
      .subscribe()

Component unmounts
  → supabase.removeChannel(channel)
```

Dispatcher subscribes without a filter to receive all field status updates (RLS enforces what rows are actually returned). Driver subscribes filtered to own trip_id.

### Auth + Session Flow

```
Every HTTP request
  → middleware.ts runs first (Edge runtime)
  → createServerClient reads session cookie
  → supabase.auth.getUser() validates JWT with Supabase
  → middleware reads user.app_metadata.role (or users table role column)
  → If no session → redirect /login
  → If role mismatch for route segment → redirect /unauthorized
  → Request continues to Server Component or API handler
```

---

## Next.js App Router Structure

```
app/
├── layout.tsx                     # Root layout (fonts, global CSS)
├── page.tsx                       # Root redirect → role-based home
├── login/
│   └── page.tsx                   # Unified login page (role detected post-auth)
├── unauthorized/
│   └── page.tsx
│
├── (portal)/                      # Route group: requestor role
│   ├── layout.tsx                 # Portal shell (nav, user header)
│   ├── portal/
│   │   ├── page.tsx               # My Trips list
│   │   ├── trips/
│   │   │   ├── new/page.tsx       # Trip submission form
│   │   │   └── [id]/page.tsx      # Trip detail + cancel
│   │   └── ...
│
├── (dispatcher)/                  # Route group: dispatcher role
│   ├── layout.tsx                 # Dispatcher shell
│   ├── dashboard/
│   │   ├── page.tsx               # Dispatcher home + activity feed
│   │   ├── trips/
│   │   │   ├── page.tsx           # Trip queue
│   │   │   └── [id]/page.tsx      # Approve & Assign
│   │   └── field/
│   │       └── page.tsx           # D3: live field status (Realtime)
│
├── (driver)/                      # Route group: dispatch_team role
│   ├── layout.tsx                 # Driver PWA shell (mobile nav)
│   ├── driver/
│   │   ├── page.tsx               # Today's Trips
│   │   └── trips/[id]/page.tsx    # Trip detail: status buttons, notes
│
├── (admin)/                       # Route group: admin role
│   ├── layout.tsx
│   └── admin/
│       ├── drivers/page.tsx       # Driver CRUD
│       └── requestors/page.tsx    # Requestor account management
│
└── api/
    └── v1/
        ├── portal/
        │   └── trips/
        │       ├── route.ts           # GET + POST
        │       └── [id]/
        │           ├── route.ts       # GET
        │           └── cancel/route.ts
        ├── drivers/
        │   ├── route.ts               # GET + POST
        │   └── [id]/route.ts          # PATCH
        ├── trips/
        │   └── [id]/
        │       ├── assign/route.ts
        │       ├── reassign/route.ts
        │       ├── assignments/route.ts
        │       ├── status/route.ts
        │       └── status-updates/route.ts
        └── requestor-accounts/
            ├── route.ts               # POST
            └── [id]/route.ts          # PATCH
```

---

## Middleware: Role-Based Route Protection

**File:** `middleware.ts` (project root)
**Runtime:** Edge (Netlify Edge Functions)

```typescript
// Pattern — not production code, illustrative
import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

const ROLE_ROUTES: Record<string, string[]> = {
  requestor:     ['/portal'],
  dispatcher:    ['/dashboard', '/field'],
  dispatch_team: ['/driver'],
  admin:         ['/admin', '/dashboard'],  // admin can access dispatcher views
}

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { /* get/set/delete cookie adapter */ } }
  )

  // Refresh session — MUST happen on every request
  const { data: { user } } = await supabase.auth.getUser()

  const pathname = request.nextUrl.pathname

  if (!user && pathname !== '/login') {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  if (user) {
    const role = user.app_metadata?.role   // set via Supabase Admin API on provisioning
    const allowed = ROLE_ROUTES[role] ?? []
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

**Key decisions:**
- Role is stored in `user.app_metadata.role` (set server-side via Supabase Admin API, not editable by users).
- Middleware runs on every navigation — sessions are refreshed automatically, preventing stale JWT issues.
- The `matcher` excludes static assets and the PWA manifest to avoid auth overhead on public resources.

---

## API Route Handlers: Zod Validation Pattern

**File:** `app/api/v1/portal/trips/route.ts` (example)

```typescript
// Pattern — illustrative
import { createServerClient } from '@/lib/supabase/server'
import { NextResponse } from 'next/server'
import { z } from 'zod'

const TripSubmitSchema = z.object({
  client_name:     z.string().min(1),
  trip_date:       z.string().date(),
  appointment_time: z.string(),
  pickup_address:  z.string().min(1),
  dropoff_address: z.string().min(1),
  mobility_level:  z.enum(['ambulatory', 'wheelchair', 'stretcher']),
  urgency:         z.enum(['routine', 'urgent', 'stat']),
  notes:           z.string().optional(),
})

export async function POST(request: Request) {
  const supabase = await createServerClient()

  // 1. Auth check
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (!user || user.app_metadata?.role !== 'requestor') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  // 2. Parse + validate
  const body = await request.json()
  const parsed = TripSubmitSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
  }

  // 3. Business logic (duplicate check, DB write)
  const { data, error } = await supabase
    .from('trip_requests')
    .insert({ ...parsed.data, submitted_via: 'portal', requestor_account_id: user.id })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // 4. [Optional] Trigger n8n webhook
  await fetch(process.env.N8N_PORTAL_TRIP_WEBHOOK!, {
    method: 'POST',
    body: JSON.stringify({ trip_id: data.id }),
    headers: { 'Content-Type': 'application/json' },
  }).catch(() => {})  // fire-and-forget; n8n failure must not block response

  return NextResponse.json(data, { status: 201 })
}
```

**Validation rules:**
- All API routes validate role in handler body (defense-in-depth beyond middleware).
- Zod schemas live in `lib/validators/` and are imported by both API handlers and client-side forms for co-location of validation rules.
- `safeParse` always; never `parse` in API handlers (avoids unhandled throw).
- n8n webhook calls are always fire-and-forget with `.catch(() => {})`.

---

## Supabase Client Initialization

### Server Client (`lib/supabase/server.ts`)

Used in: Server Components, API route handlers, Server Actions.

```typescript
import { createServerClient as _createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

export async function createServerClient() {
  const cookieStore = await cookies()
  return _createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll()         { return cookieStore.getAll() },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options))
        },
      },
    }
  )
}
```

### Browser Client (`lib/supabase/client.ts`)

Used in: Client Components only (Realtime subscriptions, interactive UI).

```typescript
import { createBrowserClient } from '@supabase/ssr'

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )
}
```

**Rule:** Never use the browser client in Server Components or API routes. Never use the server client in Client Components. This boundary is load-bearing for session correctness.

---

## Supabase Realtime Integration

### Where Realtime Runs

Realtime subscriptions must live in Client Components (`'use client'`). They cannot be in Server Components. Data fetched via Realtime is local state — it does not participate in Next.js cache.

### Dispatcher Live Field View Pattern

```typescript
'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

type StatusUpdate = { id: string; trip_id: string; status: string; recorded_at: string }

export function FieldStatusFeed() {
  const [updates, setUpdates] = useState<StatusUpdate[]>([])
  const supabase = createClient()

  useEffect(() => {
    const channel = supabase
      .channel('dispatcher-field-feed')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'trip_status_updates' },
        (payload) => {
          setUpdates(prev => [payload.new as StatusUpdate, ...prev].slice(0, 10))
        }
      )
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [])

  return <ul>{updates.map(u => <li key={u.id}>{u.status}</li>)}</ul>
}
```

### Driver Status Button Pattern

Driver components subscribe to their own trip's channel and post status updates via API route (not direct DB write from client — RLS + audit trail).

```
Driver taps "On the Way"
  → POST /api/v1/trips/:id/status  { status: 'on_the_way' }
  → API validates, writes trip_status_updates row
  → Supabase broadcasts INSERT to all subscribers of that table
  → Dispatcher's FieldStatusFeed receives event, updates UI
```

### Realtime Channel Naming Convention

```
dispatcher-field-feed     → all trip_status_updates, no filter (dispatcher)
driver-trips-{userId}     → trip_assignments for this driver
trip-{tripId}-status      → status updates for a specific trip (driver detail view)
```

### RLS on Realtime

Supabase Realtime respects RLS policies. A driver's subscription to `trip_status_updates` with no filter will only receive rows their RLS policy allows. However, filter at the channel level (`filter: 'driver_id=eq.xxx'`) is recommended for efficiency — fewer events delivered to client.

---

## RLS Policy Structure

Each table needs policies for each role. Pattern:

```sql
-- trip_status_updates: drivers can insert their own updates
CREATE POLICY "dispatch_team insert own status"
  ON trip_status_updates FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.jwt() ->> 'role' = 'dispatch_team'
    AND driver_id = auth.uid()
  );

-- dispatchers can read all
CREATE POLICY "dispatcher read all status"
  ON trip_status_updates FOR SELECT
  TO authenticated
  USING (auth.jwt() ->> 'role' IN ('dispatcher', 'admin'));

-- requestors cannot see status updates (trip-level status only via trip_requests)
-- (no policy = deny)
```

**Where role lives:** `auth.jwt() ->> 'role'` reads from the JWT claim, which mirrors `app_metadata.role`. This is set when the user is provisioned via the Supabase Admin API and is not user-editable.

---

## PWA Configuration (Next.js + Netlify)

### Stack

- `next-pwa` (Serwist fork, maintained) or `@ducanh2912/next-pwa` — wraps Workbox for Next.js App Router compatibility.
- `public/manifest.json` — PWA manifest with icons, display mode, theme color.
- `next.config.js` — wraps config with `withPWA(...)`.

### Netlify Deployment Considerations

```
// netlify.toml required headers for PWA
[[headers]]
  for = "/manifest.json"
  [headers.values]
    Content-Type = "application/manifest+json"

[[headers]]
  for = "/sw.js"
  [headers.values]
    Cache-Control = "public, max-age=0, must-revalidate"
```

### PWA Scope

The PWA is the entire app — but practically only drivers use "Add to Home Screen." The manifest `start_url` should point to `/driver` and `scope` to `/driver` so the installed PWA opens directly to the driver view. Dispatcher and portal pages open in normal browser tabs.

### No Service Worker Push

Per PROJECT.md decision: Supabase Realtime replaces push notifications. The service worker is used only for offline asset caching (app shell). No push subscription setup needed.

### iOS Safari Constraints (HIGH confidence risk)

Safari on iOS does not support service worker Background Sync or Push API. This is acceptable per the "no push notifications" decision. Realtime works as long as the app is open — which is the explicit usage model (drivers keep app open during shift).

---

## Suggested Build Order

Build order follows dependency chains: auth before data, data before UI, simple UI before Realtime UI.

```
Phase 1: Foundation
  1. Supabase project setup — Auth config, DB schema (all tables + RLS)
  2. Next.js project scaffold — App Router, @supabase/ssr, middleware.ts
  3. Login page — unified auth flow, role detection, redirect
  4. lib/supabase/server.ts + lib/supabase/client.ts
  5. Role-based route groups (empty layouts, route guards proven)

Phase 2: Requestor Portal
  6. lib/validators/ — Zod schemas for portal API endpoints
  7. API routes: POST /portal/trips, GET /portal/trips, PATCH /portal/trips/:id/cancel
  8. Portal UI: My Trips list (Server Component), Trip submission form (Client Component)
  9. Duplicate warning logic (server-side query before insert)
  10. n8n webhook: portal cancel → dispatcher alert

Phase 3: Dispatcher Dashboard
  11. API routes: POST /trips/:id/assign, PATCH /trips/:id/reassign
  12. Dispatcher home + trip queue (Server Components, initial data fetch)
  13. Approve & Assign UI (Client Component form, no Realtime yet)
  14. Driver account provisioning UI (admin)

Phase 4: Realtime Layer
  15. trip_status_updates RLS — ensure INSERT policy for dispatch_team
  16. Dispatcher FieldStatusFeed component (Realtime subscription)
  17. Dispatcher home activity feed (last 10 updates, Realtime)
  18. Realtime smoke test — write in one tab, see in another

Phase 5: Driver PWA
  19. API routes: POST /trips/:id/status, GET /trips/:id/status-updates
  20. Driver Today's Trips (Server Component initial load)
  21. Status button flow (Client Component, posts to API)
  22. Navigation deep-link (Google Maps URL generation, client-side)
  23. Issue reporting form
  24. PWA manifest + next-pwa config + Netlify headers

Phase 6: Auth Hardening
  25. MFA: TOTP enrollment flow for dispatcher + admin
  26. SMS OTP optional for dispatch_team (Supabase Phone Auth)
  27. Magic link first-login for requestors (Supabase invite email flow)
  28. RLS role-switching test suite
```

**Dependency rationale:**
- Middleware and auth must precede all feature work (every route depends on session).
- RLS policies must be written before any API route that reads/writes that table — RLS bugs are silent data leaks.
- Realtime subscriptions depend on the `trip_status_updates` table and its RLS being correct. Build non-Realtime version first, layer Realtime on top.
- PWA configuration is last because it wraps a working app — adding it early creates debugging noise.
- MFA last because it gates login flows; adding it mid-development disrupts all testing.

---

## Anti-Patterns to Avoid

### Anti-Pattern 1: Direct Supabase Client Writes from Client Components
**What:** Client Component calls `supabase.from('trip_requests').insert(...)` directly.
**Why bad:** Bypasses Zod validation, bypasses API-layer audit logging, bypasses n8n webhook trigger. RLS is the only safeguard.
**Instead:** All writes go through `/api/v1/` route handlers. Client Components only read via server-fetched props or Realtime subscriptions.

### Anti-Pattern 2: Role Stored in the `users` Table, Checked Only in UI
**What:** Middleware reads role from a DB query on every request; UI conditionally hides features.
**Why bad:** DB query on every Edge request adds latency. UI-only guards are trivially bypassed.
**Instead:** Role in `app_metadata.role` (JWT claim, no DB round-trip). API handlers do a secondary role check against the JWT.

### Anti-Pattern 3: Shared Supabase Client Instance Across Requests
**What:** Module-level `const supabase = createServerClient()` reused across requests.
**Why bad:** Server client reads cookies at creation time. A module-level instance captures one request's cookies and leaks them to other users.
**Instead:** Call `createServerClient()` inside each request handler (Server Component render or API route). Never at module scope.

### Anti-Pattern 4: Realtime Subscription Without Cleanup
**What:** `useEffect` opens a channel but doesn't return a cleanup function.
**Why bad:** Channel remains open after component unmounts. Duplicate events on remount. Memory leak in long driver sessions.
**Instead:** Always `return () => { supabase.removeChannel(channel) }` from the effect.

### Anti-Pattern 5: n8n Webhook Failure Blocks API Response
**What:** `await fetch(n8nUrl, ...)` without try/catch; if n8n is down, API returns 500.
**Why bad:** Notification failure should not prevent the user action from succeeding.
**Instead:** Fire-and-forget with `.catch(() => {})`. Log the failure; don't propagate it.

---

## Scalability Notes (context: ≤10 drivers at launch)

| Concern | At current scale | If scaling later |
|---------|-----------------|-----------------|
| Realtime connections | Supabase free tier: 200 concurrent; well within range | Add connection pooling config |
| Driver dropdown | Simple `<select>` list; no search | Add typeahead when >20 drivers |
| RLS query cost | Minimal with current table sizes | Add indexes on `driver_id`, `trip_id`, `requestor_account_id` |
| API route latency | Edge functions on Netlify; ~50ms cold start | No changes needed at this scale |
| Supabase Realtime broadcast | Per-table subscriptions; low message volume | Switch to Broadcast channels if >1000 events/min |

---

## Sources

- Supabase SSR docs (`@supabase/ssr` package): HIGH confidence — stable API since v0.3, well-documented cookie adapter pattern
- Next.js App Router middleware docs: HIGH confidence — `matcher` config and Edge runtime stable since Next.js 13.4
- Supabase Realtime Postgres Changes: HIGH confidence — `postgres_changes` event type is the production-ready pattern
- PWA on Netlify: MEDIUM confidence — `next-pwa` / Serwist integration; verify current `next-pwa` compatibility with Next.js 14/15 at build time
- `app_metadata.role` JWT pattern: HIGH confidence — documented Supabase Auth pattern for role claims
- iOS Safari Realtime behavior: MEDIUM confidence — no Push API, but WebSocket (used by Supabase Realtime) works in Safari iOS
