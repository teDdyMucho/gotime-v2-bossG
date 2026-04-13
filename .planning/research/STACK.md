# Technology Stack

**Project:** Go Time Transportation — Three-Dashboard Dispatch System
**Researched:** 2026-04-13
**Confidence Note:** Web search and fetch tools were unavailable during this research session. All recommendations are drawn from training knowledge (cutoff August 2025). Versions are accurate as of that date. Verify current patch versions before pinning in package.json.

---

## Recommended Stack

### Core Framework

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| Next.js | 15.x | Full-stack framework (App Router) | App Router is the stable, production-ready default as of Next.js 13+. Server Components reduce client bundle size — critical for the mobile PWA dashboard. Route Groups let you cleanly separate `(portal)`, `(dispatcher)`, and `(driver)` layouts and middleware scopes within one repo. Pages Router is legacy and should not be chosen for new projects in 2025. |
| React | 19.x | UI layer (included with Next.js 15) | Next.js 15 requires React 19. Server Actions are stable and replace most custom API route boilerplate for form mutations. |
| TypeScript | 5.x | Static typing | Non-negotiable for a medical-domain app with four roles, RLS policies, and Zod schemas. Type-safe DB types generated from Supabase CLI reduce runtime surprises. |

**Confidence:** HIGH — App Router + Next.js 15 is the current official default. React 19 shipped stable in late 2024.

---

### Supabase Client & Auth

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| `@supabase/supabase-js` | 2.x (latest 2.x) | Database, Auth, Realtime, Storage client | v2 is the current stable major. Breaking changes from v1 are complete. Do NOT use v1 patterns (e.g., `supabase.auth.user()` instead of `supabase.auth.getUser()`). |
| `@supabase/ssr` | 0.x (latest) | Server-Side Auth helpers for Next.js App Router | This package replaced `@supabase/auth-helpers-nextjs` as of early 2024. It provides `createServerClient` and `createBrowserClient` with correct cookie handling for Next.js App Router middleware, Server Components, and Server Actions. The old `auth-helpers-nextjs` package is deprecated — do not use it for new projects. |

**Auth pattern for Next.js App Router:**
- `createServerClient` (from `@supabase/ssr`) in middleware, Server Components, and Route Handlers
- `createBrowserClient` (from `@supabase/ssr`) in Client Components
- Middleware in `middleware.ts` at the root refreshes the session cookie on every request — this is required; skipping it breaks auth on navigation
- MFA (TOTP for `dispatcher`/`admin`) is configured in Supabase dashboard + enforced at login flow via `supabase.auth.mfa.*` API

**Confidence:** HIGH — `@supabase/ssr` replacing `auth-helpers-nextjs` is documented official guidance as of mid-2024.

---

### Database & Realtime

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| Supabase PostgreSQL | Managed (project-level) | Primary database | RLS is the data-isolation mechanism per PROJECT.md. PostgreSQL with Supabase RLS + row-level policies per role is the right choice. No ORM needed — Supabase JS client provides typed query builder. |
| Supabase Realtime | Built into `@supabase/supabase-js` | Live field status updates, dispatcher feed | The `channel()` + `on('postgres_changes', ...)` API handles the `trip_status_updates` subscription for dispatcher D3 view and driver issue alerts. 60-second latency target in PROJECT.md is achievable with Realtime — typical latency is sub-2 seconds. |
| Supabase CLI | Latest | DB migrations, type generation | `supabase gen types typescript` generates `database.types.ts` which eliminates manual type maintenance. Run as part of CI or after migrations. |

**Realtime channel pattern:**
```typescript
const channel = supabase
  .channel('trip_status_updates')
  .on(
    'postgres_changes',
    { event: 'INSERT', schema: 'public', table: 'trip_status_updates' },
    (payload) => handleStatusUpdate(payload.new)
  )
  .subscribe()
```

**Confidence:** HIGH — Supabase Realtime `postgres_changes` is the standard pattern; well-documented in official guides.

---

### Validation

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| Zod | 3.x | API input validation, form schema | PROJECT.md explicitly specifies Zod. Zod 3.x is the current stable version. Use in Route Handlers to validate request bodies before DB writes. Share schemas between client (form validation) and server (API validation) by placing them in `lib/schemas/`. Do NOT use Yup — Zod has better TypeScript inference and is the community standard as of 2024-2025. |

**Confidence:** HIGH — Zod 3.x is current stable; no v4 as of August 2025 training cutoff.

---

### UI Component Library

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| shadcn/ui | Latest (not versioned — copy-paste) | Base component system | shadcn/ui is the dominant choice in 2025 Next.js projects. Components are copied into your repo (not installed as a black-box package), so you own the code and can customize tap targets, colors, and accessibility. Built on Radix UI primitives + Tailwind CSS. Critical for the driver PWA: Button, Card, Badge, Dialog, Select components are all accessible, touch-friendly, and customizable to meet the 44px tap target requirement. |
| Radix UI | 1.x / 2.x (via shadcn) | Headless accessible primitives | Included transitively via shadcn/ui. Do not install raw Radix packages independently unless extending shadcn. |
| Tailwind CSS | 3.x | Utility-first styling | Standard companion to shadcn/ui. v3 (not v4) is what shadcn/ui is built against. Tailwind v4 exists but shadcn/ui compatibility is still catching up as of mid-2025 — stick with v3 for stability. |

**Do NOT use:** Material UI (MUI) — heavy bundle, harder to customize for mobile dispatch UX; Chakra UI — less momentum in 2025 Next.js ecosystem; Ant Design — enterprise-desktop feel, poor mobile ergonomics.

**Confidence:** HIGH for shadcn/ui + Tailwind v3. MEDIUM for Tailwind v4 caution (shadcn compatibility was in progress as of training cutoff).

---

### Forms

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| React Hook Form | 7.x | Form state management | Industry standard for React forms in 2025. Minimal re-renders (uncontrolled by default). Works with Server Actions in Next.js 15 via `useFormState` or direct `action` prop patterns. |
| `@hookform/resolvers` | 3.x | Zod integration for RHF | Connects Zod schema validation to React Hook Form. Use `zodResolver(schema)` as the resolver. This gives you unified validation — same Zod schema used for both client-side form validation and server-side API validation. |

**Confidence:** HIGH — RHF + Zod resolver is the established 2025 pattern.

---

### PWA Support

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| `next-pwa` | 5.x (via `@ducanh2912/next-pwa`) | Service Worker + PWA manifest | The original `next-pwa` (by shadowwalker) is largely unmaintained. The community fork `@ducanh2912/next-pwa` is the active maintained version as of 2024-2025. Handles service worker registration, offline caching strategy, and Web App Manifest generation. Required for the driver mobile app to be installable on iOS Safari and Android Chrome. |
| Web App Manifest | N/A (config file) | Installability on iOS/Android | Netlify serves the manifest statically. Set `display: "standalone"`, appropriate icons (at minimum 192x192 and 512x512 PNG), and `start_url` pointing to the driver dashboard root. |

**Important PWA constraints on Netlify:**
- Netlify supports PWA fully for static + SSR (via Netlify Functions). No special configuration needed beyond standard Next.js on Netlify adapter.
- Service Worker scope must be at the root — Next.js App Router places the SW correctly when `next-pwa` is configured.
- iOS Safari 16.4+ supports Web Push and service worker install prompts. For the PROJECT.md requirement (no push notifications, Realtime only), this is a non-issue — the PWA just needs to be installable and work offline-aware.
- Drivers keeping the app open during shift (per PROJECT.md) means Supabase Realtime WebSocket stays alive. This is the correct architecture given the no-push-notifications decision.

**Confidence:** MEDIUM — `@ducanh2912/next-pwa` recommendation is based on community activity as of training cutoff. Verify it is still the best option; `next-pwa` ecosystem has had maintenance instability.

---

### Deployment

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| Netlify | N/A | Hosting + serverless functions | PROJECT.md mandates Netlify. Next.js on Netlify is supported via the `@netlify/plugin-nextjs` adapter which handles Server Components, Route Handlers, and Middleware correctly. |
| `@netlify/plugin-nextjs` | Latest | Next.js adapter for Netlify | Required for App Router support on Netlify. Without it, Server Components and middleware will not work. Add to `netlify.toml`. |

**netlify.toml minimum config:**
```toml
[build]
  command = "npm run build"
  publish = ".next"

[[plugins]]
  package = "@netlify/plugin-nextjs"
```

**Confidence:** HIGH — Netlify's official Next.js plugin is well-documented and actively maintained.

---

### State Management

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| React Server Components + URL state | N/A | Server-driven state | For the dispatcher dashboard and requestor portal, most state lives in the database and is fetched server-side. Avoid client-side global state managers (Redux, Zustand) for data that can be a server fetch. |
| Zustand | 4.x | Client-side ephemeral state | Use only for genuinely local UI state (e.g., sidebar open/closed, active tab in driver app, optimistic status button state before Realtime confirms). Lightweight and composable. Do NOT use for auth state — Supabase session is the source of truth. |

**What NOT to use:** Redux — massive overhead for a solo-developer project of this scale; React Query / TanStack Query — adds complexity that Supabase's built-in client + Server Components pattern largely replaces for this use case. If data fetching complexity grows, TanStack Query is the right upgrade path.

**Confidence:** HIGH for the "keep it simple / RSC-first" approach; MEDIUM for Zustand specifically (vs. Jotai, which is equally valid).

---

### Notifications & Webhooks

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| n8n | Self-hosted or cloud | Webhook automation for dispatcher alerts | PROJECT.md specifies n8n for portal cancel alerts and issue_reported notifications. n8n webhook nodes receive POST from Supabase Database Webhooks (via pg_net extension) or from Next.js Route Handlers. |
| Supabase Database Webhooks | Built-in | Trigger n8n on DB events | For `issue_reported` status → dispatcher alert within 60 seconds, configure a Supabase Database Webhook on `trip_status_updates` INSERT where `status = 'issue_reported'` → POST to n8n webhook URL. This keeps the Next.js app stateless for notifications. |

**Confidence:** MEDIUM — n8n integration pattern with Supabase webhooks is standard, but the specific Supabase Database Webhook feature (pg_net) was in active development as of mid-2024. Verify it is fully GA on your Supabase project tier.

---

### Testing

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| Vitest | 1.x / 2.x | Unit + integration tests | Faster than Jest, native ESM support, compatible with Next.js. Use for testing Zod schemas, utility functions, and RLS policy test helpers. |
| Playwright | 1.x | E2E tests | Critical for the RLS role-switching test suite PROJECT.md requires. Playwright can authenticate as each role and assert data isolation. Also validates the PWA status button flow (sequential, no backward skipping). |

**Confidence:** MEDIUM — Vitest + Playwright is a strong 2025 pairing; Jest is also valid but Vitest is the emerging standard.

---

## Alternatives Considered

| Category | Recommended | Alternative | Why Not |
|----------|-------------|-------------|---------|
| Auth helpers | `@supabase/ssr` | `@supabase/auth-helpers-nextjs` | Deprecated — official Supabase guidance points to `@supabase/ssr` |
| Router | App Router | Pages Router | Pages Router is legacy; no Server Components; worse for this use case |
| UI Library | shadcn/ui + Tailwind | MUI, Chakra | Too heavy / wrong ergonomics for mobile dispatch use case |
| Validation | Zod | Yup, Valibot | Zod is community standard; better TS inference than Yup; Valibot is smaller but less ecosystem support |
| PWA | `@ducanh2912/next-pwa` | `next-pwa` (shadowwalker) | Original is unmaintained |
| Forms | React Hook Form | Formik | RHF has better performance and is the 2025 standard |
| State | Zustand (minimal) | Redux, Recoil | Redux is over-engineered for this project scale |
| Testing | Vitest + Playwright | Jest + Cypress | Vitest is faster; Playwright is more reliable for auth flows |
| Styling | Tailwind CSS v3 | Tailwind CSS v4 | shadcn/ui compatibility with v4 was still stabilizing as of mid-2025 |

---

## Installation

```bash
# Create Next.js 15 project with TypeScript and Tailwind
npx create-next-app@latest gotime --typescript --tailwind --app --src-dir --import-alias "@/*"

# Supabase client and SSR auth
npm install @supabase/supabase-js @supabase/ssr

# Validation
npm install zod

# Forms
npm install react-hook-form @hookform/resolvers

# UI components (shadcn/ui CLI — copies components into repo)
npx shadcn@latest init

# PWA
npm install @ducanh2912/next-pwa

# State
npm install zustand

# Dev dependencies
npm install -D typescript @types/node @types/react @types/react-dom

# Testing
npm install -D vitest @vitejs/plugin-react playwright @playwright/test

# Netlify
npm install -D @netlify/plugin-nextjs

# Supabase CLI (for type generation and migrations)
npm install -D supabase
```

---

## Key Integration Patterns

### Supabase Client Setup (App Router)

Three client variants are needed:

1. **`lib/supabase/server.ts`** — for Server Components and Route Handlers (uses `createServerClient` with `next/headers` cookies)
2. **`lib/supabase/client.ts`** — for Client Components (uses `createBrowserClient`)
3. **`middleware.ts`** — refresh session on every request (uses `createServerClient` with request/response cookie manipulation)

### RLS Role Enforcement

Do NOT rely on application-layer role checks as the sole guard. Every table must have RLS policies enabled. Application middleware is a secondary guard (redirect wrong-role users to their correct dashboard). RLS is the security boundary.

### Type Generation Workflow

```bash
npx supabase gen types typescript --project-id YOUR_PROJECT_ID > src/types/database.types.ts
```

Import `Database` type from this file and pass to `createClient<Database>()` for fully-typed query results.

### PWA Manifest Scope

The driver PWA should be scoped to `/driver` route group. Set `start_url: "/driver"` and `scope: "/driver"` in the manifest to avoid the entire app being treated as the PWA.

---

## Sources

- Training knowledge (cutoff August 2025) — covers Next.js 15, React 19, Supabase JS v2, `@supabase/ssr`, shadcn/ui, React Hook Form 7, Zod 3, Tailwind CSS 3
- Official packages referenced: `@supabase/supabase-js`, `@supabase/ssr`, `next-pwa` ecosystem, `@netlify/plugin-nextjs`, `shadcn/ui`, `@hookform/resolvers`
- Web search and WebFetch were unavailable during this session — version verification against live npm registry was not possible
- RECOMMENDATION: Before starting Sprint 1, run `npm outdated` after install and verify `@supabase/ssr` latest version at https://www.npmjs.com/package/@supabase/ssr and Supabase migration guide at https://supabase.com/docs/guides/auth/server-side/nextjs
