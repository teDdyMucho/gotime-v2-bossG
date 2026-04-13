// playwright/tests/rls-role-switching.spec.ts
// Covers: AUTH-02, AUTH-04, AUTH-09, DB-01, DB-02, DB-03
// Status: stubs — will be filled in plan 04 after scaffold + seed exist
import { test, expect } from '@playwright/test'
import fs from 'fs'
import path from 'path'

function authFile(role: string) {
  return path.join(__dirname, '..', '.auth', `${role}.json`)
}

function skipIfNoAuth(role: string) {
  if (!fs.existsSync(authFile(role))) {
    test.skip(true, `${role}.json not found — run auth setup first`)
  }
}

// AUTH-04 + AUTH-09: requestor cannot access dispatcher routes
test.describe('Requestor role isolation', () => {
  test.use({ storageState: () => authFile('requestor') })

  test('requestor redirected from /dashboard', async ({ page }) => {
    skipIfNoAuth('requestor')
    await page.goto('/dashboard')
    await expect(page).toHaveURL('/unauthorized')
  })

  test('requestor redirected from /driver', async ({ page }) => {
    skipIfNoAuth('requestor')
    await page.goto('/driver')
    await expect(page).toHaveURL('/unauthorized')
  })
})

// AUTH-04 + AUTH-09: dispatcher cannot access requestor/driver routes
test.describe('Dispatcher role isolation', () => {
  test.use({ storageState: () => authFile('dispatcher') })

  test('dispatcher redirected from /portal', async ({ page }) => {
    skipIfNoAuth('dispatcher')
    await page.goto('/portal')
    await expect(page).toHaveURL('/unauthorized')
  })

  test('dispatcher redirected from /driver', async ({ page }) => {
    skipIfNoAuth('dispatcher')
    await page.goto('/driver')
    await expect(page).toHaveURL('/unauthorized')
  })
})

// AUTH-04 + AUTH-09: dispatch_team cannot access dispatcher/requestor routes
test.describe('Dispatch team role isolation', () => {
  test.use({ storageState: () => authFile('dispatch_team') })

  test('driver redirected from /dashboard', async ({ page }) => {
    skipIfNoAuth('dispatch_team')
    await page.goto('/dashboard')
    await expect(page).toHaveURL('/unauthorized')
  })

  test('driver redirected from /portal', async ({ page }) => {
    skipIfNoAuth('dispatch_team')
    await page.goto('/portal')
    await expect(page).toHaveURL('/unauthorized')
  })
})

// AUTH-01: unauthenticated user redirected to /login
test.describe('Unauthenticated access', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('unauthenticated redirected from /dashboard', async ({ page }) => {
    await page.goto('/dashboard')
    await expect(page).toHaveURL('/login')
  })

  test('unauthenticated redirected from /portal', async ({ page }) => {
    await page.goto('/portal')
    await expect(page).toHaveURL('/login')
  })

  test('unauthenticated redirected from /driver', async ({ page }) => {
    await page.goto('/driver')
    await expect(page).toHaveURL('/login')
  })
})
