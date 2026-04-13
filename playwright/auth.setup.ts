// playwright/auth.setup.ts
import { test as setup } from '@playwright/test'
import path from 'path'

const AUTH_DIR = path.join(__dirname, '.auth')

// These setups are skipped until the app scaffold + seed data exist (plan 04).
// Remove skip() calls after plan 04 completes.

setup('authenticate requestor', async ({ page }) => {
  setup.skip(!process.env.TEST_REQUESTOR_EMAIL, 'TEST_REQUESTOR_EMAIL not set')
  await page.goto('/login')
  await page.fill('[name="email"]', process.env.TEST_REQUESTOR_EMAIL!)
  await page.fill('[name="password"]', process.env.TEST_REQUESTOR_PASSWORD!)
  await page.click('[type="submit"]')
  await page.waitForURL('/portal', { timeout: 10_000 })
  await page.context().storageState({ path: path.join(AUTH_DIR, 'requestor.json') })
})

setup('authenticate dispatcher', async ({ page }) => {
  setup.skip(!process.env.TEST_DISPATCHER_EMAIL, 'TEST_DISPATCHER_EMAIL not set')
  await page.goto('/login')
  await page.fill('[name="email"]', process.env.TEST_DISPATCHER_EMAIL!)
  await page.fill('[name="password"]', process.env.TEST_DISPATCHER_PASSWORD!)
  await page.click('[type="submit"]')
  await page.waitForURL('/dashboard', { timeout: 10_000 })
  await page.context().storageState({ path: path.join(AUTH_DIR, 'dispatcher.json') })
})

setup('authenticate dispatch_team', async ({ page }) => {
  setup.skip(!process.env.TEST_DISPATCH_TEAM_EMAIL, 'TEST_DISPATCH_TEAM_EMAIL not set')
  await page.goto('/login')
  await page.fill('[name="email"]', process.env.TEST_DISPATCH_TEAM_EMAIL!)
  await page.fill('[name="password"]', process.env.TEST_DISPATCH_TEAM_PASSWORD!)
  await page.click('[type="submit"]')
  await page.waitForURL('/driver', { timeout: 10_000 })
  await page.context().storageState({ path: path.join(AUTH_DIR, 'dispatch_team.json') })
})

setup('authenticate admin', async ({ page }) => {
  setup.skip(!process.env.TEST_ADMIN_EMAIL, 'TEST_ADMIN_EMAIL not set')
  await page.goto('/login')
  await page.fill('[name="email"]', process.env.TEST_ADMIN_EMAIL!)
  await page.fill('[name="password"]', process.env.TEST_ADMIN_PASSWORD!)
  await page.click('[type="submit"]')
  await page.waitForURL('/dashboard', { timeout: 10_000 })
  await page.context().storageState({ path: path.join(AUTH_DIR, 'admin.json') })
})
