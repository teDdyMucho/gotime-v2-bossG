// supabase/seed.ts
// Provisions four test users for Phase 1 Playwright role-switching tests.
// Run with: npm run seed
// Requires: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY in .env.local
//           TEST_*_EMAIL and TEST_*_PASSWORD in .env.test (or env)

import { createClient } from '@supabase/supabase-js'
import * as dotenv from 'dotenv'

dotenv.config({ path: '.env.local' })
dotenv.config({ path: '.env.test', override: false })

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY')
  process.exit(1)
}

const adminClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
})

type TestUser = {
  email: string
  password: string
  role: 'requestor' | 'dispatcher' | 'dispatch_team' | 'admin'
}

function getTestUsers(): TestUser[] {
  const required = [
    { envEmail: 'TEST_REQUESTOR_EMAIL', envPass: 'TEST_REQUESTOR_PASSWORD', role: 'requestor' as const },
    { envEmail: 'TEST_DISPATCHER_EMAIL', envPass: 'TEST_DISPATCHER_PASSWORD', role: 'dispatcher' as const },
    { envEmail: 'TEST_DISPATCH_TEAM_EMAIL', envPass: 'TEST_DISPATCH_TEAM_PASSWORD', role: 'dispatch_team' as const },
    { envEmail: 'TEST_ADMIN_EMAIL', envPass: 'TEST_ADMIN_PASSWORD', role: 'admin' as const },
  ]

  return required.map(({ envEmail, envPass, role }) => {
    const email = process.env[envEmail]
    const password = process.env[envPass]
    if (!email || !password) {
      throw new Error(`Missing env var: ${envEmail} or ${envPass}. Set values in .env.test`)
    }
    return { email, password, role }
  })
}

async function upsertUser(user: TestUser) {
  // Check if user already exists
  const { data: { users }, error: listError } = await adminClient.auth.admin.listUsers()
  if (listError) throw listError

  const existing = users.find(u => u.email === user.email)

  if (existing) {
    console.log(`Updating existing user: ${user.email} (role: ${user.role})`)
    const { error } = await adminClient.auth.admin.updateUserById(existing.id, {
      app_metadata: { role: user.role },
      password: user.password,
    })
    if (error) throw new Error(`Failed to update ${user.email}: ${error.message}`)
  } else {
    console.log(`Creating new user: ${user.email} (role: ${user.role})`)
    const { data, error } = await adminClient.auth.admin.createUser({
      email: user.email,
      password: user.password,
      email_confirm: true,  // Skip email verification for test users
      app_metadata: { role: user.role },
    })
    if (error) throw new Error(`Failed to create ${user.email}: ${error.message}`)
    console.log(`  Created: ${data.user.id}`)
  }
}

async function main() {
  console.log('Seeding Phase 1 test users...')
  const users = getTestUsers()

  for (const user of users) {
    await upsertUser(user)
  }

  console.log('Done. Set TEST_* variables in .env.test and run: npx playwright test --project=setup')
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
