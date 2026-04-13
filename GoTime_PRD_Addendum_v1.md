# Product Requirements Document — Addendum
## Three-Dashboard Account System: Requestor Portal, Dispatcher, and Dispatch Team
### Go Time Transportation — PRD Supplement to v1.1

**Document Version:** 1.0-Addendum
**Status:** Draft — Pending Stakeholder Review
**Supplements:** GoTime_PreCQ_PRD v1.1
**Date:** 2026-04-13
**Prepared By:** GoTime Product Team

---

## Table of Contents

1. Scope of This Addendum
2. Updated User Personas
3. New & Updated User Stories
4. Updated Feature List
5. New Data Models & Schema Additions
6. New & Updated API Endpoints
7. Updated UI/UX Flow & Screen Map
8. Updated Security & RBAC
9. Updated DevOps & Sprint Plan
10. New Open Questions

---

## 1. Scope of This Addendum

This addendum extends PRD v1.1 to introduce a three-dashboard account system. The original PRD treated requestors as external notification-only contacts with no system login. That model is replaced by a four-role architecture:

| Role | Auth | Dashboard | Primary Device |
|---|---|---|---|
| `requestor` | Login portal (new) | Requestor Portal | Desktop / tablet |
| `dispatcher` | Existing internal login | Dispatcher Dashboard | Desktop |
| `dispatch_team` | New internal login | Dispatch Team Mobile App | Mobile phone |
| `admin` | Existing internal login | Reporting Dashboard (unchanged) | Desktop |

The `intake_staff` role from v1.1 is merged into `dispatcher`. In the revised model, the dispatcher is the person who receives requests (previously called "call taker"), reviews and approves them, and assigns field crew. This reflects the actual operational reality described during design review.

**What this addendum adds or changes:**

- Requestor login portal with trip submission, status tracking, and self-service cancellation
- Dispatcher dashboard extended with an "Approve & Assign" flow linking approved trips to specific drivers/units
- Dispatch team mobile dashboard for field crew with real-time status updates, navigation handoff, and issue reporting
- `drivers` and `trip_assignments` tables (new)
- `trip_status_updates` table for real-time field execution status (new)
- `requestor_accounts` table linking requestors to auth accounts (new)
- Four new auth roles in Supabase with corresponding RLS policies
- Six new API endpoint groups
- Three updated sprint deliverables

**What this addendum does not change:**

- Core `trip_requests` schema (additive columns only)
- Notification system (n8n workflows remain unchanged)
- Reporting dashboard (admin role, unchanged)
- CQ migration pipeline

---

## 2. Updated User Personas

### Persona 1 — Morgan, Dispatcher (revised from "Intake Call Taker")

- **Role:** Dispatcher — receives trip requests, reviews and approves them, assigns field crew
- **Role in system:** `dispatcher` (replaces the split of `intake_staff` + `senior_dispatcher` from v1.1)
- **Age:** 24–50
- **Technical Proficiency:** Moderate-high
- **Goals:** Capture incoming requests quickly, make accurate approve/decline decisions, assign the right driver to each trip, communicate decisions to requestors.
- **How they use the product:** Receives a call or sees a portal-submitted request, enters or reviews trip details, approves or declines, selects a driver/unit from a dropdown, and dispatches. The assignment and approval are a single action.
- **Key change from v1.1:** Morgan now also assigns trips directly from the review screen rather than passing to a separate "senior dispatcher."

---

### Persona 2 — Ben, Field Driver (Dispatch Team — new)

- **Role:** Dispatch Team / Field Driver
- **Role in system:** `dispatch_team`
- **Age:** 22–55
- **Technical Proficiency:** Low-moderate. Comfortable with smartphone apps. Not a computer user.
- **Goals:** Know where to go and when. Confirm pickups and drop-offs. Flag problems immediately.
- **Pain Points:** Receiving trip assignments via phone or paper. No structured way to report issues mid-trip. No record of completed trips.
- **Day-in-the-life:** Ben starts his shift and opens the app to see his day's assignments. When it is time for a trip he taps "On the way," taps "Arrived" when he reaches the pickup, then "Trip complete" when finished. If a patient refuses or there is a vehicle issue, he taps "Report issue."
- **How they use the product:** Mobile-only. Views today's queue, follows the status flow per trip, uses the map tap to open navigation, sends notes to the dispatcher, and submits issue reports.

---

### Persona 3 — Jordan, Requestor (revised from notification-only contact)

- **Role:** External requestor — discharge planner, nurse, case manager, or family contact
- **Role in system:** `requestor`
- **Age:** 25–60
- **Technical Proficiency:** Moderate. Comfortable with web forms.
- **Goals:** Submit trip requests without calling. See whether a request was approved or declined. Cancel a trip if plans change.
- **Pain Points:** Currently must call Go Time to submit requests. No visibility into status. Cannot cancel without calling.
- **How they use the product:** Logs into the requestor portal, submits a new trip request using a simplified form (fewer fields than the internal form), views the status of past and current requests, and can cancel a pending request.
- **Key change from v1.1:** Requestors now have accounts and a login portal. They interact with the system directly rather than only receiving SMS/email notifications.

---

## 3. New & Updated User Stories

### Feature Area: Requestor Portal

**US-R01**
As a requestor, I want to log in to a portal so that I can submit and track trip requests without calling Go Time.

*Acceptance Criteria:*
- Requestor accounts are provisioned by a dispatcher or admin (no self-registration).
- Login uses email + password via Supabase Auth.
- On first login, requestor is prompted to set a password.
- Requestor can only see trips linked to their own `requestor_id`.

---

**US-R02**
As a requestor, I want to submit a trip request through the portal so that I do not need to call in every request.

*Acceptance Criteria:*
- Portal intake form includes: client name, trip date, appointment time, pickup address, dropoff address, mobility level, urgency, and notes.
- Facility is pre-populated from the requestor's linked facility record.
- Pay source is pre-populated from the client's default pay source (editable).
- Intake channel is automatically set to `portal` — no manual selection needed.
- Submitted request enters the dispatcher review queue with status `pending_review`.
- Requestor sees a confirmation screen with a trip reference number after submission.

*Edge Cases:*
- Client not found in the portal search: requestor can enter a new client name as free text; dispatcher is responsible for linking to the canonical client record.
- Duplicate suspected: portal shows a warning if the same client + same date already has a pending request.

---

**US-R03**
As a requestor, I want to see the status of my submitted trip requests so that I know whether they have been approved, declined, or are still pending.

*Acceptance Criteria:*
- "My trips" list shows all trips submitted by the requestor, sorted by trip date descending.
- Status values displayed: Pending review, In review, Approved, Declined, Canceled.
- Clicking a trip shows a read-only detail view: trip date, client name, pickup/dropoff, mobility, urgency, status, and — if declined — the decline reason.
- Requestor cannot see internal dispatcher notes or audit log.

---

**US-R04**
As a requestor, I want to cancel a pending trip request so that Go Time is not holding a spot for a trip that is no longer needed.

*Acceptance Criteria:*
- Cancel action is available on any trip with status `pending_review` or `approved`.
- Requestor must select a cancellation reason from a simplified dropdown (subset of the full cancellation reason list).
- On confirmation, trip status changes to `canceled` and the cancellation reason is recorded.
- Cancellation triggers the existing n8n notification workflow to alert the dispatcher via internal alert.
- Requestor cannot cancel a trip that is already `in_progress`, `completed`, or `declined`.

*Error States:*
- Cancel attempted on a non-cancelable trip: action button is hidden; status label explains why.

---

### Feature Area: Dispatcher — Assign & Dispatch

**US-D01**
As a dispatcher, I want to assign a driver/unit to a trip at the time of approval so that the field crew knows where to go without a separate phone call.

*Acceptance Criteria:*
- The trip detail screen includes an "Assign to" dropdown populated from the active `drivers` table.
- Dispatcher can approve and assign in a single action ("Approve & Assign").
- Dispatcher can approve without assigning if a driver is not yet known (assignment can be done later from the assigned trips view).
- Assignment creates a record in `trip_assignments` with driver ID, trip ID, and assigned timestamp.
- Assigned driver immediately sees the trip in their Dispatch Team mobile app queue.

---

**US-D02**
As a dispatcher, I want to see the real-time status of assigned trips so that I know whether each driver is on the way, has arrived, or has completed a trip.

*Acceptance Criteria:*
- "Assigned trips" view shows all trips with status `assigned`, `in_progress`, or `arrived`.
- Each row shows: driver name, client name, trip date/time, pickup address, and current field status.
- Field status updates (on_the_way, arrived, completed, issue_reported) appear in real time via Supabase Realtime subscription.
- Trips with an `issue_reported` status are highlighted and trigger an in-app alert badge.

---

**US-D03**
As a dispatcher, I want to reassign a trip to a different driver so that I can handle vehicle issues or scheduling conflicts without canceling the trip.

*Acceptance Criteria:*
- Reassign action is available on any trip with field status `assigned` or `on_the_way`.
- Dispatcher selects a new driver from the dropdown.
- Old assignment is marked `reassigned` in `trip_assignments` with a timestamp.
- New assignment is created.
- Both the outgoing and incoming driver see the update on their mobile app within 10 seconds.

---

### Feature Area: Dispatch Team Mobile

**US-F01**
As a field driver, I want to see my assigned trips for today in a mobile app so that I do not need to receive trip details by phone.

*Acceptance Criteria:*
- App shows a list of today's assigned trips sorted by scheduled pickup time.
- Each trip card shows: client name, pickup time, pickup address, dropoff address, mobility level, and urgency badge.
- Trips for future dates are accessible via a "Upcoming" tab but are not the default view.
- Driver only sees trips assigned to their own account.

---

**US-F02**
As a field driver, I want to update the trip status from my phone so that the dispatcher knows where I am in the trip without me calling in.

*Acceptance Criteria:*
- Each active trip has four sequential status buttons: On the way → Arrived → Trip complete, plus a "Report issue" button available at any step.
- Tapping a status button updates `trip_status_updates` with driver ID, trip ID, new status, and timestamp.
- The dispatcher's "Assigned trips" view reflects the new status within 10 seconds via Supabase Realtime.
- Buttons are large (minimum 44px tap target) and clearly labeled.
- Status cannot be skipped backward (cannot go from "Arrived" back to "On the way").

---

**US-F03**
As a field driver, I want to tap a button to open navigation to the pickup address so that I do not have to copy-paste addresses.

*Acceptance Criteria:*
- Each trip card shows a "Navigate" button that deep-links to Google Maps (Android/iOS) with the pickup address pre-filled.
- If Google Maps is not installed, the link opens in the device browser.
- After pickup is confirmed (status = arrived), a "Navigate to dropoff" button appears.

---

**US-F04**
As a field driver, I want to report a problem with a trip so that the dispatcher is immediately alerted.

*Acceptance Criteria:*
- "Report issue" button is available at any trip status.
- Driver selects an issue type: No-show (patient not present), Patient refused, Vehicle issue, Traffic/delay, Other.
- Free-text note is available (optional).
- Issue report is saved to `trip_status_updates` with `status = issue_reported`.
- Dispatcher receives an in-app alert and — if configured — an n8n-triggered push notification within 60 seconds.

---

**US-F05**
As a field driver, I want to add a note to a trip so that the dispatcher has context without me calling.

*Acceptance Criteria:*
- Each trip card has a "Note" text field.
- Notes are saved to `trip_status_updates` with type `note`.
- Notes are visible to the dispatcher on the assigned trips detail view in real time.

---

## 4. Updated Feature List

### New Must-Have Features (MVP Additions)

| Feature | Description | Persona | Complexity |
|---|---|---|---|
| Requestor login portal | Auth + my trips list + submit form + status view + cancel | Requestor | L |
| Requestor account provisioning | Dispatcher/admin creates requestor login; first-login password set | Dispatcher / Admin | S |
| Driver / unit directory | CRUD for driver accounts and vehicle unit records | Admin | S |
| Approve & Assign flow | Single-action approval + driver assignment on trip detail screen | Dispatcher | M |
| Dispatch Team mobile app | Mobile-optimized view of today's assignments + status update buttons | Dispatch Team | L |
| Real-time field status updates | Supabase Realtime subscription pushes driver status changes to dispatcher | Dispatcher | M |
| Navigation deep-link | Tap to open Google Maps with pre-filled address | Dispatch Team | S |
| Issue reporting | Driver reports issue type + note; dispatcher alerted in real time | Dispatch Team / Dispatcher | M |
| Requestor self-service cancel | Requestor cancels pending/approved trip with reason code | Requestor | S |
| Trip reassignment | Dispatcher reassigns trip to a different driver mid-execution | Dispatcher | M |

---

### Updated Role-Feature Access Matrix

| Feature | Requestor | Dispatcher | Dispatch Team | Admin |
|---|---|---|---|---|
| Submit trip request | Portal only | Full form | — | Full form |
| View trip list | Own trips only | All trips | Assigned trips only | All trips |
| Cancel trip | Own pending/approved | Any trip | — | Any trip |
| Approve / Decline trip | — | Yes | — | Yes |
| Assign driver | — | Yes | — | Yes |
| Update field status | — | — | Own assigned trips | — |
| Report issue | — | — | Yes | — |
| View reporting dashboard | — | Limited | — | Full |
| Manage directories | — | Yes | — | Yes |
| Provision accounts | — | Requestors only | — | All roles |

---

## 5. New Data Models & Schema Additions

### New Tables

#### requestor_accounts
Links an external requestor contact to a Supabase Auth account.

```sql
CREATE TABLE requestor_accounts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requestor_id    UUID NOT NULL REFERENCES requestors(id) ON DELETE CASCADE,
  auth_id         VARCHAR(255) NOT NULL UNIQUE,  -- Supabase Auth user ID
  email           VARCHAR(255) NOT NULL UNIQUE,
  status          VARCHAR(20) NOT NULL DEFAULT 'active',  -- active | suspended
  last_login_at   TIMESTAMPTZ,
  provisioned_by  UUID REFERENCES users(id),
  provisioned_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_requestor_accounts_auth ON requestor_accounts(auth_id);
CREATE INDEX idx_requestor_accounts_requestor ON requestor_accounts(requestor_id);
```

---

#### drivers
Driver and vehicle unit directory. Drivers are internal staff with `dispatch_team` role.

```sql
CREATE TABLE drivers (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  unit_number     VARCHAR(50),            -- e.g. "Unit 04"
  vehicle_type    VARCHAR(100),           -- sedan | wheelchair_van | stretcher_van
  phone           VARCHAR(30),
  license_number  VARCHAR(100),
  status          VARCHAR(20) NOT NULL DEFAULT 'active',  -- active | off_duty | inactive
  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_drivers_status ON drivers(status);
CREATE INDEX idx_drivers_user ON drivers(user_id);
```

---

#### trip_assignments
Records which driver is assigned to a trip, including reassignment history.

```sql
CREATE TABLE trip_assignments (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_request_id UUID NOT NULL REFERENCES trip_requests(id) ON DELETE CASCADE,
  driver_id       UUID NOT NULL REFERENCES drivers(id),
  assigned_by     UUID NOT NULL REFERENCES users(id),
  assigned_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  assignment_status VARCHAR(20) NOT NULL DEFAULT 'active',  -- active | reassigned | completed
  unassigned_at   TIMESTAMPTZ,
  unassigned_by   UUID REFERENCES users(id),
  notes           TEXT
);
CREATE INDEX idx_assignments_trip ON trip_assignments(trip_request_id);
CREATE INDEX idx_assignments_driver ON trip_assignments(driver_id);
CREATE INDEX idx_assignments_status ON trip_assignments(assignment_status);
```

---

#### trip_status_updates
Real-time field status log written by the dispatch team mobile app.

```sql
CREATE TABLE trip_status_updates (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_request_id UUID NOT NULL REFERENCES trip_requests(id) ON DELETE CASCADE,
  driver_id       UUID NOT NULL REFERENCES drivers(id),
  status          VARCHAR(30) NOT NULL,
    -- on_the_way | arrived | completed | issue_reported | note
  issue_type      VARCHAR(50),
    -- no_show | patient_refused | vehicle_issue | traffic_delay | other
  note_text       TEXT,
  recorded_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  device_info     JSONB  -- optional: OS, app version for debugging
);
CREATE INDEX idx_status_updates_trip ON trip_status_updates(trip_request_id);
CREATE INDEX idx_status_updates_driver ON trip_status_updates(driver_id);
CREATE INDEX idx_status_updates_recorded ON trip_status_updates(recorded_at);
```

---

### Additive Columns on Existing Tables

#### trip_requests (additions only — no breaking changes)

```sql
ALTER TABLE trip_requests
  ADD COLUMN field_status VARCHAR(30) DEFAULT NULL,
    -- null | assigned | on_the_way | arrived | completed | issue_reported
  ADD COLUMN submitted_via VARCHAR(20) DEFAULT 'staff',
    -- staff | portal (tracks whether request came from requestor portal)
  ADD COLUMN requestor_account_id UUID REFERENCES requestor_accounts(id);
    -- populated when submitted via portal

CREATE INDEX idx_trips_field_status ON trip_requests(field_status);
CREATE INDEX idx_trips_submitted_via ON trip_requests(submitted_via);
```

#### users (additions only)

```sql
ALTER TABLE users
  ADD COLUMN role VARCHAR(30);
    -- Updated enum: intake_staff | dispatcher | senior_dispatcher |
    --               dispatch_team | admin
    -- Note: intake_staff and senior_dispatcher remain valid for
    -- backward compatibility; new accounts should use dispatcher
```

---

### Updated Relationships Summary

In addition to all relationships in v1.1:

- `requestor_accounts` → `requestors` (one-to-one)
- `drivers` → `users` (one-to-one)
- `trip_requests` → `trip_assignments` (one-to-many; active assignment is the latest with status = active)
- `trip_requests` → `trip_status_updates` (one-to-many, ordered by `recorded_at`)
- `drivers` → `trip_assignments` (one-to-many)
- `drivers` → `trip_status_updates` (one-to-many)

---

## 6. New & Updated API Endpoints

All new endpoints follow the standards in v1.1 Section 9 (REST, Supabase JWT, Zod validation, cursor pagination).

### Requestor Portal

#### `POST /api/v1/portal/trips`
Submit a trip request from the requestor portal.

**Auth:** `requestor` role only
**Request Body:** Subset of trip intake fields. `intake_channel` is set to `portal` server-side. `requestor_id` is derived from the authenticated requestor account.

```json
{
  "client_id": "uuid",
  "client_name_override": "New Patient Name",
  "trip_date": "2026-04-20",
  "appointment_time": "14:00",
  "pickup_address": "123 Facility Dr, City, ST",
  "dropoff_address": "456 Home Ave, City, ST",
  "mobility_level": "ambulatory",
  "urgency_level": "standard",
  "pay_source_id": "uuid",
  "notes": "Patient uses a cane."
}
```

**Response 201:** `{ "id": "uuid", "review_status": "pending_review", "created_at": "..." }`
**Errors:** 400 (validation), 403 (not a requestor role), 409 (duplicate trip warning)

---

#### `GET /api/v1/portal/trips`
List the authenticated requestor's own trip requests.

**Auth:** `requestor`
**Query Params:** `status`, `date_from`, `date_to`, `cursor`, `limit`
**Response 200:** Filtered trip list — only records where `requestor_id` matches the authenticated user.

---

#### `GET /api/v1/portal/trips/:id`
Get read-only detail for one of the requestor's own trips.

**Auth:** `requestor` (own trips only — enforced by RLS)
**Response 200:** Trip detail excluding internal notes, audit log, and dispatcher review notes.

---

#### `PATCH /api/v1/portal/trips/:id/cancel`
Cancel a trip from the requestor portal.

**Auth:** `requestor` (own trips only)
**Request Body:**
```json
{
  "cancellation_reason": "patient_hospitalized"
}
```
**Rules:** Only allows cancellation when `review_status` is `pending_review` or `approved`. Returns 409 if status is not cancelable.
**Response 200:** Updated trip object.
**Side effect:** Triggers n8n webhook for internal dispatcher alert notification.

---

### Driver Directory

#### `GET /api/v1/drivers`
List active drivers/units.

**Auth:** `dispatcher`, `admin`
**Query Params:** `status`, `vehicle_type`, `cursor`, `limit`
**Response 200:** Driver list with user name, unit number, vehicle type, and current status.

---

#### `POST /api/v1/drivers`
Create a driver record.

**Auth:** `admin`
**Request Body:** `user_id`, `unit_number`, `vehicle_type`, `phone`, `license_number`
**Response 201:** Driver object.

---

#### `PATCH /api/v1/drivers/:id`
Update driver record or set status (active / off_duty / inactive).

**Auth:** `admin`

---

### Trip Assignment

#### `POST /api/v1/trips/:id/assign`
Assign a driver to a trip (can be called at approval time or independently).

**Auth:** `dispatcher`, `admin`
**Request Body:**
```json
{ "driver_id": "uuid", "notes": "Optional assignment note" }
```
**Response 201:** Assignment object.
**Side effect:** Supabase Realtime broadcast to the assigned driver's mobile session.

---

#### `PATCH /api/v1/trips/:id/reassign`
Reassign trip to a different driver.

**Auth:** `dispatcher`, `admin`
**Request Body:** `{ "driver_id": "uuid", "notes": "Reason for reassignment" }`
**Response 200:** New assignment object. Previous assignment marked `reassigned`.

---

#### `GET /api/v1/trips/:id/assignments`
Full assignment history for a trip.

**Auth:** `dispatcher`, `admin`

---

### Field Status Updates (Dispatch Team)

#### `POST /api/v1/trips/:id/status`
Submit a field status update from the mobile app.

**Auth:** `dispatch_team` (own assigned trips only — enforced by RLS)
**Request Body:**
```json
{
  "status": "on_the_way",
  "issue_type": null,
  "note_text": null
}
```
**Validation:** `status` must be one of `on_the_way`, `arrived`, `completed`, `issue_reported`, `note`. If `status = issue_reported`, `issue_type` is required.
**Response 201:** Status update object.
**Side effect:** Updates `trip_requests.field_status` via a Supabase trigger. Supabase Realtime broadcasts to the dispatcher's open session.

---

#### `GET /api/v1/trips/:id/status-updates`
Full status update history for a trip.

**Auth:** `dispatcher`, `admin`

---

### Requestor Account Provisioning

#### `POST /api/v1/requestor-accounts`
Provision a login account for a requestor contact.

**Auth:** `dispatcher`, `admin`
**Request Body:**
```json
{
  "requestor_id": "uuid",
  "email": "jordan@stlukes.org"
}
```
**Response 201:** Account object. Triggers Supabase Auth invite email with password-set link.

---

#### `PATCH /api/v1/requestor-accounts/:id`
Suspend or reactivate a requestor account.

**Auth:** `admin`
**Request Body:** `{ "status": "suspended" }`

---

## 7. Updated UI/UX Flow & Screen Map

### Updated Full User Journey

```
Landing / Login
      |
      v
Role-Based Routing
  |        |           |           |
  v        v           v           v
Requestor  Dispatcher  Dispatch    Admin
Portal     Dashboard   Team App    Dashboard
  |        |           (mobile)
  v        v              |
My Trips  Review          v
  |       Queue       Today's Trips
  v        |              |
Submit     v           Trip Card
Request  Trip Detail      |
  |      + Assign      Status Buttons
  v        |           Navigate
Status     v           Report Issue
View     Assigned
         Trips
         (live)
```

---

### New Screens

#### R1. Requestor Login
- Email/password login via Supabase Auth.
- First-login flow: prompted to set password via magic link sent to provisioned email.
- Forgot password resets via Supabase Auth email flow.
- On success → My Trips.

---

#### R2. My Trips (Requestor Home)
- Summary stat cards: This month, Pending review, Approved.
- Trip list table: trip date, client name, route summary (pickup → dropoff), status badge, action column.
- Action column: "View" for all trips; "Cancel" only for `pending_review` or `approved` status.
- "New Request" button top right.
- Empty state: "No trips yet. Submit your first request."

---

#### R3. Submit Request (Requestor Portal Form)
- Simplified intake form — fewer fields than the internal dispatcher form.
- Required fields: client (search or free-text new), trip date, appointment time, pickup address, dropoff address, mobility level, urgency.
- Pre-populated: facility (from requestor profile), pay source (from client default, editable).
- Duplicate warning banner if same client + same date exists.
- Submit → confirmation screen with trip reference number and "Back to My Trips" button.

---

#### R4. Trip Detail — Requestor View
- Read-only. Shows: reference number, trip date, client name, pickup/dropoff, mobility, urgency, pay source, status, decline reason (if declined).
- Does not show: dispatcher review notes, audit log, expected revenue, internal warnings.
- Cancel button visible if trip is cancelable. Opens cancel confirmation modal with reason dropdown.

---

#### D1. Dispatcher Home (revised)
- Quick-action cards: Pending queue count, Urgent flag count, Missing info count.
- Live activity feed: last 10 field status updates (driver name, trip, new status, timestamp).
- "New Request" button (for phone/fax intake).

---

#### D2. Trip Detail / Decision Screen (revised)
- All v1.1 fields plus: "Assign to" driver dropdown.
- "Approve & Assign" primary button — triggers approval decision and assignment in one API call.
- "Approve without assigning" secondary option — available if driver TBD.
- Decline and Needs More Info buttons unchanged from v1.1.

---

#### D3. Assigned Trips (new)
- View of all trips with `field_status` in (assigned, on_the_way, arrived, issue_reported).
- Columns: driver name/unit, client name, pickup time, pickup address, field status, last update timestamp.
- Issue-reported rows highlighted with warning color and badge.
- Row click → trip detail with full status update timeline.
- Real-time update via Supabase Realtime — no manual refresh needed.

---

#### F1. Driver App — Today's Trips (mobile)
- Mobile-first. Single-column layout.
- Active trip at top (large card with map tap-to-navigate, pickup/dropoff, status buttons).
- Upcoming trips below in collapsed cards.
- Bottom navigation: Today / History / Alerts / Profile.
- Empty state: "No trips assigned today."

---

#### F2. Driver App — Trip Card (active)
- Map placeholder with "Tap to navigate" (deep-links to Google Maps).
- Pickup address and dropoff address with color-coded dot indicators.
- Client name, mobility level badge, urgency badge, pay source.
- Status button row: On the way → Arrived → Trip complete (sequential, large tap targets).
- Report Issue button (always visible).
- Note field (free text, sends to dispatcher on submit).
- After "Arrived" confirmation: "Navigate to dropoff" button replaces pickup navigation.

---

#### F3. Driver App — Report Issue Modal
- Issue type dropdown: No-show, Patient refused, Vehicle issue, Traffic/delay, Other.
- Notes field (optional).
- Submit sends issue to dispatcher within 60 seconds via Supabase Realtime.
- Confirmation: "Issue reported. Dispatcher has been alerted."

---

## 8. Updated Security & RBAC

### Auth Roles (Updated)

| Role | Scope | Notes |
|---|---|---|
| `requestor` | Own trips only | New role. Provisioned by dispatcher/admin. Cannot see other requestors' data. |
| `dispatcher` | All internal data | Replaces `intake_staff` + `senior_dispatcher` split. Can approve, assign, and manage directories. |
| `dispatch_team` | Own assigned trips only | New role. Can write status updates; cannot read other drivers' trips. |
| `admin` | All data | Unchanged from v1.1. |

---

### New RLS Policies

#### requestor_accounts
- SELECT: authenticated user where `auth_id = auth.uid()` OR role IN (dispatcher, admin)
- INSERT: dispatcher, admin
- UPDATE: admin only (for status changes)

#### drivers
- SELECT: dispatcher, admin, dispatch_team (own record only)
- INSERT / UPDATE: admin only

#### trip_assignments
- SELECT: dispatcher, admin; dispatch_team (own driver_id only)
- INSERT: dispatcher, admin
- UPDATE: dispatcher, admin (for reassignment status)

#### trip_status_updates
- SELECT: dispatcher, admin; dispatch_team (own driver_id only)
- INSERT: dispatch_team (own assigned trips only — validated via trip_assignments join)
- UPDATE / DELETE: none (immutable log)

#### trip_requests (additions to existing policies)
- SELECT: requestor role — filtered to `requestor_id` matching the authenticated requestor account
- INSERT: requestor role — allowed (portal submission); `requestor_id` is set server-side from auth context, not from request body
- PATCH (cancel): requestor — allowed only on own trips where status IN (pending_review, approved)
- `field_status` column UPDATE: dispatch_team — allowed only via the `/api/v1/trips/:id/status` endpoint using service role; not direct client write

---

### MFA Requirements (updated)

| Role | MFA |
|---|---|
| `admin` | Required (TOTP) |
| `dispatcher` | Required (TOTP) |
| `dispatch_team` | Optional (mobile app; SMS OTP available) |
| `requestor` | Optional (external users; magic link on first login) |

---

## 9. Updated DevOps & Sprint Plan

The original five-sprint plan in v1.1 is extended by two sprints to accommodate the three-dashboard scope.

### Sprint 6 — Requestor Portal (Weeks 11–12)

- Supabase Auth `requestor` role configuration and RLS policies for requestor_accounts
- `requestor_accounts` table and provisioning API (`POST /api/v1/requestor-accounts`)
- Requestor login, first-login password set, and forgot-password flows
- Portal trip submission form (`POST /api/v1/portal/trips`)
- My Trips list and status view (`GET /api/v1/portal/trips`, `GET /api/v1/portal/trips/:id`)
- Self-service cancel (`PATCH /api/v1/portal/trips/:id/cancel`) + n8n internal alert webhook
- n8n workflow update: portal-submitted trip triggers dispatcher queue notification
- E2E tests: requestor can submit, view, and cancel; cannot see other requestors' data

**Dependencies:** Sprint 5 complete
**Deliverable:** Requestors can log in, submit requests, track status, and cancel

---

### Sprint 7 — Dispatch Team Mobile + Assignment Flow (Weeks 13–14)

- `drivers`, `trip_assignments`, `trip_status_updates` tables and RLS policies
- Driver directory CRUD (`GET/POST/PATCH /api/v1/drivers`)
- Approve & Assign API update (`POST /api/v1/trips/:id/assign`, updated `PATCH /api/v1/trips/:id`)
- Supabase Realtime subscription: field status pushes to dispatcher assigned trips view
- Trip reassignment (`PATCH /api/v1/trips/:id/reassign`)
- Dispatch Team mobile app: today's trips view, trip card, status buttons, navigation deep-link
- Issue reporting flow (`POST /api/v1/trips/:id/status` with `issue_reported` type)
- n8n workflow: `issue_reported` status triggers dispatcher in-app alert + optional push notification
- Dispatcher "Assigned Trips" live view (D3 screen)
- Accessibility audit on mobile screens; WCAG 2.1 AA pass
- Full regression QA on staging

**Dependencies:** Sprint 6 complete; driver accounts provisioned in staging
**Deliverable:** Field crew can receive assignments and update status in real time; dispatcher sees live field view

---

### Updated Go-Live Checklist Additions

- `requestor`, `dispatch_team` roles configured in Supabase Auth
- RLS policies for all new tables tested with role-switching test suite
- Supabase Realtime enabled on `trip_status_updates` and `trip_assignments` tables
- n8n workflows updated for portal cancel alert and issue report alert
- Driver accounts provisioned and tested in staging
- Requestor accounts provisioned for at least one facility in staging
- Mobile app tested on Android and iOS (Chrome mobile + Safari)
- Navigation deep-link tested on both platforms (Google Maps)
- Training sessions completed for dispatch team (mobile app walkthrough)
- Training sessions completed for requestor portal users (at least one facility)

---

## 10. New Open Questions

The following questions must be answered before Sprint 6 begins.

| # | Question | Stakeholder | Impact |
|---|---|---|---|
| OQ-11 | Should requestors be able to submit requests for clients not yet in the system, or only from the existing client directory? | Operations | Portal form design and data integrity |
| OQ-12 | Should the requestor portal show the decline reason verbatim (e.g. "No coverage for this pay source") or a generic message? HIPAA and operational sensitivity apply. | Compliance / Operations | Portal trip detail screen |
| OQ-13 | How many driver/unit accounts does Go Time have at launch? This affects the assign dropdown UX and whether search is needed. | Operations | Sprint 7 driver directory scope |
| OQ-14 | Should the dispatch team mobile app require the driver to be on an active shift before seeing assignments? If so, does the dispatcher start/end shifts, or does the driver self-declare? | Operations | Shift management feature scope |
| OQ-15 | Is push notification support (via a service worker or React Native) required for the dispatch team mobile app, or is the web app with Supabase Realtime sufficient for alerting? | Engineering | Sprint 7 scope and infrastructure |
| OQ-16 | Should requestor portal accounts be per-person (one person, one login) or per-facility (a shared facility login)? The current design assumes per-person. | Operations | Requestor_accounts schema and provisioning UX |
| OQ-17 | Does Go Time want a driver shift log (clock-in / clock-out) as part of this tool, or is that out of scope for the Pre-CQ phase? | Operations | Drivers table scope and Sprint 7 |
| OQ-18 | What is the cancellation reason list for the requestor portal? It should be a simplified subset of the full internal cancellation reasons. | Operations | Seed data and portal form |

---

*End of Addendum — Version 1.0*
*This addendum supersedes any conflicting statements in PRD v1.1 for the sections listed in the scope above.*
*Next step: Stakeholder review of Open Questions OQ-11 through OQ-18 before Sprint 6 begins.*
