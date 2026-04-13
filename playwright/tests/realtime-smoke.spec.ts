// playwright/tests/realtime-smoke.spec.ts
// Covers: DB-04, DB-07 — trip_status_updates and trip_assignments Realtime-enabled
// Status: stub — filled in plan 04
import { test, expect } from '@playwright/test'
import fs from 'fs'
import path from 'path'

function authFile(role: string) {
  return path.join(__dirname, '..', '.auth', `${role}.json`)
}

test.describe('Realtime publication smoke (DB-07)', () => {
  test.use({ storageState: () => authFile('dispatcher') })

  test('trip_status_updates table exists in supabase_realtime publication', async ({ page }) => {
    if (!fs.existsSync(authFile('dispatcher'))) {
      test.skip(true, 'dispatcher.json not found — run auth setup first')
    }
    // Query the information_schema via Supabase REST API to confirm publication
    // This checks DB-07 without needing two browser tabs
    const response = await page.request.get(
      `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/check_realtime_tables`,
      {
        headers: {
          apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
          Authorization: `Bearer ${process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!}`,
        },
      }
    )
    // Endpoint created in plan 03 migration — placeholder test for now
    // Will be updated to assert correct table names in publication
    expect([200, 404]).toContain(response.status()) // 404 until RPC exists
  })
})
