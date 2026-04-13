# Requirements: Go Time Transportation — Three-Dashboard System

**Defined:** 2026-04-13
**Core Value:** Field crews and dispatchers stay synchronized in real time without phone calls — drivers see their assignments, dispatchers see live field status, and requestors can self-serve trip submissions and cancellations.

## v1 Requirements

### Authentication & Authorization

- [x] **AUTH-01**: System supports four Supabase Auth roles: `requestor`, `dispatcher`, `dispatch_team`, `admin`
- [x] **AUTH-02**: Role stored in `app_metadata.role` (JWT claim) — no DB round-trip in middleware
- [x] **AUTH-03**: Middleware refreshes session cookie on every request (prevents 401s mid-shift)
- [x] **AUTH-04**: Triple-layer routing defense: middleware redirect + server layout re-verification + RLS backstop
- [ ] **AUTH-05**: Dispatcher and admin can provision requestor accounts via invite email (`POST /api/v1/requestor-accounts`)
- [ ] **AUTH-06**: Requestor first-login sets password via Supabase invite email (no self-registration)
- [ ] **AUTH-07**: Dispatcher and admin require TOTP MFA (AAL2 enforced server-side, not client-side only)
- [ ] **AUTH-08**: Dispatch team SMS OTP MFA available (optional); requestor magic link on first login
- [x] **AUTH-09**: Role-switching Playwright test suite passes: each role cannot access another role's data

### Database Schema

- [x] **DB-01**: `requestor_accounts` table created with RLS (per-person and per-facility account types supported)
- [x] **DB-02**: `drivers` table created with RLS (user_id, unit number, vehicle type, phone, license, status)
- [x] **DB-03**: `trip_assignments` table created with reassignment history (active/reassigned/completed) and RLS
- [x] **DB-04**: `trip_status_updates` table created — immutable, Realtime-enabled, indexed by trip/driver/recorded_at, with RLS
- [x] **DB-05**: `trip_requests` gets additive columns: `field_status`, `submitted_via`, `requestor_account_id`
- [x] **DB-06**: `users` gets additive column: `role` enum updated to include `dispatch_team`
- [x] **DB-07**: Supabase Realtime enabled on `trip_status_updates` and `trip_assignments` tables
- [x] **DB-08**: INSERT policy on `trip_status_updates` includes trip ownership check (via `trip_assignments` join — not role alone)
- [x] **DB-09**: `auth.user_role()` helper function reads from `app_metadata` (used in all RLS policies — no subquery per row)

### Requestor Portal

- [ ] **PORTAL-01**: Requestor can log in with email + password; session persists across browser refresh
- [ ] **PORTAL-02**: Requestor sees only their own trips (My Trips list sorted by trip date descending, with status badges)
- [ ] **PORTAL-03**: Requestor can submit a trip request (client search with free-text fallback, trip date, appointment time, pickup/dropoff, mobility level, urgency, notes)
- [ ] **PORTAL-04**: Portal warns (soft, not hard block) if same client + same date already has a pending request
- [ ] **PORTAL-05**: Submission confirmation screen shows trip reference number and "Back to My Trips" button
- [ ] **PORTAL-06**: Requestor can view read-only trip detail (no internal dispatcher notes, audit log, or revenue fields)
- [ ] **PORTAL-07**: Declined trips show a generic decline reason — not verbatim dispatcher notes
- [ ] **PORTAL-08**: Requestor can cancel a `pending_review` or `approved` trip with a reason code from a simplified dropdown
- [ ] **PORTAL-09**: Cancel button is hidden (not just disabled) on non-cancelable trips with a status label explaining why
- [ ] **PORTAL-10**: Requestor accounts support both per-person and per-facility (shared) account types via `account_type` enum

### Dispatcher Dashboard

- [ ] **DISPATCH-01**: Dispatcher sees unified trip queue (all trips, filterable by status, date, urgency)
- [ ] **DISPATCH-02**: Dispatcher can view full trip detail including intake channel, mobility level, urgency, notes
- [ ] **DISPATCH-03**: Dispatcher can approve or decline a trip (decline requires internal reason; reason not shown verbatim to requestor)
- [ ] **DISPATCH-04**: Dispatcher can Approve & Assign in a single action — driver dropdown on trip detail screen
- [ ] **DISPATCH-05**: Dispatcher can approve a trip without assigning a driver (assignment done later)
- [ ] **DISPATCH-06**: Dispatcher can reassign an `assigned` or `on_the_way` trip to a different driver; old assignment marked `reassigned` with timestamp
- [ ] **DISPATCH-07**: Dispatcher sees Assigned Trips live view — trips with `field_status` in (assigned, on_the_way, arrived, issue_reported) with driver name, client name, pickup time, and current status
- [ ] **DISPATCH-08**: Issue-reported trips are highlighted with warning color and alert badge in the assigned trips view
- [ ] **DISPATCH-09**: Dispatcher home shows live activity feed of last 10 field status updates (driver, trip, status, timestamp)
- [ ] **DISPATCH-10**: Admin can manage driver roster: create, update, set status (active/off_duty/inactive)
- [ ] **DISPATCH-11**: Dispatcher can view full assignment history for a trip

### Dispatch Team Mobile App (PWA)

- [ ] **DRIVER-01**: Driver sees today's assigned trips in a mobile-optimized PWA (own assigned trips only, sorted by scheduled pickup time)
- [ ] **DRIVER-02**: Driver can update trip status sequentially: On the way → Arrived → Trip complete (no backward skipping)
- [ ] **DRIVER-03**: All interactive status controls meet 44px minimum tap target (WCAG 2.5.5 AA)
- [ ] **DRIVER-04**: Driver can tap "Navigate" to open Google Maps with pickup address pre-filled (deep-link; falls back to browser Maps if app not installed)
- [ ] **DRIVER-05**: After "Arrived" status confirmed, driver sees "Navigate to dropoff" button replacing pickup navigation
- [ ] **DRIVER-06**: Driver can report an issue (type dropdown: no-show / patient refused / vehicle issue / traffic delay / other; optional note field)
- [ ] **DRIVER-07**: Driver can add a free-text note to any trip card; note appears in dispatcher trip detail in real time
- [ ] **DRIVER-08**: Driver can declare shift start / end (self-declare; status signal only — no time reporting)
- [ ] **DRIVER-09**: PWA is installable on Android Chrome and iOS Safari (manifest, standalone mode, icons)
- [ ] **DRIVER-10**: App handles Supabase Realtime disconnect gracefully — shows reconnecting indicator; re-subscribes on `visibilitychange` event

### Real-time Layer

- [ ] **RT-01**: Dispatcher assigned trips view reflects driver status updates within 10 seconds via Supabase Realtime
- [ ] **RT-02**: Driver issue reports surface as in-app dispatcher alerts within 60 seconds via Supabase Realtime
- [ ] **RT-03**: Driver notes appear in dispatcher trip detail in real time (no manual refresh)
- [ ] **RT-04**: New trip assignment appears on the assigned driver's mobile app within 10 seconds
- [ ] **RT-05**: Reassignment updates both outgoing and incoming driver's mobile app within 10 seconds
- [ ] **RT-06**: Realtime channel subscription is cleaned up on component unmount (no memory leaks)

### n8n Notifications

- [ ] **NOTIF-01**: Requestor portal cancel triggers n8n webhook → dispatcher internal alert notification
- [ ] **NOTIF-02**: Driver `issue_reported` status triggers n8n webhook → dispatcher alert within 60 seconds
- [ ] **NOTIF-03**: Portal-submitted trip triggers n8n webhook → dispatcher queue notification
- [ ] **NOTIF-04**: All n8n webhook calls are fire-and-forget — DB write completes and response returns to client before n8n is called; n8n failure does not block user operations

## v2 Requirements

### Requestor Portal (Post-Launch)

- **PORTAL-V2-01**: Real-time status badge updates on requestor portal (Supabase Realtime subscription for requestors' own trips)
- **PORTAL-V2-02**: Requestors can view upcoming trip status without a full page reload

### Dispatcher Dashboard (Post-Launch)

- **DISPATCH-V2-01**: Full immutable assignment history audit trail beyond active/reassigned/completed flag
- **DISPATCH-V2-02**: Reporting / analytics dashboard for admin (trip volume, driver utilization)

### Driver PWA (Post-Launch)

- **DRIVER-V2-01**: Graceful offline support (queue status updates locally; sync when connection restores)
- **DRIVER-V2-02**: Recurring / standing trip scheduling

## Out of Scope

| Feature | Reason |
|---------|--------|
| Native iOS/Android app (React Native) | App store approval cycle; solo developer; PWA on Netlify is sufficient |
| Service worker push notifications | iOS complexity; Supabase Realtime in-app is sufficient while app is open during shift |
| Driver shift time-reporting / payroll | Changes product category; self-declare shift status is sufficient |
| Verbatim decline reasons on requestor portal | HIPAA-adjacent; internal dispatcher notes must not reach external portal |
| Self-registration for requestors | Uncontrolled portal access; healthcare orgs need provisioning control |
| Reporting dashboard changes (admin) | Admin dashboard unchanged from v1.1; defer analytics to post-launch |
| Searchable/typeahead driver dropdown | ≤10 drivers at launch; simple select element correct at this scale |
| GPS vehicle tracking / live map | Field status (on_the_way/arrived) gives sufficient operational visibility |
| Automated route optimization | Premature; manual assignment is correct for current volume |
| Patient signature capture | Medicaid billing feature; out of scope for this build |
| Recurring trip scheduling | Significant data model complexity; one-off trips only |
| SMS / automated appointment reminders to patients | HIPAA BAA required for patient-facing comms; out of scope |
| Billing / invoice generation | Separate product domain |
| Multi-tenant SaaS architecture | Single-tenant at launch; one organization |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| AUTH-01 | Phase 1 | Complete |
| AUTH-02 | Phase 1 | Complete |
| AUTH-03 | Phase 1 | Complete |
| AUTH-04 | Phase 1 | Complete |
| AUTH-05 | Phase 2 | Pending |
| AUTH-06 | Phase 2 | Pending |
| AUTH-07 | Phase 6 | Pending |
| AUTH-08 | Phase 6 | Pending |
| AUTH-09 | Phase 1 | Complete |
| DB-01 | Phase 1 | Complete |
| DB-02 | Phase 1 | Complete |
| DB-03 | Phase 1 | Complete |
| DB-04 | Phase 1 | Complete |
| DB-05 | Phase 1 | Complete |
| DB-06 | Phase 1 | Complete |
| DB-07 | Phase 1 | Complete |
| DB-08 | Phase 1 | Complete |
| DB-09 | Phase 1 | Complete |
| PORTAL-01 | Phase 2 | Pending |
| PORTAL-02 | Phase 2 | Pending |
| PORTAL-03 | Phase 2 | Pending |
| PORTAL-04 | Phase 2 | Pending |
| PORTAL-05 | Phase 2 | Pending |
| PORTAL-06 | Phase 2 | Pending |
| PORTAL-07 | Phase 2 | Pending |
| PORTAL-08 | Phase 2 | Pending |
| PORTAL-09 | Phase 2 | Pending |
| PORTAL-10 | Phase 2 | Pending |
| DISPATCH-01 | Phase 3 | Pending |
| DISPATCH-02 | Phase 3 | Pending |
| DISPATCH-03 | Phase 3 | Pending |
| DISPATCH-04 | Phase 3 | Pending |
| DISPATCH-05 | Phase 3 | Pending |
| DISPATCH-06 | Phase 3 | Pending |
| DISPATCH-07 | Phase 4 | Pending |
| DISPATCH-08 | Phase 4 | Pending |
| DISPATCH-09 | Phase 4 | Pending |
| DISPATCH-10 | Phase 3 | Pending |
| DISPATCH-11 | Phase 2 | Pending |
| DRIVER-01 | Phase 5 | Pending |
| DRIVER-02 | Phase 5 | Pending |
| DRIVER-03 | Phase 5 | Pending |
| DRIVER-04 | Phase 5 | Pending |
| DRIVER-05 | Phase 5 | Pending |
| DRIVER-06 | Phase 5 | Pending |
| DRIVER-07 | Phase 5 | Pending |
| DRIVER-08 | Phase 5 | Pending |
| DRIVER-09 | Phase 5 | Pending |
| DRIVER-10 | Phase 5 | Pending |
| RT-01 | Phase 4 | Pending |
| RT-02 | Phase 4 | Pending |
| RT-03 | Phase 4 | Pending |
| RT-04 | Phase 4 | Pending |
| RT-05 | Phase 4 | Pending |
| RT-06 | Phase 4 | Pending |
| NOTIF-01 | Phase 2 | Pending |
| NOTIF-02 | Phase 4 | Pending |
| NOTIF-03 | Phase 2 | Pending |
| NOTIF-04 | Phase 2 | Pending |

**Coverage:**
- v1 requirements: 58 total
- Mapped to phases: 58
- Unmapped: 0 ✓

---
*Requirements defined: 2026-04-13*
*Last updated: 2026-04-13 after roadmap creation — all 58 requirements mapped to phases 1-6*
