# Plan Review Log: TanStack Start 1.170 + Vite 8 (crew tanstack-start-170)
Started 2026-11-30. MAX_ROUNDS=3. Advisor model: gpt-6.2-sol (crew models.env pin).

## Round 1 — Codex (VERDICT: REVISE)
The Vite peer boundary is real. The proposed Nitro handoff is wrong. Start 1.168 on Vite 7 is a viable staging candidate, but the exact Vercel build still needs proof. Start 1.170 requires Vite 8, and TanStack’s migration guide explicitly drops the Nitro v2 compatibility plugin at 1.169. Vercel documents `nitro/vite` as the supported integration. I reviewed the supplied files and upstream sources. The copy lacks the full route set, `bun.lock`, and the generated tree, so the dependency graph, route count, and build artifacts remain unverified. [Start 1.168 manifest](https://raw.githubusercontent.com/TanStack/router/release-2026-09-30-1747/packages/react-start/package.json) · [Start 1.170 manifest](https://raw.githubusercontent.com/TanStack/router/release-2026-11-28-1923/packages/react-start/package.json) · [TanStack migration guide](https://github.com/TanStack/router/blob/main/docs/start/framework/react/migrate-from-release-candidate.md) · [Vercel integration guide](https://vercel.com/kb/guide/nitro-vite-plugin)

### Versions and deployment

1. **T2 contradicts its own scope.** PLAN lines 40 and 86 make Nitro 3 an exception and then exclude it, even though it is the documented Vercel path.  
   **Fix:** Make the pinned Nitro 3 RC an explicit decision before implementation, then prove one Start 1.170/Vite 8/Nitro 3 preview; if staging is needed, use the same Nitro adapter on Vite 7 or keep the v2 checkpoint on a branch. The candidate Nitro release declares compatibility with Vite 7 and 8. [Nitro release manifest](https://raw.githubusercontent.com/nitrojs/nitro/v3.0.261103-rc/package.json)

2. **“Newest that accepts Vite” can install incompatible TanStack packages.** Start 1.168.61 ships with Router 1.170.42. Router Plugin 1.170.0 targets Router 1.170.46, and SSR Query 1.167.3 requires Router ≥1.170.33 and Query ≥5.102.0. A frozen lockfile reproduces whatever graph was resolved, including duplicate Router copies.  
   **Fix:** Specify a compatible package set per ticket, use patched 1.168.61 if T1 ships, check the resolved Router/Core and Vite instances, and leave unrelated dependency bumps out. [Start changelog](https://github.com/TanStack/router/blob/main/packages/react-start/CHANGELOG.md) · [SSR Query manifest](https://github.com/TanStack/router/blob/main/packages/react-router-ssr-query/package.json) · [Start security advisory](https://github.com/advisories/GHSA-qx66-fv34-fjm8)

3. **A successful CI build can still produce the wrong Vercel artifact.** CI runs `bun run build` with `SERVER_PRESET=vercel`, while Vercel also runs the patch script. `SERVER_PRESET` is Gymmie’s convention, and Bun setup alone leaves the Node build and function runtime unspecified.  
   **Fix:** Run the actual deploy build in CI with explicit preset selection, verify fresh function output and its runtime metadata, and pin a supported Node version that meets the chosen Nitro engine floor. [Nitro preset configuration](https://nitro.build/config/general) · [Nitro RC engine requirements](https://raw.githubusercontent.com/nitrojs/nitro/v3.0.261103-rc/package.json)

4. **The cache patch can succeed without affecting anything.** It inserts `/assets/(.*)` into the hit phase and tests a synthetic config. The preset can emit different URLs, including `/_vercel/immutable/` when enabled. Start’s `client.base` also does not establish which URL the deployment actually serves.  
   **Fix:** Trace JS and CSS URLs from built HTML to the deployed files, prefer Nitro/Vercel’s native cache configuration where it preserves the policy, and assert live headers for a hashed chunk, a missing asset, and an HTML or API response. [Nitro Vercel asset caching](https://nitro.build/deploy/providers/vercel) · [Pinned Nitro Vercel preset](https://github.com/nitrojs/nitro/blob/v3.0.261103-rc/src/presets/vercel/preset.ts)

### Route migration and typing

5. **The route syntax and `router` key are correct, but the generation gate is too weak.** `createFileRoute` relies on generated route IDs, and CI runs `tsc` before the build that can regenerate them. An inventory of source literals can pass while the generated tree is stale, a route collides with a page, or a handler is absent at runtime.  
   **Fix:** Use the pinned Start plugin to regenerate before the first typecheck, require a clean generated diff in CI, and compare a base inventory against the generated server tree and actual HTTP dispatch. [Start 1.132 migration notes](https://github.com/TanStack/router/discussions/2863) · [Server route matching and collisions](https://github.com/TanStack/router/blob/main/docs/start/framework/react/guide/server-routes.md)

6. **The spec prescribes type fixes before showing a type failure.** The sampled wrappers accept `{ request, params? }`, all listed route paths are static, and the callback only needs `request`. The existing `getRouter` alias already satisfies the new entry name. An inferred `Error` can also be passed to a prop accepting `unknown`.  
   **Fix:** Typecheck one public route, one multi-method private route, and the callback after generation, then make only demonstrated type changes and keep any necessary parameter adaptation at the route boundary. [Handler context types](https://github.com/TanStack/router/blob/main/packages/start-client-core/src/serverRoute.ts) · [Generated Start registration](https://github.com/TanStack/router/blob/main/packages/start-plugin-core/src/start-router-plugin/route-tree-footer.ts)

7. **The existing tests can pass with incorrect route wiring.** `runRoute` invokes caller-supplied bare handlers with injected resolvers and fresh headers. It skips the actual method registration and route-specific wrapper options. Start 1.170 also changes how its Vite plugin runs under Vitest.  
   **Fix:** Keep the harness API, allow targeted test updates, and gate both `vite dev` and built HTTP dispatch, including `POST`, `PUT`, `PATCH`, and `DELETE` on workout sets and baseline behavior for `HEAD`, `OPTIONS`, and unsupported methods. [Start 1.170 release](https://github.com/TanStack/router/releases/tag/release-2026-11-28-1923) · [Server method dispatch](https://github.com/TanStack/router/blob/main/packages/start-server-core/src/createStartHandler.ts)

### Auth, SSR, and acceptance

8. **`code=bad` does not exercise successful cookie issuance.** The callback’s error branch redirects to `/?auth_error=…` and may emit zero cookies. A browser landing successfully after one Google login can still hide a lost cookie or incorrect `Location`.  
   **Fix:** On the ticket preview, capture the successful PKCE callback before redirect following and assert exact `302`, relative `Location` with `next`, empty body, and separate `Set-Cookie` fields with expected attributes; also assert missing-code and failed-exchange behavior.

9. **A fresh login and one write miss the session lifecycle.** Refresh cookies can disappear on private success or error responses, logout can leave cookies behind, and authenticated data can outlive the session in caches.  
   **Fix:** With disposable seeded accounts, exercise an existing session, forced refresh, private success and error responses, and logout followed by a private `401`, checking raw cookie headers and that a second user cannot receive the first user’s response.

10. **A screenshot cannot establish SSR or hydration.** `__root.tsx` renders an auth-dependent shell, and `router.tsx` creates a per-request QueryClient and wires its hydration. A client-rendered page can look right even if the server document or query handoff regressed.  
    **Fix:** On Node and the exact preview SHA, assert expected initial HTML on a direct deep link, then verify browser hydration, navigation, authenticated behavior, and console and asset-load errors.

11. **Gate 6 claims checks the smoke script does not perform.** `scripts/smoke.ts` defaults to the dev server’s port, follows redirects, and never asserts `Cache-Control` or `Content-Type`. The frozen response claim also lacks a deployed baseline for error bodies and cookies.  
    **Fix:** Boot the built Node artifact on a dedicated port and run the same HTTP checks against base and tip with seeded data, manual redirect handling, and explicit status, body, and header assertions.

12. **The new gates are outside ticket ownership and CI.** The plan forbids test edits except inventory while requiring a patch-test update. It omits `scripts/smoke.ts` from ownership and limits CI edits to preset changes, leaving future Dependabot auto-merges on the old checks.  
    **Fix:** Give the ticket ownership of the smoke and contract tests, make reproducible build, artifact, and HTTP checks part of required CI, and list preview OAuth as an explicit per-SHA merge gate.

13. **The Vite 8 bundle gate misses two existing concerns.** A text search for `jsxDEV` can miss minified development code, and Vite 8 raises default browser targets while the spec promises behavior parity.  
    **Fix:** Check emitted client modules for development JSX, devtools, and server-only dependencies with `NODE_ENV=development` exported during the build, and preserve the existing browser floor if it is part of the supported contract. [Vite 8 migration guide](https://vite.dev/guide/migration.html)

VERDICT: REVISE
### Claude's response
Accepted all 13 findings in substance:
- Nitro v2 plugin replaced by pinned Nitro 3 RC in both tickets, raised as the operator decision (A/B/C).
- Exact single-copy package sets, with patched Start 1.168.61 at T1.
- CI runs the real deploy build, checks the generated route tree for a diff, and pins Node via engines and setup-node.
- Cache: trace from built HTML, prefer Nitro's native Vercel config, the patch must fail on no match, and live header asserts.
- Type edits only when tsc demands them.
- Targeted test edits allowed.
- New base-vs-tip HTTP parity gate on the built artifact, covering all methods plus HEAD, OPTIONS and unsupported.
- Auth gate captures the successful callback pre-redirect; lifecycle checks (private 200, write, logout to 401, non-cacheable private responses).
- SSR deep-link HTML gate, and bundle checks including NODE_ENV=development.
- build.target pinned to Vite 7 defaults.
- Ownership expanded (smoke, parity, tests, CI).
Partly rejected: #9 multi-user isolation and forced refresh. There is no second account, and seeding disposable Google accounts is out of reach. Mitigated by asserting private Cache-Control; forced refresh is checked if it can be triggered, else recorded as unverified.

## Round 2 — Codex (VERDICT: REVISE)
Rev 1 still needs revision before the operator chooses. A is a defensible recommendation for reaching Start 1.170 on Vercel. B is misframed, C cites an advisory outside its affected range, and the CI sequence cannot produce the Node artifact its parity gate expects.

### Operator decision

1. **B conflates a stopping point with a fallback (lines 14–24).** Start 1.168 plus Nitro 3 can isolate a Vite 8 or Start 1.170 regression, but it carries the same Nitro RC risk as A. Start 1.168 also predates the removal of the Nitro v2 adapter, so the absence of bundled Nitro does not establish that B requires Nitro 3.  
   **Fix:** Define B as an RC-free 1.168.61/Vite 7 option contingent on proving the pinned v2 adapter on Vercel, and call T1 under A a checkpoint for failures specific to T2. [Historical adapter guidance](https://github.com/TanStack/router/discussions/2863) · [1.169 removal notice](https://github.com/TanStack/router/blob/main/docs/start/framework/react/migrate-from-release-candidate.md)

2. **C’s security claim is false for the stated baseline (lines 18–20).** GHSA-qx66-fv34-fjm8 starts at React Start 1.143.12. The stated 1.131.50 is outside that range. Staying on 1.131 also does not block every dependency update.  
   **Fix:** Describe C as deferring this migration while retaining the current stack, and cite only advisories verified against the deployed lockfile. [Affected versions](https://github.com/advisories/GHSA-qx66-fv34-fjm8)

### Remaining execution blockers

3. **The “exact package set” is still unspecified (lines 26 and 52).** React Start does not directly select Gymmie’s SSR Query or devtools versions. Independently choosing the newest direct Router Plugin can also conflict with Start’s transitive version.  
   **Fix:** List exact direct versions for both tickets, resolve Router Plugin through the pinned Start plugin core if Gymmie uses it directly, and verify the Query and devtools peers against that graph. [React Start manifest](https://github.com/TanStack/router/blob/release-2026-11-28-1923/packages/react-start/package.json) · [SSR Query peers](https://github.com/TanStack/router/blob/main/packages/react-router-ssr-query/package.json)

4. **CI builds Vercel output, then expects two Node builds (lines 38–45 and 74).** The Vercel preset produces a function artifact. The sequence never builds either the base or tip Node server. It also leaves “base” undefined, so T2 could preserve a regression introduced by T1.  
   **Fix:** Build the Vercel artifact and inspect its function metadata, then build base and tip with the Node preset in isolated output directories, using the original pre-migration SHA as the parity baseline for both tickets. [Vercel preset output layout](https://github.com/nitrojs/nitro/blob/v3.0.261103-rc/src/presets/vercel/preset.ts)

5. **Dependabot parity has no data source (lines 45–47 and 74).** Public GETs query Supabase, and the bad-code callback depends on an exchange error. Without controlled fixtures, live data changes can break parity. Ordinary Actions secrets are also unavailable by default to Dependabot-triggered runs.  
   **Fix:** Give both Node processes the same deterministic local Supabase fixtures or stubs through the real HTTP path, and require the check to run on a Dependabot PR without production credentials. [GitHub’s Dependabot Actions rules](https://docs.github.com/en/code-security/reference/supply-chain-security/troubleshoot-dependabot/dependabot-on-actions)

6. **The private-route gates miss authenticated method dispatch and permit skipping refresh (lines 74 and 81–87).** A wrong private handler can still return the expected anonymous `401`, and one write leaves the other methods unverified. The spec also permits shipping without exercising refreshed cookies.  
   **Fix:** Require authenticated parity for each workout-set method and a deterministic expired-session refresh on a disposable account, checking both the response and the next request with the refreshed cookies.

7. **The private-cache gate assumes a baseline header the sample does not set (line 86).** The workout-set route calls `privateMethod` without `extraHeaders`, and the helper applies those headers only on success. The copied source therefore cannot establish the claimed `Cache-Control` policy on the wire.  
   **Fix:** Capture deployed base headers for authenticated `200` and anonymous `401`; if the base lacks the required policy, explicitly authorize that contract change and verify it on the preview.

8. **The browser pin preserves the wrong baseline (lines 54 and 67).** Gymmie starts on Vite 6 with no explicit `build.target`. Vite 7 already raises the default, so pinning the Vite 7 values in T2 preserves the regression introduced by T1.  
   **Fix:** Pin the effective Vite 6 target starting in T1 and carry it into T2, or make a higher browser floor an explicit operator decision. [Vite 6 defaults](https://v6.vite.dev/config/build-options#build-target) · [Vite 7 defaults](https://v7.vite.dev/config/build-options#build-target)

9. **A Git revert does not roll back a promoted deployment (line 109).** By the plan’s own release setup, reverting `main` produces another preview while production continues serving the promoted build.  
   **Fix:** Record the previous production deployment ID and require restoring traffic to it if a promoted build fails, with the Git revert handled separately. [Vercel Instant Rollback](https://vercel.com/docs/instant-rollback)

VERDICT: REVISE
### Claude's response
1: Restructured. T1 is now RC-free (Start 1.168.61, Vite 7, Nitro v2 adapter 1.155.2). T2 takes the Nitro 3 RC. Options become A (T1 then T2) / B (T1 only) / C (defer).
2: Advisory claim removed from C (1.131.50 is outside the affected range).
3: Version table added, with resolution rules for router-plugin, ssr-query and devtools against the resolved core; the lane re-verifies.
4: CI builds the Vercel artifact and inspects .vc-config.json. Parity builds the baseline and the ticket SHA with the Node preset in separate dirs. The baseline is the main SHA at T1 start, shared by both tickets.
5: Parity stubs SUPABASE_URL so it needs no secrets. Parity is a crew gate, not permanent CI (cost of two builds per run, logged as out of scope).
6: Authenticated per-method workout-set parity in gate 7 on a throwaway session. Refresh is now a mandatory promotion gate (an hour after login on the operator's account), since no disposable account exists.
7: Contract reframed as 'same as baseline', with production headers captured first. No header-policy change.
8: build.target pinned to Vite 6's effective default from T1.
9: Rollback uses Vercel Instant Rollback to a recorded production deployment ID, with the git revert done separately.

## Round 3 — Codex (VERDICT: REVISE; MAX_ROUNDS reached)
1. **Option B overstates stability (lines 16–24).** Start 1.168.61 is on Start’s release-candidate line, and the Nitro v2 adapter is labeled experimental. B avoids the Nitro 3 RC specifically.  
   **Fix:** Describe B as “Start 1.168.61 with the experimental Nitro v2 adapter, avoiding Nitro 3 RC.” [TanStack migration guide](https://github.com/TanStack/router/blob/main/docs/start/framework/react/migrate-from-release-candidate.md) · [Adapter package](https://www.npmjs.com/package/@tanstack/nitro-v2-vite-plugin)

2. **Option A promises a rollback target the plan never establishes (lines 23, 119, 125–127).** T2 depends on T1 merging, which only creates a preview. Vercel Instant Rollback requires a deployment that previously served a production domain.  
   **Fix:** Require T1 to be promoted and verified before T2 promotion if T1 is the promised rollback target, or name the actual previous production deployment as the target. [Vercel rollback eligibility](https://vercel.com/docs/instant-rollback#eligible-deployments)

3. **The parity gate can pass while public reads are broken (lines 91–99).** The fixed-error stub never produces a public `200`, so it cannot verify success bodies or the success-only cache policy in `define-public-route.ts`. The preview gate checks headers for only one public route.  
   **Fix:** Use deterministic success fixtures for every public route alongside the error cases, and assert status, body, `Content-Type`, and `Cache-Control` on both builds.

4. **The plan uses two reference deployments without defining their roles (lines 80–82, 98–102).** Node parity uses the original `main` SHA, while preview parity uses production. If T1 is promoted first, a fresh production capture during T2 can silently turn T1 into the reference.  
   **Fix:** Record the original source SHA and production deployment ID before T1, capture the production wire expectations once, and use those fixed references for both tickets.

5. **The refresh check can pass without exercising server-side refresh, and its deadline conflicts with the merge rule (lines 103, 125).** An active browser can refresh the token before the private request, and gate 7 is both required before merge and partly deferred until promotion.  
   **Fix:** Send a verified expired access token with a valid refresh token from a client with auto-refresh disabled, require the private response to emit replacement cookies, and list this as a separate promotion gate on the deployment being promoted. [Supabase browser auto-refresh behavior](https://supabase.com/docs/reference/javascript/auth-startautorefresh)

VERDICT: REVISE
### Claude's response (applied in rev 3; no round 4, per MAX_ROUNDS=3)
1: B reworded: Start 1.168.61 RC line plus the experimental v2 adapter, avoiding the Nitro 3 RC.
2: Recommended order is to promote T1 before T2, so T1 becomes the rollback target; otherwise the original production deployment is.
3: Parity stub gets a success mode with PostgREST fixtures for every public route, asserted in both modes.
4: Fixed references (baseline SHA, production deployment ID, one production wire capture) recorded before T1, used for both tickets, never refreshed.
5: Refresh moved to gate 8, a separate promotion gate on the exact deployment. It uses a raw navigation to a private API after expiry, so no client JS runs and server-side refresh must emit Set-Cookie. Rejected: sending crafted expired tokens. The agent must not read, copy or edit auth tokens; the raw-navigation method exercises the same server path.
Open disagreements: none material. Codex did not approve rev 3, which has not been reviewed after these fixes.
