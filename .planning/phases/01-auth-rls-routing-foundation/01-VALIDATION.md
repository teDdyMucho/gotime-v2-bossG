---
phase: 1
slug: auth-rls-routing-foundation
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-04-13
---

# Phase 1 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Playwright 1.x |
| **Config file** | `playwright.config.ts` (Wave 0 — does not exist yet) |
| **Quick run command** | `npx playwright test --project=chromium tests/rls-role-switching.spec.ts` |
| **Full suite command** | `npx playwright test` |
| **Estimated runtime** | ~60 seconds (Chromium only, storageState reuse) |

---

## Sampling Rate

- **After every task commit:** Run `npx playwright test --project=chromium tests/rls-role-switching.spec.ts`
- **After every plan wave:** Run `npx playwright test`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** ~60 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 1-W0-setup | Wave 0 | 0 | AUTH-01..09, DB-01..09 | E2E infra | `npx playwright test --list` | ❌ W0 | ⬜ pending |
| 1-DB-helper | DB plan | 1 | AUTH-02, DB-09 | SQL smoke | `npx playwright test tests/rls-role-switching.spec.ts` | ❌ W0 | ⬜ pending |
| 1-DB-tables | DB plan | 1 | DB-01,02,03,04,05,06 | E2E | `npx playwright test tests/rls-role-switching.spec.ts` | ❌ W0 | ⬜ pending |
| 1-DB-rls | DB plan | 1 | AUTH-01, DB-01..04, DB-08 | E2E | `npx playwright test tests/rls-role-switching.spec.ts` | ❌ W0 | ⬜ pending |
| 1-DB-realtime | DB plan | 1 | DB-07 | E2E (two-tab) | `npx playwright test tests/realtime-smoke.spec.ts` | ❌ W0 | ⬜ pending |
| 1-DB-ownership | DB plan | 1 | DB-08 | E2E (negative) | `npx playwright test tests/rls-ownership.spec.ts` | ❌ W0 | ⬜ pending |
| 1-MW-scaffold | Middleware plan | 2 | AUTH-03, AUTH-04 | E2E | `npx playwright test tests/rls-role-switching.spec.ts` | ❌ W0 | ⬜ pending |
| 1-ROUTING | Routing plan | 2 | AUTH-04 | E2E | `npx playwright test tests/rls-role-switching.spec.ts` | ❌ W0 | ⬜ pending |
| 1-RLS-suite | Test plan | 3 | AUTH-09 | E2E (all role pairs) | `npx playwright test tests/rls-role-switching.spec.ts` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `playwright.config.ts` — defines setup project, storageState paths, chromium config
- [ ] `playwright/auth.setup.ts` — authenticates all four roles, writes `.auth/requestor.json`, `.auth/dispatcher.json`, `.auth/dispatch_team.json`, `.auth/admin.json`
- [ ] `playwright/tests/rls-role-switching.spec.ts` — covers AUTH-02, AUTH-04, AUTH-09, DB-01, DB-02, DB-03 (role isolation, cross-role data access denied)
- [ ] `playwright/tests/rls-ownership.spec.ts` — covers DB-08 (driver cannot INSERT status for unassigned trip)
- [ ] `playwright/tests/realtime-smoke.spec.ts` — covers DB-04, DB-07 (Realtime enabled, postgres_changes fires)
- [ ] `playwright/.auth/.gitkeep` + `.gitignore` entry for `playwright/.auth/*.json`
- [ ] `.env.test` — TEST_REQUESTOR_EMAIL/PASSWORD, TEST_DISPATCHER_EMAIL/PASSWORD, TEST_DISPATCH_TEAM_EMAIL/PASSWORD, TEST_ADMIN_EMAIL/PASSWORD
- [ ] `npm install -D playwright @playwright/test && npx playwright install chromium`

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Session active >1 hour does not 401 | AUTH-03 | Requires time-based test (or JWT TTL reduction) | In Supabase dashboard, temporarily reduce JWT expiry to 60s. Log in as dispatcher. Wait 60s. Perform an authenticated action. Confirm no 401. Restore TTL. |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 60s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
