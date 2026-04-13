// middleware.ts
import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { ROLE_ROUTES, PUBLIC_ROUTES, type AppRole } from '@/lib/roles'

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return request.cookies.getAll() },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            request.cookies.set(name, value)
            response.cookies.set(name, value, options)
          })
        },
      },
    }
  )

  // CRITICAL: getUser() contacts the Supabase Auth server.
  // This validates the JWT AND refreshes the session cookie if near expiry.
  // DO NOT replace with getSession() — it does not contact the Auth server
  // and cannot detect revoked sessions (AUTH-03, Pitfall 3).
  const { data: { user } } = await supabase.auth.getUser()

  const pathname = request.nextUrl.pathname

  // Allow public routes without auth
  if (PUBLIC_ROUTES.some(route => pathname.startsWith(route))) {
    return response
  }

  // Unauthenticated → /login
  if (!user) {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  // Authenticated — check role access
  const role = user.app_metadata?.role as AppRole | undefined
  const allowedPrefixes = ROLE_ROUTES[role ?? ('' as AppRole)] ?? []
  const hasAccess = allowedPrefixes.some(prefix => pathname.startsWith(prefix))

  if (!hasAccess) {
    return NextResponse.redirect(new URL('/unauthorized', request.url))
  }

  return response
}

export const config = {
  // Apply middleware to all routes except static assets
  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.json|icons).*)'],
}
