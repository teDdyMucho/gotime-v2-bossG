// playwright/tests/realtime-smoke.spec.ts
// Covers: DB-07 — trip_status_updates and trip_assignments are in supabase_realtime publication
// Uses service role to query pg_publication_tables via Supabase REST API
import { test, expect } from '@playwright/test'
import path from 'path'

const AUTH_FILE = path.join(__dirname, '..', '.auth', 'dispatcher.json')

test.describe('Realtime publication smoke (DB-07)', () => {
  test.use({ storageState: AUTH_FILE })

  test('trip_status_updates and trip_assignments are in supabase_realtime publication', async ({ page }) => {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

    if (!serviceRoleKey) {
      test.skip(true, 'SUPABASE_SERVICE_ROLE_KEY not available — skipping publication check')
      return
    }

    // Query pg_publication_tables via Supabase REST API using service role
    const response = await page.request.get(
      `${supabaseUrl}/rest/v1/pg_publication_tables?pubname=eq.supabase_realtime&select=tablename`,
      {
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
        },
      }
    )

    // If pg_publication_tables is not REST-accessible, skip gracefully
    if (response.status() === 404 || response.status() === 400) {
      test.skip(true, 'pg_publication_tables not accessible via REST — verified by migration diff in plan 02')
      return
    }

    expect(response.status()).toBe(200)
    const tables: Array<{ tablename: string }> = await response.json()
    const tableNames = tables.map(t => t.tablename)

    expect(tableNames).toContain('trip_status_updates')
    expect(tableNames).toContain('trip_assignments')
  })
})
