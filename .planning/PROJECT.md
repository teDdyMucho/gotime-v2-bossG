# Go Time Transportation — Three-Dashboard System

## What This Is

Go Time Transportation is a trip request management platform for medical transportation. This build extends the base system (PRD v1.1) with a three-dashboard architecture: a **Requestor Portal** for external healthcare contacts (discharge planners, nurses, case managers) to submit and track trips without calling in; an **enhanced Dispatcher Dashboard** with an Approve & Assign workflow and real-time field status view; and a **Dispatch Team Mobile App** (PWA) for field drivers to manage their day's assignments, update trip status, and report issues in real time.

## Core Value

Field crews and dispatchers stay synchronized in real time without phone calls — drivers see their assignments, dispatchers see live field status, and requestors can self-serve trip submissions and cancellations.

## Requirements

### Validated

(None yet — ship to validate)

### Active

**Auth & Roles:**
- [ ] Four Supabase Auth roles: `requestor`, `dispatcher`, `dispatch_team`, `admin`
- [ ] RLS policies for all new tables (`requestor_accounts`, `drivers`, `trip_assignments`, `trip_status_updates`)
- [ ] MFA: TOTP required for `dispatcher` and `admin`; SMS OTP optional for `dispatch_team`; magic link first-login for `requestor`

**Requestor Portal:**
- [ ] Login via email + password; first-login password set via Supabase invite email
- [ ] My Trips list — own trips only, sorted by trip date descending, with status badges
- [ ] Trip submission form — client search with free-text fallback for new clients, trip date, appointment time, pickup/dropoff, mobility level, urgency, notes
- [ ] Duplicate warning — same client + same date already has a pending request
- [ ] Self-service cancel — available on `pending_review` or `approved` trips; requires reason code; triggers n8n dispatcher alert
- [ ] Account types — per-person AND per-facility (shared) both supported
- [ ] Decline reason display — generic message only (not verbatim dispatcher notes)
- [ ] Account provisioning by dispatcher/admin via `POST /api/v1/requestor-accounts` (triggers Supabase invite email)

**Dispatcher Dashboard (extensions):**
- [ ] Approve & Assign — single-action flow on trip detail screen
- [ ] Driver dropdown — simple list (≤10 drivers at launch, no search needed)
- [ ] Assigned Trips live view (D3) — real-time field status via Supabase Realtime subscription
- [ ] Trip reassignment — dispatcher reassigns `assigned` or `on_the_way` trips to a different driver
- [ ] Driver account management — CRUD for drivers table (admin role)
- [ ] Dispatcher Home updated — live activity feed of last 10 field status updates

**Dispatch Team Mobile App (PWA):**
- [ ] Mobile-optimized PWA — works in Chrome mobile and Safari iOS; deployed on Netlify
- [ ] Today's Trips view — driver sees only own assigned trips, sorted by pickup time
- [ ] Driver self-declare shift — "Start shift" / "End shift" button in the app
- [ ] Status button flow — On the way → Arrived → Trip complete (sequential, large tap targets ≥44px, no backward skipping)
- [ ] Navigation deep-link — "Tap to navigate" opens Google Maps with pickup address; after Arrived, "Navigate to dropoff" appears
- [ ] Issue reporting — type dropdown (no-show, patient refused, vehicle issue, traffic/delay, other) + optional note; saved as `issue_reported` status; dispatcher alerted via Supabase Realtime within 60 seconds
- [ ] Note field per trip card — free text, appears in dispatcher trip detail in real time
- [ ] Real-time alerting via Supabase Realtime — no service worker push notifications required

**Database (new tables & additive columns):**
- [ ] `requestor_accounts` — links requestors to Supabase Auth; supports per-person and per-facility
- [ ] `drivers` — user_id, unit number, vehicle type, phone, license, status
- [ ] `trip_assignments` — with reassignment history (active/reassigned/completed)
- [ ] `trip_status_updates` — immutable field log; Realtime-enabled; indexed by trip, driver, recorded_at
- [ ] `trip_requests` additive columns — `field_status`, `submitted_via`, `requestor_account_id`
- [ ] `users` additive column — `role` enum updated to include `dispatch_team`

**API Endpoints:**
- [ ] Portal: `POST /api/v1/portal/trips`, `GET /api/v1/portal/trips`, `GET /api/v1/portal/trips/:id`, `PATCH /api/v1/portal/trips/:id/cancel`
- [ ] Drivers: `GET/POST /api/v1/drivers`, `PATCH /api/v1/drivers/:id`
- [ ] Assignment: `POST /api/v1/trips/:id/assign`, `PATCH /api/v1/trips/:id/reassign`, `GET /api/v1/trips/:id/assignments`
- [ ] Field status: `POST /api/v1/trips/:id/status`, `GET /api/v1/trips/:id/status-updates`
- [ ] Requestor accounts: `POST /api/v1/requestor-accounts`, `PATCH /api/v1/requestor-accounts/:id`

**n8n Integrations:**
- [ ] Portal cancel → dispatcher internal alert webhook
- [ ] `issue_reported` status → dispatcher Supabase Realtime alert (≤60 seconds)
- [ ] Portal-submitted trip → dispatcher queue notification

### Out of Scope

- Native mobile app (React Native) — PWA on Netlify is sufficient; no app store complexity for a solo developer
- Service worker push notifications — Supabase Realtime in-app alerts are sufficient; drivers keep app open during shift
- Driver shift log with reporting (clock-in/clock-out time tracking) — driver self-declare only; no time reporting
- Verbatim decline reasons on requestor portal — generic message for HIPAA and operational safety
- Self-registration for requestors — accounts provisioned by dispatcher/admin only
- Reporting dashboard changes — admin dashboard unchanged from v1.1
- Searchable driver dropdown — ≤10 drivers at launch; simple list is appropriate

## Context

- **Starting point:** Everything is built from scratch. PRD v1.1 (Sprints 1–5) was planning only — no existing code.
- **Stack:** Next.js (frontend + API routes) · Supabase (Auth, PostgreSQL, Realtime, RLS) · n8n (notification workflows) · Zod (validation) · Netlify (deployment)
- **Developer:** Solo developer — single deployment, complexity must stay manageable
- **Users:** External requestors (healthcare contacts), internal dispatchers (desktop), field drivers (mobile-only)
- **Prior PRD:** GoTime_PreCQ_PRD v1.1 defines the core trip_requests schema, notification system, and base dispatcher dashboard. This addendum extends that with Sprints 6–7.

## Constraints

- **Tech Stack:** Next.js + Supabase + Netlify — all decisions must be compatible
- **Solo Developer:** No parallel team; keep architecture complexity manageable
- **Mobile (drivers):** PWA must work well in Chrome mobile and Safari iOS
- **Security:** RLS policies are the primary data isolation mechanism — must be tested with role-switching test suite
- **Realtime:** Supabase Realtime (not service worker push) is the notification mechanism for field status
- **Compatibility:** New DB tables/columns are additive only — no breaking changes to `trip_requests` schema
- **Driver scale:** ≤10 drivers at launch — simple dropdown UX, no search/typeahead

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| PWA over React Native for dispatch team | Solo dev; no app store; Supabase Realtime sufficient for alerting | — Pending |
| Per-person AND per-facility requestor accounts | Flexibility for both individual and shared logins | — Pending |
| Free-text client fallback on portal | Better UX for new patients; dispatcher reconciles to canonical record | — Pending |
| Generic decline reason (not verbatim) | HIPAA and operational safety; avoids exposing internal notes | — Pending |
| Simple driver dropdown (no search) | ≤10 drivers at launch — search would be over-engineered | — Pending |
| Supabase Realtime for all live updates (no push) | App stays open during shifts; Realtime is sufficient | — Pending |
| Driver self-declare shift | Simpler than dispatcher-controlled; no time reporting required | — Pending |
| Build everything from scratch | v1.1 is planning only — fresh codebase, no legacy to integrate | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd:transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd:complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

## Current Milestone: v1.0 Three-Dashboard Launch

**Goal:** Build the complete three-dashboard system from scratch — Requestor Portal, enhanced Dispatcher Dashboard, and Dispatch Team Mobile PWA — with Supabase Auth/RLS, real-time field status, and n8n notifications.

**Target features:**
- Auth & RLS foundation (4 roles, all tables, middleware, role-switching tests)
- Requestor Portal (login, trip submission, My Trips, self-service cancel, account provisioning)
- Dispatcher Dashboard (trip queue, Approve & Assign, driver CRUD, reassignment, assigned trips view)
- Realtime Layer (live field status, activity feed, issue alerts via Supabase Realtime)
- Dispatch Team Mobile PWA (today's trips, status flow, navigation deep-links, issue reporting, shift declaration)
- Auth Hardening (TOTP MFA for dispatcher/admin, AAL2 enforcement, final Playwright sign-off)

---
*Last updated: 2026-04-13 after milestone v1.0 started*
