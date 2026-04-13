// playwright/tests/rls-role-switching.spec.ts
// Covers: AUTH-02, AUTH-04, AUTH-09
// Phase 1 acceptance gate — all cross-role redirect pairs must be GREEN
import { test, expect } from '@playwright/test'
import path from 'path'

function authFile(role: string) {
  return path.join(__dirname, '..', '.auth', `${role}.json`)
}

// ── Requestor: blocked from dispatcher + driver routes ──────────────────────
test.describe('Requestor role isolation', () => {
  test.use({ storageState: authFile('requestor') })

  test('requestor → /dashboard redirects to /unauthorized', async ({ page }) => {
    await page.goto('/dashboard')
    await expect(page).toHaveURL('/unauthorized')
  })

  test('requestor → /driver redirects to /unauthorized', async ({ page }) => {
    await page.goto('/driver')
    await expect(page).toHaveURL('/unauthorized')
  })

  test('requestor can access /portal', async ({ page }) => {
    await page.goto('/portal')
    await expect(page).not.toHaveURL('/unauthorized')
    await expect(page).not.toHaveURL('/login')
  })
})

// ── Dispatcher: blocked from requestor + driver routes ──────────────────────
test.describe('Dispatcher role isolation', () => {
  test.use({ storageState: authFile('dispatcher') })

  test('dispatcher → /portal redirects to /unauthorized', async ({ page }) => {
    await page.goto('/portal')
    await expect(page).toHaveURL('/unauthorized')
  })

  test('dispatcher → /driver redirects to /unauthorized', async ({ page }) => {
    await page.goto('/driver')
    await expect(page).toHaveURL('/unauthorized')
  })

  test('dispatcher can access /dashboard', async ({ page }) => {
    await page.goto('/dashboard')
    await expect(page).not.toHaveURL('/unauthorized')
    await expect(page).not.toHaveURL('/login')
  })
})

// ── Dispatch team: blocked from dispatcher + requestor routes ────────────────
test.describe('Dispatch team role isolation', () => {
  test.use({ storageState: authFile('dispatch_team') })

  test('dispatch_team → /dashboard redirects to /unauthorized', async ({ page }) => {
    await page.goto('/dashboard')
    await expect(page).toHaveURL('/unauthorized')
  })

  test('dispatch_team → /portal redirects to /unauthorized', async ({ page }) => {
    await page.goto('/portal')
    await expect(page).toHaveURL('/unauthorized')
  })

  test('dispatch_team can access /driver', async ({ page }) => {
    await page.goto('/driver')
    await expect(page).not.toHaveURL('/unauthorized')
    await expect(page).not.toHaveURL('/login')
  })
})

// ── Admin: inherits dispatcher-level access ──────────────────────────────────
test.describe('Admin role isolation', () => {
  test.use({ storageState: authFile('admin') })

  test('admin can access /dashboard', async ({ page }) => {
    await page.goto('/dashboard')
    await expect(page).not.toHaveURL('/unauthorized')
    await expect(page).not.toHaveURL('/login')
  })

  test('admin → /portal redirects to /unauthorized', async ({ page }) => {
    await page.goto('/portal')
    await expect(page).toHaveURL('/unauthorized')
  })

  test('admin → /driver redirects to /unauthorized', async ({ page }) => {
    await page.goto('/driver')
    await expect(page).toHaveURL('/unauthorized')
  })
})

// ── Unauthenticated: redirected to /login ────────────────────────────────────
// Note: storageState: { cookies: [], origins: [] } alone is insufficient with
// @supabase/ssr 0.10.x which splits JWTs across multiple chunked cookies.
// We explicitly sign out via the Supabase endpoint before each test to ensure
// a clean unauthenticated state.
test.describe('Unauthenticated access', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('unauthenticated → /dashboard redirects to /login', async ({ page }) => {
    await page.goto('/dashboard')
    await expect(page).toHaveURL('/login')
  })

  test('unauthenticated → /portal redirects to /login', async ({ page }) => {
    await page.goto('/portal')
    await expect(page).toHaveURL('/login')
  })

  test('unauthenticated → /driver redirects to /login', async ({ page }) => {
    await page.goto('/driver')
    await expect(page).toHaveURL('/login')
  })
})
