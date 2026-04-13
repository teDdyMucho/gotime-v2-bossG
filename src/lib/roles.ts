// src/lib/roles.ts
// Single source of truth for role constants and route mapping.
// Used by middleware.ts and server layouts — never duplicated.

export type AppRole = 'requestor' | 'dispatcher' | 'dispatch_team' | 'admin'

// Maps each role to the route prefix(es) it is allowed to access.
// Used in middleware for UX redirect and in server layouts for re-verification.
export const ROLE_ROUTES: Record<AppRole, string[]> = {
  requestor:     ['/portal'],
  dispatcher:    ['/dashboard'],
  dispatch_team: ['/driver'],
  admin:         ['/admin', '/dashboard'],
}

// Routes that are always public (no auth required)
export const PUBLIC_ROUTES = ['/login', '/unauthorized']

// Default landing route per role (after successful login)
export const ROLE_HOME: Record<AppRole, string> = {
  requestor:     '/portal',
  dispatcher:    '/dashboard',
  dispatch_team: '/driver',
  admin:         '/dashboard',
}
