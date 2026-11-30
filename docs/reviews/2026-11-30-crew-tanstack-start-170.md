# Crew run `tanstack-start-170`: TanStack Start 1.131 → 1.170, Vite 6 → 8

- Date: 2026-11-30
- Spec: `docs/plans/2026-11-30-tanstack-start-vite8-upgrade.md` (rev 3, option A). Advisor log: `docs/reviews/2026-11-30-crew-tanstack-start-170-advisor.md`.
- Operator approval: "Let's go T1 and then T2" (option A).
- Baseline: `1a4d515` (`main` at T1 start). Production at start: `dpl_Bb7jyESVRNM3aDz2tbq35rKjL16a` (serving `28cc438`).
- Result: both tickets merged. **Production is unchanged until the operator promotes**, which needs gate 8 first.

## Tickets

| id | scope | PR | final SHA | merge commit | review | validator | fix rounds |
|---|---|---|---|---|---|---|---|
| T1 | Start 1.168.61, Vite 7, Nitro v2 adapter; routes moved to `createFileRoute(...)({ server })`; parity gate; CI builds the real Vercel artifact | #52 | `bbf8436` | `36cf1c8` | PASS (after 1 round) | PASS (after policy fix and stale-comment fix) | 2 (1 review, 1 hygiene) |
| T2 | Start 1.170.0, Vite 8.4, Nitro `3.0.261103-rc`, Node 24, vitest 5; compat plugin ported to h3 v2; route-map drift test; `/assets` fall-through | #54 | `14e31e1` | `ed684b3` | PASS (after 1 round) | PASS | 1 |

## Gates

- **Host checks:**
  - T1: lint, `tsc` 0, 542 tests, Vercel build and cache patch.
  - T2: lint, `tsc` 0, 592 tests (589 plus 3 skipped without Vercel output), Vercel build and cache patch, runtime `nodejs24.x`.
  - Both: one copy each of router-core, react-router and vite.
- **HTTP parity** against `1a4d515`, for both tickets: 345 paired requests, 0 diffs. That covers both stub modes, every method plus HEAD, OPTIONS and an unsupported method, path-spelling and trailing-slash variants, and the SSR deep link.
- **Bundle:** no `jsxDEV`, devtools, server modules or secret names, in both the normal and the `NODE_ENV=development` build.
- **Gate 7 (preview, built-in browser):**
  - T1 (`gymmie-86ro0860d`) and T2 (`gymmie-prhiulllm`) both PASS.
  - Logged out: headers match the production capture.
  - Logged in: the operator's Google login; workout-set methods and session GET are identical to production.
  - Logout returns 401 with cookies cleared.
  - Details are in the PR comments.
- **Gate 8 (promotion):** not run. It is the operator's step on the deployment being promoted.

## Accepted deviations and decisions

- **`/exercises` SSR when the catalog is down:** 500 (baseline 200), with the same markup. Operator-delegated accept.
- **T1 only, paths no client sends:**
  - `GET /api/` and `/api/nope/` give 307 (baseline 404);
  - `HEAD /api/equipment-types/?a=1` gives 404 (baseline 307);
  - a malformed percent-escape gives 400 (baseline 500).
- **T2 unrequested bump:** vitest and coverage-v8 to 5.1.2, required by Start 1.170's plugin (`defineCacheKeyGenerator`, peer `^5.1.1`).
- **T2:** `src/lib/env.ts` is marked side-effect-free for Rolldown, which drops the env-name list from the client chunk. The reviewer verified no server code follows.

## Deviations from the spec's gate 7

- **Authenticated parity:** validation-only probes (400 before any DB access) replaced the spec's throwaway session create and delete. The preview shares the production Supabase project, so this avoided writes and gave the same auth and dispatch coverage.
- **Callback capture:** Google OAuth returns to `/?code=` (client-side exchange) on both production and preview. `/auth/callback` is not on the live login path, so the parity matrix covers it instead.
- **Config fix outside the code:** the Supabase Auth redirect URL `https://gymmie-*-elkc-team.vercel.app` had no path, so previews always fell back to the production Site URL. The operator changed it to `.../**`, and previews can now log in.

## Unresolved and follow-ups

- **Gate 8 and promotion (operator).** Recommended order: promote T1 (`gymmie-hjo1ucptp`), then T2 (the `ed684b3` build). T2's rollback target is T1 if T1 was promoted, otherwise `dpl_Bb7j…`.
- **T2 reviewer should-fix (not done):** `tests/routes/vercel-function.test.ts` tests whatever `.vercel/output` exists locally, so a stale build tests old code. Gate it on a fresh build, or note it in the file header.
- **Dependabot:** #35 (Vite 8.3.5) closed as superseded; #53 (minor-and-patch, 17 updates) recreated on the new `main`. Heads-up: #53 includes `@supabase/ssr` 0.5.2 → 0.12.7. That is auth-adjacent, and a "minor" bump in 0.x semver can break, yet the `automerge` job treats it as minor. #33 (TypeScript 7) is left for later.
- **Crew-script defects** (Odin memory candidate `crew-validate-relative-paths-and-env-prefix`): `codex-validate` needs absolute paths, and policy check commands can't carry env prefixes.

## Cost table

Budgets: T1 90 min, T2 60 min (builder wall time).

| ticket | role | model | SHA | minutes | tokens | outcome |
|---|---|---|---|---|---|---|
| T1 | coder | claude-sonnet-5-5 | `59a561b` | 26.3 | 227,223 | pass |
| T1 | reviewer | claude-fable-5-2 | `59a561b` | 4.8 | 116,387 | pass (5 should-fix → round 1) |
| T1 | coder fix 1 | claude-sonnet-5-5 | `3060c8e` | n/a (same agent) | n/a | pass |
| T1 | reviewer | claude-fable-5-2 | `3060c8e` | 2.2 | 138,862 | pass |
| T1 | validator | codex (gpt-6.2-sol) | `3060c8e` | n/a | n/a | fail: policy env-prefix (config) and stale comments (hygiene) |
| T1 | coder fix 2 | claude-sonnet-5-5 | `bbf8436` | small | n/a | pass (comment-only) |
| T1 | validator | codex (gpt-6.2-sol) | `bbf8436` | n/a | n/a | pass |
| T2 | coder | claude-sonnet-5-5 | `ceea964` | 16.8 | 184,681 | pass |
| T2 | reviewer | claude-fable-5-2 | `ceea964` | 9.5 | 109,914 | **fail** (missing-asset on the function) |
| T2 | validator | codex (gpt-6.2-sol) | `ceea964` | n/a | n/a | pass |
| T2 | coder fix 1 | claude-sonnet-5-5 | `14e31e1` | 6.5 | 213,415 (cumulative) | pass |
| T2 | reviewer | claude-fable-5-2 | `14e31e1` | 3.6 | 120,841 | pass |
| T2 | validator | codex (gpt-6.2-sol) | `14e31e1` | n/a | n/a | pass |
| spec | advisor | codex (gpt-6.2-sol) | n/a | n/a | n/a | 3 rounds, all REVISE, all addressed |

**Budget against actual (builder time):** T1 about 26 min plus 2 fix rounds, against 90 min budgeted. T2 about 23 min, against 60.

**Routing lesson:** lane-coder (Sonnet) was the right builder for both tickets. The one real defect was caught by the reviewer calling the built Vercel function, not by the config-level tests; keep a function-level check for deploy-path tickets.
