import { NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

export async function GET() {
  const cookieStore = await cookies()
  const allCookies = cookieStore.getAll()

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { getAll: () => allCookies, setAll: () => {} } }
  )

  const { data: { user } } = await supabase.auth.getUser()

  return NextResponse.json({
    cookies: allCookies.map(c => c.name),
    user_id: user?.id ?? null,
    role: user?.app_metadata?.role ?? null,
  })
}
