# Research Summary

**Project:** Go Time Transportation — Three-Dashboard Dispatch System
**Domain:** Non-Emergency Medical Transportation (NEMT) dispatch — multi-role PWA with Realtime
**Researched:** 2026-04-13
**Confidence:** HIGH (stack patterns well-established; NEMT domain from training knowledge)

---

## Executive Summary

Go Time Transportation is a medical transportation dispatch system that replaces phone-based coordination with three self-service dashboards: a Requestor Portal for healthcare contacts, an enhanced Dispatcher Dashboard with real-time field visibility, and a Driver PWA for field status updates. Expert implementations in this domain (RouteGenie, Tobi Cloud, TripMaster) follow a strict dependency order: auth and data isolation must be airtight before any UI is built, because a data leak in a healthcare-adjacent system is a serious operational and regulatory risk. The correct build order is: auth + RLS foundation, then Requestor Portal, then Dispatcher Dashboard, then Driver PWA — each phase depending on the previous being stable.

The recommended approach is a single Next.js 15 App Router application (not three separate apps) using Supabase for auth, PostgreSQL, RLS, and Realtime. Route Groups (portal, dispatcher, driver, admin) cleanly scope each dashboard in one codebase — essential for a solo developer. RLS policies — not application-layer checks — are the security boundary. Supabase Realtime (postgres_changes) handles live field status and issue alerts without push notifications. n8n handles outbound webhook notifications as a fire-and-forget sidecar, keeping the Next.js app stateless for notifications.

The primary risks are security-correctness (RLS policies with subtle gaps are silent data leaks), iOS PWA reliability (WebSocket reconnection after backgrounding), and Netlify function timeout when calling external services. All three risks are preventable with patterns established in Phase 1 — before any feature work begins. MFA enforcement, service role key isolation, and the @supabase/ssr cookie refresh pattern are non-negotiable foundations.

---

## Key Findings

### Confirmed Stack

The stack is Next.js 15 (App Router) + React 19 + TypeScript + Supabase (@supabase/supabase-js v2 + @supabase/ssr) + shadcn/ui + Tailwind CSS v3 + React Hook Form 7 + Zod 3 + Zustand 4, deployed to Netlify via @netlify/plugin-nextjs.

**Core technologies with rationale:**
- **Next.js 15 (App Router):** Route Groups scope dashboards, Server Components reduce bundle, middleware enforces auth on every request — one repo for all four roles
- **@supabase/ssr (not auth-helpers-nextjs):** The old package is deprecated; mixing patterns causes intermittent auth failures mid-shift — use exclusively
- **Supabase Realtime (postgres_changes):** Sub-2-second latency; meets 60-second issue alert requirement; no push notifications needed
- **Zod 3:** Shared validation between client forms and server API handlers — prevents runtime type surprises across four roles
- **shadcn/ui + Tailwind CSS v3:** Full code control for 44px tap target customization; do NOT use Tailwind v4 (shadcn compatibility was unstable as of research cutoff)
- **@ducanh2912/next-pwa:** Community-maintained fork of unmaintained next-pwa — MEDIUM confidence, verify before Phase 5
- **Vitest + Playwright:** Playwright is essential for role-switching RLS test suite; run after every schema migration
- **@netlify/plugin-nextjs:** Required — without it, middleware and Server Components do not work on Netlify

**Key versions to pin:**

| Package | Version | Critical Note |
|---------|---------|--------------|
| Next.js | 15.x | App Router required |
| React | 19.x | Bundled with Next.js 15 |
| TypeScript | 5.x | Required |
| @supabase/supabase-js | 2.x (latest) | Do NOT use v1 patterns |
| @supabase/ssr | 0.x (latest) | Replaces deprecated auth-helpers-nextjs |
| Zod | 3.x | No v4 as of August 2025 |
| React Hook Form | 7.x | With @hookform/resolvers 3.x |
| Tailwind CSS | **3.x** | Do NOT use v4 — shadcn/ui incompatible |
| @ducanh2912/next-pwa | 5.x | MEDIUM confidence — verify still active |
| Zustand | 4.x | Minimal use — ephemeral UI state only |
| Playwright | 1.x | E2E + role-switching RLS tests |
| @netlify/plugin-nextjs | Latest | Required for App Router on Netlify |

**Version alert:** Verify @supabase/ssr and @ducanh2912/next-pwa current patch versions against npm before first install. Live npm registry was not checked during research.
### Table Stakes Features (Must-Haves Confirmed by Research)

**Requestor Portal:**
- Trip submission form: client, date/time, pickup/dropoff, mobility level, urgency, notes
- My Trips list: own submissions only, sorted by date descending, with status badges
- Self-service cancel with reason code (triggers n8n alert to dispatcher)
- Generic decline message display — NOT verbatim dispatcher notes (HIPAA-adjacent)
- Duplicate warning on same client + same date (soft warning, not hard block)
- First-login via Supabase invite email (no self-registration)
- Submission confirmation with trip ID reference number

**Dispatcher Dashboard:**
- Unified trip queue with status/date/urgency filters
- Single-action Approve and Assign flow (one modal, not two screens — key differentiator vs competitors)
- Trip reassignment with assignment history preserved
- Live field status view via Supabase Realtime (60-second issue alert target)
- Cancel-by-requestor alert via n8n webhook
- Driver roster CRUD (admin role)
- Activity feed of last 10 field status updates

**Driver PWA:**
- Today trips list — own assigned trips only, sorted by pickup time
- Sequential status flow: On the way, Arrived, Complete (no backward skipping, 44px+ tap targets)
- Navigation deep-links to pickup (immediately) and dropoff (after Arrived)
- Issue reporting: structured type dropdown + optional note, fires as issue_reported status
- Shift start/end declaration
- Graceful Realtime disconnect UI with reconnect on visibilitychange

**Auth/Security (all roles):**
- Four Supabase Auth roles: requestor, dispatcher, dispatch_team, admin
- RLS on all tables — data isolation at DB layer, not UI layer alone
- TOTP MFA enforced server-side (AAL2 check) for dispatcher and admin
- No PHI in URL parameters

**Confirmed deferrals (post-launch):** GPS tracking, recurring trips, reporting/analytics, automated route optimization, patient signature capture, SMS appointment reminders to patients, multi-tenant SaaS architecture.

### Top Architectural Decisions Confirmed by Research

1. **Single Next.js app with Route Groups** — not three separate deployments. One repo for all four roles; right call for a solo developer.
2. **All writes through API route handlers, never direct client Supabase writes** — enforces Zod validation, audit logging, and n8n webhook triggers consistently.
3. **Role in app_metadata.role (JWT claim), not a users table column** — no DB round-trip in middleware; tamper-proof; read via stable auth.user_role() helper in all RLS policies.
4. **Triple-layer defense for routing security** — middleware redirect (UX gate), server layout re-verification (secondary gate), RLS (data backstop). All three required.
5. **n8n always fire-and-forget** — DB write first, return response to client, then trigger n8n without awaiting. n8n failure must not block user operations.
6. **Realtime as a separate phase layered on top of working non-Realtime dispatcher views** — isolates subscription debugging from data logic debugging.
7. **Service worker: NetworkOnly for /api/* or no service worker at all** — default Workbox caching causes stale trip data; manifest.json alone provides PWA installability on Android.

### Top Pitfalls Most Critical to Address

**Phase 1 — address before any feature work:**

1. **RLS using users table subquery instead of JWT claims (Pitfall 1):** SELECT role FROM users WHERE id = auth.uid() in policies causes N subqueries per row and null-result security gaps. Define auth.user_role() helper reading from app_metadata, use it in every policy. Phase: schema setup.

2. **Missing trip ownership check on trip_status_updates INSERT (Pitfall 12):** Role check alone insufficient. INSERT policy must include EXISTS check against trip_assignments for active assignment. Otherwise any driver can corrupt another driver trip record. Phase: schema + RLS.

3. **@supabase/ssr middleware not refreshing session cookie (Pitfall 4):** Without await supabase.auth.getUser() on every request in middleware, access tokens expire after 1 hour causing 401s mid-shift. Copy the canonical middleware pattern exactly. Phase: auth foundation.

4. **Multi-role routing enforced only client-side (Pitfall 9):** Client-side redirects are UX, not security. Apply triple-layer defense: middleware role check, server layout re-verification, RLS backstop. Phase: routing foundation.

**Phase 2 — Requestor Portal:**

5. **Service role key missing or exposed for account provisioning (Pitfall 6):** inviteUserByEmail() requires the service role key (no NEXT_PUBLIC_ prefix). Create a separate createServiceClient() factory; never import it in Client Components. Phase: provisioning route.

6. **Per-facility vs per-person RLS gap (Pitfall 5):** A naive requestor_account_id = auth.uid() policy breaks for shared facility accounts. Add account_type enum; write branching RLS policies. Confirm visibility scope with product owner before writing the policy. Phase: requestor portal schema.

**Phase 5 — Driver PWA:**

7. **iOS PWA WebSocket dropped on app background (Pitfall 11):** Safari suspends execution when driver switches apps; Realtime WebSocket severs and does not auto-reconnect. Add visibilitychange handler to re-subscribe and fetch latest REST state. Display Live/Reconnecting indicator. Cannot validate without a real iPhone. Phase: Driver PWA.

**Every phase that calls external services:**

8. **n8n webhook called synchronously + Netlify 10-second timeout (Pitfalls 17 + 10):** Awaiting n8n on free tier causes 504s and partial writes. Fire-and-forget is mandatory from day one.
---

## Implications for Roadmap

Research confirms the dependency order from ARCHITECTURE.md.

### Phase 1: Auth, RLS, and Routing Foundation
**Rationale:** Nothing else is safe to build until data isolation is proven correct. RLS bugs are silent — they do not error, they leak data.
**Delivers:** All tables + RLS policies; Next.js scaffold with middleware, route groups, login page; role-switching Playwright test suite passing.
**Must address:** Pitfalls 1, 2, 4, 6, 9, 12
**Research flag:** Standard patterns. Playwright role-switching tests are the phase completion gate.

### Phase 2: Requestor Portal
**Rationale:** External-facing hypothesis — does self-service submission reduce phone calls? Depends only on Phase 1 being stable.
**Delivers:** Trip submission, My Trips, cancel flow, duplicate warning, decline display, account provisioning via invite email.
**Must address:** Pitfalls 5, 6, 10, 13, 17, 19
**Research flag:** Standard patterns — no additional research needed.

### Phase 3: Dispatcher Dashboard (Non-Realtime)
**Rationale:** Build core workflow without Realtime first. Isolates Realtime complexity to Phase 4.
**Delivers:** Trip queue, Approve and Assign, trip reassignment, driver CRUD, assignment history.
**Must address:** Pitfall 9 (server layout re-verification in dispatcher layout)
**Research flag:** Standard patterns — no additional research needed.

### Phase 4: Realtime Layer
**Rationale:** Layer Supabase Realtime on top of a working dispatcher dashboard. Building Realtime concurrently adds debugging noise.
**Delivers:** Live field status view, activity feed, real-time issue alerts, driver notes in dispatcher trip detail.
**Must address:** Pitfalls 3 (channel cleanup in shared hook), 8 (channel filter is not a security control)
**Research flag:** Standard patterns — postgres_changes is well-documented.

### Phase 5: Driver PWA
**Rationale:** Depends on dispatcher assignment (Phase 3) and verified Realtime (Phase 4). Drivers always have real assigned trips to test against.
**Delivers:** Today trips, status flow, navigation deep-links, issue reporting, shift declaration, PWA manifest + installability.
**Must address:** Pitfalls 7 (service worker caching), 11 (iOS WebSocket drop), 18 (Google Maps iOS fallback)
**Research flag:** iOS Safari PWA requires real-device testing. Required: install PWA on iPhone, lock screen 2 min, verify Realtime reconnects.

### Phase 6: Auth Hardening
**Rationale:** MFA gates login flows — adding mid-development disrupts all testing.
**Delivers:** TOTP MFA enforcement for dispatcher/admin (AAL2 server-side), MFA enrollment UI, resend invite UI, final Playwright sign-off.
**Must address:** Pitfall 14 (TOTP enforced server-side, not client-side only)
**Research flag:** Standard patterns — Supabase AAL2 is documented.

### Phase Ordering Rationale

- Strict dependency chain: Phases 1 through 6. No phase can be safely reordered.
- RLS before UI: silent RLS gaps require retrofitting all role paths if discovered late.
- Non-Realtime before Realtime: isolates subscription debugging from data logic.
- Driver PWA last: always has real assigned trip data to test against.
- MFA last: prevents auth disruption during development of all other phases.

### Research Flags

Needing hands-on device testing (cannot be validated by documentation):
- **Phase 5 (Driver PWA):** iOS Safari WebSocket, PWA installability, Apple Maps fallback require real iPhone testing.

Standard patterns (no additional research needed):
- **Phases 1 through 4, Phase 6:** All patterns are canonical and well-documented.
---

## Key Open Questions

1. **Supabase pg_net (Database Webhooks) availability** — Before Phase 4. Check: Supabase Dashboard, Database, Extensions. If not GA, use Next.js API route to n8n exclusively.
2. **@ducanh2912/next-pwa current maintenance status** — Before Phase 5. Run: npm info @ducanh2912/next-pwa. If abandoned, evaluate Serwist directly.
3. **Netlify plan function timeout** — Before Phase 2. Free/Starter: 10 seconds. Pro: 26 seconds. Invite flow must complete under 8 seconds on free tier.
4. **Per-facility account visibility scope** — Before Phase 2. Confirm with product owner: do all nurses sharing a facility account see all trips, or only their own? Document in PROJECT.md before writing the RLS policy.
5. **TOTP MFA for dispatch_team (SMS OTP)** — Before Phase 6. Confirm Twilio-compatible provider is configured in Supabase, or document that drivers use email + password only.
6. **HIPAA BAA requirement** — Before external portal launch. Flag for legal review if Go Time processes PHI as a business associate.

---

## Findings That Refine PROJECT.md

| PROJECT.md Decision | Research Finding | Action |
|---------------------|-----------------|--------|
| PWA over React Native | Confirmed correct for solo dev + Netlify | No change |
| Supabase Realtime (no push) | Confirmed — iOS backgrounding drops WebSocket | Add visibilitychange reconnect handler to Driver PWA scope |
| RLS as primary data isolation | Confirmed — triple-layer defense required | Add middleware role check + server layout re-verification to scope |
| Tailwind CSS version unspecified | Research: pin to v3, not v4 | Refinement: explicitly use Tailwind v3 |
| Per-person AND per-facility accounts | Confirmed; RLS must branch on account_type | Refinement: add account_type enum; two SELECT policies |
| Generic decline reason | Confirmed HIPAA-adjacent concern | Refinement: schema needs internal_notes separate from public_decline_reason |
| n8n for notifications | Confirmed; must be fire-and-forget | Refinement: enforce async pattern in all n8n calls from day one |
| Simple driver dropdown | Confirmed — select element is correct at this scale | No change |
| Build from scratch | Confirmed — no legacy integration concerns | No change |

---

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | All core packages stable as of August 2025. @ducanh2912/next-pwa is MEDIUM — verify before Phase 5. |
| Features | HIGH | NEMT table stakes well-understood. Anti-features list correctly defers scope creep. |
| Architecture | HIGH | Next.js App Router + Supabase SSR patterns are canonical and well-documented. |
| Pitfalls | HIGH (RLS/Auth) / MEDIUM (iOS PWA) | RLS and SSR pitfalls are exact documented behaviors. iOS Safari WebSocket requires device testing. |

**Overall confidence:** HIGH

### Gaps to Address

- **Live npm versions:** Run npm outdated after initial install; check @supabase/ssr changelog for changes since August 2025.
- **iOS device testing:** Required Phase 5 acceptance criterion — install PWA on real iPhone, test WebSocket reconnect after backgrounding.
- **Supabase pg_net GA status:** Check before Phase 4 n8n integration design.
- **HIPAA BAA:** Flag for legal review before external portal launch with healthcare organizations.

---

## Sources

### Primary (HIGH confidence)
- Supabase SSR docs — @supabase/ssr cookie adapter, middleware session refresh, app_metadata.role JWT claim, MFA AAL2, invite flow
- Next.js App Router docs — Route Groups, middleware matcher, Edge runtime behavior
- Supabase Realtime docs — postgres_changes event type, channel lifecycle, RLS on Realtime
- @netlify/plugin-nextjs docs — App Router support requirements on Netlify

### Secondary (MEDIUM confidence)
- NEMT ecosystem (Tobi Cloud, RouteGenie, TripMaster, TripsPlus, Kinetik, Veyo, MTM) — training knowledge through August 2025
- @ducanh2912/next-pwa — verify maintenance status before use
- Netlify function timeout values — verify against current plan docs
- iOS Safari PWA WebSocket behavior — accurate as of iOS 17; test on device for current version

### Research constraints
WebSearch and WebFetch were unavailable during all four research sessions. All findings are from training knowledge (cutoff August 2025). Verify current package versions on npm before pinning.

---

*Research completed: 2026-04-13*
*Ready for roadmap: yes*