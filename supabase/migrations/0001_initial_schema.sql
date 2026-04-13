-- =============================================================================
-- Phase 1 Initial Schema Migration
-- Go Time Transportation — Three-Dashboard System
-- =============================================================================

-- =============================================================================
-- Section 1: auth.user_role() helper (DB-09)
-- MUST be created first — all RLS policies depend on it
-- Reads role from JWT app_metadata (server-only writable, tamper-proof)
-- =============================================================================
CREATE OR REPLACE FUNCTION auth.user_role()
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(
    auth.jwt() -> 'app_metadata' ->> 'role',
    'anonymous'
  )
$$;

-- =============================================================================
-- Section 2: DB-06 — Add dispatch_team to users role enum
-- NOTE: trip_requests and users tables are assumed to exist from v1.1 base.
-- This migration only adds the new role value; existing enum is NOT dropped.
-- =============================================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'user_role' AND e.enumlabel = 'dispatch_team'
  ) THEN
    ALTER TYPE user_role ADD VALUE 'dispatch_team';
  END IF;
END
$$;

-- =============================================================================
-- Section 3: New tables — DB-01 through DB-04
-- =============================================================================

-- DB-01: requestor_accounts
-- Links requestors to Supabase Auth; supports per-person and per-facility account types
CREATE TABLE IF NOT EXISTS requestor_accounts (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  account_type  TEXT NOT NULL DEFAULT 'per_person'
                  CHECK (account_type IN ('per_person', 'per_facility')),
  facility_name TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE requestor_accounts ENABLE ROW LEVEL SECURITY;

-- DB-02: drivers
-- User_id, unit number, vehicle type, phone, license, status
CREATE TABLE IF NOT EXISTS drivers (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  unit_number  TEXT NOT NULL,
  vehicle_type TEXT NOT NULL,
  phone        TEXT,
  license      TEXT,
  status       TEXT NOT NULL DEFAULT 'active'
                 CHECK (status IN ('active', 'off_duty', 'inactive')),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE drivers ENABLE ROW LEVEL SECURITY;

-- DB-03: trip_assignments (append-style reassignment history)
-- status values: active (current assignment), reassigned (driver changed), completed (trip done)
CREATE TABLE IF NOT EXISTS trip_assignments (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id     UUID NOT NULL REFERENCES trip_requests(id) ON DELETE CASCADE,
  driver_id   UUID NOT NULL REFERENCES drivers(id),
  status      TEXT NOT NULL DEFAULT 'active'
                CHECK (status IN ('active', 'reassigned', 'completed')),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at    TIMESTAMPTZ
);
ALTER TABLE trip_assignments ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_trip_assignments_driver_trip
  ON trip_assignments(driver_id, trip_id, status);

-- DB-04: trip_status_updates (immutable append-only field log)
-- Records every field status event; Realtime-enabled; indexed by trip and driver
CREATE TABLE IF NOT EXISTS trip_status_updates (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id     UUID NOT NULL REFERENCES trip_requests(id) ON DELETE CASCADE,
  driver_id   UUID NOT NULL REFERENCES drivers(id),
  status      TEXT NOT NULL,
  note        TEXT,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE trip_status_updates ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_tsu_trip_recorded
  ON trip_status_updates(trip_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_tsu_driver_recorded
  ON trip_status_updates(driver_id, recorded_at DESC);

-- =============================================================================
-- Section 4: DB-05 — Additive columns on trip_requests
-- =============================================================================
ALTER TABLE trip_requests
  ADD COLUMN IF NOT EXISTS field_status           TEXT,
  ADD COLUMN IF NOT EXISTS submitted_via          TEXT DEFAULT 'phone'
    CHECK (submitted_via IN ('phone', 'portal', 'email')),
  ADD COLUMN IF NOT EXISTS requestor_account_id   UUID
    REFERENCES requestor_accounts(id) ON DELETE SET NULL;

-- =============================================================================
-- Section 5: RLS policies — requestor_accounts (DB-01)
-- =============================================================================

-- Requestors read and update only their own account
CREATE POLICY "requestors_read_own_account"
  ON requestor_accounts FOR SELECT
  TO authenticated
  USING (
    auth.user_role() = 'requestor'
    AND user_id = auth.uid()
  );

-- Dispatchers and admins manage all requestor accounts
CREATE POLICY "dispatchers_manage_requestor_accounts"
  ON requestor_accounts FOR ALL
  TO authenticated
  USING (auth.user_role() IN ('dispatcher', 'admin'))
  WITH CHECK (auth.user_role() IN ('dispatcher', 'admin'));

-- =============================================================================
-- Section 6: RLS policies — drivers (DB-02)
-- =============================================================================

-- dispatch_team reads their own driver record
CREATE POLICY "drivers_read_own_record"
  ON drivers FOR SELECT
  TO authenticated
  USING (
    auth.user_role() = 'dispatch_team'
    AND user_id = auth.uid()
  );

-- Dispatchers and admins read/write all driver records
CREATE POLICY "dispatchers_manage_drivers"
  ON drivers FOR ALL
  TO authenticated
  USING (auth.user_role() IN ('dispatcher', 'admin'))
  WITH CHECK (auth.user_role() IN ('dispatcher', 'admin'));

-- =============================================================================
-- Section 7: RLS policies — trip_assignments (DB-03)
-- =============================================================================

-- dispatch_team reads only their own assignments (via drivers table join)
CREATE POLICY "drivers_read_own_assignments"
  ON trip_assignments FOR SELECT
  TO authenticated
  USING (
    auth.user_role() = 'dispatch_team'
    AND driver_id IN (
      SELECT id FROM drivers WHERE user_id = auth.uid()
    )
  );

-- Dispatchers and admins read/write all assignments
CREATE POLICY "dispatchers_manage_assignments"
  ON trip_assignments FOR ALL
  TO authenticated
  USING (auth.user_role() IN ('dispatcher', 'admin'))
  WITH CHECK (auth.user_role() IN ('dispatcher', 'admin'));

-- =============================================================================
-- Section 8: RLS policies — trip_status_updates (DB-04, DB-08)
-- =============================================================================

-- DB-08 CRITICAL: drivers can only INSERT for trips they are actively assigned to.
-- Role check alone (auth.user_role() = 'dispatch_team') is NOT sufficient —
-- it would allow any driver to corrupt another driver's trip record.
CREATE POLICY "drivers_insert_own_status"
  ON trip_status_updates FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.user_role() = 'dispatch_team'
    AND driver_id IN (SELECT id FROM drivers WHERE user_id = auth.uid())
    AND EXISTS (
      SELECT 1 FROM trip_assignments
      WHERE trip_id = trip_status_updates.trip_id
        AND driver_id IN (SELECT id FROM drivers WHERE user_id = auth.uid())
        AND status = 'active'
    )
  );

-- dispatch_team reads their own status updates
CREATE POLICY "drivers_read_own_status_updates"
  ON trip_status_updates FOR SELECT
  TO authenticated
  USING (
    auth.user_role() = 'dispatch_team'
    AND driver_id IN (SELECT id FROM drivers WHERE user_id = auth.uid())
  );

-- Dispatchers and admins read all status updates
CREATE POLICY "dispatchers_read_all_status_updates"
  ON trip_status_updates FOR SELECT
  TO authenticated
  USING (auth.user_role() IN ('dispatcher', 'admin'));

-- =============================================================================
-- Section 9: RLS policies on trip_requests (existing table — additive only)
-- =============================================================================

-- Requestors read only their own trips (via requestor_accounts join)
CREATE POLICY "requestors_read_own_trips"
  ON trip_requests FOR SELECT
  TO authenticated
  USING (
    auth.user_role() = 'requestor'
    AND requestor_account_id IN (
      SELECT id FROM requestor_accounts WHERE user_id = auth.uid()
    )
  );

-- Dispatchers and admins read all trips
CREATE POLICY "dispatchers_read_all_trips"
  ON trip_requests FOR SELECT
  TO authenticated
  USING (auth.user_role() IN ('dispatcher', 'admin'));

-- dispatch_team reads trips assigned to them (active assignments only)
CREATE POLICY "drivers_read_assigned_trips"
  ON trip_requests FOR SELECT
  TO authenticated
  USING (
    auth.user_role() = 'dispatch_team'
    AND id IN (
      SELECT trip_id FROM trip_assignments
      WHERE driver_id IN (SELECT id FROM drivers WHERE user_id = auth.uid())
        AND status = 'active'
    )
  );

-- =============================================================================
-- Section 10: DB-07 — Realtime publication
-- Enable Realtime on the two tables that need it.
-- supabase_realtime publication already exists in all Supabase projects.
-- NEVER run CREATE PUBLICATION — it already exists and will error.
-- =============================================================================
ALTER PUBLICATION supabase_realtime ADD TABLE trip_status_updates;
ALTER PUBLICATION supabase_realtime ADD TABLE trip_assignments;
