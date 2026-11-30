# Full code review — 2026-11-10

Scope: whole working tree on disk (branch `feature/edit-exercise`, 148 dirty paths). Read-only; no source changed.
Method: three parallel reviewers (server/data layer, workout-session, remaining client) + spot-verification of top findings against source.
Excludes already-logged issues #0004–#0008, #0019 and the picker debt in `status.md`.

## Status as of 2026-11-10 evening

Pushed to `main` at operator request (fast-forward `a8fc189..41f8ad3`, 2026-11-10). Vercel built it as a Preview deployment; on this project a push to `main` never updates production. Released to Production the same day as a production redeploy of `41f8ad3` (`dpl_BQNX6gPeSvDMDBfQQqXkWCiAAeuQ`, aliased to `gymmie-app.vercel.app`); live probes confirmed the new code (`limit=abc` → 400 envelope, open-redirect payload → `Location: /`). Signed-in flows not exercised in production. Commits (also on branch `fix/workout-session-data-loss`): `823c36d` C1–C3; `046172d` I1–I6, #0006, P2, P3, P9; `2282482` S1, S3, S4, S5, I8–I13, list-route validation; `41f8ad3` I15–I20, P5 (client half), P8, small client items, tsc error.
Verified on the combined tree: 486 tests, `tsc --noEmit` 0 errors, biome clean, Vercel build OK, 7 mutation checks all caught. Not verified in a browser or against a real Supabase.

Still open: S2, P4, P5 (server half: SQL text search + cache header), P6, P7, P10, P11 (bulk insert in `duplicate` blocked by `tests/contract/stub-supabase.ts`; `listSuggested`, `getWithDetails`), P12, P13, I7, I14, the Suggestions list, the structure section, and pre-existing #0004 #0005 #0007 #0008 #0019. P1 withdrawn.

Behaviour changes introduced by the fixes: a day with several sessions shows summed duration; progress returns 400 past 20,000 rows; `api/calendar-data` rejects windows over 400 days; weight and cardio decimal fields are text inputs with a decimal keypad; not-found/validation responses carry generic messages.

Leftover: `src/lib/supabase/queries/workout-sessions.duplicate.test.ts` is an untracked `it.todo` placeholder a lane could not delete; operator to decide.

## Checks run

- `bun run test`: 374/374 pass, 68 files.
- `biome check .`: clean, 213 files.
- `bunx tsc --noEmit`: FAILS, 1 error — `src/features/exercise-library/components.test.tsx:525` (TS2345, mock callback tuple type). Pre-existing.
- Not run: `SERVER_PRESET=vercel bun run build`, `bun run smoke`, any browser/device check. Bundle sizes not measured.
- Not verified: live DB policies, PostgREST max-rows setting, live catalog row count.

"Verified" below = re-read by the lead reviewer in source. "Reported" = traced by a sub-reviewer only.

## Critical — data loss in the logging path

C1. **Blur-save before detail load overwrites a past workout.** `src/routes/workout.tsx:40-52`, `src/features/workout-session/useWorkoutSession.ts:452-473`. Route seeds a scaffold session with today's date and no name; `saveSession` only guards `!session`. Open a past workout on slow network → open details → blur an empty field → PATCH sends `name:''`, `notes:''`, `date: today`, `location_name:null`. If the detail fetch fails the window never closes and no error shows (`detailQuery.isError` unread). Fix: block save + disable fields until seeded; surface detail error; PATCH dirty fields only. Verified.

C2. **"Change exercise" breaks template sessions.** `useWorkoutSession.ts:282-305, 649-655`. (a) `reloadSessionData` replaces local exercises with server detail, which derives exercises only from existing sets (`queries/workout-sessions.ts:304`) → the not-yet-started template exercises vanish. (b) Changing an exercise with zero sets always fails: RPC raises GYM04 (`supabase/migrations/20260622000000_repoint_workout_exercise.sql`). Fix: zero sets → local swap; otherwise apply the replacement locally after the RPC instead of reloading. Reported; reload path verified.

C3. **Late prefill wipes typed set values.** `src/features/workout-session/components/SetEntry.tsx:105-111`. Effect resets `values` whenever `previousSet` identity changes. Add exercise → start typing → last-performance fetch resolves → fields overwritten. Fix: prefill only while pristine. Verified.

## Important — correctness

Workout session
- I1. Editing a set cannot clear a field: cleared values become `undefined`, dropped by JSON, server patches defined keys only. 50 kg → bodyweight snaps back. `setEntry.ts:97,119,145-148`. Fix: send `null` on update.
- I2. Active session id never written to the URL. Reload on `/workout?templateId=X` creates a second session and orphans the first. `routes/workout.tsx:74-77,99`. Fix: `navigate({ search: { sessionId }, replace: true })` after create.
- I3. `currentSession` not cleared when `sessionId` leaves the URL → new sets land in the old session under a "Log Workout" heading. `routes/workout.tsx:40-52`. Fix: key the manager on `sessionId`.
- I4. Double tap on sticky "Save Set" fires two POSTs; second hits the unique constraint → error banner after a successful save. `WorkoutSessionManager.tsx:855-864,1003`. Fix: in-flight ref guard.
- I5. `sessionDuration` memoized on `[session]` → live workout shows "0m". `useWorkoutSession.ts:798`.
- I6. Comma decimals ("62,5") yield `''` from `type="number"` → set saved with no weight, no error. `SetEntry.tsx:409-418`. Plausible (locale dependent). Fix: `type="text" inputMode="decimal"` + normalise.
- I7. Blur PATCH vs Complete race can restore a row without `end_time`. `useWorkoutSession.ts:445-447`. Plausible.

Server / data
- I8. Progress query orders only the embed, so `.limit(1000)` cuts by exercise id, not date → late-alphabet exercises vanish past 1000 sets in range. `queries/progress.ts:75-82`. Verified.
- I9. Calendar sets fetched with `.in()` and no pagination → undercount past 1000 sets in window. `queries/calendar.ts:104-108`. Verified in code; depends on max-rows.
- I10. Second session on the same day never recomputes intensity/duration; `exerciseCount` double-counts. `queries/calendar.ts:131-137`. Verified.
- I11. Only 4 Postgres codes mapped; 22P02 / 23505 / 23514 / 23502 become 500. `src/lib/api/errors.ts:82-91`. Fix: map to 400/409; make add-favourite an upsert. Verified.
- I12. Reps PR requires truthy `weight` → bodyweight exercises never get a PR. `queries/progress.ts:151-158`. Verified.
- I13. `workout-templates.create()` non-atomic: failed child insert leaves an empty template. `queries/workout-templates.ts:234-261`. Same family as #0004, different function.
- I14. Suggestions read only the first 1000 catalog rows by name (~1,324 exist). `queries/exercise-discovery.ts:268`. Plausible.

Client
- I15. Calendar query key is `YYYY-MM` but the fetch is rolling-30-days on the anchor, and `setMonth(±1)` overflows: Mar 31 → "Previous" = Mar 3, same key, no refetch. `features/calendar/client.ts:30-33`, `useCalendarData.ts:93-96`. Fix: key on start/end; `dayjs().add(±1,'month')`.
- I16. History page 1 is a query, later pages local state → duplicate card/key after delete, skipped row on next load, unfiltered rows after a filter change. `features/workout-history/useWorkoutHistory.ts:39-73,97,168`. Fix: `useInfiniteQuery` keyed by filter.
- I17. Progress `isLoading = isFetching` → controls unmount mid-edit and skeleton flashes on refocus. `features/progress/useProgressDashboard.ts:51`. Fix: `isPending` + `keepPreviousData`.
- I18. Numeric search text lost in URL round trip (`?query=100` parses as number → `''`). `src/router.tsx:8-49`, `routes/exercises.tsx:16`.
- I19. Timed durations round to minutes (20 s plank → "0m"). `features/progress/components/ProgressDashboard.tsx:482-488`.
- I20. Placeholder image `/images/placeholder-exercise.png` does not exist → broken image + 404 hitting the SSR function. `src/lib/exercise-media.ts:8`.

## Important — security

- S1. Open redirect in OAuth callback: `sanitizeNext` rejects only a `//` prefix; `next=/%09/evil.example` resolves to `https://evil.example/` (confirmed with Node's URL parser). `src/routes/auth.callback.tsx:21-26`. Fix: `new URL(raw, origin)`, require same origin, emit `pathname + search`.
- S2. Custom-exercise RLS checks only `created_by`; URL/length validation lives only in the API route, but the browser holds a session-bearing Supabase client → direct PostgREST insert with arbitrary `gif_path`/`id`/unbounded text, served to every user via the world-readable catalog. `supabase/migrations/20260621000000_custom_exercises.sql:57-69`. Fix: CHECK constraints/trigger, or revoke direct writes and use an RPC.
- S3. PostgREST filter injection: public `muscle_group` interpolated into `.or()`. Low impact (table is anon-readable) but any comma → 500. `queries/exercise-catalog.ts:248-251,289-292`. Fix: whitelist or two `.contains()`.
- S4. Malformed cookie → `decodeURIComponent` throws outside the route `try` → non-envelope 500 on every route. `src/lib/supabase/server.ts:33`.
- S5. Raw Postgres messages returned in 404 bodies. `errors.ts:85-87`.
- Clean: no identity from query/body; service-role client only in seed script; RLS + WITH CHECK on every table; no `dangerouslySetInnerHTML`; no secret `VITE_` vars; devtools DEV-gated.

## Performance — ranked by expected gain

P1. WITHDRAWN (operator decision 2026-11-10): animated GIFs stay in lists — the animation is what identifies the exercise; static previews are not acceptable. Do not re-propose swapping to `preview_image_path`. Any future media saving must keep the animation (e.g. re-encode the same animations to a smaller format); not requested.
P2. Every set save/update/delete invalidates `workoutSessions.all` → refetches the mounted detail (2 server queries), result discarded by the seed guard. One wasted full-session GET per set. `useWorkoutSession.ts:342`. Fix: exclude the active detail key or `refetchType: 'none'`.
P3. Workout mount burst: `ExerciseHistory` (limit 15) mounts inside every closed `<details>` plus a limit-1 prefill under a different key → 16 GETs for an 8-exercise template, re-fired on each phone unlock (30 s staleTime + focus refetch). `WorkoutSessionManager.tsx:729`. Fix: mount on toggle; derive prefill from the same query.
P4. `auth.getUser()` is a network round trip on every private API call. `src/lib/supabase/server.ts:104`. `getClaims()` avoids it if the project uses asymmetric JWT keys — check Supabase docs first.
P5. Catalog text search pulls the whole catalog (2 sequential pages, all columns) and filters in JS per keystroke, uncached; the browser search input has no debounce and requests are not aborted. `queries/exercise-catalog.ts:296-304`, `ExerciseBrowserFilters.tsx:204`. Fix: `ilike`/trigram in SQL, short public Cache-Control, 250–300 ms debounce, pass query `signal`.
P6. Route tree remounts after auth resolves: `ConditionalAppContent` swaps fragment → `<main>`, discarding the hydrated tree; header inserts late (64px shift). `src/routes/__root.tsx:99-111`. Reported, not runtime-tested.
P7. RLS policies call bare `auth.uid()` per row; wrap as `(select auth.uid())`.
P8. Private queries fire for signed-out visitors on `/exercises`: 401 + retry = 4 function invocations per view, repeated on focus. `useExerciseLibrary.ts:49-50`. Fix: `enabled: Boolean(user)`.
P9. Blur saves PATCH even when nothing changed (session details and calendar modal). Dirty check.
P10. Whole `WorkoutSessionManager` re-renders on every name/notes keystroke and command status flip; nothing memoized. Extract a memoized `ExerciseCard`.
P11. `listSuggested` ≈ 6 round trips + full catalog + full set history per call. `duplicate` does N sequential inserts. `getWithDetails` makes 3 sequential trips. Calendar window + year queries could be `Promise.all`.
P12. `public/gymmie-icon.png` is 265 KB, used as a 32px logo. No service worker; no `headers` in `vercel.json`.
P13. Missing FK indexes (`workout_template_exercises.exercise_id`, `workout_templates.source_session_id`); one duplicate and one unused index. Negligible at current scale.

## Structure

- `useWorkoutSession.ts` (856 lines) mixes session metadata form, exercise/set draft list, and server sync. Three seeding paths (prop scaffold, query seed, `reloadSessionData`) guarded by two refs are the root of C1, C2, I3. Take a `sessionId`, keep one seed point, split out a dirty-tracked `useSessionMeta`.
- `WorkoutSessionManager.tsx` (1085 lines) hides a missing `ExerciseCard` (lines 573-762); extracting it also gives the memoization boundary for P10.
- `SetEntry.tsx` (739 lines) is six copies of one stepper field; a `NumberStepperField` removes ~300 lines and gives one place for I6.

## Suggestions (minor)

Unvalidated `limit`/`offset`/dates on list routes; no `start <= end` or window cap on `api.calendar-data`; `.trim()` on non-string `location_name`; server-clock date fallbacks in UTC; `created_by` readable by anon via PostgREST; streak limited to 365 days; unstable same-date sort in progress; set key includes `sets.length` (remount kills "Saved" flash, wipes half-typed set on delete); set delete has no confirm; `duration_seconds / 60` renders unrounded; template target-sets field cannot be cleared; dead `repeat-last` branch; `workoutSets.history` not invalidated after writes; opening a calendar day turns the home summary into a skeleton; unhandled rejections on suggestions load/archive.

## Workspace state

- Resolved 2026-11-10 after `git fetch`: files on disk match production. Vercel Production deployment (2026-11-02, success per GitHub deployment record) is `a8fc189` = `origin/main`. Disk vs `a8fc189`: only `.gitattributes` and `CLAUDE.md` differ, plus local-only docs. So this review covers the code running in production.
- Git metadata on this machine is stale, not the files: `HEAD` is `feature/edit-exercise` at `2cbbd95` (69 commits behind), local `main` at `b08499f` (70 behind, 0 ahead). That is why `git status` shows 148 dirty paths. Repoint `main` to `origin/main` (index only, files untouched) before committing anything here.
- `graphify-out` stale; incremental refresh refused (changed set includes 126 docs + 5 images, needs a full `/graphify` run).

## Status as of 2026-11-11 (performance follow-up, branch `perf/follow-up`)

Plan: `docs/plans/2026-11-11-performance-follow-up.md`. Implemented by Codex `gpt-6.1-terra`, reviewed and committed by the Claude lead session. Not pushed, not deployed, migrations not applied.

Done on the branch: P7 + P13 (`6690957`, migration), P12 (`ed05f68`), P10 (`6990037`), P11 remainder (`61a8ee0`), P5 server half (`cdf2ce6`, migration + code), P6 (root remount commit after `cdf2ce6`). Checks: 503 tests, tsc 0 errors, biome clean, Vercel build OK at `cdf2ce6`.

Still open:
- P4 (auth round trip): parked. `getClaims()` returns claims, not the full Supabase `User` the private-route contract is typed to; needs the contract in `src/lib/api/` narrowed to `{ id }`, and only pays off if the Supabase project uses asymmetric JWT signing keys (operator has not confirmed).
- Release order: apply `20261111010000_exercises_search_text.sql` before deploying `cdf2ce6` or later; search with a text query fails without the column. Neither 20261111 migration has been run against Postgres (generated-column immutability and storage.objects policy rewrite unverified).
- `vercel.json` `/assets/(.*)` immutable header: unverified on a deployment. The build writes its own `.vercel/output/config.json` with no header routes; if Vercel ignores `vercel.json` headers here, move the rule to Nitro `routeRules`.
- P6 leftover: header still appears only after auth resolves (content shift); reserving its height changes the login page, needs operator approval.
- Nested `<main>` landmarks: `ExerciseBrowser.tsx:207` and `GlobalErrorBoundary.tsx:10` render `<main>` inside the root `<main>`. Pre-existing for signed-in users; now also for signed-out `/exercises`.
- P12: no service worker (dropped as unrequested); `manifest.json` still references the 265 KB icon (correct for a manifest).
- PostgREST treats `*` as a LIKE wildcard, so a `*` in a search query matches anything (harmless, not escaped).
- No before/after measurements taken yet.

### Update 2026-11-11 (later)

- Both 20261111 migrations applied to the production Supabase project (`gymmie`, ref `kwdljgpjsdkzzxxrampc`) through the Supabase connector at operator request. Live policies were compared with the migration files first (no drift). Verified after: 29 policies, 26 use `(select auth.uid())`, 0 bare calls, role assignments unchanged, both indexes present, `search_text` / `primary_muscles_text` populated for all 1327 exercises. Production (old code) still serves search correctly.
- Remote migration history records them as versions `20261111092519` / `20261111092536`, not the local file names; both are idempotent if re-run. The two `20260705*` media-repoint migrations are not in the remote history table (pre-existing; not investigated).
- P4 (lane A) implemented and reviewed, NOT committed pending operator OK on the trade-off: `getAuthenticatedUser` uses `auth.getClaims()` (local ES256 verification, JWKS cached per function instance, falls back to a network check for symmetric tokens) and private handlers receive `{ id }`. A signed-out or revoked session stays accepted until its access token expires. Uncommitted files: `src/lib/supabase/server.ts`, `server.test.ts`, `src/lib/api/define-private-route.ts`, `define-route.test.ts`, `tests/contract/run-route.ts`. Checks with lane A in the tree: 508 tests, tsc 0, biome clean, Vercel build OK.
- Lane A committed as `321fdce`; branch `perf/follow-up` pushed. Preview `gymmie-m26ufb8qp-elkc-team.vercel.app` (READY, behind Vercel Authentication). Checked through the Vercel connector: `/api/exercises/search?query=chest&limit=1` returns 200 with `total: 131` (same count as SQL on the database), favicon links point at the 64px icon, `/assets/styles-*.css` is served with `public, max-age=31536000, immutable` — so `vercel.json` headers do apply with this build output.
- NEW DEFECT (open): the `/assets/(.*)` header rule also applies to responses for paths that do not exist. `/assets/<missing>.js` returns the app's 404 HTML with `cache-control: public, max-age=31536000, immutable`. A browser that requests a hashed asset while it is absent (rollback then roll-forward, or deployment skew) would cache that 404 for a year and stay broken for that asset until its cache is cleared. Fix direction: apply the header only when a static file matched — a route in the Build Output `hit` phase of `.vercel/output/config.json` (post-build patch or Nitro Vercel config), instead of `vercel.json` `headers`. Not fixed. Signed-in flows on the preview not exercised.
- Cached-404 defect FIXED in `28cc438` (lane H): header moved from `vercel.json` to a Build Output `hit`-phase route added by `scripts/patch-vercel-cache.js` after the build. Verified on preview `gymmie-gfsjcs4i1-elkc-team.vercel.app`: `/assets/ActionIcons-*.js` -> 200 with `public, max-age=31536000, immutable`; `/assets/does-not-exist-*.js` -> 404 with `public, max-age=0, must-revalidate`. Checks at `28cc438`: 510 tests, tsc 0, biome clean, Vercel build OK. Maintenance note: the Vercel build command now depends on that script and on Nitro writing `.vercel/output/config.json`; if a Nitro upgrade starts emitting its own `hit` phase the script appends to it (tested).
- RELEASED 2026-11-11: `main` fast-forwarded to `28cc438`, pushed, production redeploy `dpl_Bb7jyESVRNM3aDz2tbq35rKjL16a`. Production probes: existing `/assets` file -> immutable 1y; missing `/assets` file -> 404 `max-age=0`; `search?query=chest` -> total 131; a query of literal `100%_` -> total 0 (wildcards escaped); private route without a session and with a malformed session cookie -> 401. Operator released without testing signed-in flows; none have been exercised on the new code. No before/after measurements taken. Remaining open items from this section: header layout shift after sign-in, nested `<main>` landmarks, `*` wildcard in search, remote migration version names.
