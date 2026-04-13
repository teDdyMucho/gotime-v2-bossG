// supabase/seed-demo.ts
// Seeds demo data for all Phase 1 tables — creates real auth users + linked records.
// Run with: npm run seed:demo
// Requires: NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local

import { createClient } from '@supabase/supabase-js'
import * as dotenv from 'dotenv'

dotenv.config({ path: '.env.local' })

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error('❌  Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local')
  process.exit(1)
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
})

// ---------------------------------------------------------------------------
// Demo credentials (printed at end so you can test login)
// ---------------------------------------------------------------------------
const DEMO_USERS = [
  { email: 'requestor@gotime.demo',     password: 'GoTime2025!', role: 'requestor'     as const },
  { email: 'dispatcher@gotime.demo',    password: 'GoTime2025!', role: 'dispatcher'    as const },
  { email: 'driver@gotime.demo',        password: 'GoTime2025!', role: 'dispatch_team' as const },
  { email: 'admin@gotime.demo',         password: 'GoTime2025!', role: 'admin'         as const },
]

// ---------------------------------------------------------------------------
async function upsertAuthUser(email: string, password: string, role: string) {
  const { data: { users } } = await admin.auth.admin.listUsers()
  const existing = users.find(u => u.email === email)

  if (existing) {
    await admin.auth.admin.updateUserById(existing.id, {
      app_metadata: { role },
      password,
    })
    console.log(`  ↻ Updated: ${email}  [${role}]  id=${existing.id}`)
    return existing.id
  }

  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { role },
  })
  if (error) throw new Error(`Failed to create ${email}: ${error.message}`)
  console.log(`  + Created: ${email}  [${role}]  id=${data.user.id}`)
  return data.user.id
}

// ---------------------------------------------------------------------------
async function main() {
  console.log('\n🚀  Go Time — Demo Seed\n')

  // ── 1. Auth Users ──────────────────────────────────────────────────────────
  console.log('① Creating auth users...')
  const [requestorId, dispatcherId, driverId, adminId] = await Promise.all(
    DEMO_USERS.map(u => upsertAuthUser(u.email, u.password, u.role))
  )

  // ── 2. requestor_accounts ──────────────────────────────────────────────────
  console.log('\n② Seeding requestor_accounts...')
  // Check if already exists, insert only if not
  const { data: raExisting } = await admin
    .from('requestor_accounts')
    .select('id')
    .eq('user_id', requestorId)
    .maybeSingle()

  let requestorAccountId: string
  if (raExisting) {
    requestorAccountId = raExisting.id
    console.log(`  ↻ Already exists: requestor_account id=${requestorAccountId}`)
  } else {
    const { data: raNew, error: raErr } = await admin
      .from('requestor_accounts')
      .insert({ user_id: requestorId, account_type: 'per_person' })
      .select('id')
      .single()
    if (raErr) throw raErr
    requestorAccountId = raNew!.id
    console.log(`  ✓ requestor_account id=${requestorAccountId}`)
  }
  console.log(`  ✓ requestor_account id=${requestorAccountId}`)

  // ── 3. drivers ─────────────────────────────────────────────────────────────
  console.log('\n③ Seeding drivers...')
  // Fetch existing drivers first
  const { data: existingDrivers } = await admin
    .from('drivers')
    .select('id, unit_number')
    .in('unit_number', ['GT-01', 'GT-02'])

  const driverInserts = []
  if (!existingDrivers?.find(d => d.unit_number === 'GT-01')) {
    driverInserts.push({ user_id: driverId, unit_number: 'GT-01', vehicle_type: 'Wheelchair Van', phone: '09171234567', license: 'D-2024-001', status: 'active' })
  }
  if (!existingDrivers?.find(d => d.unit_number === 'GT-02')) {
    driverInserts.push({ user_id: null, unit_number: 'GT-02', vehicle_type: 'Sedan', phone: '09179876543', license: 'D-2024-002', status: 'active' })
  }
  if (driverInserts.length > 0) {
    const { error: dErr } = await admin.from('drivers').insert(driverInserts)
    if (dErr) throw dErr
  }

  const { data: driverFetch } = await admin
    .from('drivers')
    .select('id, unit_number')
    .in('unit_number', ['GT-01', 'GT-02'])
  const driver1Id: string = driverFetch!.find(d => d.unit_number === 'GT-01')!.id
  const driver2Id: string = driverFetch!.find(d => d.unit_number === 'GT-02')!.id
  console.log(`  ✓ GT-01 id=${driver1Id}`)
  console.log(`  ✓ GT-02 id=${driver2Id}`)

  // ── 4. trip_requests ───────────────────────────────────────────────────────
  console.log('\n④ Seeding trip_requests...')
  const today = new Date().toISOString().split('T')[0]
  const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0]

  const { data: tripRows, error: tErr } = await admin
    .from('trip_requests')
    .insert([
      {
        client_name: 'Maria Santos',
        trip_date: today,
        appointment_time: '09:00',
        pickup_address: '123 Rizal Street, Quezon City',
        dropoff_address: 'Philippine General Hospital, Manila',
        mobility_level: 'wheelchair',
        urgency: 'routine',
        notes: 'Patient uses manual wheelchair. Needs 10 min boarding time.',
        status: 'assigned',
        submitted_via: 'portal',
        requestor_account_id: requestorAccountId,
        submitted_by: requestorId,
        field_status: 'on_the_way',
      },
      {
        client_name: 'Jose Reyes',
        trip_date: today,
        appointment_time: '11:30',
        pickup_address: '456 Mabini Avenue, Pasay City',
        dropoff_address: 'St. Luke\'s Medical Center, BGC',
        mobility_level: 'ambulatory',
        urgency: 'urgent',
        notes: 'Dialysis appointment. Must not be late.',
        status: 'approved',
        submitted_via: 'phone',
        submitted_by: dispatcherId,
      },
      {
        client_name: 'Ana Dela Cruz',
        trip_date: tomorrow,
        appointment_time: '08:00',
        pickup_address: '789 Commonwealth Ave, Quezon City',
        dropoff_address: 'National Kidney & Transplant Institute, Quezon City',
        mobility_level: 'stretcher',
        urgency: 'stat',
        notes: 'Requires stretcher van. Two attendants needed.',
        status: 'pending_review',
        submitted_via: 'portal',
        requestor_account_id: requestorAccountId,
        submitted_by: requestorId,
      },
      {
        client_name: 'Roberto Lim',
        trip_date: today,
        appointment_time: '14:00',
        pickup_address: '12 Katipunan Ave, Loyola Heights',
        dropoff_address: 'Makati Medical Center, Makati',
        mobility_level: 'ambulatory',
        urgency: 'routine',
        status: 'completed',
        submitted_via: 'phone',
        submitted_by: dispatcherId,
        field_status: 'completed',
      },
    ])
    .select()
  if (tErr) throw tErr

  const trip1 = tripRows![0]  // Maria Santos — assigned
  const trip4 = tripRows![3]  // Roberto Lim — completed
  console.log(`  ✓ ${tripRows!.length} trips inserted`)

  // ── 5. trip_assignments ────────────────────────────────────────────────────
  console.log('\n⑤ Seeding trip_assignments...')
  const { error: taErr } = await admin
    .from('trip_assignments')
    .insert([
      {
        trip_id: trip1.id,
        driver_id: driver1Id,
        status: 'active',
        assigned_at: new Date().toISOString(),
      },
      {
        trip_id: trip4.id,
        driver_id: driver2Id,
        status: 'completed',
        assigned_at: new Date(Date.now() - 7200000).toISOString(),
        ended_at: new Date(Date.now() - 3600000).toISOString(),
      },
    ])
  if (taErr) throw taErr
  console.log(`  ✓ 2 trip_assignments inserted`)

  // ── 6. trip_status_updates ─────────────────────────────────────────────────
  console.log('\n⑥ Seeding trip_status_updates...')
  const { error: tsuErr } = await admin
    .from('trip_status_updates')
    .insert([
      {
        trip_id: trip1.id,
        driver_id: driver1Id,
        status: 'on_the_way',
        note: 'Leaving now. ETA 15 mins.',
        recorded_at: new Date(Date.now() - 900000).toISOString(),
      },
      {
        trip_id: trip4.id,
        driver_id: driver2Id,
        status: 'on_the_way',
        recorded_at: new Date(Date.now() - 7200000).toISOString(),
      },
      {
        trip_id: trip4.id,
        driver_id: driver2Id,
        status: 'arrived',
        recorded_at: new Date(Date.now() - 5400000).toISOString(),
      },
      {
        trip_id: trip4.id,
        driver_id: driver2Id,
        status: 'completed',
        note: 'Patient dropped off safely.',
        recorded_at: new Date(Date.now() - 3600000).toISOString(),
      },
    ])
  if (tsuErr) throw tsuErr
  console.log(`  ✓ 4 trip_status_updates inserted`)

  // ── Summary ────────────────────────────────────────────────────────────────
  console.log('\n✅  Seed complete!\n')
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
  console.log('  Demo Login Credentials')
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
  for (const u of DEMO_USERS) {
    console.log(`  [${u.role.padEnd(13)}]  ${u.email}  /  ${u.password}`)
  }
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
  console.log('\n  URL: http://localhost:3000\n')
}

main().catch(err => {
  console.error('\n❌  Seed failed:', err.message)
  process.exit(1)
})
