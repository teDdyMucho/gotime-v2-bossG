# Phase 2: Requestor Portal — Research

**Researched:** 2026-04-14
**Domain:** Supabase invite flow, Next.js 15 Server Actions, RLS-scoped portal UI, n8n webhooks
**Confidence:** HIGH (core patterns verified against official Supabase and Next.js docs)

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| AUTH-05 | Dispatcher/admin provisions requestor accounts via invite email | `supabase.auth.admin.inviteUserByEmail()` with service role key; sets `app_metadata.role = 'requestor'` via `admin.updateUserById()` before or after invite |
| AUTH-06 | Requestor first login sets password via invite email; no self-registration | Invite link delivers hash-fragment tokens; client-side `onAuthStateChange` catches `SIGNED_IN` event; redirect to `/portal/set-password` page; `supabase.auth.updateUser({ password })` |
| PORTAL-01 | Requestor logs in with email + password; session persists across refresh | Phase 1 login page already works; `@supabase/ssr` middleware refreshes cookie on every request (AUTH-03 already complete) |
| PORTAL-02 | My Trips list shows only requestor's own trips, sorted trip_date DESC, with status badges | RLS policy `requestors_read_own_trips` already in DB; Server Component fetches with `.order('trip_date', { ascending: false })`; shadcn Badge component for status |
| PORTAL-03 | Trip submission form: client search + free-text fallback, date, time, pickup/dropoff, mobility, urgency, notes | No `clients` table exists — client_name is free-text in `trip_requests`; React Hook Form + Zod; Server Action writes to DB + fires n8n webhook |
| PORTAL-04 | Soft duplicate warning if same client + same date already has pending request | Pre-submit Server Action query on `trip_requests` checking `client_name + trip_date + status IN ('pending_review','approved')`; returns `{ duplicate: true }` before final submit |
| PORTAL-05 | Confirmation screen shows trip reference number + "Back to My Trips" button | Generate reference number via `nanoid()` SQL function or `'TR-' + id.slice(0,8).toUpperCase()` from UUID; redirect to `/portal/trips/[id]/confirm` after successful insert |
| PORTAL-06 | Read-only trip detail — no internal notes, audit log, or revenue fields | Server Component fetches trip with `requestor_account_id` scope; schema deliberately excludes `internal_notes` from SELECT; RLS is the backstop |
| PORTAL-07 | Declined trips show generic decline reason, not verbatim dispatcher notes | Display static text ("Trip declined — contact your dispatcher") or a sanitized `public_decline_reason` field; `internal_notes` and `decline_reason` are never fetched by portal routes |
| PORTAL-08 | Cancel button for `pending_review` or `approved` trips; requires reason code | Server Action: `UPDATE trip_requests SET status = 'cancelled', cancel_reason = ? WHERE id = ? AND requestor_account_id = ?`; fire n8n webhook after DB write |
| PORTAL-09 | Cancel button hidden (not disabled) on non-cancelable trips | Conditional render in Server Component: `{isCancelable && <CancelButton />}`; status label explains state |
| PORTAL-10 | Per-person and per-facility account types via `account_type` enum | Schema already has `account_type IN ('per_person','per_facility')`; RLS `requestors_read_own_trips` already scopes by `requestor_account_id`; facility accounts intentionally share all trips under that account_id |
| DISPATCH-11 | Dispatcher can view full assignment history for a trip | Phase 2 scope = provisioning UI only; trip assignment history view deferred to Phase 3; this requirement is partially addressed in Phase 2 by ensuring `requestor_account_id` is correctly set on all portal submissions |
| NOTIF-01 | Cancel triggers n8n webhook → dispatcher alert | `fetch(process.env.N8N_CANCEL_WEBHOOK_URL, { method: 'POST', body: JSON.stringify({...}) }).catch(() => {})` after DB write in cancel Server Action |
| NOTIF-03 | Portal trip submission triggers n8n webhook → dispatcher queue notification | Same fire-and-forget pattern in submit Server Action |
| NOTIF-04 | All n8n webhook calls are fire-and-forget; n8n failure never blocks user | Verified pattern: no `await` on webhook `fetch`; `.catch(() => {})` swallows errors |
</phase_requirements>

---

## Summary

Phase 2 builds the complete requestor-facing portal on top of the Phase 1 auth and RLS foundation. The work breaks into four coherent areas: (1) account provisioning — a dispatcher-triggered Supabase invite flow that sets the requestor's password on first click; (2) the My Trips list and trip detail read views, which are simple Server Component data fetches gated by existing RLS; (3) the trip submission form with duplicate soft-warning, confirmation screen, and n8n notification; and (4) the cancel flow with reason code and a second n8n notification.

The most non-obvious technical challenge is the invite flow. **Supabase `inviteUserByEmail` does NOT support PKCE** — the invite link delivers tokens in the URL hash fragment (`#access_token=...`), which is not readable server-side. The first-login password-set page must be a Client Component that calls `supabase.auth.onAuthStateChange` to catch the `SIGNED_IN` event, then redirects to a password-set form. A separate `createAdminClient` factory (using `SUPABASE_SERVICE_ROLE_KEY`, no `NEXT_PUBLIC_` prefix) is required for the provisioning Server Action — the anon key cannot call `auth.admin.inviteUserByEmail`.

The trip reference number is a UX-only display value. The simplest correct approach is a derived string from the UUID primary key (e.g., `TR-` + first 8 chars uppercased) shown on the confirmation screen. No separate DB column is needed unless human-readable numbers are required for phone support — which is out of scope per REQUIREMENTS.md.

**Primary recommendation:** Build in this order — (1) `createAdminClient` factory + provisioning Server Action, (2) auth callback client page for first-login password set, (3) My Trips + trip detail Server Components, (4) trip submission form + duplicate check + confirmation, (5) cancel flow + both n8n webhooks.

---

## Standard Stack

### Core (all established in Phase 1 — continue exactly)

| Library | Version | Purpose | Notes |
|---------|---------|---------|-------|
| Next.js | 15.x | App Router, Server Actions, route groups | Phase 1 patterns carry forward unchanged |
| @supabase/supabase-js | 2.x | DB queries, Auth admin API | v2 stable; use `auth.admin.*` methods with service role only |
| @supabase/ssr | 0.10.2 | Server client factory | `createServerClient` factory already in `src/lib/supabase/server.ts` |
| TypeScript | 5.x | Strict mode | Continue; `database.types.ts` already generated |
| Tailwind CSS | 3.x | Styling | Phase 1 established; do not upgrade to v4 |
| shadcn/ui | Latest (copy-paste) | UI components | Badge, Button, Card, Dialog, Select, Form needed for Phase 2 |
| Zod | 3.x | Validation schemas | New schemas: TripSubmitSchema, CancelSchema, ProvisionSchema |
| React Hook Form | 7.x | Form state management | + `@hookform/resolvers` for zodResolver |

### New in Phase 2

| Library | Version | Purpose | Notes |
|---------|---------|---------|-------|
| React `useActionState` | Built into React 19 | Form state for Server Action error/pending | Import from `'react'` (not `'react-dom'`); replaces deprecated `useFormState` |

### No New Runtime Dependencies
Phase 2 requires zero new `npm install` packages. All needed libraries are already installed.

**shadcn/ui components to add (copy-paste, no install):**
```bash
npx shadcn@latest add badge card dialog select form input textarea label
```

---

## Architecture Patterns

### Recommended File Structure for Phase 2

```
src/
├── app/
│   ├── (portal)/
│   │   ├── layout.tsx                        # Existing — no changes needed
│   │   └── portal/
│   │       ├── page.tsx                      # My Trips list (Server Component) — REPLACE placeholder
│   │       ├── trips/
│   │       │   ├── new/
│   │       │   │   └── page.tsx              # Trip submission form (Client Component)
│   │       │   └── [id]/
│   │       │       ├── page.tsx              # Trip detail read-only (Server Component)
│   │       │       ├── confirm/
│   │       │       │   └── page.tsx          # Confirmation screen (Server Component)
│   │       │       └── cancel/
│   │       │           └── page.tsx          # Cancel form (Client Component)
│   ├── auth/
│   │   └── callback/
│   │       └── route.ts                      # PKCE code exchange (for future OAuth; not used by invites)
│   └── portal/
│       └── set-password/
│           └── page.tsx                      # First-login password set (Client Component — reads hash fragment)
│   └── api/
│       └── v1/
│           └── requestor-accounts/
│               └── route.ts                  # POST — provision account (uses admin client)
├── lib/
│   ├── supabase/
│   │   ├── server.ts                         # Existing createServerClient (anon key)
│   │   ├── client.ts                         # Existing createClient (browser)
│   │   └── admin.ts                          # NEW — createAdminClient (service role, server-only)
│   └── validators/
│       ├── trip-submit.ts                    # Zod schema: TripSubmitSchema
│       ├── trip-cancel.ts                    # Zod schema: TripCancelSchema
│       └── provision-requestor.ts            # Zod schema: ProvisionRequestorSchema
└── app/
    └── (portal)/portal/
        └── _actions/
            ├── submit-trip.ts               # 'use server' — trip submission Server Action
            ├── cancel-trip.ts              # 'use server' — cancel Server Action
            └── check-duplicate.ts          # 'use server' — pre-submit duplicate check
```

**Note on Server Action file placement:** Place Server Actions in `_actions/` subdirectories co-located with the route that uses them, OR in a top-level `src/app/actions/` directory. Both are valid. The `_` prefix makes Next.js treat the directory as private (not a route segment).

### Pattern 1: Admin Client Factory (Service Role)
**What:** A separate Supabase client using `SUPABASE_SERVICE_ROLE_KEY` for admin operations (invite, update user metadata). Never exposed to the browser.
**When to use:** Only in Server Actions or API route handlers that need `supabase.auth.admin.*` methods.

```typescript
// src/lib/supabase/admin.ts
// Source: Supabase docs + PITFALLS.md Pitfall 6
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

export function createAdminClient() {
  // SUPABASE_SERVICE_ROLE_KEY — no NEXT_PUBLIC_ prefix — server-only
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    }
  )
}
```

### Pattern 2: Requestor Account Provisioning (Server Action)
**What:** Dispatcher or admin creates a requestor account by calling `inviteUserByEmail`, then sets `app_metadata.role = 'requestor'` via `updateUserById`, then inserts a `requestor_accounts` row.
**When to use:** `POST /api/v1/requestor-accounts` route handler OR a Server Action called from the dispatcher dashboard (Phase 3 will expose UI; Phase 2 can expose the API-only endpoint).

```typescript
// src/app/api/v1/requestor-accounts/route.ts (Phase 2 endpoint, UI in Phase 3)
// Source: Supabase admin.inviteUserByEmail docs + PITFALLS.md Pitfall 6
import { createAdminClient } from '@/lib/supabase/admin'
import { createServerClient } from '@/lib/supabase/server'
import { NextResponse } from 'next/server'
import { z } from 'zod'

const ProvisionSchema = z.object({
  email: z.string().email(),
  account_type: z.enum(['per_person', 'per_facility']).default('per_person'),
  facility_name: z.string().optional(),
})

export async function POST(request: Request) {
  // 1. Verify caller is dispatcher or admin
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  const role = user?.app_metadata?.role
  if (!user || !['dispatcher', 'admin'].includes(role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  // 2. Validate request body
  const body = await request.json()
  const parsed = ProvisionSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
  }

  const adminClient = createAdminClient()

  // 3. Send invite email (sets type = 'invite' in Supabase Auth)
  const { data: inviteData, error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(
    parsed.data.email,
    {
      redirectTo: `${process.env.NEXT_PUBLIC_APP_URL}/portal/set-password`,
      data: { role: 'requestor' }, // stored in raw_user_meta_data; we'll set app_metadata separately
    }
  )
  if (inviteError) {
    return NextResponse.json({ error: inviteError.message }, { status: 500 })
  }

  // 4. Set app_metadata.role = 'requestor' (MUST use admin, not user_metadata)
  await adminClient.auth.admin.updateUserById(inviteData.user.id, {
    app_metadata: { role: 'requestor' },
  })

  // 5. Insert requestor_accounts row
  const { data: account, error: dbError } = await adminClient
    .from('requestor_accounts')
    .insert({
      user_id: inviteData.user.id,
      account_type: parsed.data.account_type,
      facility_name: parsed.data.facility_name ?? null,
    })
    .select()
    .single()

  if (dbError) {
    return NextResponse.json({ error: dbError.message }, { status: 500 })
  }

  return NextResponse.json({ user_id: inviteData.user.id, account_id: account.id }, { status: 201 })
}
```

**Critical:** Steps 4 and 5 use the admin client directly (bypassing RLS). This is intentional — the dispatcher is creating records on behalf of the new user who doesn't exist in the session yet. Using the anon client would fail RLS on the insert.

### Pattern 3: First-Login Password Set (Client Component)
**What:** When the invited user clicks their email link, the URL hash contains `#access_token=...&type=invite`. The Supabase browser client parses this automatically. A client-side handler catches the `SIGNED_IN` auth event and redirects to the password-set form.
**When to use:** The `/portal/set-password` page — the `redirectTo` target from `inviteUserByEmail`.

```typescript
// src/app/portal/set-password/page.tsx
// Source: PITFALLS.md Pitfall 19 + Supabase auth discussion #20333
// PKCE is NOT supported for inviteUserByEmail — hash fragment is the only mechanism
'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'

export default function SetPasswordPage() {
  const [sessionReady, setSessionReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const supabase = createClient()
  const router = useRouter()

  useEffect(() => {
    // Supabase browser client automatically parses the hash fragment
    // and emits SIGNED_IN when tokens are consumed
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (event === 'SIGNED_IN' && session) {
          setSessionReady(true)
        }
      }
    )
    return () => subscription.unsubscribe()
  }, [])

  async function handleSetPassword(formData: FormData) {
    const password = formData.get('password') as string
    const { error } = await supabase.auth.updateUser({ password })
    if (error) {
      setError(error.message)
    } else {
      router.push('/portal')
    }
  }

  if (!sessionReady) {
    return <p>Verifying your invite link...</p>
  }

  return (
    <form action={handleSetPassword}>
      <label htmlFor="password">Set your password</label>
      <input id="password" type="password" name="password" required minLength={8} />
      {error && <p role="alert">{error}</p>}
      <button type="submit">Set Password</button>
    </form>
  )
}
```

**Important:** The `/portal/set-password` route MUST be excluded from the middleware role-guard. The user arrives here with a valid `requestor` session from the invite token but may not have a `requestor_accounts` row yet (race with step 5 above). Add `/portal/set-password` to `PUBLIC_ROUTES` in `src/lib/roles.ts`, or handle it with a special middleware branch.

### Pattern 4: Server Actions for Trip Mutations
**What:** All portal writes go through Server Actions (`'use server'`). Client Components use `useActionState` to display pending state and errors. No API routes needed for portal mutations — Server Actions provide the same security with less boilerplate.
**When to use:** Trip submission, cancellation — any form that mutates DB state.

```typescript
// src/app/(portal)/portal/_actions/submit-trip.ts
'use server'

import { createServerClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { z } from 'zod'

const TripSubmitSchema = z.object({
  client_name:       z.string().min(1, 'Client name required'),
  trip_date:         z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date'),
  appointment_time:  z.string().optional(),
  pickup_address:    z.string().min(1, 'Pickup address required'),
  dropoff_address:   z.string().min(1, 'Dropoff address required'),
  mobility_level:    z.enum(['ambulatory', 'wheelchair', 'stretcher']),
  urgency:           z.enum(['routine', 'urgent', 'stat']),
  notes:             z.string().optional(),
})

export type TripSubmitState = {
  errors?: Record<string, string[]>
  message?: string
  duplicate?: boolean
  duplicateTripId?: string
}

export async function submitTrip(
  prevState: TripSubmitState,
  formData: FormData
): Promise<TripSubmitState> {
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user || user.app_metadata?.role !== 'requestor') {
    return { message: 'Unauthorized' }
  }

  // Get requestor_account_id
  const { data: account } = await supabase
    .from('requestor_accounts')
    .select('id')
    .eq('user_id', user.id)
    .single()

  if (!account) return { message: 'Account not found' }

  const raw = Object.fromEntries(formData)
  const parsed = TripSubmitSchema.safeParse(raw)
  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors }
  }

  // Duplicate check — same client_name + trip_date + non-terminal status
  const { data: existing } = await supabase
    .from('trip_requests')
    .select('id')
    .eq('requestor_account_id', account.id)
    .eq('client_name', parsed.data.client_name)
    .eq('trip_date', parsed.data.trip_date)
    .in('status', ['pending_review', 'approved', 'assigned'])
    .maybeSingle()

  // If formData has 'confirmed_duplicate' flag, bypass the soft warning
  const confirmedDuplicate = formData.get('confirmed_duplicate') === 'true'
  if (existing && !confirmedDuplicate) {
    return { duplicate: true, duplicateTripId: existing.id }
  }

  // Insert trip
  const { data: trip, error } = await supabase
    .from('trip_requests')
    .insert({
      ...parsed.data,
      submitted_via: 'portal',
      requestor_account_id: account.id,
      submitted_by: user.id,
    })
    .select('id')
    .single()

  if (error) return { message: error.message }

  // Fire n8n webhook — fire-and-forget (NOTIF-03, NOTIF-04)
  fetch(process.env.N8N_PORTAL_TRIP_WEBHOOK!, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      trip_id: trip.id,
      client_name: parsed.data.client_name,
      trip_date: parsed.data.trip_date,
      urgency: parsed.data.urgency,
    }),
  }).catch(() => {}) // Must not block

  redirect(`/portal/trips/${trip.id}/confirm`)
}
```

**Client Component usage with `useActionState`:**
```typescript
// src/app/(portal)/portal/trips/new/page.tsx
'use client'
import { useActionState } from 'react'
import { submitTrip, type TripSubmitState } from '../_actions/submit-trip'

const initialState: TripSubmitState = {}

export default function NewTripPage() {
  const [state, formAction, pending] = useActionState(submitTrip, initialState)

  return (
    <form action={formAction}>
      {/* form fields */}
      {state.duplicate && (
        <div role="alert">
          <p>A trip for this client on this date already exists.</p>
          <input type="hidden" name="confirmed_duplicate" value="true" />
          <button type="submit" disabled={pending}>Submit Anyway</button>
        </div>
      )}
      {!state.duplicate && (
        <button type="submit" disabled={pending}>
          {pending ? 'Submitting...' : 'Submit Trip'}
        </button>
      )}
    </form>
  )
}
```

### Pattern 5: Cancel Flow Server Action
**What:** Cancellation updates `trip_requests.status = 'cancelled'`, stores the reason code, then fires n8n webhook. The cancel button is only rendered when trip status is `pending_review` or `approved`.

```typescript
// src/app/(portal)/portal/_actions/cancel-trip.ts
'use server'
import { createServerClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'

const CANCELABLE_STATUSES = ['pending_review', 'approved'] as const

const CancelSchema = z.object({
  trip_id: z.string().uuid(),
  cancel_reason: z.enum([
    'client_no_longer_needs_transport',
    'appointment_rescheduled',
    'duplicate_submission',
    'other',
  ]),
})

export async function cancelTrip(prevState: unknown, formData: FormData) {
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user || user.app_metadata?.role !== 'requestor') {
    return { message: 'Unauthorized' }
  }

  const parsed = CancelSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors }

  // RLS enforces requestor_account_id ownership — no need for explicit account check here
  // but we also check status to prevent cancelling already-assigned/completed trips
  const { error } = await supabase
    .from('trip_requests')
    .update({
      status: 'cancelled',
      internal_notes: `Cancelled by requestor: ${parsed.data.cancel_reason}`,
    })
    .eq('id', parsed.data.trip_id)
    .in('status', CANCELABLE_STATUSES)

  if (error) return { message: error.message }

  // Fire n8n cancel webhook — fire-and-forget (NOTIF-01, NOTIF-04)
  fetch(process.env.N8N_CANCEL_WEBHOOK!, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      trip_id: parsed.data.trip_id,
      cancel_reason: parsed.data.cancel_reason,
      requestor_user_id: user.id,
    }),
  }).catch(() => {})

  revalidatePath('/portal')
  return { success: true }
}
```

### Pattern 6: My Trips — Server Component List
**What:** Server Component fetches trips directly from Supabase. RLS `requestors_read_own_trips` policy ensures only this requestor's account's trips are returned — no manual filtering needed in application code.
**Confidence:** HIGH — this is the direct Server Component + Supabase data fetch pattern.

```typescript
// src/app/(portal)/portal/page.tsx
import { createServerClient } from '@/lib/supabase/server'

const STATUS_BADGE_VARIANTS: Record<string, string> = {
  pending_review: 'secondary',
  approved: 'default',
  assigned: 'default',
  declined: 'destructive',
  cancelled: 'outline',
  completed: 'secondary',
}

export default async function MyTripsPage() {
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()

  // RLS handles row-level scoping automatically
  const { data: trips } = await supabase
    .from('trip_requests')
    .select('id, client_name, trip_date, appointment_time, status, urgency, submitted_via, created_at')
    .order('trip_date', { ascending: false })

  return (
    <main>
      <h1>My Trips</h1>
      <a href="/portal/trips/new">+ New Trip</a>
      {trips?.map(trip => (
        <div key={trip.id}>
          <a href={`/portal/trips/${trip.id}`}>
            {trip.client_name} — {trip.trip_date}
          </a>
          <span>{trip.status}</span>
        </div>
      ))}
    </main>
  )
}
```

### Anti-Patterns to Avoid

- **Using anon client for invite/provisioning:** `inviteUserByEmail` requires service role. The anon key returns 403. Use `createAdminClient()` in the provisioning Server Action only.
- **Awaiting n8n webhook fetch:** This violates NOTIF-04. Always fire-and-forget. If n8n is cold-starting, awaiting it can cause 5–10 second delays and Netlify 504s.
- **PKCE callback for invite links:** `inviteUserByEmail` does NOT support PKCE. The `/auth/confirm` PKCE route handler works for OAuth and signUp, but NOT for invites. Invite tokens are hash-fragment only and must be handled client-side.
- **Showing `internal_notes` or `decline_reason` on portal:** These columns must never be selected in portal Server Components. The SELECT policy allows the row but does not restrict columns — the application layer must be explicit about which columns to fetch (PORTAL-07).
- **`redirect()` inside try/catch:** In Next.js 15, `redirect()` throws an error internally. Calling it inside a catch block will be caught. Always call `redirect()` outside try/catch, or after the error-handling block.
- **`set-password` route inside `(portal)` route group:** The invite callback must be accessible before the user has a `requestor` session. Placing it at `/portal/set-password` (inside the `(portal)` group) will trigger the layout's role check and redirect to `/login`. Place it at the app root level: `src/app/portal/set-password/page.tsx` (no route group parentheses), OR add `/portal/set-password` to `PUBLIC_ROUTES`.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Session cookie refresh | Custom token refresh | `@supabase/ssr` middleware (already in place) | Phase 1 already solved this |
| Role verification in Server Actions | Custom JWT decode | `supabase.auth.getUser()` then check `user.app_metadata.role` | getUser() is the only revocation-safe pattern |
| Invite email sending | Custom SMTP | `supabase.auth.admin.inviteUserByEmail()` | Built-in Supabase Auth; handles email template, one-time token, expiry |
| Hash token parsing on invite callback | Manual `window.location.hash` parsing | Supabase browser client auto-parses hash fragments on init | `onAuthStateChange` fires with session once parsed |
| Trip reference numbers as a separate DB column | Auto-increment `ref_number` column | Derive from UUID: `'TR-' + trip.id.slice(0, 8).toUpperCase()` | Zero migration cost; deterministic; sufficient for support use cases |
| Duplicate trip detection | Complex locking logic | Simple pre-submit query + soft warning (not a hard block) | Requirements explicitly say soft warning, not hard block (PORTAL-04) |
| n8n success confirmation | Await webhook response + retry logic | Fire-and-forget `.catch(() => {})` | NOTIF-04 explicitly forbids blocking; n8n failures are acceptable |
| Form validation state management | Custom useState + error objects | `useActionState` (React 19 built-in) | Provides `state`, `formAction`, `pending` in one hook |

---

## Common Pitfalls

### Pitfall 1: inviteUserByEmail Uses Hash Fragments, Not PKCE Query Params
**What goes wrong:** Developer creates an `/auth/confirm` route handler (PKCE pattern) and sets it as `redirectTo`. The user clicks the invite link, lands on `/auth/confirm`, the server tries to read `?code=...` from query params — but the token is in `#access_token=...` (hash fragment). The server sees nothing. Auth fails silently.
**Why it happens:** The PKCE pattern is well-documented for OAuth and signUp flows. The invite flow is an exception not clearly called out in the main docs.
**How to avoid:** Use a Client Component for the invite landing page. The Supabase browser client automatically parses hash fragments on initialization. Listen for `SIGNED_IN` via `onAuthStateChange`. Do NOT use a Server Component or Route Handler as the invite `redirectTo`.
**Warning signs:** User clicks invite link, lands on set-password page, sees "Verifying..." spinner indefinitely. Check browser DevTools — if the URL has `#access_token=` in the fragment but your handler never fires, you're using a server-side handler.

### Pitfall 2: set-password Page Blocked by Role Guard
**What goes wrong:** `/portal/set-password` is placed inside `app/(portal)/` route group. The `(portal)/layout.tsx` calls `supabase.auth.getUser()` and checks `role === 'requestor'`. The invited user arrives with a valid Supabase session but `app_metadata.role` may not be set yet (race condition between invite and `updateUserById`). Result: redirect to `/login` or `/unauthorized`.
**Why it happens:** The invite and `updateUserById` calls happen sequentially in the provisioning route — but JWT metadata updates sometimes have a brief propagation delay.
**How to avoid:** Either (a) ensure `updateUserById` is called BEFORE `inviteUserByEmail` (not possible — you need the user ID from the invite response), or (b) place `set-password` outside the `(portal)` route group at `app/portal/set-password/`, and add `'/portal/set-password'` to `PUBLIC_ROUTES` in `lib/roles.ts`.
**Warning signs:** Invited users immediately redirected to `/login` when clicking their invite link.

### Pitfall 3: Anon Client Used for Provisioning
**What goes wrong:** The provisioning Server Action calls `createServerClient()` (anon key) and then `supabase.auth.admin.inviteUserByEmail()`. This returns a 403 — the anon key cannot call admin Auth endpoints.
**Why it happens:** The `createServerClient` factory is the go-to for all server-side operations. The admin distinction is easy to miss.
**How to avoid:** Create `src/lib/supabase/admin.ts` with `createAdminClient()` using `SUPABASE_SERVICE_ROLE_KEY`. Use it only for provisioning. Never import it in Client Components or anywhere with `NEXT_PUBLIC_` prefix.
**Warning signs:** `AuthError: User not allowed` or HTTP 403 from Supabase on the invite call.

### Pitfall 4: `redirect()` Called Inside try/catch
**What goes wrong:** In Next.js 15 App Router, `redirect()` from `'next/navigation'` throws a special `NEXT_REDIRECT` error internally. If called inside a try/catch, it gets caught, the redirect never happens, and the Server Action returns to the calling component with no result.
**Why it happens:** Standard error-handling reflex is to wrap mutations in try/catch.
**How to avoid:** Structure Server Actions to validate and build the result, handle errors with early returns, then call `redirect()` at the end outside any try/catch block — or use `revalidatePath` + return value to trigger client-side navigation.
**Warning signs:** After successful trip submission, the page stays on the form instead of navigating to the confirmation screen.

### Pitfall 5: n8n Webhook Await Blocks Server Action / API Route
**What goes wrong:** `await fetch(process.env.N8N_PORTAL_TRIP_WEBHOOK!, ...)` in the submit Server Action. n8n cold start can take 3–8 seconds. Netlify serverless functions have a 10-second default timeout. Combined with Supabase insert time, this creates a timeout risk.
**Why it happens:** `await` is the natural instinct for any `fetch` call.
**How to avoid:** Never await n8n webhook calls. Fire-and-forget: `fetch(...).catch(() => {})`. Return/redirect immediately after the DB write succeeds.
**Warning signs:** Trip submission takes > 5 seconds; Netlify 504s on portal forms.

### Pitfall 6: `internal_notes` and `decline_reason` Leaked to Portal
**What goes wrong:** Portal trip detail page uses `SELECT *` or includes `internal_notes` and `decline_reason` in the select. A declined trip shows the dispatcher's verbatim notes to the requestor. HIPAA-adjacent concern (PORTAL-07).
**Why it happens:** `SELECT *` is the path of least resistance; developer forgets column exclusion.
**How to avoid:** Always use explicit column lists in portal Server Components: `.select('id, client_name, trip_date, status, urgency, ...')`. Never include `internal_notes`, `decline_reason`, or `submitted_by` in portal fetches. RLS permits the row but does not restrict columns — column exclusion is application responsibility.
**Warning signs:** Declined trip detail page shows dispatcher's internal notes text on the requestor portal.

### Pitfall 7: Per-Facility Account Visibility Scope (Blocker)
**What goes wrong:** The existing RLS policy `requestors_read_own_trips` scopes by `requestor_account_id`. For per-facility accounts, multiple users share one `requestor_account_id`. This means all nurses at a facility see all trips submitted under that account. This may be intentional (shared queue) or a privacy concern (Nurse A sees Nurse B's patients).
**Why it happens:** The per-facility concept requires a product decision before code is written.
**How to avoid:** This is documented in STATE.md as a pending blocker: "Confirm per-facility account visibility scope before writing RLS policy." Resolution needed before implementing any per-facility account flows. **For Phase 2, document and implement per-person accounts fully. Per-facility account provisioning can be stubbed with `account_type = 'per_person'` as the default until the product decision is made.**
**Warning signs:** Two requestors at a facility can see each other's submitted trips.

---

## Code Examples

### Trip Reference Number (Display Only)
```typescript
// Source: Derived pattern — no DB column needed
// Used on confirmation screen: /portal/trips/[id]/confirm
function getTripReference(id: string): string {
  return `TR-${id.slice(0, 8).toUpperCase()}`
}
// Example: TR-9A3F2E1C
```

### Cancel Button Visibility Logic (Server Component)
```typescript
// Source: PORTAL-09 requirement — hidden, not disabled
const CANCELABLE_STATUSES = ['pending_review', 'approved']

// In trip detail Server Component:
const isCancelable = CANCELABLE_STATUSES.includes(trip.status)

return (
  <div>
    <StatusBadge status={trip.status} />
    {isCancelable ? (
      <CancelForm tripId={trip.id} /> // Client Component with Server Action
    ) : (
      <p>This trip cannot be cancelled ({trip.status})</p>
    )}
  </div>
)
```

### n8n Webhook Fire-and-Forget (Server Action)
```typescript
// Source: PITFALLS.md Pitfall 17 + NOTIF-04 requirement
// Call AFTER the DB write succeeds. Never await. Always .catch(() => {}).
fetch(process.env.N8N_CANCEL_WEBHOOK!, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ trip_id, cancel_reason }),
}).catch(() => {}) // n8n failure must not reach the client

// Return immediately — don't wait for n8n
revalidatePath('/portal')
return { success: true }
```

### Duplicate Check as a Server Action (Soft Warning Pattern)
```typescript
// Source: PORTAL-04 requirement
// submitTrip Server Action checks BEFORE insert.
// Returns { duplicate: true } to show warning in the form.
// User adds 'confirmed_duplicate: true' hidden input to bypass on resubmit.

const { data: existing } = await supabase
  .from('trip_requests')
  .select('id')
  .eq('requestor_account_id', account.id)
  .eq('client_name', parsed.data.client_name)
  .eq('trip_date', parsed.data.trip_date)
  .in('status', ['pending_review', 'approved', 'assigned'])
  .maybeSingle()

if (existing && !confirmedDuplicate) {
  return { duplicate: true } // Client renders warning; user submits again with flag
}
```

### `useActionState` Form Pattern (React 19)
```typescript
// Source: https://nextjs.org/docs/app/guides/forms (official Next.js docs, April 2026)
'use client'
import { useActionState } from 'react' // React 19 — NOT from 'react-dom'
import { submitTrip, type TripSubmitState } from './_actions/submit-trip'

const initialState: TripSubmitState = {}

export function TripSubmitForm() {
  const [state, formAction, pending] = useActionState(submitTrip, initialState)

  return (
    <form action={formAction}>
      {/* fields */}
      {state.errors?.client_name && (
        <p role="alert">{state.errors.client_name[0]}</p>
      )}
      {state.duplicate && (
        <>
          <p role="alert">A trip for this client on this date already exists.</p>
          <input type="hidden" name="confirmed_duplicate" value="true" />
        </>
      )}
      <button type="submit" disabled={pending}>
        {pending ? 'Submitting...' : 'Submit Trip Request'}
      </button>
    </form>
  )
}
```

---

## Key Technical Answers (Phase Questions)

### 1. How does the Supabase invite flow work?

1. Dispatcher POST to `/api/v1/requestor-accounts` with email + account_type
2. Server Action calls `adminClient.auth.admin.inviteUserByEmail(email, { redirectTo: '/portal/set-password' })`
3. Supabase sends invite email; user clicks link
4. Browser navigates to `/portal/set-password#access_token=...&refresh_token=...&type=invite`
5. The Supabase browser client (initialized on page load) auto-parses the hash
6. `onAuthStateChange` fires `SIGNED_IN` event with session
7. Component shows password form; user sets password via `supabase.auth.updateUser({ password })`
8. User redirected to `/portal`

**PKCE note:** `inviteUserByEmail` does NOT support PKCE. Hash fragment is the only mechanism. Do not create a server-side callback route for invites.

**Invite expiry:** Supabase invite links expire by default (configurable in dashboard, default 24 hours). The dispatcher should have a "resend invite" button (Phase 6 scope, but the API endpoint is built in Phase 2).

### 2. What does the `requestor_accounts` table look like?

From the Phase 1 migration (`0001_initial_schema.sql`):
```sql
CREATE TABLE requestor_accounts (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  account_type  TEXT NOT NULL DEFAULT 'per_person'
                  CHECK (account_type IN ('per_person', 'per_facility')),
  facility_name TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

**What trip_requests needs:** No schema changes needed. All required columns are already present from Phase 1 (`client_name`, `trip_date`, `appointment_time`, `pickup_address`, `dropoff_address`, `mobility_level`, `urgency`, `notes`, `status`, `submitted_via`, `requestor_account_id`, `submitted_by`).

**One missing column:** `cancel_reason` — the schema does not have a dedicated cancel reason field. Option A: reuse `internal_notes` for cancel reason (acceptable, dispatcher-visible anyway). Option B: add a `cancel_reason` column via a Phase 2 migration (cleaner). **Recommend Option B** — add `cancel_reason TEXT` to `trip_requests` via `ALTER TABLE` migration.

### 3. How do Server Actions work with Supabase RLS?

Server Actions run on the server with access to the request cookies. Inside a Server Action, call `createServerClient()` (the existing factory from `lib/supabase/server.ts`) — this reads the session from the cookie, and all Supabase queries execute as that authenticated user. RLS applies automatically based on `auth.uid()` and `auth.user_role()`.

The Server Action does NOT need to pass any auth token explicitly — the cookie-based session is the auth context. This is the same pattern as Server Components.

### 4. Duplicate trip soft warning

The `submitTrip` Server Action runs a pre-insert query for the duplicate check (same `client_name` + `trip_date` + non-terminal `status`). If a duplicate is found and `confirmed_duplicate` is not set in `formData`, return `{ duplicate: true }`. The Client Component renders a warning message and a hidden input `confirmed_duplicate = "true"`. When the user submits again, the Server Action skips the check and proceeds to insert.

### 5. n8n webhook pattern

n8n exposes a webhook URL (configured in the n8n workflow). The Next.js app POSTs JSON to that URL after a DB write. The call is fire-and-forget — no awaiting, no retry. n8n's webhook node should be configured to respond immediately (before downstream processing) so n8n's response time doesn't matter. The webhook URL is stored in environment variables (`N8N_PORTAL_TRIP_WEBHOOK`, `N8N_CANCEL_WEBHOOK`).

### 6. Clients table?

**There is no `clients` table.** The `trip_requests` schema uses `client_name TEXT` as free text. There is no client search against a client registry. PORTAL-03 says "client search with free-text fallback" — at current scale, a simple text input for `client_name` satisfies this. A client registry/autocomplete is a v2 feature (not in REQUIREMENTS.md). For Phase 2, `client_name` is plain text input with an optional `client_search_ref TEXT` column available for future structured client IDs.

### 7. Trip reference number

No separate column needed. The UUID primary key already uniquely identifies each trip. On the confirmation screen (`/portal/trips/[id]/confirm`), display a human-readable reference: `TR-${id.slice(0, 8).toUpperCase()}`. This is deterministic from the UUID — no additional DB column or sequence required. The confirmation screen is a Server Component that fetches the trip by ID (protected by RLS).

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `useFormState` from `react-dom` | `useActionState` from `react` | React 19 (late 2024) | Import source changed; API is backward-compatible |
| API routes for all form mutations | Server Actions with `'use server'` | Next.js 14+ stable | Less boilerplate; same security when auth is verified inside the action |
| Hash fragment invite callback | Still hash fragment for invites | Always — PKCE not supported for invites | No change; client-side `onAuthStateChange` remains the correct pattern |
| `@supabase/auth-helpers-nextjs` | `@supabase/ssr` (already in place) | Early 2024 | Already resolved in Phase 1 |

**Deprecated/outdated:**
- `useFormState` from `'react-dom'`: Replaced by `useActionState` from `'react'` in React 19. Do not use the old import.
- Pages Router API route handlers for portal mutations: Server Actions are the idiomatic Next.js 15 pattern for form mutations.

---

## Schema Gap: `cancel_reason` Column

The Phase 1 schema does not have a `cancel_reason` column on `trip_requests`. Phase 2 needs one for PORTAL-08 (cancel with reason code). A Wave 0 migration is needed:

```sql
-- Phase 2 migration: add cancel_reason to trip_requests
ALTER TABLE trip_requests
  ADD COLUMN IF NOT EXISTS cancel_reason TEXT;
```

No RLS changes needed — the existing `requestors_read_own_trips` SELECT policy and `dispatchers_manage_all_trips` ALL policy cover this column automatically.

---

## Open Questions

1. **Per-facility account visibility scope (BLOCKER from STATE.md)**
   - What we know: `requestor_accounts.account_type IN ('per_person','per_facility')`. RLS currently scopes by `requestor_account_id`. Facility accounts share one `account_id` — so all users of a facility account see all that facility's trips.
   - What's unclear: Is shared visibility intentional for facility accounts? This is documented as a blocker in STATE.md.
   - Recommendation: For Phase 2, default `account_type = 'per_person'` in all provisioning. Do not implement facility account provisioning until the product decision is confirmed. Add a comment in the provisioning API documenting the blocked facility path.

2. **`N8N_PORTAL_TRIP_WEBHOOK` and `N8N_CANCEL_WEBHOOK` env var format**
   - What we know: n8n webhook node provides a URL like `https://your-n8n.example.com/webhook/[uuid]`.
   - What's unclear: Whether the n8n instance is self-hosted or cloud; what the URL will be.
   - Recommendation: Document both env var names in `.env.local.example`. If n8n is not yet configured, the fire-and-forget pattern silently swallows the error — the portal works without n8n configured.

3. **Invite link expiry and resend**
   - What we know: Supabase invite links expire (default 24 hours, configurable per project in Auth settings).
   - What's unclear: Whether a "resend invite" button is in scope for Phase 2 or deferred to Phase 6 (Auth Hardening).
   - Recommendation: The API endpoint (`POST /api/v1/requestor-accounts`) can be called again with the same email — Supabase handles re-invite gracefully (resends link to existing unconfirmed user). A resend UI button is Phase 6 scope; the endpoint is usable for manual resends in Phase 2.

---

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Playwright 1.x (already installed and configured) |
| Config file | `playwright.config.ts` (exists from Phase 1) |
| Quick run command | `npx playwright test playwright/tests/portal.spec.ts` |
| Full suite command | `npx playwright test` |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| AUTH-05 | Dispatcher POSTs to provision endpoint; requestor user created in Supabase Auth | E2E | `npx playwright test playwright/tests/portal.spec.ts::provisioning` | Wave 0 |
| AUTH-06 | Invited requestor navigates to set-password; sets password; redirected to /portal | E2E | `npx playwright test playwright/tests/portal.spec.ts::invite-flow` | Wave 0 |
| PORTAL-01 | Requestor logs in with email+password; /portal loads; session persists on refresh | E2E (uses Phase 1 storageState) | `npx playwright test playwright/tests/portal.spec.ts::login` | Phase 1 requestor.json exists |
| PORTAL-02 | My Trips list shows only requestor's own trips; sorted trip_date DESC | E2E | `npx playwright test playwright/tests/portal.spec.ts::my-trips` | Wave 0 |
| PORTAL-03 | Trip submission form submits; DB row created with correct fields; confirmation shown | E2E | `npx playwright test playwright/tests/portal.spec.ts::submit-trip` | Wave 0 |
| PORTAL-04 | Second submission with same client+date shows soft warning; proceeds on confirm | E2E | `npx playwright test playwright/tests/portal.spec.ts::duplicate-warning` | Wave 0 |
| PORTAL-05 | Confirmation screen shows trip reference number (TR-XXXXXXXX format) | E2E | `npx playwright test playwright/tests/portal.spec.ts::confirmation` | Wave 0 |
| PORTAL-06 | Trip detail does not show internal_notes or decline_reason columns | E2E (inspect page content) | `npx playwright test playwright/tests/portal.spec.ts::trip-detail` | Wave 0 |
| PORTAL-07 | Declined trip shows generic message, not verbatim dispatcher notes | E2E | `npx playwright test playwright/tests/portal.spec.ts::declined-trip` | Wave 0 |
| PORTAL-08 | Cancel button submits reason; trip status becomes 'cancelled' in DB | E2E | `npx playwright test playwright/tests/portal.spec.ts::cancel-trip` | Wave 0 |
| PORTAL-09 | Cancel button absent (not disabled) for assigned/completed/declined trips | E2E | `npx playwright test playwright/tests/portal.spec.ts::cancel-hidden` | Wave 0 |
| PORTAL-10 | per_person account type provisions correctly; requestor can only see own trips | E2E (extend existing RLS tests) | `npx playwright test playwright/tests/rls-role-switching.spec.ts` | EXISTS (extend) |
| NOTIF-01 | Cancel fires n8n webhook; dispatcher notified (mock webhook endpoint in test) | E2E + webhook mock | `npx playwright test playwright/tests/portal.spec.ts::cancel-webhook` | Wave 0 |
| NOTIF-03 | Trip submission fires n8n webhook (mock endpoint) | E2E + webhook mock | `npx playwright test playwright/tests/portal.spec.ts::submit-webhook` | Wave 0 |
| NOTIF-04 | n8n webhook failure does not block trip submission (mock returns 500) | E2E | `npx playwright test playwright/tests/portal.spec.ts::webhook-fail-safe` | Wave 0 |

**AUTH-06 note:** Testing the actual invite email flow is not practical in Playwright E2E (requires email inbox access). Test the set-password page directly by seeding a test user via Admin API in `pending_invite` state, then simulating the hash fragment callback in the test.

**Webhook mock:** Use Playwright's `page.route()` to intercept n8n webhook calls: `page.route('**/webhook/**', route => route.fulfill({ status: 200 }))`

### Sampling Rate
- **Per task commit:** `npx playwright test playwright/tests/portal.spec.ts`
- **Per wave merge:** `npx playwright test`
- **Phase gate:** Full suite green (including existing Phase 1 rls-role-switching tests) before marking Phase 2 complete

### Wave 0 Gaps
- [ ] `playwright/tests/portal.spec.ts` — covers all PORTAL-01 through PORTAL-10, NOTIF-01, NOTIF-03, NOTIF-04
- [ ] `playwright/tests/portal.spec.ts` — webhook mock via `page.route()` for n8n endpoints
- [ ] `supabase/migrations/0002_portal_cancel_reason.sql` — adds `cancel_reason TEXT` column to `trip_requests`
- [ ] `src/lib/supabase/admin.ts` — `createAdminClient()` factory using service role key
- [ ] `.env.local.example` — document `SUPABASE_SERVICE_ROLE_KEY`, `N8N_PORTAL_TRIP_WEBHOOK`, `N8N_CANCEL_WEBHOOK`, `NEXT_PUBLIC_APP_URL`

---

## Sources

### Primary (HIGH confidence)
- [Next.js: How to create forms with Server Actions](https://nextjs.org/docs/app/guides/forms) — `useActionState` pattern, `formAction`, `pending` state (fetched April 2026)
- [Supabase: inviteUserByEmail JS reference](https://supabase.com/docs/reference/javascript/auth-admin-inviteuserbyemail) — parameters, admin-only requirement
- [Supabase: PKCE flow](https://supabase.com/docs/guides/auth/sessions/pkce-flow) — confirmed PKCE not supported for `invite_user_by_email`
- [Supabase PITFALLS.md](../../research/PITFALLS.md) — Pitfalls 5, 6, 13, 17, 19 directly apply to Phase 2
- [Phase 1 migration](../../../supabase/migrations/0001_initial_schema.sql) — exact schema for all tables; no guesswork on column names
- [Supabase: email-based auth PKCE SSR](https://supabase.com/docs/guides/auth/server-side/email-based-auth-with-pkce-flow-for-ssr) — verifies `/auth/confirm` pattern for non-invite flows

### Secondary (MEDIUM confidence)
- [Supabase GitHub discussion #20333](https://github.com/orgs/supabase/discussions/20333) — set-password-after-invite flow; `onAuthStateChange` + `updateUser` pattern
- [Supabase GitHub discussion PKCE search result](https://supabase.com/docs/guides/auth/sessions/pkce-flow) — PKCE not supported for invite confirmed by search result snippet
- Service role admin client pattern — from PITFALLS.md Pitfall 6 + ARCHITECTURE.md pattern (verified in project research)

### Tertiary (LOW confidence — verify before implementing)
- n8n "Respond Immediately" webhook mode — from search result snippet; verify in n8n dashboard when configuring workflows
- Invite link expiry (24 hours default) — from training knowledge; verify in Supabase Auth settings before launch

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — no new packages; all libraries already in place from Phase 1
- Invite flow (inviteUserByEmail + hash fragment): HIGH — PKCE-not-supported confirmed by official Supabase PKCE docs; hash fragment pattern confirmed by multiple sources
- Server Actions + useActionState: HIGH — verified against official Next.js docs (April 2026 fetch)
- n8n fire-and-forget: HIGH — established pattern from PITFALLS.md; fire-and-forget fundamentals are language-agnostic
- `cancel_reason` column gap: HIGH — directly observed from Phase 1 schema code
- Per-facility RLS scope: MEDIUM — product decision pending; RLS behavior is deterministic once decided

**Research date:** 2026-04-14
**Valid until:** 2026-05-14 (30 days) — `@supabase/ssr` and Next.js 15 Server Actions are stable; invite flow behavior is unlikely to change
