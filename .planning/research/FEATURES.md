# Feature Landscape: NEMT Dispatch Management System

**Domain:** Non-Emergency Medical Transportation (NEMT) dispatch with three-role portal architecture
**Researched:** 2026-04-13
**Confidence note:** Based on training knowledge of NEMT software ecosystem (Tobi Cloud, RouteGenie, TripMaster, TripsPlus, MTM, Veyo, Kinetik) and general dispatch SaaS patterns. WebSearch unavailable — flag for manual validation against competitor sites if needed.

---

## Table Stakes

Features users expect. Missing = product feels incomplete or unusable.

### Requestor Portal — Table Stakes

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Trip submission form | Core job-to-be-done — replacing phone calls | Low | Must include: client, date/time, pickup/dropoff, mobility level, urgency |
| Pickup address + dropoff address fields | Every transport needs origin/destination | Low | Free text is acceptable at this scale; geocoding is a differentiator |
| Status visibility on submitted trips | Requestors call in to check status without this | Low | Badge-driven: pending / approved / assigned / in-progress / complete / cancelled / declined |
| Trip list filtered to own submissions | Without role-scoped views, portal is unusable | Low | Sorted by trip date descending; most recent first is universal expectation |
| Cancellation with reason | Healthcare contacts frequently cancel — no self-serve = phone call volume | Low | Reason codes (appointment cancelled, patient discharged, other) |
| Decline notification with reason (generic) | Requestors need closure on rejected trips | Low | Generic reason protects operational/HIPAA concerns |
| Duplicate detection / warning | Healthcare orgs submit duplicates under time pressure | Medium | Same client + same date triggers warning, not hard block |
| First-login / password setup flow | External portals need a clear onboarding moment | Low | Magic link or invite email pattern; self-registration creates provisioning chaos |
| Session timeout / re-auth | External-facing portals require session security | Low | Supabase handles session TTL; just needs graceful re-auth prompt |

### Dispatcher Dashboard — Table Stakes

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Unified trip queue (all pending trips) | Dispatchers cannot work without a queue view | Low | Filterable by status, date, urgency |
| Trip detail view | Dispatchers need full context before approving | Low | Client, pickup/dropoff, mobility, urgency, notes, submission source |
| Approve / Decline action | Core dispatch decision — must be on trip detail | Low | Decline requires reason (internal; not shown verbatim to requestor) |
| Driver assignment on approval | Dispatching = matching trips to drivers | Low | At ≤10 drivers: simple dropdown is correct; do not over-engineer |
| Reassignment capability | Drivers call out sick, vehicles break down — reassignment is daily reality | Low | Trip can be moved to different driver; history must be preserved |
| Live field status view | Without this, dispatchers revert to calling drivers | Medium | Real-time updates: on_the_way / arrived / complete / issue_reported |
| Issue alert — prominent, real-time | Issues (no-show, vehicle breakdown) require immediate dispatcher action | Medium | Must surface within 60 seconds; Supabase Realtime meets this |
| Cancel-by-requestor alert | Dispatchers need to know when approved trips are cancelled so drivers aren't sent | Low | n8n webhook → internal notification |
| Driver roster management | Dispatchers need to add/edit drivers as team changes | Low | CRUD for drivers table; admin role owns this |
| Activity feed (recent status updates) | Situational awareness without drilling into each trip | Low | Last 10 field status updates; newest first |

### Dispatch Team (Driver) Mobile App — Table Stakes

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Today's trips list | Drivers must see their day without calling in | Low | Own assigned trips only, sorted by pickup time |
| Sequential status progression | "On the way → Arrived → Complete" is the universal field flow | Low | No backward skipping; one forward tap per leg |
| Navigation deep-link to pickup address | Drivers use Google Maps — a phone number + address is not a navigation tool | Low | Deep-link to Google Maps; opens in native Maps app on iOS |
| Navigation deep-link to dropoff address | Dropoff navigation appears after Arrived status | Low | Unlocked by Arrived status event |
| Issue reporting with type + note | Field problems happen daily; calling dispatcher is slow and distracting while driving | Low | Dropdown types; optional note field; saves as issue_reported status |
| Large tap targets (≥44px) | Drivers interact with the app while managing a patient; fat-finger errors are a safety issue | Low | WCAG 2.5.5 AA minimum; 44px minimum touch targets |
| Shift start / end declaration | Dispatcher needs to know who is active on the road | Low | Simple toggle; not time-reporting — just status signal |
| Works offline or degrades gracefully | Medical transport vehicles go through dead zones | Medium | Supabase Realtime drops in tunnels/basements; UI must not break |
| Works on Safari iOS and Chrome Android | Drivers use personal phones; iOS Safari is unavoidable for iPhone users | Low | PWA must pass Safari compatibility; test on real devices |

### Auth & Security — Table Stakes (All Roles)

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Role-based data isolation | Requestors must not see other organizations' trips | Low | RLS at the DB layer; not just UI filtering |
| MFA for dispatcher / admin roles | Dispatch systems hold PHI-adjacent data; MFA is baseline expectation | Low | TOTP is standard; Supabase supports it natively |
| Audit trail for trip state changes | Healthcare environments expect accountability | Medium | Immutable status_updates log; who changed what, when |
| No PHI in URL parameters | HIPAA-adjacent requirement; trip IDs in URLs are acceptable; patient names/DOB are not | Low | Route design concern; easy to get right upfront, hard to retrofit |
| Session management (idle timeout) | External portal left open in a nurse's station is a liability | Low | Configurable timeout; Supabase session TTL |

---

## Differentiators

Features that set this product apart. Not universally expected, but valued when present.

### Requestor Portal — Differentiators

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Free-text client fallback for new patients | Discharge planners often need to submit for a patient not yet in the system | Low | Dispatcher reconciles to canonical record; reduces friction at submission time |
| Per-facility shared accounts | Healthcare facilities want one login that nurses can share (e.g., floor desk) | Low | Account type flag; both models in same auth system |
| Submission confirmation with trip ID | Gives requestors a reference number to track / follow up | Low | Trivial to implement; feels professional |
| Real-time status badge updates | Portal status refreshes without a page reload | Medium | Supabase Realtime subscription on requestor's own trips; creates "live" feel |
| Structured urgency field | Dispatcher can triage by urgency without reading every notes field | Low | STAT / Urgent / Routine enum; displayed prominently |
| Duplicate warning (not hard block) | Soft warning respects the requestor's judgment while flagging likely errors | Low | Hard blocks create workarounds; warnings educate |

### Dispatcher Dashboard — Differentiators

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Single-action Approve & Assign flow | Competitor systems often split approve and assign into two screens | Low | One modal/action reduces context switching; big workflow win |
| Immutable assignment history | When a driver says "I wasn't assigned that trip," dispatcher has evidence | Medium | trip_assignments with reassigned/active/completed records |
| Mobility level prominent in trip card | Dispatcher knows at-a-glance if vehicle or crew match is needed | Low | Mobility field surfaced in list view, not just detail |
| Submission source badge | Knowing a trip came from the portal vs. phone matters for requestor accountability | Low | submitted_via column; "Portal" badge on trip card |
| Driver per-trip notes visible in real time | Driver notes (e.g., "patient took wheelchair") appear in trip detail without dispatcher polling | Medium | Supabase Realtime subscription on trip_status_updates |

### Dispatch Team Mobile App — Differentiators

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Per-trip note field (free text) | Driver can communicate nuance dispatcher needs without a phone call | Low | Appears in dispatcher trip detail in real time |
| Issue type dropdown (not free text only) | Structured issue types allow dispatcher to triage without reading prose | Low | No-show / patient refused / vehicle issue / traffic-delay / other |
| Status progression tied to navigation prompt | "Navigate to dropoff" appearing after Arrived creates a natural workflow rhythm | Low | State machine drives UI; removes guesswork |
| Graceful Realtime disconnect UI | Show "reconnecting…" vs. crashing when Realtime drops | Medium | Prevents driver confusion in poor-signal areas |

---

## Anti-Features

Features to deliberately NOT build in this phase (and possibly ever).

### Anti-Features: Explicit Out-of-Scope Decisions

| Anti-Feature | Why Avoid | What to Do Instead |
|--------------|-----------|-------------------|
| Native iOS/Android app (React Native / Swift / Kotlin) | App store approval, separate release cycle, solo developer — not viable | PWA on Netlify; works in Chrome mobile and Safari iOS |
| Service worker push notifications | Adds complexity, requires HTTPS worker registration, platform-specific behavior on iOS; Supabase Realtime is sufficient while app is open | Supabase Realtime in-app alerts; drivers keep app open during shift |
| Driver time-reporting / payroll integration | Out of scope; changes the product category entirely | Driver self-declare shift (status signal only) |
| Verbatim decline reasons on requestor portal | HIPAA-adjacent: internal dispatcher notes may reference operational or clinical details requestors shouldn't see | Generic decline message; protects operational safety |
| Self-registration for requestors | Uncontrolled portal access; provisioning by dispatcher/admin is correct for healthcare orgs | Dispatcher provisions via invite email workflow |
| Reporting dashboard / analytics | Scope creep; admin dashboard unchanged from v1.1 | Defer to future phase after core workflows are validated |
| Searchable/typeahead driver dropdown | ≤10 drivers at launch; typeahead adds state management complexity for zero UX gain | Simple select element; re-evaluate at >15 drivers |
| GPS vehicle tracking / map view | High complexity (GPS hardware or mobile GPS streaming), not validated as needed | Field status (on_the_way/arrived) gives sufficient operational visibility |
| Automated route optimization | Requires routing engine (OSRM, Google Routes API); premature optimization for manual dispatch | Manual dispatcher assignment; optimize when volume demands it |
| Patient signature capture in app | Regulatory feature for Medicaid billing compliance; changes product category | Out of scope for this build; note for future NEMT billing phase |
| Recurring / standing trip scheduling | Significant data model complexity (recurrence rules, exception handling) | One-off trips only; requestors submit each trip manually |
| SMS / automated appointment reminders to patients | HIPAA BAA required for patient-facing communications; scope creep | Internal dispatcher alerts only (n8n webhooks) |
| Billing / invoice generation | NEMT billing (Medicaid/insurance) is a separate product domain | Not in scope; do not accidentally design DB schema that assumes billing |
| CAD (Computer-Aided Dispatch) integration | Enterprise feature; requires integration with 911 dispatch infrastructure | Not applicable to NEMT |
| Multi-tenant SaaS architecture | Significant architectural overhead; one organization at launch | Single-tenant; revisit if Go Time grows to serve multiple orgs |

---

## Feature Dependencies

```
Auth / RLS
  └── Requestor Portal (data isolation required before portal can launch)
  └── Dispatcher Dashboard enhancements (role-scoped views)
  └── Driver Mobile App (dispatch_team role + RLS on trip_assignments)

Requestor Portal submission form
  └── Duplicate detection (requires querying existing trip_requests for same client+date)
  └── Cancel self-service (requires trip ownership + status check)
  └── Decline reason display (requires declined status + reason field on trip)

Dispatcher Approve & Assign (single-action)
  └── Driver roster (drivers table must exist and be populated)
  └── Trip reassignment (trip_assignments table must exist with history model)
  └── Live field status view (Realtime subscription on trip_status_updates)

Driver Mobile App — Today's Trips view
  └── Dispatcher Approve & Assign (trips must be assigned before driver sees them)
  └── Shift start/end declaration (shift status gates trip visibility expectations)

Status button flow (on_the_way → arrived → complete)
  └── Navigation deep-links (arrive state unlocks dropoff navigation)
  └── Issue reporting (parallel path; issue_reported is a terminal-ish status that flags dispatcher)

Realtime field status view (dispatcher)
  └── trip_status_updates table (immutable log, Realtime-enabled)
  └── Driver status buttons (driver events feed this table)
  └── Issue alerts (issue_reported events surface in dispatcher activity feed)

n8n integrations
  └── Portal cancel alert (depends on cancel API endpoint + n8n webhook config)
  └── Issue alert (depends on issue_reported status + Realtime or webhook trigger)
  └── Portal trip submission alert (depends on portal submit endpoint)
```

---

## MVP Recommendation

**Prioritize (in dependency order):**

1. Auth + RLS (all four roles) — nothing else works without this
2. Requestor Portal (submission form, My Trips list, cancel, decline display) — external-facing; validates the core hypothesis that requestors will self-serve
3. Dispatcher Approve & Assign + Live Field Status View — dispatcher workflow must be complete before drivers are activated
4. Driver Mobile App (Today's Trips, status flow, navigation, issue reporting) — last because it depends on dispatcher assignment being functional

**Defer (post-launch validation):**
- Real-time status badge updates on requestor portal (Supabase Realtime for requestors) — requestors can refresh manually; add Realtime after core workflow is stable
- Immutable assignment history beyond the active/reassigned/completed flag — the flag is sufficient for launch; full audit trail can be added in sprint 2
- Graceful Realtime disconnect UI — document the limitation; address if drivers report confusion
- Recurring trips — only add if requestors consistently ask for it
- GPS tracking — only add if "on_the_way" status is not sufficient operational visibility

---

## HIPAA-Adjacent Considerations for External Portals

These are not full HIPAA compliance requirements (that requires a BAA and legal review), but are UX/design patterns that protect PHI-adjacent data and build appropriate trust with healthcare contacts.

| Concern | Pattern | Implementation |
|---------|---------|----------------|
| PHI in URLs | Never put patient name, DOB, MRN in URL parameters | Use trip IDs (UUIDs); query params for filtering only |
| PHI in browser history | Avoid pre-populating search with PHI in GET params | POST-redirect-GET or client-side state for searches |
| Session abandonment | Idle timeout on requestor portal | Supabase session TTL; prompt re-auth |
| Decline reason exposure | Internal dispatcher notes must not reach requestor portal | Generic message only; separate internal_notes column from public_reason |
| Shared workstation risk | Per-facility accounts are shared; session should be easily terminable | Logout button prominent; session expires on browser close option |
| Data minimization | Requestor portal should only show data relevant to that requestor | RLS at DB layer; not UI-level filtering |
| Audit trail | Who submitted, who approved, who cancelled — with timestamps | Immutable trip_status_updates + trip_requests.submitted_by |

---

## Sources

- Training knowledge of NEMT software ecosystem: Tobi Cloud, RouteGenie, TripMaster, TripsPlus, Kinetik, Veyo, MTM (confidence: MEDIUM — based on training data through August 2025)
- PROJECT.md requirements (Go Time Transportation PRD v1.1 + Sprint 6–7 addendum) — HIGH confidence, source of truth for this build's scope decisions
- HIPAA minimum necessary standard patterns — MEDIUM confidence (well-established; consult legal counsel for full compliance)
- WebSearch unavailable for this session — recommend manual check against RouteGenie and Tobi Cloud feature pages to validate table stakes completeness
