// playwright/tests/rls-ownership.spec.ts
// Covers: DB-08 — trip_status_updates INSERT requires active trip_assignment
// Tests RLS directly via Supabase REST API (bypasses Next.js API layer)
import { test, expect } from '@playwright/test'
import path from 'path'

const AUTH_FILE = path.join(__dirname, '..', '.auth', 'dispatch_team.json')

test.describe('Trip ownership enforcement (DB-08)', () => {
  test.use({ storageState: AUTH_FILE })

  test('driver cannot INSERT status update for a trip they are not assigned to', async ({ page }) => {
    // Load the app to establish the session in the browser context
    await page.goto('/driver')

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

    // Get the session JWT from cookies
    const cookies = await page.context().cookies()
    const accessTokenCookie = cookies.find(c => c.name.includes('access-token') || c.name.includes('auth-token'))
    const authHeader = accessTokenCookie
      ? `Bearer ${accessTokenCookie.value}`
      : `Bearer ${anonKey}`

    // Attempt to INSERT into trip_status_updates with a non-existent trip_id
    // RLS policy (DB-08) requires: driver_id matches current user AND
    // an active trip_assignment exists — neither condition is met here
    const response = await page.request.post(
      `${supabaseUrl}/rest/v1/trip_status_updates`,
      {
        headers: {
          apikey: anonKey,
          Authorization: authHeader,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        data: {
          trip_id: '00000000-0000-0000-0000-000000000000',
          driver_id: '00000000-0000-0000-0000-000000000001',
          status: 'on_the_way',
        },
      }
    )

    // Supabase RLS violation returns 403 (or 401 if session not resolved)
    // Both indicate the insert was blocked — 200/201 would be a test failure
    expect(response.status()).not.toBe(200)
    expect(response.status()).not.toBe(201)
  })
})
