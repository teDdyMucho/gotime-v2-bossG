// playwright/auth.setup.ts
// Authenticates all four test roles and writes storageState to .auth/*.json
// Runs as the 'setup' Playwright project before all other test projects.
// Prerequisite: npm run seed must have been run to create test users.
import { test as setup } from '@playwright/test'
import path from 'path'

const AUTH_DIR = path.join(__dirname, '.auth')

setup('authenticate requestor', async ({ page }) => {
  await page.goto('/login')
  await page.fill('[name="email"]', process.env.TEST_REQUESTOR_EMAIL!)
  await page.fill('[name="password"]', process.env.TEST_REQUESTOR_PASSWORD!)
  await page.click('[type="submit"]')
  await page.waitForURL('/portal', { timeout: 15_000 })
  await page.context().storageState({ path: path.join(AUTH_DIR, 'requestor.json') })
})

setup('authenticate dispatcher', async ({ page }) => {
  await page.goto('/login')
  await page.fill('[name="email"]', process.env.TEST_DISPATCHER_EMAIL!)
  await page.fill('[name="password"]', process.env.TEST_DISPATCHER_PASSWORD!)
  await page.click('[type="submit"]')
  await page.waitForURL('/dashboard', { timeout: 15_000 })
  await page.context().storageState({ path: path.join(AUTH_DIR, 'dispatcher.json') })
})

setup('authenticate dispatch_team', async ({ page }) => {
  await page.goto('/login')
  await page.fill('[name="email"]', process.env.TEST_DISPATCH_TEAM_EMAIL!)
  await page.fill('[name="password"]', process.env.TEST_DISPATCH_TEAM_PASSWORD!)
  await page.click('[type="submit"]')
  await page.waitForURL('/driver', { timeout: 15_000 })
  await page.context().storageState({ path: path.join(AUTH_DIR, 'dispatch_team.json') })
})

setup('authenticate admin', async ({ page }) => {
  await page.goto('/login')
  await page.fill('[name="email"]', process.env.TEST_ADMIN_EMAIL!)
  await page.fill('[name="password"]', process.env.TEST_ADMIN_PASSWORD!)
  await page.click('[type="submit"]')
  await page.waitForURL('/dashboard', { timeout: 15_000 })
  await page.context().storageState({ path: path.join(AUTH_DIR, 'admin.json') })
})
