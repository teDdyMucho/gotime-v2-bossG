# Roadmap: Go Time Transportation — Three-Dashboard System

## Overview

This roadmap builds the complete three-dashboard dispatch system from scratch in six phases, following a strict dependency order. Auth and RLS must be airtight before any UI is built, because silent data leaks in a healthcare-adjacent system are not recoverable. From that foundation: Requestor Portal, Dispatcher Dashboard (non-Realtime), Realtime Layer, Driver PWA, and finally Auth Hardening. Each phase delivers one verifiable capability. No phase can be safely reordered.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [x] **Phase 1: Auth, RLS & Routing Foundation** - DB schema, RLS policies, Next.js scaffold with middleware, role-based routing, and role-switching Playwright test suite
- [ ] **Phase 2: Requestor Portal** - Login, My Trips, trip submission, duplicate warning, cancel flow, account provisioning, and n8n portal notifications
- [ ] **Phase 3: Dispatcher Dashboard (Non-Realtime)** - Trip queue, Approve & Assign, driver dropdown, approve-without-assigning, reassignment with history, driver CRUD, assignment history view
- [ ] **Phase 4: Realtime Layer** - Supabase Realtime on assigned trips view, activity feed, issue alerts, driver notes, and reassignment broadcasts
- [ ] **Phase 5: Dispatch Team Mobile PWA** - Today's trips, sequential status flow, navigation deep-links, issue reporting, free-text notes, shift declaration, PWA installability, graceful Realtime reconnect
- [ ] **Phase 6: Auth Hardening** - TOTP MFA for dispatcher/admin (AAL2 server-side), SMS OTP option for dispatch_team, resend invite UI, final Playwright sign-off

## Phase Details

### Phase 1: Auth, RLS & Routing Foundation
**Goal**: The application scaffold is secure by default — every role sees only its own data, every route is guarded at three layers, and the Playwright test suite proves it before any feature work begins
**Depends on**: Nothing (first phase)
**Requirements**: AUTH-01, AUTH-02, AUTH-03, AUTH-04, AUTH-09, DB-01, DB-02, DB-03, DB-04, DB-05, DB-06, DB-07, DB-08, DB-09
**Success Criteria** (what must be TRUE):
  1. A requestor session cannot read dispatcher, driver, or admin data — Playwright test confirms this for all four role pairs
  2. Accessing any role-scoped route without the correct JWT claim redirects to login — middleware, server layout, and RLS all independently enforce this
  3. A session active for more than one hour does not receive a 401 — middleware refreshes the session cookie on every request
  4. The `auth.user_role()` helper function exists in the database and all RLS policies use it — no subquery-per-row pattern present
  5. All four new tables (`requestor_accounts`, `drivers`, `trip_assignments`, `trip_status_updates`) exist with RLS enabled and Realtime enabled on the two that need it
**Plans**: 5 plans

Plans:
- [x] 01-01-PLAN.md — Playwright infrastructure: install framework, write test stubs, configure multi-role storageState (Wave 0)
- [x] 01-02-PLAN.md — Database migration: auth.user_role() helper, all tables, RLS policies, Realtime publication (Wave 1)
- [x] 01-03-PLAN.md — Next.js scaffold: Supabase client factories, middleware with session refresh, role-scoped route group layouts (Wave 1)
- [x] 01-04-PLAN.md — Test seed: provision four test users via Admin API, activate Playwright auth setup, write storageState files (Wave 2)
- [x] 01-05-PLAN.md — Phase acceptance gate: finalize and run full Playwright test suite, human verification checkpoint (Wave 3)

### Phase 2: Requestor Portal
**Goal**: An external healthcare contact can submit, track, and cancel trip requests entirely through the web portal without calling the dispatcher
**Depends on**: Phase 1
**Requirements**: AUTH-05, AUTH-06, PORTAL-01, PORTAL-02, PORTAL-03, PORTAL-04, PORTAL-05, PORTAL-06, PORTAL-07, PORTAL-08, PORTAL-09, PORTAL-10, DISPATCH-11, NOTIF-01, NOTIF-03, NOTIF-04
**Success Criteria** (what must be TRUE):
  1. A dispatcher can provision a new requestor account; the requestor receives an invite email and sets their password on first login
  2. A requestor can submit a trip with client search (or free-text fallback), date, time, pickup/dropoff, mobility level, urgency, and notes — and sees a confirmation screen with a trip reference number
  3. A requestor's My Trips list shows only their own trips, sorted by trip date descending, with accurate status badges
  4. Submitting a duplicate trip (same client, same date) shows a soft warning before submission proceeds
  5. A requestor can cancel a `pending_review` or `approved` trip with a reason code; the dispatcher receives an n8n alert; the cancel button is hidden (not disabled) on non-cancelable trips
**Plans**: TBD

### Phase 3: Dispatcher Dashboard (Non-Realtime)
**Goal**: A dispatcher can manage the full trip workflow — review, approve, assign, reassign, and track trips — using a static (non-Realtime) dashboard that handles all core operations
**Depends on**: Phase 2
**Requirements**: DISPATCH-01, DISPATCH-02, DISPATCH-03, DISPATCH-04, DISPATCH-05, DISPATCH-06, DISPATCH-10
**Success Criteria** (what must be TRUE):
  1. A dispatcher can view the trip queue filtered by status, date, and urgency; open a full trip detail including intake channel, mobility level, urgency, and notes
  2. A dispatcher can approve and assign a trip to a driver in a single action from the trip detail screen using a simple dropdown
  3. A dispatcher can approve a trip without immediately assigning a driver, then assign the driver separately
  4. A dispatcher can reassign an `assigned` or `on_the_way` trip to a different driver; the old assignment is marked `reassigned` with a timestamp; the full assignment history is visible on the trip
  5. An admin can create, update, and set status (active/off_duty/inactive) for drivers in the driver roster
**Plans**: TBD

### Phase 4: Realtime Layer
**Goal**: The dispatcher sees live field status from drivers without manual refresh — status updates, issue alerts, driver notes, and reassignment changes propagate automatically via Supabase Realtime
**Depends on**: Phase 3
**Requirements**: DISPATCH-07, DISPATCH-08, DISPATCH-09, RT-01, RT-02, RT-03, RT-04, RT-05, RT-06, NOTIF-02
**Success Criteria** (what must be TRUE):
  1. The dispatcher's Assigned Trips view reflects a driver status change within 10 seconds without a page refresh
  2. An issue-reported trip is highlighted with a warning color and alert badge in the assigned trips view within 60 seconds of the driver reporting it
  3. The dispatcher's home page activity feed shows the last 10 field status updates, updating live as new statuses arrive
  4. A driver note added on the mobile app appears in the dispatcher's trip detail without manual refresh
  5. Navigating away from the dispatcher dashboard and back does not result in duplicate Realtime subscriptions — channel cleanup on unmount is verified
**Plans**: TBD

### Phase 5: Dispatch Team Mobile PWA
**Goal**: A driver can manage their entire workday from a mobile browser — see today's assignments, advance trip status, navigate to pickups and dropoffs, report issues, and stay connected via Realtime — from an installable PWA that handles reconnects gracefully
**Depends on**: Phase 4
**Requirements**: DRIVER-01, DRIVER-02, DRIVER-03, DRIVER-04, DRIVER-05, DRIVER-06, DRIVER-07, DRIVER-08, DRIVER-09, DRIVER-10
**Success Criteria** (what must be TRUE):
  1. A driver sees only their own assigned trips for today, sorted by scheduled pickup time, in a mobile-optimized layout
  2. A driver can advance trip status only in sequence (On the way → Arrived → Complete) using tap targets that meet 44px minimum; backward status changes are not possible
  3. Tapping "Navigate" opens Google Maps (or browser Maps fallback) with the pickup address pre-filled; after marking Arrived, a "Navigate to dropoff" button replaces the pickup navigation
  4. A driver can report an issue with a type dropdown and optional note; the dispatcher sees an alert within 60 seconds; a driver can add a free-text note that appears in the dispatcher trip detail in real time
  5. The PWA is installable on Android Chrome and iOS Safari (standalone mode, icons, manifest); after the app is backgrounded and foregrounded, the Realtime connection recovers and shows a reconnecting indicator during the gap
**Plans**: TBD

### Phase 6: Auth Hardening
**Goal**: Dispatcher and admin accounts require TOTP MFA enforced server-side at AAL2; dispatch team accounts have SMS OTP available; all role-switching tests pass with MFA in effect
**Depends on**: Phase 5
**Requirements**: AUTH-07, AUTH-08
**Success Criteria** (what must be TRUE):
  1. A dispatcher or admin who has not completed TOTP enrollment is redirected to the MFA enrollment screen — a manipulated client-side state cannot bypass this; the AAL2 check happens server-side
  2. A dispatch_team member can optionally enroll in SMS OTP; a dispatcher can resend an invite email for any requestor account from the dashboard
**Plans**: TBD

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3 → 4 → 5 → 6

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Auth, RLS & Routing Foundation | 5/5 | Complete | 2026-04-14 |
| 2. Requestor Portal | 0/TBD | Not started | - |
| 3. Dispatcher Dashboard (Non-Realtime) | 0/TBD | Not started | - |
| 4. Realtime Layer | 0/TBD | Not started | - |
| 5. Dispatch Team Mobile PWA | 0/TBD | Not started | - |
| 6. Auth Hardening | 0/TBD | Not started | - |
