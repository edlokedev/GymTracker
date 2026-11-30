# Spec: TanStack Start 1.131 → 1.170, Vite 6 → 8 (crew run `tanstack-start-170`)

- Date: 2026-11-30
- Status: **approved 2026-11-30, option A** (operator: "Let's go T1 and then T2"). Rev 3, the final draft after 3 Codex advisor rounds. Each round returned REVISE; round 3's five points are applied here. The log is in `docs/reviews/2026-11-30-crew-tanstack-start-170-advisor.md`. **Shipped 2026-11-30:** T1 #52 (`36cf1c8`), T2 #54 (`ed684b3`); production promotion pending (operator, after gate 8). Run archive: `docs/reviews/2026-11-30-crew-tanstack-start-170.md`.
- Sources:
  - TanStack migration guide (`migrate-from-release-candidate.md`): Nitro v2 adapter removed at 1.169.
  - Start 1.168.61 and 1.170 manifests, and npm registry data.
  - Vercel KB "Nitro Vite plugin", and Nitro `v3.0.261103-rc` manifest and Vercel preset.
  - Vite 6, 7 and 8 build-target docs, Vercel Instant Rollback, and GHSA-qx66-fv34-fjm8 (affects Start ≥1.143.12, not today's 1.131.50).

## Goal chain

- **Serves:** the Odin autonomy-tiers goal. Dependencies stay current without the operator driving it, and Dependabot's `tanstack` group and Vite majors stop failing CI (`memory/decisions/autonomy-tiers.md`).
- **Spec goal:** move gymmie to the current TanStack Start line and Vite 8 with **no behaviour change**: same paths, methods, status, bodies, headers, cookies and browser floor. CI then builds and inspects the real deploy artifact, so later bumps can be ordinary Dependabot PRs. TypeScript 7 is a later, separate run.

## Shape: T1 is release-candidate-free and shippable on its own; T2 is the operator decision

- **T1:** Start 1.168.61 (still Start's release-candidate line) on Vite 7, with the **experimental** Nitro v2 adapter (`@tanstack/nitro-v2-vite-plugin` 1.155.2, peer vite >=7). It runs on the same Nitro v2 engine gymmie uses today and avoids the Nitro 3 RC. Its Vercel build must be proven (gates below).
- **T2:** Start 1.170 on Vite 8, with **Nitro 3 RC** (`nitro/vite`, pinned to an exact version). This is required because 1.169 removed the v2 adapter and requires Vite 8. Vercel's KB documents this integration, and Nitro 3 declares Vite 7 and 8 support.

### Operator decision (asked at spec approval, so T2 can follow T1 without another stop)

- **A (recommended): T1, then T2.** This reaches Start 1.170 and Vite 8, with Nitro 3 RC in production. The recommended order is for the operator to promote T1 once its gates pass and before T2 is promoted. The T1 production deployment then becomes T2's Instant Rollback target. If T1 is never promoted, T2's rollback target is the original production deployment.
- **B: T1 only.** Start 1.168.61 with the experimental Nitro v2 adapter on Vite 7, avoiding the Nitro 3 RC. Vite 8 and Start 1.169+ wait for a stable Nitro 3 release. Dependabot's `tanstack` group then needs an ignore rule for `>=1.169`, and Vite needs one for `>=8`.
- **C: neither.** Defer the migration and keep Start 1.131 and Vite 6. The `tanstack` group and Vite 8 PRs keep failing, and the gap grows. No known advisory affects 1.131.50.

## Exact versions (resolved 2026-11-30; the lane must re-verify with `npm view` and record the final set in the PR)

| package | today | T1 | T2 |
|---|---|---|---|
| `@tanstack/react-start` | ^1.131.7 (1.131.50) | `1.168.61` | latest 1.170.x |
| `@tanstack/react-router` | ^1.130.2 | `1.170.42` (Start 1.168.61's own dependency) | same as Start 1.170's dependency |
| `@tanstack/router-plugin` | ^1.121.2 | drop as a direct dependency if Start's plugin core provides it; otherwise pin the version that Start's plugin core resolves | same rule |
| `@tanstack/react-router-ssr-query` | ^1.131.7 | newest whose peer accepts Router 1.170.42 (needs Router >=1.170.33, Query >=5.102.0) | same rule |
| `@tanstack/react-router-devtools` | ^1.131.5 | newest whose `router-core` peer accepts the resolved core | same rule |
| `@tanstack/react-devtools` | ^0.2.2 | `^0.10.15` | same |
| `@tanstack/react-query` / `-devtools` | ^5.101.2 | the range already covers it; lockfile ≥5.102.0 | same |
| `vite` | ^6.3.5 | latest 7.x | latest 8.x |
| `@vitejs/plugin-react` | 4.7.0 | 4.7.0 (supports 7) | ^5.2 |
| Nitro | `nitropack` 2.14 (bundled path) | `@tanstack/nitro-v2-vite-plugin` 1.155.2 | `nitro` exact RC pin; remove the v2 adapter |

Single-copy acceptance: the resolved graph has exactly one `@tanstack/router-core`, one `@tanstack/react-router` and one `vite`. No unrelated dependency bumps.

## T1 work

- **Server routes:** migrate the 17 modules (16 `src/routes/api.*.ts` plus `src/routes/auth.callback.tsx`) to `export const Route = createFileRoute('/path')({ server: { handlers: {...} } })`. Method maps move unchanged, and every bare handler export stays.
- **Types:** generate the route tree first, then typecheck. Make only the edits `tsc` demonstrably requires, and keep params adaptation at the route boundary. Candidates, touched only if flagged:
  - `__root.tsx` or the GlobalErrorBoundary file;
  - `define-*-route.ts`;
  - `src/app/devtools/index.tsx` (`TanStackDevtools`);
  - `exercise-catalog.ts:169`.
- **`vite.config.ts`:**
  - `tsr` → `router`, keeping `routeFileIgnorePattern`;
  - remove `target` and `customViteReactPlugin`;
  - add the v2 adapter, with its preset taken from `SERVER_PRESET` (`vercel` or `node-server`);
  - confirm Vitest still works with the shared config;
  - **pin `build.target` to Vite 6's effective default** (`['es2020', 'edge88', 'firefox78', 'chrome87', 'safari14']`, or the exact list the Vite 6 docs give), so the browser floor never moves in T1 or T2.
- **Asset caching:** trace the hashed JS and CSS URLs from built HTML to the emitted Vercel output. Prefer the preset's native cache configuration if it gives `immutable` to hashed assets only; otherwise update `scripts/patch-vercel-cache.js` and its test. Either way, the patch step must **fail** when its route matches nothing.
- **Node:** set `engines.node` in `package.json` and `actions/setup-node` in CI to the Node version the Vercel project runs today (read from the current deployment), unless T1's adapter needs more.
- **CI (`ci.yml`):**
  1. frozen install;
  2. the real deploy build (the same command as `vercel.json` `buildCommand`);
  3. inspect the function metadata (`.vercel/output/functions/**/.vc-config.json`: runtime and handler exist);
  4. `git diff --exit-code src/routeTree.gen.ts`;
  5. lint;
  6. `tsc`;
  7. test.

  All steps run on Dependabot PRs without secrets.

## T2 work

- Bump to the T2 column. Replace the v2 adapter with `nitro()` from `nitro/vite`, with the preset chosen per Nitro's config docs.
- Raise Node to Nitro 3's engine floor (>=22.22; use 24 LTS if Vercel offers it) in `engines` and CI.
- Port or drop `esbuild: { jsxDev: false }` for Oxc, and re-check `ssr.noExternal` and the `NODE_ENV` handling. Keep the pinned `build.target`.
- Re-verify the Start plugin under Vitest.

## Frozen contracts

- **Fixed references, recorded once before T1 and used for both tickets:** (1) the baseline source SHA (`main` at T1 start); (2) the current production deployment ID; (3) one capture of production's wire expectations (headers and status for the gate 7 requests). A later production capture never replaces them.
- **Wire behaviour:** for every path under `/api/*` and `/auth/callback`, compared against the **baseline SHA**: registered methods, status, body, `Content-Type`, `Cache-Control`, `Location`, and `Set-Cookie` count and attributes.
  - The baseline is the `main` SHA at T1 start (recorded in the ledger). It is used for **both** tickets, so T2 can't carry forward a T1 regression.
  - The contract is "same as baseline", including headers the baseline does not set. This run makes no header-policy changes.
- **Test harness API:** `runRoute`, `makePrivateMethod` and `makePublicMethod` keep their signatures, and bare handler exports stay. Targeted test updates are allowed; deletions or weakened assertions are not.
- **Browser floor:** the Vite 6 effective target.
- **Database:** no migrations or Supabase config changes.

## Gates (per ticket SHA, run on the host by crew)

1. Frozen install, the single-copy check, lint, `tsc` with 0 errors, and `bun run test`: 510+ tests pass and none is removed.
2. The deploy build succeeds, the function metadata is valid, and the generated route tree has no diff.
3. **HTTP parity** (new `scripts/http-parity.ts`):
   - Build the **baseline** and the **ticket SHA** with the Node preset into separate output dirs. Boot each on its own port with identical env, where `SUPABASE_URL` points at a local stub with **two modes**. In success mode, the stub serves fixed PostgREST JSON fixtures for every public route's tables (recorded once from the baseline build's requests). In error mode, it answers every request with a fixed error. Both modes are deterministic and need no secrets. Every public route is asserted in both modes, on status, body, `Content-Type` and `Cache-Control`, which covers the success-only cache policy in `define-public-route.ts`.
   - Redirects are not followed.
   - Request every route × {each registered method, `HEAD`, `OPTIONS`, one unsupported method}, unauthenticated, and diff the frozen fields. This covers registration and dispatch for every method, the 401 envelopes, the error envelopes on public routes, and the missing-code and failed-exchange callback redirects.
4. **SSR:** a direct deep link (`/exercises`) on the built Node artifact returns server-rendered markup that matches the baseline structure.
5. **Bundle:** the production client output contains no `react/jsx-dev-runtime` or `jsxDEV`, no devtools modules, and no server-only modules. Run it a second time with `NODE_ENV=development` exported during the build.
6. **Cache artifact:** `immutable` applies to hashed assets only. HTML and `/api/*` headers match the baseline.
7. **Preview (per SHA, before merge), in the built-in browser.** Capture the baseline production headers first, then:
   - **Headers:** live headers for a hashed chunk, a missing asset, an HTML page and a public API route must equal production's.
   - **Navigation:** a deep-link load and navigation with no console or asset errors, plus a 390px screenshot.
   - **Login and callback:** the operator logs in once with Google on the preview. I capture the successful `/auth/callback` response before the redirect (302, relative `Location` honouring `next`, empty body, separate `Set-Cookie` fields, the same attributes as production).
   - **Authenticated parity per workout-set method:** in the logged-in page, on a throwaway session created and deleted inside the check, POST, PUT, PATCH and DELETE each return the same status and envelope shape as production does for the same calls. Private GETs return 200, with response headers matching production.
   - **Logout:** after logout, a private GET returns 401 and the auth cookies are cleared.

8. **Promotion gate (separate from merge; run on the exact deployment being promoted): server-side session refresh.**
   - Close every app tab once logged in, and wait past access-token expiry (>1h).
   - Open a new tab directly on a private API URL (`/api/workout-sessions`). This is a raw navigation, so no client JS runs first and the Supabase browser auto-refresh cannot run.
   - Pass: status 200, plus replacement auth `Set-Cookie` fields on that response. The next private request succeeds with them.
   - No tokens are read, copied or edited by the agent. If this gate cannot pass, the deployment is not promoted.

## Risk note

- **Auth/SSR (high):** the Nitro adapter swap (T1 v2 adapter, T2 Nitro 3) could change how multiple `Set-Cookie` headers or the 302 are emitted. Gates 3 and 7 cover it.
- **Deploy path (high):** the output layout, the function runtime and asset caching. Gates 2, 6 and 7, plus the Node pin.
- **Dependency graph (medium):** the single-copy check in gate 1.
- **Data:** none. The throwaway workout session in gate 7 is created and deleted by the check itself.
- **UI:** none intended. The 390px screenshot and the pinned browser floor cover it.

## Tickets

| id | serves | owned paths | depends | builder (why) | budget | acceptance |
|---|---|---|---|---|---|---|
| T1 | moves server code and the deploy path off removed APIs, RC-free, and makes CI build and inspect the real artifact | `package.json`, `bun.lock`, `vite.config.ts`, `vercel.json`, `.github/workflows/ci.yml`, `scripts/patch-vercel-cache*.js`, `scripts/http-parity.ts` (new), `scripts/smoke.ts`, `src/routes/api.*.ts`, `src/routes/auth.callback.tsx`, `src/routeTree.gen.ts`, the tsc-only candidates above; targeted: `tests/contract/**`, `tests/routes/**`, `src/routes/*.test.ts(x)` | none | lane-coder (deploy config and auth-adjacent server code; not agy) | 90 min | gates 1–7; gate 8 at promotion |
| T2 | Vite 8 and the current TanStack line (option A only) | `package.json`, `bun.lock`, `vite.config.ts`, `.github/workflows/ci.yml`, `src/routeTree.gen.ts`, `scripts/patch-vercel-cache*.js`, `scripts/http-parity.ts` | T1 merged | lane-coder (bundler and Nitro swap) | 60 min | gates 1–7; gate 8 at promotion |

Each ticket's gate: ownership plus validator, then a `lane-reviewer` (spec fidelity, then quality), with at most 3 fix rounds.

## Ship and rollback

- Each ticket merges to `main` by PR after green CI and gate 7. A merge to `main` builds a **preview only**; production stays manual for the operator.
- **Before any promotion,** the archive records the current production deployment ID (today it serves `28cc438`). Gate 8 runs on the deployment being promoted.
- **Rollback of a promoted build:** Vercel Instant Rollback to the deployment that served production immediately before. That is T1's deployment for T2 if T1 was promoted, otherwise the original. Rollback restores traffic at once. Revert the Git merge separately so `main` matches.
- **Rollback of an unpromoted build:** revert the merge.
- **After T2:** close the superseded Dependabot PRs (the TanStack group and Vite 8, #35), and check the next `tanstack` group run. Under B, add the ignore rules instead.

## Out of scope

TypeScript 7, new features, refactors beyond the migration, README fixes, a permanent parity job in CI (it needs two builds per run; it is a crew gate here), and multi-account isolation tests (there is no second account; private-header parity with production stands in).
