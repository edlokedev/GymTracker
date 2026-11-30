# Performance follow-up plan (2026-11-11)

Source: `docs/reviews/2026-11-10-full-code-review.md`, open items P4–P13. Baseline: `main` = production = `41f8ad3`.

Roles: implementer = Codex `gpt-6.1-terra` (operator's choice). Reviewer/arbiter = Claude lead session. Operator approves anything in "Operator gates".

## Rules for every lane

- Read `AGENTS.md` first. Bash only, `rtk` prefix, no PowerShell.
- Test-first: write the failing test, then the change. Pure config/asset/SQL lanes are exempt but must state how they were checked.
- Touch only the files your lane owns. Need another file -> stop and report, do not edit.
- Do not commit, push, deploy, run migrations against any remote DB, or read `.env` / `.odin/secrets`.
- Do not delete files. Report files that should go.
- Exercise lists keep animated GIFs. Do not swap to static previews.
- No new dependencies without reporting first.
- Response shapes of API routes stay the same unless the ticket says otherwise.
- Finish with: files changed, tests added, commands run with results, anything not verified.
- Lane checks: `rtk bun run lint`, `bunx tsc --noEmit`, focused `bunx vitest run <files>`.

## Lanes

Lanes own disjoint files, so A–F can run in parallel in one checkout on branch `perf/follow-up`. Lane G goes last (it depends on nothing but is verified in a browser).

### A — Auth round trip (P4)

**Revised 2026-11-11 (arbiter ruling) — this block overrides the steps below it.** The project publishes an ES256 key at its JWKS endpoint (checked), so local verification is available. The first attempt stopped because `getClaims()` returns claims, not a full Supabase `User`. Ruling: narrow the contract.

1. `getAuthenticatedUser` verifies with `supabase.auth.getClaims()` and returns `user: { id: string } | null` built from the verified `sub` claim (keep `supabase` and `responseHeaders` as today). Reject when there is an error, no claims, or no `sub`. Never decode the JWT yourself and never trust `getSession()` data without verification.
2. Lane A additionally owns `src/lib/api/define-private-route.ts`, `src/lib/api/define-contract.ts`, their tests, and the contract-test auth helper under `tests/contract/` if it fabricates a `User`. Narrow the handler's user type to `{ id: string }`. Route files under `src/routes/` may be touched ONLY to fix a type error caused by the narrowing; if a handler reads anything other than `user.id`, stop and report it.
3. `src/lib/auth/index.ts` (client-side user mapping) is not part of this and must keep working unchanged.
4. Tests (test-first): valid claims -> user id; error -> null; missing `sub` -> null; `getUser` is not called on the success path. Existing contract tests must pass.
5. In the report, state from the Supabase docs (Context7) exactly when `getClaims()` still makes a network call, and what a revoked/signed-out session looks like under local verification (it stays valid until the access token expires).

Files: `src/lib/supabase/server.ts`, its test.

Problem: `supabase.auth.getUser()` (line 112) is a network call to Supabase Auth on every private API request.

Steps:
1. Check current Supabase docs via Context7 for `auth.getClaims()`: when it verifies locally and when it falls back to a network call.
2. Local verification needs asymmetric JWT signing keys on the project. This is an operator gate (see below). Implement so the code is correct under either key type; do not hand-roll JWT verification.
3. Keep the returned user shape and the 401 behaviour identical for callers.

Accept: private routes still reject missing/expired/tampered tokens (tests); no call to `getUser` on the hot path when claims verify; existing contract tests pass.

Risk: this is the auth boundary in front of RLS. A wrong change fails closed (401s) or, worse, open. Reviewer mutates the verification check to confirm tests catch it.

### B — Catalog search in SQL (P5 server half)

**Revised 2026-11-11 (arbiter ruling) — this block overrides the steps below it.** PostgREST cannot cast jsonb in filters, so the muscle arrays cannot be `ilike`-searched directly. Do this instead:

1. New migration `supabase/migrations/20261111010000_exercises_search_text.sql` (lane B owns it): add stored generated columns on `public.exercises` — `search_text` = `lower(name || ' ' || primary_muscles::text || ' ' || secondary_muscles::text)` and `primary_muscles_text` = `lower(primary_muscles::text)`. Additive only; `add column if not exists`. Confirm the expressions are immutable (Postgres docs via Context7) or generated columns will be rejected.
2. `search()` filters with `ilike` on those columns in SQL (escape `%`, `_`, `\`), paginates with `.range()` and an exact count, one round trip. Remove the JS aggregation path.
3. Accepted semantic change: the muscles part of the haystack is now the jsonb text (`["chest", "triceps"]`) instead of a comma join. Pin with tests that single-word and multi-word muscle/name queries return the same rows as before.
4. No `Cache-Control` change. Dropped: the route's Supabase client can attach refreshed auth cookies to the response.
5. Lane B may also edit `tests/contract/stub-supabase.ts` (lane D is finished and committed) and `src/lib/supabase/database.types.ts` if the column must be typed.
6. Report the release-order rule: migration applied before this code is deployed.

Files: `src/lib/supabase/queries/exercise-catalog.ts`, `src/routes/api.exercises.search.ts`, their tests.

Problem: text search fetches the whole catalog (two sequential pages, all columns) and filters in JS on each request; responses are uncached.

Steps:
1. Move the text match into the query (`ilike`, escaping `%`, `_`, `,` and PostgREST reserved characters the same way `muscleGroupFilter` quoting does). Select only the columns the response uses.
2. Keep result ordering and pagination semantics the same as today; add a test that pins them before changing the code.
3. Add a short public `Cache-Control` (for example `public, s-maxage=60, stale-while-revalidate=300`) only on responses that contain no user-specific data. Custom exercises are per-user: if the search can include them, those responses must stay `private, no-store`.

Accept: same results as the JS filter for the existing test cases plus cases with `%`, `_`, quotes, commas; one DB round trip per search page.

Not included: trigram index. The catalog is small; add it only if a measured query is slow.

### C — Database migration (P7, P13)

Files: one new file in `supabase/migrations/`.

Steps:
1. Rewrite the RLS policies that call bare `auth.uid()` (33 occurrences across the migrations) to `(select auth.uid())`. Policy logic must not change — same tables, commands, `using` / `with check` conditions.
2. Add indexes on `workout_template_exercises.exercise_id` and `workout_templates.source_session_id`.
3. The review reported one duplicate and one unused index without naming them. Identify them from the migrations and report; drop only the exact duplicate. Leave the "unused" one and report it (no usage stats available offline).
4. Migration must be idempotent where Postgres allows (`drop policy if exists` + `create policy` inside one transaction; `create index if not exists`).

Accept: a table in the lane report listing every policy before/after so the reviewer can diff the conditions; SQL parses.

Applying it to production is an operator gate. Rollback: policies can be re-created from the earlier migrations; indexes can be dropped.

### D — Query round trips (P11 remainder)

Files: `src/lib/supabase/queries/workout-sessions.ts`, `src/lib/supabase/queries/exercise-discovery.ts`, `tests/contract/stub-supabase.ts`, `src/lib/supabase/queries/workout-sessions.duplicate.test.ts`, related tests.

Steps:
1. `getWithDetails` (`workout-sessions.ts:290`): the three sequential trips become one embedded select or a `Promise.all`. Same return shape.
2. `duplicate` (`workout-sessions.ts:220`): N sequential set inserts become one bulk insert. The contract stub only accepts a single-row `insert`; extend the stub to accept an array, test-first. Replace the `it.todo` placeholder in `workout-sessions.duplicate.test.ts` with real tests, including the failure path (no half-copied session left behind — keep or add the compensating delete).
3. `listSuggested` (`exercise-discovery.ts`): about six round trips plus the full catalog and full set history per call. Cut to what the ranking needs: select only needed columns, bound the history window, run independent queries in parallel. Ranking output must stay the same for the existing tests; pin it first.

Accept: round-trip counts asserted in tests via the stub where practical; no response shape change.

### E — Workout screen re-renders (P10)

Files: `src/features/workout-session/components/WorkoutSessionManager.tsx`, new `ExerciseCard.tsx` beside it, their tests.

Steps: extract the per-exercise block into a memoized `ExerciseCard`; stabilise the callbacks it receives so typing in name/notes does not re-render the cards. No visual or behaviour change. Read the `frontend-fundamentals` skill first.

Accept: existing component tests pass unchanged; a test (render counter) shows a name keystroke does not re-render an exercise card.

Conflict note: this file was heavily edited on 2026-11-10 (`isSessionReady`, lazy history, "Saving..."). Preserve all of it.

### F — Static assets and headers (P12)

Files: `public/gymmie-icon.png` (and any new sized variants), `vercel.json`, the component(s) that reference the icon.

Steps:
1. The 265 KB icon is shown at 32px. Produce correctly sized variants (keep a large one only where the manifest/apple-touch-icon needs it). Report the tool used; no new runtime dependency.
2. Add `headers` in `vercel.json`: long-lived immutable caching for hashed build assets only. Do not cache HTML or API responses here.

Not included: a service worker. Offline support was never requested, and a service worker adds a stale-app failure mode. Dropped unless the operator asks.

Accept: build succeeds; reviewer checks headers on the preview deployment.

### G — Root remount after auth (P6)

**Revised 2026-11-11 (arbiter ruling) — this block overrides the steps below it.** No browser reproduction needed: a fragment and a `<main>` at the same position are different element types, so React remounts the children; that is certain from the code. Scope, with no visual change:

1. `ConditionalAppContent` always renders `<main>`; only its `className` depends on auth (no classes while loading or signed out, the current classes when authenticated). Test-first: a child component's mount count stays 1 across the auth transition (loading -> authenticated). Check the existing tests for how `useAuth` is mocked.
2. Do NOT reserve header height or change the header; that would alter the login page and needs operator approval. Report it as left open.
3. Point the two favicon links (`__root.tsx:45-46`) at `/gymmie-icon-64.png` (file already exists). Leave `public/manifest.json` alone.
4. If a signed-out page relies on there being no `<main>` wrapper (nested `<main>` elements, a11y landmarks), report it instead of guessing.

Files: `src/routes/__root.tsx`, its test.

Problem: `ConditionalAppContent` (`__root.tsx:99-111`) returns a fragment while auth loads and `<main>` afterwards, so React discards and remounts the whole page tree; the header also appears late and shifts content 64px. Reported from reading the code, never observed at runtime.

Steps:
1. Reproduce first in a browser against the dev server or a preview (mount counter or React profiler). If it does not reproduce, stop and report.
2. Fix by keeping the element type stable (always render `<main>`, vary only its classes) and reserving the header's height while auth loads.

Operator gate: this changes what the signed-out/login page and the loading state look like (project rule: UI changes are clarified before code). The implementer proposes the exact before/after and waits.

## Review and integration (lead session)

Per lane, before commit:
1. Read the full diff against the ticket; reject anything outside the lane's files.
2. Run the lane's tests, then mutate one condition the lane added and confirm a test fails; restore.
3. Commit the lane as one commit on `perf/follow-up`.

After all lanes: full `bun run test`, `bunx tsc --noEmit`, `rtk bun run lint`, `SERVER_PRESET=vercel bun run build`, `rtk bun run smoke`. Then measure, because none of the review's performance claims were measured:

- Request counts on workout open and on one search, before (`41f8ad3`) and after.
- Private API latency before/after lane A (Vercel runtime logs).

## Operator gates

1. **Supabase JWT signing keys (lane A).** Check the dashboard (Authentication -> JWT signing keys). If the project still uses the legacy shared secret, lane A gives no speed-up until keys are migrated to asymmetric; that migration is your call and is done in the dashboard.
2. **Apply the lane C migration** to the production database.
3. **Lane G visual change** before/after.
4. **Push and production release** (production needs a production redeploy of the commit; a push only builds a preview).
5. **Deleting files** any lane reports as obsolete.

## Order and cost

- First: A and B (largest expected effect), in parallel with C, D, E, F.
- Last: G.
- Blast radius, highest first: A (auth), C (RLS), D (`duplicate` write path), B, G, E, F.
- Maintenance added: one migration, a slightly larger test stub, one new component file.

## Out of scope

Open correctness items from the same review (S2, I7, I14, #0004, #0005, #0007, #0008, #0019) and P1 (withdrawn: animated GIFs stay).

### H — Asset cache header only for files that exist (added 2026-11-11)

Files: `vercel.json`, `package.json` (build script only, if needed), one new script under `scripts/` plus its test, `vite.config.ts` only if the fix belongs there.

Problem (observed on the preview): the `vercel.json` rule `headers: [{ source: "/assets/(.*)" ... immutable }]` matches by path, so a request for a missing `/assets/x.js` gets the app's 404 HTML with `cache-control: public, max-age=31536000, immutable`. A browser can then cache a 404 for a real asset URL for a year.

Goal: hashed files that exist under `/assets/` keep `public, max-age=31536000, immutable`; any response for a path with no static file must NOT carry that header.

Steps:
1. Read the Vercel Build Output API v3 docs (Context7 or vercel.com docs) for `config.json` `routes` and the `handle` phases. The expected mechanism is a route placed after `{ "handle": "hit" }`, which runs only when a static file matched. Confirm from the docs; do not rely on memory. The current build writes `.vercel/output/config.json` as `{"version":3,"overrides":{},"routes":[{"handle":"filesystem"},{"src":"/(.*)","dest":"/__fallback"}]}`.
2. Prefer configuration the Nitro Vercel preset already supports (check the installed nitro/TanStack Start versions for a `vercel.config` passthrough). If that is not reachable from `vite.config.ts`, add a small post-build Node script that patches `.vercel/output/config.json`, written as a pure function (config in, config out, idempotent) with a unit test, and run it as part of the Vercel build command.
3. Remove the `headers` block from `vercel.json`.
4. Verify locally: run `rm -rf .vercel/output; SERVER_PRESET=vercel bun run build` (and the patch step) and show the resulting `config.json` routes in the report.

Accept: unit test for the patch function (adds the hit-phase route once; second run changes nothing; leaves existing routes in order); build output contains the hit-phase route; `vercel.json` has no `headers`. Deployment behaviour is verified by the reviewer on a preview.
