// playwright/tests/rls-ownership.spec.ts
// Covers: DB-08 — trip ownership check on trip_status_updates INSERT
// Status: stub — filled in plan 04
import { test, expect } from '@playwright/test'
import fs from 'fs'
import path from 'path'

function authFile(role: string) {
  return path.join(__dirname, '..', '.auth', `${role}.json`)
}

test.describe('Trip ownership enforcement (DB-08)', () => {
  test.use({ storageState: () => authFile('dispatch_team') })

  test('driver cannot POST status update for unassigned trip', async ({ page }) => {
    if (!fs.existsSync(authFile('dispatch_team'))) {
      test.skip(true, 'dispatch_team.json not found — run auth setup first')
    }
    // POST to a trip_id that does not belong to this driver
    // Expect 403 from RLS (the trip_assignments EXISTS check blocks it)
    const response = await page.request.post('/api/v1/trips/00000000-0000-0000-0000-000000000000/status', {
      data: {
        status: 'on_the_way',
        driver_id: '00000000-0000-0000-0000-000000000001',
      },
    })
    expect(response.status()).toBe(403)
  })
})
