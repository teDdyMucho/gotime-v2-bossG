import { redirect } from 'next/navigation'
import { createServerClient } from '@/lib/supabase/server'

export default async function DriverLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  const role = user?.app_metadata?.role

  if (!user) {
    redirect('/login')
  }

  if (role !== 'dispatch_team') {
    redirect('/unauthorized')
  }

  return <>{children}</>
}
