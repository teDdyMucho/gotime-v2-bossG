import { redirect } from 'next/navigation'
import { createServerClient } from '@/lib/supabase/server'
import { ROLE_HOME, type AppRole } from '@/lib/roles'

export default async function RootPage() {
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const role = user.app_metadata?.role as AppRole | undefined
  const home = role ? ROLE_HOME[role] : '/login'
  redirect(home ?? '/login')
}
