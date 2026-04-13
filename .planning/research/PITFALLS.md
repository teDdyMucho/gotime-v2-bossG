# Domain Pitfalls: Next.js + Supabase Multi-Role Dispatch System

**Domain:** Medical transportation dispatch — three-role PWA with Realtime
**Project:** Go Time Transportation
**Researched:** 2026-04-13
**Confidence:** HIGH (stack is within training knowledge cutoff; patterns are well-established)

---

## Critical Pitfalls

Mistakes that cause data leaks, rewrites, or production outages.

---

### Pitfall 1: RLS Policies That Reference `role` from the `users` Table Instead of JWT Claims

**What goes wrong:** You store role in a `users` table column and write RLS policies like:

```sql
-- DANGEROUS — requires a subquery join on every row evaluation
CREATE POLICY "dispatchers_can_read_all_trips"
ON trip_requests FOR SELECT
USING (
  (SELECT role FROM users WHERE id = auth.uid()) = 'dispatcher'
);
```

This pattern causes: (a) a full subquery per row evaluation — catastrophic at scale; (b) policies silently passing if the subquery returns null (new user, deleted record, race condition); (c) no policy if someone bypasses the `users` insert step during sign-up.

**Why it happens:** The natural impulse is to store role in your own table, not in the JWT. Supabase Auth's `raw_user_meta_data` feels like an afterthought.

**Consequences:** Either a performance crisis (N subqueries per query) or a security hole where unset-role users see no data or all data depending on policy direction. With `USING (... = 'dispatcher')`, a null subquery result means the policy evaluates to `false` — but with SECURITY DEFINER functions it can escalate.

**Prevention:**
1. Store role in `auth.users.raw_app_meta_data` (not `raw_user_meta_data`) — this field is only writable server-side, making it tamper-proof.
2. Read it in RLS via `(auth.jwt() ->> 'role')` or create a stable helper function:
   ```sql
   CREATE OR REPLACE FUNCTION auth.user_role()
   RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER AS $$
     SELECT coalesce(
       auth.jwt() -> 'app_metadata' ->> 'role',
       'anonymous'
     )
   $$;
   ```
3. Use `auth.user_role()` in all policies — one place to audit.

**Detection:** Check if any RLS policy body contains `SELECT ... FROM users WHERE id = auth.uid()`. That pattern is the smell.

**Phase:** Address in database schema phase (Phase 1/Sprint 6 setup) before any table gets data.

---

### Pitfall 2: Missing RLS on `trip_status_updates` Allows Cross-Driver Reads

**What goes wrong:** `trip_status_updates` is Realtime-enabled and append-only (immutable log). If the SELECT policy is written as "authenticated users can read all updates," a driver can read every other driver's status updates by querying directly — the Realtime subscription filter only controls what the *channel* delivers, not what raw SQL can return.

**Why it happens:** Realtime channel filters feel like security. They are not. Channel-level filters (`filter: 'driver_id=eq.123'`) are client-set and client-trusted for reducing data, not for enforcing access.

**Consequences:** Driver A can query `trip_status_updates` and see Driver B's location, issue reports, and notes. In a medical transport context this is a HIPAA concern (patient location data).

**Prevention:**
```sql
-- Driver can only read their own status updates
CREATE POLICY "drivers_read_own_status"
ON trip_status_updates FOR SELECT
USING (
  auth.user_role() = 'dispatch_team' AND driver_id = auth.uid()
);

-- Dispatchers and admins read all
CREATE POLICY "dispatchers_read_all_status"
ON trip_status_updates FOR SELECT
USING (
  auth.user_role() IN ('dispatcher', 'admin')
);
```

Realtime channels inherit the same RLS policies. A driver subscribing to the full table will only receive rows their RLS allows — but only if RLS is actually on the table.

**Detection:** Run `SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public'` — any table with `rowsecurity = false` is exposed.

**Phase:** RLS test suite in Phase 1. Write explicit role-switching tests (impersonate each role, verify what they can and cannot read).

---

### Pitfall 3: Supabase Realtime Subscriptions Not Cleaned Up in React = Phantom Channels and Connection Pool Exhaustion

**What goes wrong:** A React component subscribes to a Realtime channel. The user navigates away or the component unmounts. No cleanup function removes the channel. On remount, a second channel is created. After several navigation cycles, there are 5–10 open channels to the same table.

```javascript
// BROKEN — no cleanup
useEffect(() => {
  const channel = supabase
    .channel('trip-status')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'trip_status_updates' }, handler)
    .subscribe();
  // Missing: return () => supabase.removeChannel(channel);
}, []);
```

**Why it happens:** Supabase Realtime uses a WebSocket multiplexer. The `channel()` call creates a logical channel, but the developer sees only one WebSocket and thinks "it's fine." Logical channels accumulate.

**Consequences:** Supabase's free/pro tier has a concurrent channel limit (200 concurrent channels on Pro as of 2024). A field driver navigating between screens during a shift could hit this. More practically: the handler fires multiple times per event (once per orphaned channel), causing UI state to flicker or double-update.

**Prevention:**
```javascript
useEffect(() => {
  const channel = supabase
    .channel(`trip-status-${driverId}`) // Unique, predictable name
    .on('postgres_changes', {
      event: 'INSERT',
      schema: 'public',
      table: 'trip_status_updates',
      filter: `driver_id=eq.${driverId}`,
    }, handler)
    .subscribe();

  return () => {
    supabase.removeChannel(channel); // REQUIRED
  };
}, [driverId]); // Re-subscribe only when driverId changes
```

Also: use unique, deterministic channel names (e.g., `trip-status-${userId}`) so that if a channel is accidentally orphaned, a new subscribe to the same name will reuse or replace it.

**Detection:** In Supabase Studio → Realtime → Channels inspector, watch channel count grow during navigation. Console log the `channel.state` on unmount.

**Phase:** Phase 2 (Dispatcher Dashboard Realtime) and Phase 3 (PWA). Establish the cleanup pattern once in a shared hook before any component uses Realtime.

---

### Pitfall 4: `@supabase/ssr` Cookie Handling Broken by Next.js Middleware That Doesn't Refresh the Session

**What goes wrong:** Next.js App Router + Supabase Auth requires the `@supabase/ssr` package and a middleware that reads and refreshes the session cookie on every request. If the middleware is missing or only partially implemented, the server-side session is stale. API routes see `auth.uid() = null` even when the browser has a valid session. Redirects loop.

The specific failure mode: the Supabase access token expires (default 3600 seconds). The middleware is supposed to detect expiry, use the refresh token, and write the new access token cookie. Without this, the user appears logged out to the server but logged in to the client — a split-brain state.

**Why it happens:** The old `@supabase/auth-helpers-nextjs` pattern (pre-2024) used a different cookie flow. Many tutorials still show the old approach. Mixing old and new patterns causes intermittent auth failures.

**Consequences:** Dispatchers or drivers mid-shift suddenly get 401s from API routes. RLS evaluates against a null uid, returning empty sets (or throwing depending on policy). The UI shows the user as logged in while data fetches silently fail.

**Prevention:**
1. Use `@supabase/ssr` (not `@supabase/auth-helpers-nextjs`).
2. Implement the middleware pattern exactly as Supabase documents:
   ```typescript
   // middleware.ts
   import { createServerClient } from '@supabase/ssr'
   import { NextResponse } from 'next/server'
   
   export async function middleware(request) {
     let response = NextResponse.next({ request })
     const supabase = createServerClient(
       process.env.NEXT_PUBLIC_SUPABASE_URL,
       process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
       {
         cookies: {
           getAll() { return request.cookies.getAll() },
           setAll(cookiesToSet) {
             cookiesToSet.forEach(({ name, value, options }) =>
               response.cookies.set(name, value, options)
             )
           },
         },
       }
     )
     await supabase.auth.getUser() // This triggers the refresh
     return response
   }
   ```
3. The middleware must run on all protected routes — use a `matcher` that excludes only static assets.

**Detection:** After token expiry (wait 1 hour in dev), make an authenticated API call. If it returns 401 or empty data, the middleware is not refreshing correctly.

**Phase:** Phase 1 (auth foundation). Get this right before building any role-protected page.

---

### Pitfall 5: Requestor RLS Lets Users See Other Requestors' Trips via Facility Account

**What goes wrong:** The system supports both per-person and per-facility requestor accounts. A naive RLS policy for trip reads is:

```sql
-- DANGEROUS for facility accounts
CREATE POLICY "requestors_read_own_trips"
ON trip_requests FOR SELECT
USING (requestor_account_id = (
  SELECT id FROM requestor_accounts WHERE user_id = auth.uid()
));
```

For per-facility accounts, multiple healthcare contacts share one `requestor_account_id`. This means Nurse A and Nurse B at the same facility can see each other's trip submissions — which may be intentional for facility accounts, but if a per-person account is incorrectly linked to a facility account, that person now sees all facility trips.

**Why it happens:** The per-person vs. per-facility distinction is a data model choice that must be explicitly reflected in RLS. It is easy to write one policy that works for one account type and silently fails the other.

**Consequences:** At a hospital with a shared facility account, all nurses see all trips submitted under that account. Depending on the patient population, this can be a HIPAA exposure if one nurse can now see another's patient's transport details.

**Prevention:**
- Explicitly model the account type in `requestor_accounts.account_type` enum (`per_person | per_facility`).
- For per-person accounts: filter by `user_id = auth.uid()` on the account.
- For per-facility accounts: all users linked to that account see all that account's trips — document this as intentional, and confirm with the product owner before launch.
- Write two separate policies or a policy that branches on `account_type`.
- Add an integration test: create two per-person requestors, verify neither can see the other's trips.

**Detection:** Create two test requestors linked to the same facility account. Verify one cannot see the other's trips via the per-person path (and vice versa).

**Phase:** Phase 1 (schema + RLS). Must be decided before the Requestor Portal is built.

---

### Pitfall 6: Next.js API Routes Using the Anon Key Instead of Service Role Key for Admin Operations

**What goes wrong:** Account provisioning (`POST /api/v1/requestor-accounts`) needs to create a Supabase Auth user and send an invite email. This requires `supabase.auth.admin.inviteUserByEmail()`, which only works with the service role key. If the API route uses the anon key (the one safe for the browser), the call returns a 403 and account creation silently fails.

**Why it happens:** Developers copy the client-side Supabase initialization into the API route. The anon client is already set up, so they use it. The browser never touches the service role key — it's only used server-side.

**Consequences:** The dispatcher cannot provision requestor accounts. The invite emails never send. The failure may not be obvious because the API route might return a misleading error or swallow the exception.

**Prevention:**
- Create two Supabase client helpers: `createBrowserClient()` and `createServiceClient()`.
- `createServiceClient()` uses `SUPABASE_SERVICE_ROLE_KEY` (server-only env var, never exposed to browser).
- Only import `createServiceClient` from API routes and server components — never from client components.
- In Next.js, prefix server-only env vars without `NEXT_PUBLIC_` — Next.js will refuse to bundle them into the client.

**Detection:** Call `POST /api/v1/requestor-accounts` and watch the Supabase Auth logs. A 403 on `inviteUserByEmail` is the diagnostic signal.

**Phase:** Phase 2 (Requestor Portal provisioning flow).

---

### Pitfall 7: PWA Caching (Service Worker) Conflicts with Supabase Realtime Live Data

**What goes wrong:** When a PWA is installed on iOS/Android, the browser may register a service worker that aggressively caches API responses and even WebSocket upgrade requests. If the cache strategy is "cache-first" for API routes, drivers see stale trip data even though Realtime is pushing updates. The Realtime subscription delivers an event, the React state updates, but then a cached fetch overwrites it with old data on the next render.

**Why it happens:** Next.js + Netlify often encourages adding a service worker for PWA installability. Default `workbox` configurations use `StaleWhileRevalidate` or `CacheFirst` for API routes, which is wrong for live-data apps.

**Consequences:** Driver sees a trip marked "assigned" but the cached view still shows it as "pending." Dispatcher updates don't propagate. The driver taps "On the way" but the app reverts — confusing and dangerous for medical transport.

**Prevention:**
1. The PROJECT.md says "no service worker push notifications required" — extend this to "no service worker at all for now." A manifest.json with icons and theme color gives PWA installability on Android without a service worker.
2. If a service worker is added later (offline support), use `NetworkOnly` for all `/api/*` routes and the Supabase endpoint.
3. Never cache the Supabase WebSocket upgrade URL.
4. For iOS Safari specifically: test after installing to home screen. iOS Safari service worker behavior differs from Chrome mobile.

**Detection:** Install the PWA to home screen, navigate to Today's Trips, go offline briefly, come back online. If the data is stale and doesn't refresh, the cache strategy is wrong.

**Phase:** Phase 3 (PWA build). Decide at the start: no service worker, or explicitly controlled NetworkOnly.

---

### Pitfall 8: Supabase Realtime RLS Filter Applied in Channel Does Not Prevent Server-Side Leakage

**What goes wrong:** A developer adds a channel filter:

```javascript
supabase
  .channel('all-trip-status')
  .on('postgres_changes', {
    event: '*',
    schema: 'public',
    table: 'trip_status_updates',
    filter: `driver_id=eq.${currentDriverId}`, // Client-side filter
  }, handler)
  .subscribe()
```

This filter reduces the *delivered* events — but the Supabase Realtime server still evaluates RLS on every change. If RLS on `trip_status_updates` allows all authenticated users to read all rows, then another authenticated user subscribing without the filter receives all events.

The confusion: "I added a filter, so it's secure." The filter is a performance optimization, not a security control.

**Consequences:** A malicious or curious driver who knows the Supabase API can subscribe without the client-side filter and receive all drivers' status updates.

**Prevention:**
- RLS is the security layer. The channel filter is a bandwidth optimization.
- Write RLS policies that enforce row-level isolation by `driver_id = auth.uid()` for drivers.
- Then add channel filters as an optimization on top of correct RLS.
- Test by subscribing as Driver A without a filter — they should receive zero events for Driver B's rows if RLS is correct.

**Detection:** Using the Supabase JS client as an authenticated driver, subscribe with no filter. Count events received. If you see other drivers' updates, RLS is missing.

**Phase:** Phase 1 (schema/RLS) and Phase 2/3 (Realtime subscriptions).

---

### Pitfall 9: Multi-Role Routing Without Server-Side Role Enforcement = Dashboard Hopping

**What goes wrong:** Next.js middleware checks `session.user` exists but not the role. The client-side router redirects based on the role stored in React state or localStorage. A `requestor` who knows the dispatcher dashboard URL (`/dispatcher`) can navigate directly to it. Client-side redirects are cosmetic — they don't prevent access to the page's server-fetched data.

**Why it happens:** Role-based redirects feel like security. They are UX, not security.

**Consequences:** A requestor browsing to `/dispatcher` might see another requestor's trips (if the page fetches without role-checking) or a blank page (if RLS correctly returns nothing) — but the blank page leaks that the route exists and is reachable.

**Prevention:**
1. In Next.js middleware, check both session existence AND role. Redirect mismatched roles to their correct dashboard.
2. In each server component / layout for a role-specific dashboard, re-verify the role server-side:
   ```typescript
   const { data: { user } } = await supabase.auth.getUser()
   const role = user?.app_metadata?.role
   if (role !== 'dispatcher') redirect('/unauthorized')
   ```
3. RLS is the backstop — even if routing is bypassed, wrong-role users get empty data from the database.
4. Layer defense: middleware redirect (UX), layout check (server-side gate), RLS (data layer). All three.

**Detection:** Log in as a requestor, manually navigate to `/dispatcher`. You should be redirected, not shown an empty dashboard.

**Phase:** Phase 1 (auth + routing foundation). Define the role-to-route mapping before any dashboard is built.

---

### Pitfall 10: Netlify Deployment — Next.js API Routes Timeout at 10 Seconds by Default

**What goes wrong:** Netlify deploys Next.js API routes as serverless functions with a default 10-second execution timeout (on free/starter plans). n8n webhook calls, Supabase invite emails, and any operation that waits for an external service can exceed this. The function times out, Netlify returns a 504, but the operation may have partially completed — an invite email sent but the DB record not written, or vice versa.

**Why it happens:** Local dev has no timeout. The timeout is only hit in production under load or when external services are slow.

**Consequences:** Account provisioning appears to fail (504 response) but the Supabase invite email was sent. The dispatcher retries. Now two invites went out. The user gets two onboarding emails and is confused.

**Prevention:**
1. Keep API routes fast: Supabase operations should resolve in < 2 seconds. n8n webhook calls should be fire-and-forget (don't await the n8n response).
2. For n8n: call the webhook without awaiting completion — return 202 Accepted immediately.
3. For invite flows: use optimistic DB writes (write the DB record first, then trigger the invite email). If the email fails, the record exists and can be retried.
4. Netlify Pro increases function timeout to 26 seconds. If staying on free, design all routes to complete in < 8 seconds with buffer.
5. Use `next.config.js` to set `maxDuration` per route if on Netlify's Next.js runtime that supports it.

**Detection:** Add response time logging to all API routes in staging. Any route > 5 seconds is a production risk.

**Phase:** Phase 2+ (any route that calls external services). Architecture decision made at Phase 1.

---

### Pitfall 11: iOS Safari PWA — Supabase Realtime WebSocket Dropped When App Goes to Background

**What goes wrong:** On iOS, when the driver receives a call or switches apps, Safari suspends the PWA's JavaScript execution. The Supabase Realtime WebSocket is dropped. When the driver returns to the app, the WebSocket is not automatically reconnected. The channel state shows as `closed` or `errored`. The driver doesn't know they've lost live updates — the UI looks normal but no new events arrive.

**Why it happens:** iOS aggressively suspends background web processes. Supabase Realtime's WebSocket does reconnect automatically in theory, but the reconnection logic depends on the page remaining active. Safari's App Nap kills the connection before the reconnect can trigger.

**Consequences:** A driver who briefly switched apps misses a reassignment notification or a dispatcher issue alert. For medical transport, this is a patient-impact risk.

**Prevention:**
1. On app focus/visibility change, check channel state and re-subscribe if needed:
   ```javascript
   document.addEventListener('visibilitychange', () => {
     if (document.visibilityState === 'visible') {
       if (channel.state !== 'joined') {
         supabase.removeChannel(channel)
         // Re-initialize subscription
         initializeRealtimeSubscription()
       }
     }
   })
   ```
2. Add a visible "Live" / "Reconnecting..." indicator in the PWA header so drivers know their connection status.
3. On reconnect, fetch the latest trip state from the REST API (don't assume Realtime delivered all missed events during disconnect).
4. The PROJECT.md notes "drivers keep app open during shift" — document this as an operational requirement, not just a technical convenience.

**Detection:** On an iPhone, open the PWA, lock the screen for 2 minutes, unlock and return. Check if Realtime events still arrive within 10 seconds.

**Phase:** Phase 3 (PWA). Build the reconnection handler before testing on real iOS devices.

---

### Pitfall 12: `dispatch_team` Role Can Insert Status Updates for Trips Not Assigned to Them

**What goes wrong:** The RLS INSERT policy on `trip_status_updates` only checks that the user is a `dispatch_team` member:

```sql
-- DANGEROUS — allows any driver to insert status for any trip
CREATE POLICY "drivers_can_insert_status"
ON trip_status_updates FOR INSERT
WITH CHECK (auth.user_role() = 'dispatch_team');
```

A driver who knows another driver's `trip_id` can insert a "Trip complete" status for a trip they didn't run, corrupting the dispatch record.

**Why it happens:** The role check feels sufficient. The trip ownership check is forgotten.

**Consequences:** Malicious or accidental status insertion on another driver's trip. Dispatcher sees wrong field status. In medical transport, this could mean a patient's transport shows as complete when the driver hasn't arrived.

**Prevention:**
```sql
CREATE POLICY "drivers_can_insert_own_status"
ON trip_status_updates FOR INSERT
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

This ensures the inserting driver is both the authenticated user AND has an active assignment for that trip.

**Detection:** As Driver A, attempt to POST a status update for a trip assigned to Driver B. If it succeeds, the policy is wrong.

**Phase:** Phase 1 (schema/RLS). Add this to the role-switching test suite.

---

## Moderate Pitfalls

---

### Pitfall 13: Supabase Magic Link First-Login for Requestors Conflicts with Password Auth

**What goes wrong:** The flow is: dispatcher provisions account → Supabase sends invite email → requestor clicks link → sets password. If the requestor clicks the magic link more than once (email clients pre-fetch links), the link is consumed. The second click shows an "invalid or expired link" error. The requestor calls in confused.

**Prevention:**
- In the Supabase invite email template, add clear language: "Click this link once — it expires after first use."
- After first login, redirect to a password setup screen. Don't rely on the magic link for ongoing auth.
- The dispatcher should have a "resend invite" action in the UI for exactly this failure mode.

**Phase:** Phase 2 (Requestor Portal auth flow).

---

### Pitfall 14: TOTP MFA Not Enforced Server-Side for Dispatchers

**What goes wrong:** MFA is configured in Supabase but only enforced client-side (the UI redirects MFA-unconfigured users to a setup screen). A dispatcher who bypasses the client can access dispatcher API routes without completing MFA.

**Prevention:**
- Use `supabase.auth.mfa.getAuthenticatorAssuranceLevel()` server-side to check that the session has AAL2 (MFA-verified).
- In the dispatcher dashboard layout server component, if `aal !== 'aal2'`, redirect to MFA challenge.
- This check happens in the Next.js middleware and server layout — not in client components.

**Phase:** Phase 2 (dispatcher auth hardening). Can be added after the basic dashboard works but before external access.

---

### Pitfall 15: `trip_status_updates` Table Without Proper Index Causes Realtime Fan-out to Slow

**What goes wrong:** `trip_status_updates` is append-only. Realtime must check RLS on every INSERT to determine which subscribers receive the event. Without an index on `(driver_id, trip_id)`, the RLS subquery (`EXISTS (SELECT 1 FROM trip_assignments WHERE driver_id = ...)`) does a full table scan per insert.

**Prevention:**
- Add composite indexes: `(driver_id, recorded_at)` and `(trip_id, recorded_at)` at table creation.
- For the RLS policy EXISTS check: ensure `trip_assignments(driver_id, trip_id, status)` is indexed.

**Phase:** Phase 1 (schema). Indexes before any data is loaded.

---

### Pitfall 16: Netlify Environment Variables Not Available to Next.js at Build Time

**What goes wrong:** Supabase URL and anon key are needed at build time for static generation. If they are set in Netlify's environment panel but not prefixed with `NEXT_PUBLIC_`, Next.js won't bundle them into the client. If they are set after the initial deploy, the build that already ran won't have them.

**Prevention:**
- Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in Netlify before the first deploy.
- `SUPABASE_SERVICE_ROLE_KEY` must NOT have `NEXT_PUBLIC_` prefix — it's server-only.
- After changing env vars in Netlify, trigger a fresh build (env var changes don't auto-redeploy on Netlify).

**Phase:** Phase 1 (deployment setup). Do this before any code is pushed.

---

### Pitfall 17: n8n Webhook Called Synchronously Blocks API Route Response

**What goes wrong:** The `PATCH /api/v1/portal/trips/:id/cancel` route calls the n8n dispatcher alert webhook and awaits its response before returning to the client. If n8n is slow (cold start, external delay), the API route takes 5–10 seconds. The requestor sees a spinner. On Netlify free tier, this can cause a 504.

**Prevention:**
- Fire n8n webhooks as background tasks — don't await them in the API route.
- Pattern: write the DB change, return 200 to the client, then trigger n8n without blocking:
  ```typescript
  // Write to DB — await this
  await supabase.from('trip_requests').update({ status: 'cancelled' }).eq('id', tripId)
  
  // Trigger n8n — fire and forget
  fetch(process.env.N8N_CANCEL_WEBHOOK_URL, {
    method: 'POST',
    body: JSON.stringify({ tripId, reason }),
  }).catch(console.error) // Don't await, don't block
  
  return NextResponse.json({ success: true }) // Return immediately
  ```

**Phase:** Phase 2 (portal + n8n integration).

---

## Minor Pitfalls

---

### Pitfall 18: Google Maps Deep Link Doesn't Work on iOS Without Fallback

**What goes wrong:** The "Tap to navigate" button uses a `https://www.google.com/maps/dir/?api=1&destination=...` URL. On iOS, this opens Google Maps if installed, but if not installed, it redirects to the Google Maps website which doesn't offer turn-by-turn. Apple Maps is often more reliable as a fallback.

**Prevention:**
- Detect iOS (`navigator.platform` or user agent) and use `maps://` scheme for Apple Maps on iOS, `https://maps.google.com` on Android/desktop.
- Or use the universal `https://maps.google.com/maps?daddr=` which works in browser on both platforms without the native app.

**Phase:** Phase 3 (PWA, navigation feature).

---

### Pitfall 19: Supabase Invite Email Links Contain `#access_token` — Cannot Read Server-Side

**What goes wrong:** Supabase invite/magic links put the token in the URL hash fragment (`#access_token=...`). Hash fragments are not sent to the server. If the Next.js page that handles the callback tries to read `searchParams` for the token, it gets nothing.

**Prevention:**
- Use `supabase.auth.onAuthStateChange` in a client component to catch the `SIGNED_IN` event triggered by the hash fragment.
- Or use the PKCE flow with Supabase's `exchangeCodeForSession` which uses query params instead of hash fragments — available in `@supabase/ssr`.
- The `/auth/callback` route in Next.js App Router is a server route that handles the code exchange (PKCE). Hash-based tokens require a client-side handler.

**Phase:** Phase 2 (requestor invite flow).

---

### Pitfall 20: Parallel Supabase Client Instances Created in Every API Route

**What goes wrong:** Each API route file calls `createClient()` at the module level or inside the handler. In a serverless environment, each cold start creates a new client. This is fine, but if `createClient` is called inside a loop or per-request in a long-running context, connection pool exhaustion can occur.

**Prevention:**
- Create one `createServerClient` helper function and import it everywhere.
- Don't instantiate inside loops.
- For the browser, use a singleton pattern (one global client).

**Phase:** Phase 1 (foundation). Establish the pattern before any routes are built.

---

## Phase-Specific Warning Map

| Phase / Topic | Likely Pitfall | Mitigation |
|---------------|----------------|------------|
| Schema design | RLS referencing users table subquery (P1) | Use JWT claims + helper function |
| Schema design | Missing RLS on trip_status_updates (P2) | Enable RLS + write driver isolation policy |
| Schema design | trip_assignments INSERT policy gap (P12) | EXISTS check on active assignment |
| Auth foundation | Supabase SSR cookie refresh missing (P4) | Use @supabase/ssr middleware exactly |
| Auth foundation | Service role key exposed client-side (P6) | Two client factories, no NEXT_PUBLIC_ on service key |
| Auth foundation | Multi-role routing not server-enforced (P9) | Middleware + layout + RLS triple-layer |
| Auth foundation | TOTP not enforced server-side (P14) | AAL2 check in middleware |
| Requestor Portal | Facility vs per-person RLS gap (P5) | Explicit policy per account_type |
| Requestor Portal | Magic link double-click expiry (P13) | Warn in email template + resend UI |
| Requestor Portal | Invite hash fragment not server-readable (P19) | Client-side onAuthStateChange handler |
| n8n integration | Sync webhook blocks API route (P17) | Fire-and-forget pattern |
| n8n integration | Netlify 10s timeout on slow external calls (P10) | Async webhook, fast route design |
| Dispatcher Realtime | Subscription not cleaned up on unmount (P3) | removeChannel in useEffect cleanup |
| Dispatcher Realtime | Channel filter mistaken for security (P8) | RLS first, filter as optimization |
| PWA (drivers) | iOS WebSocket dropped on background (P11) | visibilitychange reconnect handler |
| PWA (drivers) | Service worker caches live data (P7) | No service worker or NetworkOnly for /api/* |
| PWA (drivers) | Google Maps deep link fails on iOS (P18) | Platform-detect + Apple Maps fallback |
| Deployment | Env vars missing at build time (P16) | Set in Netlify before first deploy |
| Deployment | Netlify function timeout (P10) | < 8s budget per route |

---

## Sources

**Confidence note:** WebSearch and WebFetch were unavailable during this research session. All findings derive from training knowledge of the Supabase, Next.js App Router, and Netlify ecosystems as of August 2025. The patterns documented here are well-established and frequently cited in official Supabase documentation, Next.js migration guides, and community post-mortems within that period.

- Supabase RLS documentation: https://supabase.com/docs/guides/auth/row-level-security
- Supabase Realtime documentation: https://supabase.com/docs/guides/realtime
- Supabase SSR + Next.js: https://supabase.com/docs/guides/auth/server-side/nextjs
- Next.js App Router middleware: https://nextjs.org/docs/app/building-your-application/routing/middleware
- Netlify Next.js runtime: https://docs.netlify.com/frameworks/next-js/overview/
- Supabase MFA (AAL): https://supabase.com/docs/guides/auth/auth-mfa

**Confidence levels:**
- RLS pitfalls (P1, P2, P5, P8, P12): HIGH — these are exact documented behaviors
- Supabase Realtime cleanup (P3, P11): HIGH — documented WebSocket lifecycle
- Next.js SSR cookie pattern (P4): HIGH — this is the canonical @supabase/ssr migration issue
- Netlify timeout (P10): MEDIUM — timeout values may vary by plan; verify current Netlify docs
- iOS Safari PWA behavior (P11, P7): MEDIUM — iOS behavior changes across OS versions; test on device
- n8n async pattern (P17): HIGH — general serverless best practice, not Netlify-specific
