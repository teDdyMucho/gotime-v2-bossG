---
phase: 2
slug: requestor-portal
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-04-14
---

# Phase 2 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Playwright 1.x (installed and configured from Phase 1) |
| **Config file** | `playwright.config.ts` (exists) |
| **Quick run command** | `npx playwright test playwright/tests/portal.spec.ts` |
| **Full suite command** | `npx playwright test` |
| **Estimated runtime** | ~30 seconds |

---

## Sampling Rate

- **After every task commit:** Run `npx playwright test playwright/tests/portal.spec.ts`
- **After every plan wave:** Run `npx playwright test` (full suite including Phase 1 tests)
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 30 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 2-01-01 | 01 | 0 | — | infra | `npx playwright test playwright/tests/portal.spec.ts` | ❌ W0 | ⬜ pending |
| 2-01-02 | 01 | 0 | — | migration | `npx supabase db diff` | ❌ W0 | ⬜ pending |
| 2-02-01 | 02 | 1 | AUTH-05 | E2E | `npx playwright test playwright/tests/portal.spec.ts --grep provisioning` | ❌ W0 | ⬜ pending |
| 2-02-02 | 02 | 1 | AUTH-06 | E2E | `npx playwright test playwright/tests/portal.spec.ts --grep invite-flow` | ❌ W0 | ⬜ pending |
| 2-03-01 | 03 | 1 | PORTAL-01,02,06,07 | E2E | `npx playwright test playwright/tests/portal.spec.ts --grep "my-trips\|trip-detail\|declined"` | ❌ W0 | ⬜ pending |
| 2-04-01 | 04 | 2 | PORTAL-03,04,05 | E2E | `npx playwright test playwright/tests/portal.spec.ts --grep "submit\|duplicate\|confirmation"` | ❌ W0 | ⬜ pending |
| 2-05-01 | 05 | 2 | PORTAL-08,09,NOTIF-01,03,04 | E2E | `npx playwright test playwright/tests/portal.spec.ts --grep "cancel\|webhook"` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `playwright/tests/portal.spec.ts` — stub file covering all PORTAL-01 through PORTAL-10, AUTH-05, AUTH-06, NOTIF-01, NOTIF-03, NOTIF-04 (tests skip gracefully until Wave 1+)
- [ ] `supabase/migrations/0002_portal_cancel_reason.sql` — adds `cancel_reason TEXT` to `trip_requests`
- [ ] `src/lib/supabase/admin.ts` — `createAdminClient()` factory using service role key
- [ ] `.env.local` updated — `N8N_PORTAL_TRIP_WEBHOOK`, `N8N_CANCEL_WEBHOOK`, `NEXT_PUBLIC_APP_URL` vars documented

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Actual invite email received in inbox | AUTH-06 | Playwright cannot access email inbox | Send test invite to real email; verify link format and expiry |
| n8n workflow triggers correctly | NOTIF-01, NOTIF-03 | n8n is external; `page.route()` mocks don't validate n8n config | Manually trigger cancel + submit in staging; check n8n execution log |
| Declined trip text is generic (no verbatim notes) | PORTAL-07 | Requires dispatcher to set internal_notes + decline in test data | Manual: dispatcher sets decline_reason in DB; verify portal shows generic text |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 30s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
