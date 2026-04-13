-- =============================================================================
-- Phase 1 Initial Schema Migration
-- Go Time Transportation — Three-Dashboard System
-- =============================================================================

-- =============================================================================
-- Section 1: public.user_role() helper (DB-09)
-- MUST be created first — all RLS policies depend on it.
-- Hosted Supabase does NOT allow CREATE FUNCTION in the auth schema —
-- this function lives in public and reads from JWT app_metadata.
-- =============================================================================
CREATE OR REPLACE FUNCTION public.user_role()
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(
    (auth.jwt() -> 'app_metadata' ->> 'role'),
    'anonymous'
  )
$$;

-- =============================================================================
-- Section 2: trip_requests (base table — built from scratch, greenfield)
-- Includes all Phase 1 additive columns inline (no ALTER TABLE needed).
-- status values: pending_review, approved, assigned, declined, cancelled, completed
-- =============================================================================
CREATE TABLE IF NOT EXISTS trip_requests (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_name           TEXT NOT NULL,
  client_search_ref     TEXT,
  trip_date             DATE NOT NULL,
  appointment_time      TIME,
  pickup_address        TEXT NOT NULL,
  dropoff_address       TEXT NOT NULL,
  mobility_level        TEXT NOT NULL DEFAULT 'ambulatory'
                          CHECK (mobility_level IN ('ambulatory', 'wheelchair', 'stretcher')),
  urgency               TEXT NOT NULL DEFAULT 'routine'
                          CHECK (urgency IN ('routine', 'urgent', 'stat')),
  notes                 TEXT,
  status                TEXT NOT NULL DEFAULT 'pending_review'
                          CHECK (status IN (
                            'pending_review', 'approved', 'assigned',
                            'declined', 'cancelled', 'completed'
                          )),
  internal_notes        TEXT,
  decline_reason        TEXT,
  submitted_by          UUID REFERENCES auth.users(id) ON DELETE SET NULL,

  -- DB-05 columns (included at table creation since this is greenfield)
  field_status          TEXT,
  submitted_via         TEXT NOT NULL DEFAULT 'phone'
                          CHECK (submitted_via IN ('phone', 'portal', 'email')),
  requestor_account_id  UUID, -- FK added after requestor_accounts is created below

  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE trip_requests ENABLE ROW LEVEL SECURITY;

-- =============================================================================
-- Section 3: New tables — DB-01 through DB-04
-- =============================================================================

-- DB-01: requestor_accounts
CREATE TABLE IF NOT EXISTS requestor_accounts (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  account_type  TEXT NOT NULL DEFAULT 'per_person'
                  CHECK (account_type IN ('per_person', 'per_facility')),
  facility_name TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE requestor_accounts ENABLE ROW LEVEL SECURITY;

-- Add FK from trip_requests to requestor_accounts now that the table exists
ALTER TABLE trip_requests
  ADD CONSTRAINT fk_trip_requests_requestor_account
  FOREIGN KEY (requestor_account_id)
  REFERENCES requestor_accounts(id) ON DELETE SET NULL;

-- DB-02: drivers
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
-- Section 4: RLS policies — requestor_accounts (DB-01)
-- =============================================================================

CREATE POLICY "requestors_read_own_account"
  ON requestor_accounts FOR SELECT
  TO authenticated
  USING (
    public.user_role() = 'requestor'
    AND user_id = auth.uid()
  );

CREATE POLICY "dispatchers_manage_requestor_accounts"
  ON requestor_accounts FOR ALL
  TO authenticated
  USING (public.user_role() IN ('dispatcher', 'admin'))
  WITH CHECK (public.user_role() IN ('dispatcher', 'admin'));

-- =============================================================================
-- Section 5: RLS policies — drivers (DB-02)
-- =============================================================================

CREATE POLICY "drivers_read_own_record"
  ON drivers FOR SELECT
  TO authenticated
  USING (
    public.user_role() = 'dispatch_team'
    AND user_id = auth.uid()
  );

CREATE POLICY "dispatchers_manage_drivers"
  ON drivers FOR ALL
  TO authenticated
  USING (public.user_role() IN ('dispatcher', 'admin'))
  WITH CHECK (public.user_role() IN ('dispatcher', 'admin'));

-- =============================================================================
-- Section 6: RLS policies — trip_assignments (DB-03)
-- =============================================================================

CREATE POLICY "drivers_read_own_assignments"
  ON trip_assignments FOR SELECT
  TO authenticated
  USING (
    public.user_role() = 'dispatch_team'
    AND driver_id IN (
      SELECT id FROM drivers WHERE user_id = auth.uid()
    )
  );

CREATE POLICY "dispatchers_manage_assignments"
  ON trip_assignments FOR ALL
  TO authenticated
  USING (public.user_role() IN ('dispatcher', 'admin'))
  WITH CHECK (public.user_role() IN ('dispatcher', 'admin'));

-- =============================================================================
-- Section 7: RLS policies — trip_status_updates (DB-04, DB-08)
-- DB-08: INSERT requires active trip_assignments record — role alone is not enough.
-- =============================================================================

CREATE POLICY "drivers_insert_own_status"
  ON trip_status_updates FOR INSERT
  TO authenticated
  WITH CHECK (
    public.user_role() = 'dispatch_team'
    AND driver_id IN (SELECT id FROM drivers WHERE user_id = auth.uid())
    AND EXISTS (
      SELECT 1 FROM trip_assignments
      WHERE trip_id = trip_status_updates.trip_id
        AND driver_id IN (SELECT id FROM drivers WHERE user_id = auth.uid())
        AND status = 'active'
    )
  );

CREATE POLICY "drivers_read_own_status_updates"
  ON trip_status_updates FOR SELECT
  TO authenticated
  USING (
    public.user_role() = 'dispatch_team'
    AND driver_id IN (SELECT id FROM drivers WHERE user_id = auth.uid())
  );

CREATE POLICY "dispatchers_read_all_status_updates"
  ON trip_status_updates FOR SELECT
  TO authenticated
  USING (public.user_role() IN ('dispatcher', 'admin'));

-- =============================================================================
-- Section 8: RLS policies — trip_requests
-- =============================================================================

CREATE POLICY "requestors_read_own_trips"
  ON trip_requests FOR SELECT
  TO authenticated
  USING (
    public.user_role() = 'requestor'
    AND requestor_account_id IN (
      SELECT id FROM requestor_accounts WHERE user_id = auth.uid()
    )
  );

CREATE POLICY "requestors_insert_own_trips"
  ON trip_requests FOR INSERT
  TO authenticated
  WITH CHECK (
    public.user_role() = 'requestor'
    AND requestor_account_id IN (
      SELECT id FROM requestor_accounts WHERE user_id = auth.uid()
    )
  );

CREATE POLICY "dispatchers_manage_all_trips"
  ON trip_requests FOR ALL
  TO authenticated
  USING (public.user_role() IN ('dispatcher', 'admin'))
  WITH CHECK (public.user_role() IN ('dispatcher', 'admin'));

CREATE POLICY "drivers_read_assigned_trips"
  ON trip_requests FOR SELECT
  TO authenticated
  USING (
    public.user_role() = 'dispatch_team'
    AND id IN (
      SELECT trip_id FROM trip_assignments
      WHERE driver_id IN (SELECT id FROM drivers WHERE user_id = auth.uid())
        AND status = 'active'
    )
  );

-- =============================================================================
-- Section 9: DB-07 — Realtime publication
-- supabase_realtime publication already exists in all Supabase projects.
-- Wrapped in DO block to skip gracefully if table is already in the publication.
-- =============================================================================
DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE trip_status_updates;
  EXCEPTION WHEN duplicate_object THEN
    NULL; -- already in publication, no-op
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE trip_assignments;
  EXCEPTION WHEN duplicate_object THEN
    NULL;
  END;
END
$$;
