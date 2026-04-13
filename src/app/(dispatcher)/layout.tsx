import { redirect } from 'next/navigation'
import { createServerClient } from '@/lib/supabase/server'

export default async function DispatcherLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  const role = user?.app_metadata?.role

  if (!user || !['dispatcher', 'admin'].includes(role)) {
    redirect('/unauthorized')
  }

  return <>{children}</>
}
