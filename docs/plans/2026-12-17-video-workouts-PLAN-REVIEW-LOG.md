# Plan Review Log: Video Workouts

Act 1 (grill-with-docs) complete — plan locked in `docs/plans/2026-12-17-video-workouts.md`. CONTEXT.md gained Video Workout and Video Link; ADR-0008 drafted (Proposed). MAX_ROUNDS=5.

Grill rounds (operator answers):
- R1: session-level only; fields = video link, duration, notes; suggest past videos; same Workout Session.
- R2: quick log after the fact; link required (link marks the kind); any http/https link; video-specific display.
- R3: term "Video Workout"; entry points = workout tab + calendar day + home dashboard; title typed once; Video Workouts never have sets.

## Round 1 — Codex (thread 01a282c1-b34c-7a91-8496-7cbb786c6d0f)

Codex could not read N:\ODIN (sandbox) and reviewed a stale local clone at 32871d3 without the plan or ADR-0008; findings were provisional. Summary of its 15 points: (1) DB-level invariant, (2) set-insert vs link-attach race, (3) history workouts[0] fallback deletes wrong session, (4) runtime URL validation, (5) completion UI needs sets, (6) debounced metadata save loss, (7) calendar day shows only first session, (8) three independent response projections, (9) duplicate loses link, (10) /workout hydration race, (11) calendar aggregation order, (12) empty templates from video sessions, (13) constraint errors → 500, (14) full-session console logging leaks URLs, (15) don't model videos as exercises. VERDICT: REVISE.

### Claude's response
Verified each against current main (1c32e6c):
- Accepted: (2) trigger now locks the parent `FOR SHARE`; (7) multi-session day switcher added in scope; (8) all three projections named + round-trip test; (10) deep-link guard waits for detail before choosing manager vs form; (12) template-from-Video-Workout → 409; (13) 23514 → 400 and GYM05 → 409 explicit.
- Already in plan: (1) DB trigger, (4) runtime URL validation, (9) duplicate rejects Video Workouts + UI uses the form, (15) no synthetic exercises.
- Rejected (stale checkout): (3) fixed in Phase 2 (#0010: id miss returns null); (6) debounced save machinery deleted in Phase 4; (11) calendar.ts now aggregates per day; (14) no console logging in workout.tsx. (5) N/A — Video Workouts are created completed by the form, never via WorkoutSessionManager. Host allow-list rejected: operator chose any http/https link.
Next round runs against a fresh clone of main + the uncommitted plan files so Codex can read current source.

## Round 2 — Codex (same thread, fresh clone of main 1c32e6c)

# Round 2 — Video Workouts

Reviewed current `main` at `1c32e6c`, the uncommitted plan, Claude’s review response, updated glossary, ADRs 0001–0008, migrations and relevant source. No files modified.

**ADR 0008 is sound. The implementation plan still has blocking defects**, particularly around query-cache identity, session integrity and editor lifecycle.

## Blocking findings

### 1. Incompatible detail responses share a cache key

Plan §4 assumes `workoutSessionDetailOptions` can safely reuse cached session details. Two existing queries use exactly the same key for different response shapes.

| Source | Cached response |
|---|---|
| `workout-history/client.ts:62` | `SelectedWorkout` with `sets`, `locationName`, proposed `videoUrl` |
| `workout-session/client.ts:43` | `WorkoutWithDetails` with `exercises`, `location_name`, proposed `video_url` |

Open History details, then open the editor within the 30-second freshness window. The guard can receive camelCase data, misclassify a Video Workout and mount the ordinary editor. `mapWorkoutDetailsToExercises` then calls `.map()` on missing `exercises`.

**Fix:** Give history details and editor details distinct query keys and regression-test navigation in both directions with a warm cache.

### 2. Deep-link guard can destroy template exercises

`workout.tsx:35–42` explicitly avoids remounting the manager when a newly created session writes its ID into the URL. `useWorkoutSession.ts:408–437` keeps planned, zero-set template exercises exclusively in local state.

The proposed skeleton replaces the manager during the ensuing detail fetch. Remounting loses every planned exercise without logged sets.

**Fix:** Apply the loading guard only to externally opened sessions, preserving the mounted manager for locally created session IDs.

### 3. PATCH bypasses Video Workout requirements

Plan §2 validates name and timestamps on POST, but PATCH only explicitly protects the link.

Existing `queries/workout-sessions.ts:173–183` independently accepts changes to `name`, `start_time` and `end_time`. A valid Video Workout can subsequently acquire a blank name, no completion timestamp or negative duration. An empty ordinary session can also become an incomplete Video Workout through a link-only PATCH.

**Fix:** Enforce the complete Video Workout invariant on the resulting database row, including nonblank name, valid timestamps and the accepted duration bounds.

### 4. Direct Supabase writes can clear the discriminator

The plan prohibits clearing `video_url` through PATCH and states that deleting the session is the only way to stop being a Video Workout. The proposed DB check explicitly accepts `NULL`, and the parent trigger only checks non-null new links.

Current owner UPDATE policy permits this transition directly.

**Fix:** Reject non-null-to-null `video_url` transitions in the database trigger, or explicitly revise the product decision to permit conversion.

### 5. Calendar detail lacks sufficient data to edit

`queries/workout-details.ts:58,108–115` omits `name`, `start_time` and `end_time`. It returns rounded duration only. Adding `videoUrl` alone cannot seed the title, original finished-at value or named session-switcher chips.

Editing notes could silently change previously recorded timestamps if the form substitutes defaults.

**Fix:** Extend the day-detail projection and contract with name and timestamps, or fetch canonical session details by ID before editing or duplicating.

## High-priority findings

### 6. Calendar logging is inaccessible on empty days

`RollingCalendarGrid.tsx:98–99` disables empty days. `CalendarDashboard.tsx:57–62` independently ignores their clicks. The proposed entry point consequently excludes the most important case, logging the first workout on a day.

**Fix:** Enable eligible empty dates in both components and open the logging form directly when no session exists.

### 7. The proposed `/workout` entry point targets the wrong component

`WorkoutDashboard` is rendered by `index.tsx:101` with `showOverview={false}`. `/workout` renders `WorkoutSessionManager` directly. The Start Workout control belongs to the overview.

**Fix:** Specify separate placements for the home overview, Workout Log tab and `/workout` new-session view, avoiding duplicate controls on the homepage.

### 8. Session switching introduces a destructive-action race

`WorkoutDetailModal.tsx:105–112` opens a generic confirmation and resolves `workout.id` only when confirming. `useWorkoutDetailActions.ts` stores a Boolean confirmation state without capturing the target ID.

With the proposed switcher, a selection change or refetch can redirect confirmation to another session. Location callbacks also discard the supplied ID and currently target `dayQuery.data[0]`.

**Fix:** Capture the delete candidate by ID, reset transient action state on selection changes, and pass the actual session ID through location updates.

### 9. Video Link suggestions survive deletion and inline edits

Plan §3 invalidates suggestions through the new video mutations. Existing deletion paths in `useWorkoutHistory.ts:73–77` and `useWorkoutDetailActions.ts:27–31` know nothing about that key. Inline location edits bypass both.

Deleting a video can leave its link suggested. Editing its location can prefill stale data.

**Fix:** Centralize session-mutation invalidation across create, update, delete and inline location edits, including video suggestions and affected location lists.

### 10. Private suggestion cache lacks user identity

`queryKeys.videoWorkouts.links()` has no user scope. The existing auth provider redirects on explicit sign-out, but its `onAuthStateChange` listener can replace the session without clearing the QueryClient.

An in-place account change could expose the previous account’s private Video Links from fresh cached data.

**Fix:** Scope private suggestion keys by authenticated user ID and clear or partition other private queries on identity changes.

### 11. Client and database URL validation disagree

Verified with Node directly. `new URL()` accepts both `https:example.com` and `https://example.com/a b`, normalizing them into valid URLs. The proposed database regex rejects both original strings. Conversely, the regex accepts malformed values such as `https://?`.

**Fix:** Define a shared normalization policy, validate the final serialized URL and its length, store that representation, and retain render-time protocol validation.

### 12. Future workouts can corrupt streak calculations

The calendar supports navigating forward. Plan §4 defaults finished-at to the selected date, with no explicit future-date rejection. `queries/calendar.ts` fetches year sessions without an upper bound, and `calculateCurrentStreak` accepts a future latest workout as its streak anchor.

**Fix:** Reject future completion times for Video Workouts using a defined clock-skew tolerance and exclude future dates from historical streak calculations.

### 13. Local-date and duration rules lack API enforcement

The form limits duration to 1–600 minutes, while POST requires only positive duration. The existing `create()` falls back to UTC today when `date` is omitted. A one-second video can therefore display as zero minutes, and a missing date can land on the wrong calendar day.

**Fix:** Require a valid client-local date and finite, timezone-qualified timestamps for video creation, enforcing the agreed duration range consistently on writes.

## Medium-priority findings

| # | Finding | One-line fix |
|---|---|---|
| 14 | **Wrong type-layer assumption.** `src/lib/types/database.ts` contains `WorkoutSession` and `WorkoutSessionInput`, without generated Row/Insert/Update types. Supabase types remain permissive placeholders. | Add an optional domain/input field, nullable query-row field and corresponding mapper, preserving existing ordinary-session callers. |
| 15 | **Calendar aggregate has no single Video Link.** `calendar.ts` returns one record per date. Two videos on one day make the proposed same-link round-trip assertion ambiguous. | Return `hasVideoWorkout` or `videoWorkoutCount` on calendar aggregates and retain actual links in session-level responses. |
| 16 | **Missing-link POST test is ambiguous.** An omitted link already represents a legitimate ordinary session, including completed sessions with no sets. | Distinguish explicit invalid link values from omitted ordinary-session fields, or introduce a video-specific creation action if missing-link rejection is required. |
| 17 | **Contradictory duplication instructions.** Plan line 34 says both leave `duplicate()` unchanged and reject video sources. | Remove the unchanged instruction and require a 409 immediately after the owned source lookup, before creating any row. |
| 18 | **Suggestion ordering is underspecified.** Backdated logging, edits and identical timestamps make “latest” ambiguous. | Choose workout chronology or logging chronology explicitly, add an ID tie-breaker and test repeated URLs with different metadata. |
| 19 | **Next-workout behavior is partially session-dependent.** `workout-templates/model.ts:35–42` uses recent-session presence to decide whether to display first-workout messaging. | Invalidate `queryKeys.workoutTemplates.nextWorkout()` when creating or deleting sessions that can change that messaging. |
| 20 | **Deep-link failure state is missing.** The proposed guard specifies pending and successful states only, while current code explicitly handles failed editor loads under issue #0025. | Define authenticated loading, 404, network failure, retry and close-navigation behavior before mounting either editor. |
| 21 | **Suggestion failure could block quick logging.** The plan specifies save errors but leaves suggestion loading, unavailable history and empty results undefined. | Keep manual entry usable independently of suggestion loading or failure, with a nonblocking retry affordance. |
| 22 | **Private response logging needs an explicit boundary.** `define-private-route.ts:88` logs raw unexpected errors, which can contain database details or submitted values. | Log sanitized operation, status and SQLSTATE information without Video Links, query parameters or notes. |

## Verification gaps

Three changes to the proposed test gate are necessary.

1. **The contract stub cannot prove projection correctness.** `tests/contract/stub-supabase.ts:130–146` records selected columns but returns complete fixture rows. A missing `video_url` in a real SELECT can pass the proposed round-trip test.

   **Fix:** Assert selected columns explicitly or run the projection round-trip against real Supabase.

2. **Sequential trigger tests cannot prove concurrency safety.** The proposed `FOR SHARE` addresses the original race under ordinary transaction behavior, but the test list exercises only sequential rejection.

   **Fix:** Run two-connection SQL tests in both lock orders, including set reassignment, transaction rollback, direct owner writes and foreign-owner visibility.

3. **Route registration coverage is incomplete.** `tests/routes/server-route-registration.test.ts` hardcodes 17 server modules. `scripts/http-parity/routes.ts` maintains a separate literal matrix.

   **Fix:** Register `/api/video-links` in both inventories, add its Route Contract and verify authenticated success, anonymous 401 and private cache headers.

## Round-1 reconciliation

| Earlier finding | Current assessment |
|---|---|
| History fallback selects wrong session | **Withdrawn.** Current code returns `null` on ID mismatch. |
| Debounced metadata save | **Withdrawn.** Debounce machinery removed. |
| Calendar aggregation order | **Withdrawn.** Current code accumulates duration and recomputes intensity. |
| Full-session console logging | **Withdrawn.** Removed from `workout.tsx`. |
| Completion UI requires sets | **Inapplicable.** Video Workouts are created completed. |
| DB enforcement and locking | **Accepted in principle.** Add concurrency verification and complete row invariants. |
| Duplicate and template rejection | **Accepted.** Resolve contradictory duplicate wording. |
| Error mapping | **Partially redundant.** `23514` already maps to 400 in `errors.ts:91`. `GYM05` is available and needs explicit mapping. |
| Host allow-list | **Withdrawn.** Any HTTP(S) host is an explicit operator decision. |
| Multi-session switcher and deep-link guard | **Necessary, incomplete.** Findings 1, 2, 5 and 8 address remaining defects. |
| Exercise progress exclusion | **Confirmed.** Progress starts from `workout_sets`, so zero-set sessions contribute nothing. |

Keep the nullable-link architecture, session-level duration and existing RLS ownership model. No separate video entity, synthetic exercise, managed library or external metadata integration is warranted.

Static review only. Proposed migration and implementation do not yet exist, so runtime and database concurrency behavior remain unverified.

VERDICT: REVISE
### Claude's response
Verified the key claims against main: #1 confirmed (both `workoutDetailOptions` and `workoutSessionDetailOptions` use `queryKeys.workoutSessions.detail(id)` with different shapes) — logged as projectmem #0028 and made a prerequisite fix; #6 confirmed (`RollingCalendarGrid.tsx:98–99` disables empty days, `handleDayClick` ignores them); `23514` already maps to 400 (`errors.ts:91`); `workout.tsx:35–42` no-remount comment confirmed (#2).
Plan rewritten to v2:
- Accepted: #1 split editor/history detail keys; #2 deep-link guard moved INSIDE WorkoutSessionManager (after isSessionReady), no route-level skeleton — also resolves #20 via the #0025 path; #3 PATCH validates the merged row + DB row check now enforces name/end_time/duration bounds; #4 trigger rejects non-null→null link; #5 edit seeds from editor detail by id, calendar projection gains name/start/end; #6 empty past/today days clickable → form; #7 placements: home overview + /workout new-session state, none on the showOverview=false dashboard; #8 delete captures target id, switch resets state, location callbacks pass id; #9 shared `invalidateWorkoutSessionData` used by every session mutation; #10 video-links key user-scoped; #11 shared normalizeVideoLink stores url.href, DB check adds no-whitespace; #12 future end rejected (now+5min); #13 date required, offset timestamps, 1–600 min on writes; #14 types corrected; #15 calendar aggregate `hasVideoWorkout`; #16 invalid vs omitted link split; #17 duplicate wording fixed (409 before insert); #18 order end_time desc, id desc; #19 nextWorkout in shared invalidation; #21 suggestions non-blocking; verification gaps: real-Postgres two-connection tests, projection column assertions, route inventories.
- Deferred to Risks (pre-existing, out of scope): #22 raw error logging in define-private-route for other routes; streak future anchor for ordinary sessions; QueryClient not cleared on identity change for other keys.

## Round 3 — Codex

# Round 3 — Video Workouts v2

Reviewed revised plan, latest review-log response, ADR 0008 and current source at `1c32e6c`. Read-only. No files modified.

**V2 resolves most round-2 findings. Three blocking inconsistencies remain, plus several implementation and verification gaps.** Deferred project-wide risks accepted as scoped.

## Blocking findings

### 1. Database still permits conversion into a Video Workout

**Plan lines 27–30, 59, 180.** The decision prohibits conversion in either direction. The proposed trigger rejects ordinary-to-video conversion only when sets exist.

An owner can directly update an empty, completed ordinary session with a valid link, name and timestamps. Both the row check and trigger pass.

The stricter no-conversion decision actually simplifies the design. Once the discriminator is immutable, the set-insert versus link-attachment race disappears.

**Fix:** Reject every transition where `(old.video_url IS NULL) IS DISTINCT FROM (new.video_url IS NULL)` and remove the now-unnecessary parent-side set-existence query and conversion-specific locking complexity.

### 2. Deep-link guard relies on nonexistent loading/error controls

**Plan lines 114–118.** Moving the guard inside `WorkoutSessionManager` correctly preserves template exercises. However, the claimed existing retry/back path does not exist.

Verified against current source:

- `useWorkoutSession.ts:464` defines `isSessionReady` as `!session || loadedSessionId === session.id`.
- `useWorkoutSession.ts:814–819` intentionally keeps lifecycle buttons available while an existing scaffold loads.
- `WorkoutSessionManager.tsx:419,625–654` exposes deletion and exercise selection before detail readiness.
- `InlineError.tsx` renders only a message. The hook exposes no detail retry action.

A slow or failed Video Workout deep link can therefore display an actionable ordinary workout editor indefinitely.

**Fix:** Inside the mounted manager, explicitly render loading, failed-load with retry/back, video-edit and ordinary-editor states according to requested session identity and resolved detail.

### 3. Video Workout dates can still corrupt calendar and streak data

**Plan lines 51–59, 190.** Requiring a valid date and bounding `end_time` independently does not establish that the date belongs to the workout.

A request containing yesterday’s valid timestamps and next month’s valid `date` satisfies the documented validation. A date-only PATCH has the same problem.

`queries/calendar.ts:115–119` includes future dates in its summary query. `utils/calendar.ts:84–91` can anchor the current streak on them.

This directly affects the new video creation path, so the ordinary-session scope cut does not cover it.

**Fix:** Define an enforceable local-start-date contract using the client’s actual offset or timezone, validate date consistency on creation and time/date edits, and reject future local dates.

## High-priority findings

### 4. Shared invalidation helper risks restoring an explicitly fixed regression

**Plan lines 88–90.** `useWorkoutSession.ts:330–355` deliberately excludes the active editor-detail query from immediate refetch, marking it stale with `refetchType: 'none'`.

Replacing that implementation with unconditional prefix invalidation introduces an unnecessary full-session GET after writes. An existing regression test explicitly prohibits this (`useWorkoutSession.test.tsx:934–979`).

The proposed helper also invalidates exercise recents for video-only writes, despite those operations never affecting sets.

**Fix:** Preserve the active-editor exclusion and mutation-specific invalidation options when extracting the helper, updating the existing regression test to use `editorDetail()`.

### 5. Multi-session location editing still has a cross-session race

**Plan lines 130–133.** Passing the correct session ID fixes the parent callback. The modal’s own input remains vulnerable.

`WorkoutDetailModal.tsx:46–51` synchronizes input only when `locationName` changes. Switching between two sessions with identical saved locations leaves the previous input intact. A failed blur request for session A can also execute `setLocationInput()` after switching to B (`:60–70`).

**Fix:** Reset the location input on session-ID changes and discard asynchronous completion or rollback effects belonging to a previously selected session.

### 6. History cache can retain a false missing-session result after date edits

**Plan line 120.** Splitting editor and history keys resolves the original collision. However, the proposed `historyDetail(id)` still omits an actual query dependency.

`workout-history/client.ts:62–74` fetches details using `session.date`. `useWorkoutHistory.ts:80–90` retains the selected session object independently of list refreshes.

Edit a Video Workout onto another date while its history modal remains open. Invalidation can refetch the old date, cache `null` under the session ID and subsequently serve that result when reopening the moved workout.

**Fix:** Include the date in `historyDetail(id, date)` and close or update the selected history session when an edit moves it.

### 7. Location invalidation currently targets an unused cache

**Plan lines 88–96.** `queryKeys.locations` exists, but production consumers never use it. The manager, history list and detail modal call `fetchLocationNames()` directly and retain component-local arrays.

Invalidating `['workout-locations']` cannot refresh those arrays. A newly entered Video Workout location can remain absent from autocomplete or history filters.

**Fix:** Move affected location consumers onto shared query options, or explicitly refresh their local location lists after successful video mutations.

## Medium-priority findings

| # | Finding | One-line fix |
|---|---|---|
| 8 | **DB URL backstop accepts missing hosts.** Lines 17–19 accept `https://` and `https://?`. Both fail `new URL()`, yet direct owner writes can store them as Video Links. | Strengthen the DB check to require a nonempty authority and render links only after full `normalizeVideoLink` validation succeeds. |
| 9 | **Wrong conflict message.** Line 26 maps every `GYM05` to “Video Workouts can't have sets”, including attempts to clear the link where no sets exist. | Give immutable-kind violations a separate SQLSTATE or use an accurate shared conflict message. |
| 10 | **New endpoint weakens the established cache policy.** Line 68 specifies `private`, whereas `api.workout-locations.ts:23` uses `private, no-store`. Private video URLs may contain access tokens or unlisted identifiers. | Use `Cache-Control: private, no-store` and assert the complete header in the route test. |
| 11 | **History and calendar use different discriminators.** Lines 63–65 introduce `video_url` and `videoUrl`, while line 80 leaves `isVideoWorkout(session)` unspecified. A snake_case-only helper misclassifies calendar details. | Normalize both projections at their boundaries or define a typed discriminator helper covering both shapes. |
| 12 | **Closing deep-linked edit mode is undefined.** The form is a dialog replacing the editor, while the URL still contains the video session ID. Closing or saving can leave an empty manager or immediately reopen the form. | Specify a deterministic destination after save/cancel for direct deep links and restore the invoking view for modal-origin edits. |

## Verification gaps introduced by v2

### 13. The contract stub orders multi-column results incorrectly

`tests/contract/stub-supabase.ts:85–101` applies successive sorts in declaration order. The last sort becomes primary.

The proposed `.order('end_time', descending).order('id', descending)` therefore makes `id` primary in the stub. I reproduced this ordering behavior with an in-memory example. Deduplication tests can select an older workout’s metadata.

**Fix:** Implement lexicographic ordering in the stub or verify suggestion ordering against real Postgres with deliberately conflicting timestamps and IDs.

### 14. Revised no-conversion policy changes the concurrency test

**Plan lines 140–142.** Both lock-order tests still assume attaching a link to an empty ordinary session is a permitted competing operation. That contradicts the locked decision at line 180.

With unconditional kind immutability, neither ordering should permit conversion.

**Fix:** Test forbidden conversion on an empty ordinary session explicitly, verify both transaction orderings preserve the invariant, and remove any expectation that link attachment can win.

### 15. PATCH tests omit a valid partial-edit regression

The plan tests invalid merged rows but lacks an API-level positive case proving metadata-only updates preserve an existing Video Workout.

Existing inline location edits send only `{ location_name }`. They must continue working without restating the link or timestamps.

**Fix:** Add successful notes-only and location-only PATCH round trips asserting unchanged link, date, timestamps and duration.

## Round-2 disposition

| Round-2 findings | Status after v2 |
|---|---|
| #1 Query collision | Resolved for editor/history separation. Date dependency remains in finding 6. |
| #2 Template remount | Resolved by manager-level branching. |
| #3–4 Resulting-row validation and clearing | Substantially resolved. Reverse conversion remains open. |
| #5–7 Projections, empty days and placement | Resolved. |
| #8 Destructive selection race | Delete targeting resolved. Location race remains. |
| #9 Invalidation | Partially resolved. Preserve active-editor behavior and refresh actual location consumers. |
| #10 User-scoped suggestions | Resolved for the new query. Broader auth-cache issue accepted as deferred. |
| #11 URL normalization | API policy resolved. DB backstop remains incomplete. |
| #12–13 Future dates and duration | Duration resolved. Calendar-date consistency remains open. |
| #14–19 Types, aggregate, omitted link, duplication, ordering and recommendations | Resolved in design, subject to ordering-test correction. |
| #20 Deep-link failure handling | Unresolved. Existing source lacks the assumed controls. |
| #21 Suggestion failure | Resolved. |
| #22 Shared raw-error logging | Accepted as deferred for existing routes. Retain the sanitized logging requirement for new handlers. |

The strongest simplification is **immutable session kind at the database boundary**. It closes a real invariant violation while reducing trigger complexity. Keep the existing session model, bounded suggestions, zero-set design and progress exclusion.

No implementation or migration exists yet. Runtime and real-Postgres verification remain implementation gates.

VERDICT: REVISE
### Claude's response
Verified #2 (no retry in InlineError; lifecycle buttons live over scaffold), #5, #6 (history fetch depends on session.date), #7 (locations are component-local via fetchLocationNames; modal fetches on open, history list on mount). Plan v3:
- Accepted: #1 kind immutable in DB (`GYM06` on any null↔non-null `video_url` transition); FOR SHARE lock and set-existence query removed; ADR-0008 updated. #2 explicit four-state manager (`detailStatus` + `retryDetail`, lifecycle hidden while loading, Retry/Back on error). #3 server derives Video Workout `date` from offset-qualified `start_time`; mismatched/mixed offsets 400; date-only PATCH 400. #4 helper takes `{ setsChanged, keepEditorDetailId }`, preserves refetchType:'none' exclusion + existing regression test. #5 location input resets on session id; stale async results ignored. #6 `historyDetail(id, date)` + close selection on date move. #7 no invalidation of an unused key — form fetches locations on open; history/modal already refetch on mount/open (test pins it). #8 DB check requires authority; links render only via `safeVideoHref`. #9 separate GYM06 message. #10 `private, no-store`. #11 `isVideoWorkout` covers both shapes. #12 page-mode save/cancel → `/history` replace; dialog-mode returns to invoker. #13 fix stub ordering to lexicographic + real-PG ordering test. #14 concurrency test rewritten for immutability. #15 positive metadata-only PATCH round trips.

## Round 4 — Codex

# Round 4 — Video Workouts v3

Reviewed v3, updated ADR 0008, review-log response and current `main` at `1c32e6c`. Read-only. No files modified.

**Three high-priority issues remain.** The immutable-kind design resolves the previous database conversion problem.

## High-priority findings

### 1. Clock-skew tolerance still permits future-dated workouts

**Plan lines 53–54, 219, 230.** The assertion that `end_time ≤ now + 5 min` guarantees a non-future calendar date is false.

Reproduced with this example:

| Value | Singapore time |
|---|---|
| Server now | Dec 17, 23:59 |
| Start | Dec 18, 00:00 |
| End | Dec 18, 00:01 |
| Duration | 1 minute |
| Validation | Passes |

The derived date is tomorrow. `calendar.ts:118` includes that session, and `utils/calendar.ts:84–91` can anchor the streak on it.

This affects Video Workouts directly, independently of the deferred ordinary-session issue.

**Fix:** Compare the derived start date against server-now expressed in the submitted offset, independently of the five-minute timestamp tolerance. Add a midnight-boundary regression test.

### 2. The proposed `local` state cannot distinguish locally created sessions

**Plan lines 128–133.** The plan identifies locally created sessions using `loadedSessionId === session.id`. Current source sets that value in three paths.

| Path | `useWorkoutSession.ts` |
|---|---:|
| Externally fetched detail | 274 |
| Manually created session | 364 |
| Template-created session | 412 |

Consequently, a successfully loaded Video Workout also satisfies the proposed `local` condition. Depending on branch ordering, the manager can render the ordinary editor.

The four-state definition also leaves a fresh `/workout` without a session unspecified.

**Fix:** Track locally created session identity separately, prioritize resolved video detail, and explicitly define the no-session state as the new-workout editor.

### 3. Offset-based date validation conflicts with metadata-only PATCH

**Plan lines 51–60.** The schema stores `start_time` and `end_time` as `timestamptz` (`20260520000000_init_schema.sql:115–116`). PostgreSQL preserves the instant but discards the original supplied offset, as documented in [PostgreSQL Date/Time Types](https://www.postgresql.org/docs/current/datatype-datetime.html#DATATYPE-DATETIME-INPUT).

A workout created at `2026-12-17T00:10:00+08:00` can subsequently be returned as `2026-12-16T16:10:00Z`, alongside its correctly stored date of `2026-12-17`.

Applying the same merged-row date derivation on a notes-only PATCH can reject the valid row or move it to December 16.

**Fix:** Derive and validate the local date exclusively on creation and explicit timestamp changes. Preserve the stored date on metadata-only updates and test this against a real UTC-normalized database response.

## Round-3 reconciliation

| Finding | Status |
|---|---|
| #1 Immutable session kind | Resolved |
| #2 Manager loading/error controls | Explicit controls resolved. State classification remains open. |
| #3 Calendar-date integrity | Partially resolved. Findings 1 and 3 remain. |
| #4 Active-editor invalidation | Resolved |
| #5 Location-edit race | Resolved |
| #6 History detail cache identity | Resolved |
| #7 Location refresh | Accepted scoped solution |
| #8–12 URL checks, error taxonomy, caching, discriminator, navigation | Resolved |
| #13–15 Stub ordering, concurrency tests, positive PATCH tests | Resolved in design |

No objection to the deliberate risk deferrals. No further architecture changes recommended. Correct the temporal contract and manager state classification before implementation.

VERDICT: REVISE
### Claude's response
All three accepted (v4):
- #1 derived start date must be ≤ server-now in the submitted offset, independent of the 5-min tolerance; midnight-boundary test added.
- #2 new `createdHereSessionId` set only by manual/template create (:364, :412), not detail-seed (:274); `detailStatus` gains `'new'`; manager state priority: resolved video detail > new > local > loading > error > ready-ordinary; tests per state.
- #3 date derivation only at the request boundary (POST, or PATCH that sends both timestamps); metadata-only PATCH keeps stored date and skips derivation; real-PG test with UTC-normalized read-back.

## Round 5 — Codex

# Round 5 — Video Workouts v4

Reviewed v4 and the latest review-log response against current `main` at `1c32e6c`.

**All three round-4 findings are resolved in the plan.**

| Finding | Resolution |
|---|---|
| Future-date tolerance | Independent local-date comparison closes the midnight boundary. Verified the previous counterexample now fails validation. |
| Manager state classification | Separate `createdHereSessionId` distinguishes local creation from fetched detail. Explicit `new` state and video-first rendering priority resolve the ambiguity. |
| Metadata-only PATCH | Date derivation occurs exclusively at creation or explicit timestamp changes. UTC-normalized readback preserves the stored local date during metadata edits. |

No new blocking or high-severity issues identified in v4. Deferred pre-existing risks remain acceptable within the agreed scope.

Approval covers the implementation plan. Real-Postgres, regression and preview verification remain implementation gates.

No files modified.

VERDICT: APPROVED
## Resolution
Converged: VERDICT: APPROVED in round 5 of 5 (thread 01a282c1-b34c-7a91-8496-7cbb786c6d0f; round 1 ran against a stale clone because the Codex sandbox cannot read N:\ODIN — rounds 2–5 used a fresh clone of main 1c32e6c in the session scratchpad). Plan v4 awaits operator sign-off before any code. Implementation gates still open: real-Postgres trigger/date tests, regression suite, preview gate with 360–390px screenshot.

---

# Second reviewer: agy (Gemini 4 Neon High), requested by operator after Codex approval

Run read-only (`agy --mode plan`, file tools only) on a fresh clone of main 1c32e6c with plan v4. A Hydrogen XHigh attempt was stopped by the operator; an earlier attempt produced nothing (shell tool auto-denied in headless mode).

## Round A1 — agy

I'm reading the plan, ADR-0008, glossary, and mapping the codebase to verify every claim and inspect the relevant queries, routes, migrations, and components. I'll continue once the file survey returns.
## Findings

### Blocking

1. **DB check constraint vulnerable to SQL three-valued logic (`start_time is null`) & missing `SECURITY INVOKER` on `workout_sets` trigger**
   - **Evidence:** [2026-12-17-video-workouts.md](docs/plans/2026-12-17-video-workouts.md#L14-L27), [workout-details.ts](src/lib/supabase/queries/workout-details.ts#L22), [calendar.ts](src/lib/supabase/queries/calendar.ts#L56), [0002-route-error-taxonomy-from-postgres-signals.md](docs/adrs/0002-route-error-taxonomy-from-postgres-signals.md#L15-L37).
     - `workout_sessions_video_workout_check` checks `end_time is not null` but omits `start_time is not null`; if `start_time` is nullable (as both `workout-details.ts` and `calendar.ts` type it), `end_time - NULL between ...` evaluates to `NULL`, and `FALSE OR NULL` silently **passes** a Postgres `CHECK` constraint.
     - `enforce_video_workout_has_no_sets()` does not specify `security invoker` + `set search_path = ''` (unlike `enforce_workout_session_kind()`). If implemented as `SECURITY DEFINER`, inserting a set against another user's Video Workout UUID returns `GYM05` (409) before RLS/FK runs, leaking cross-user session existence/kind in violation of ADR-0002.
   - **Fix:** Add `start_time is not null` to `workout_sessions_video_workout_check`, declare `enforce_video_workout_has_no_sets()` explicitly as `security invoker set search_path = ''`, and add a real-Postgres test asserting cross-user set insert into a Video Workout returns 404 (not 409).

2. **Contradictory & incomplete POST/PATCH `date` and `video_url` validation rules**
   - **Evidence:** [2026-12-17-video-workouts.md](docs/plans/2026-12-17-video-workouts.md#L48-L63), [2026-12-17-video-workouts.md](docs/plans/2026-12-17-video-workouts.md#L184), [api.workout-sessions.ts](src/routes/api.workout-sessions.ts#L10-L19).
     - §2 (L54) says the server **derives** `date` for a Video Workout, but §6 (L184) tests rejecting **"missing date"** on Video POST — direct contradiction.
     - §2 (L61) rejects a "`date`-only PATCH" on a Video Workout, leaving mixed payloads like `{ name: "New", date: "2026-12-01" }` (without `start_time`/`end_time`) unspecified and able to drift `date` from timestamps.
     - §2 (L48, L57) says "when the body has `video_url`" vs "omitted link is an ordinary session" without specifying `{ video_url: null }` or `{ video_url: "" }`; a truthy check on `input.video_url` would silently create an ordinary session for `""` (note route handlers do not run zod contracts at runtime per `api.workout-sessions.ts:11`).
   - **Fix:** Specify: on POST, `video_url !== undefined` enters Video Workout validation (so `null`/`""`/non-string → 400) and `date` is optional (derived if omitted, 400 if supplied and mismatched); on PATCH for a Video Workout, any payload containing `date` without both offset-qualified `start_time` and `end_time` → 400.

3. **Identical-offset requirement breaks across DST transitions; unvalidated ISO date/offset strings can 500**
   - **Evidence:** [2026-12-17-video-workouts.md](docs/plans/2026-12-17-video-workouts.md#L51-L55), [errors.ts](src/lib/api/errors.ts#L91-L93).
     - Requiring `start_time` and `end_time` to carry the exact same offset rejects legitimate workouts spanning a DST clock change when formatted with local JS offsets (e.g., `01:30-05:00` to `03:15-04:00`).
     - In V8, `Date.parse('2026-02-31T10:00:00+08:00')` silently rolls over to March 3 instead of failing; slicing `date` as `'2026-02-31'` or passing an out-of-range offset like `+25:00` hits Postgres `22007`/`22008`, which `errors.ts:91` does not map (returns 500).
     - The plan also does not specify whether `Z` is accepted as an explicit offset.
   - **Fix:** Validate `YYYY-MM-DD` with `isValidCalendarDate()`, validate time (`00–23`/`00–59`/`00–59`) and offset (`Z` or `-12:00..+14:00`), allow `start_time` and `end_time` offsets to differ by DST (or accept `end_time` + `duration_minutes` and compute `start_time` server-side), and check exact duration in milliseconds (`60_000..36_000_000`) to match Postgres `interval`.

---

### High

4. **Deep-link guard in `WorkoutSessionManager` flashes `'new'` on first render and can seed `VideoWorkoutForm` with stale cache data**
   - **Evidence:** [2026-12-17-video-workouts.md](docs/plans/2026-12-17-video-workouts.md#L129-L145), [workout.tsx](src/routes/workout.tsx#L34-L62), [workout.tsx](src/routes/workout.tsx#L104-L110), [useWorkoutSession.ts](src/features/workout-session/useWorkoutSession.ts#L147-L164), [useWorkoutSession.ts](src/features/workout-session/useWorkoutSession.ts#L256-L258).
     - `WorkoutPage` initializes `currentSession` to `null` (`workout.tsx:34`) and only seeds the scaffold inside `useEffect` (`workout.tsx:50-62`). On first paint (and SSR) of `/workout?sessionId=<video-id>`, `existingSession` is `undefined`, so `detailStatus` evaluates to `'new'` and briefly renders the ordinary new-workout editor before flashing to `'loading'` and then `VideoWorkoutForm`.
     - `workout.tsx:107-109` unconditionally renders *"Track your exercises, sets, reps, and weights"* above the manager even when editing a Video Workout.
     - Priority #1 checks "resolved editor detail with `video_url`"; if `editorDetail(id)` is stale-in-cache and refetching, `detailQuery.data` has stale fields while `detailFetchStatus !== 'idle'` (`useWorkoutSession.ts:258`), risking mounting `VideoWorkoutForm` with stale initial state. Also `resetSession()` (`useWorkoutSession.ts:147-164`) must clear `createdHereSessionId`.
   - **Fix:** Derive the initial scaffold synchronously from `sessionId` (or pass `requestedSessionId={sessionId}` to `WorkoutSessionManager`) so first render enters `'loading'` directly, wait for a fresh `editorDetail` (or key/reset the form on `dataUpdatedAt`), clear `createdHereSessionId` in `resetSession()`, and drop or adapt the sets/reps subtitle on `/workout`.

5. **Shared `WorkoutDetailModal` breaks Video Workout Duplicate in History, stacks poorly with `VideoWorkoutForm`, and mishandles date-change edits from Calendar**
   - **Evidence:** [2026-12-17-video-workouts.md](docs/plans/2026-12-17-video-workouts.md#L125-L128), [2026-12-17-video-workouts.md](docs/plans/2026-12-17-video-workouts.md#L146-L149), [WorkoutHistoryList.tsx](src/features/workout-history/components/WorkoutHistoryList.tsx#L136-L152), [WorkoutDetailModal.tsx](src/features/calendar/components/WorkoutDetailModal.tsx#L81-L92), [WorkoutDetailModal.tsx](src/features/calendar/components/WorkoutDetailModal.tsx#L120-L125), [WorkoutDetailModal.tsx](src/features/calendar/components/WorkoutDetailModal.tsx#L364-L401).
     - `WorkoutDetailModal` is mounted by both `CalendarDashboard` and `WorkoutHistoryList`. `WorkoutHistoryList.tsx:143` wires `onDuplicateWorkout` directly to `actions.duplicateSession` (`POST ?action=duplicate`), which will return 409 on a Video Workout unless intercepted in `WorkoutDetailModal` or `WorkoutHistoryList` (and `WorkoutDetailModal`'s Edit is currently a hardcoded `<Link to="/workout">`).
     - Keeping `WorkoutDetailModal` open underneath `VideoWorkoutForm` ("dialog mode over the invoking view", L146) collides with `WorkoutDetailModal.tsx:84-91`'s global `Escape` listener (pressing Escape closes both dialogs) and `z-50` stacking.
     - §4 (L149) clears `useWorkoutHistory`'s selection when an edit changes a Video Workout's date, but does not handle the same case in `CalendarDashboard` (where moving the only session off `selectedDate` leaves the open day modal rendering "No workout found").
   - **Fix:** Route Video Workout Edit/Duplicate inside both `WorkoutDetailModal` and `WorkoutSessionCard` via explicit callbacks to `VideoWorkoutForm`, close `WorkoutDetailModal` (or disable its Escape listener + use `z-[60]` on `VideoWorkoutForm`) when opening the form over it, gate the "Log video workout" day-modal action to calendar mode, and close/update Calendar's modal selection when an edit moves a session to another date.

6. **`stub-supabase.ts` `.not()` filter silently lets `undefined` pass `not('video_url', 'is', null)`**
   - **Evidence:** [2026-12-17-video-workouts.md](docs/plans/2026-12-17-video-workouts.md#L195), [stub-supabase.ts](tests/contract/stub-supabase.ts#L176-L189).
     - The plan fixes `.order()` at `stub-supabase.ts:85-101` but misses `.not()` at `stub-supabase.ts:185-189`: `readCol(r, col) !== val` evaluates `undefined !== null` to **`true`** (unlike `.is()` right above it at lines 179–180). Every existing ordinary-session fixture that omits `video_url` will match `.not('video_url', 'is', null)` and corrupt `/api/video-links` contract tests.
   - **Fix:** Update `stub-supabase.ts:185-189` so `.not(col, 'is', null)` checks `cur !== null && cur !== undefined` (and add a unit test alongside the `.order()` fix).

7. **Redacted-logging guarantee for new handlers is defeated by `define-private-route.ts`**
   - **Evidence:** [2026-12-17-video-workouts.md](docs/plans/2026-12-17-video-workouts.md#L77), [define-private-route.ts](src/lib/api/define-private-route.ts#L86-L89).
     - §2 (L77) promises new handlers log only operation name, status, and SQLSTATE, never links/notes/raw Postgres error details, while leaving `define-private-route.ts:88` unchanged. Because `GET /api/video-links` uses `privateMethod`, any unexpected (`>= 500`) Postgres error rethrown by `assertPostgresOk` is still logged raw via `console.error(`${errorLogLabel} error:`, err)` at `define-private-route.ts:88`.
   - **Fix:** Sanitize the log line in `define-private-route.ts:88` to log only `{ name, code }` (or wrap unexpected errors inside the new query/handler before throwing).

---

### Medium

8. **Clicking an empty past calendar day shortly after midnight logs the workout on the previous day**
   - **Evidence:** [2026-12-17-video-workouts.md](docs/plans/2026-12-17-video-workouts.md#L54), [2026-12-17-video-workouts.md](docs/plans/2026-12-17-video-workouts.md#L124-L125).
     - If the user clicks empty past day Dec 16 at 00:05 AM, `finishedAt` defaults to `Dec 16 00:05`. Selecting a 30-min video sets `start_time = Dec 15 23:35`, so the server derives `date = Dec 15` — saving the workout on the wrong cell.
     - Also §4 (L125) omits specifying that "Log video workout" inside a past day's modal should prefill `finishedAt` for that `selectedDate`, not `now`.
   - **Fix:** For past calendar dates (both empty-day clicks and day-modal "Log video workout"), default `finishedAt` to a safe midday/evening time on that date (e.g. `12:00` or `max(currentTimeOfDay, 12:00)`), and only clamp to `now` when the clicked date is today.

9. **Empty clickable calendar days lack cursor, hover, and keyboard `:focus-visible` styling**
   - **Evidence:** [2026-12-17-video-workouts.md](docs/plans/2026-12-17-video-workouts.md#L124), [RollingCalendarGrid.tsx](src/features/calendar/components/RollingCalendarGrid.tsx#L95-L102), [calendar.css](src/styles/calendar.css#L54-L56), [calendar.css](src/styles/calendar.css#L65-L83).
     - `.rcg-cell` explicitly sets `cursor: default` and `outline: none`, and only `.rcg-cell-workout` restores `cursor: pointer`, `:hover`, and `:focus-visible`. Merely enabling `<button>` on empty past/today days leaves them with `cursor: default` and invisible keyboard focus (violating `PRODUCT.md` WCAG AA and `CLAUDE.md` cursor rules).
   - **Fix:** Add an `.rcg-cell-clickable` (or `:not(:disabled)`) rule in `calendar.css` restoring `cursor: pointer`, subtle hover, and `:focus-visible` ring, and include `"— log video workout"` in the empty-day `aria-label`.

10. **Multi-session location-blur race drops cache invalidation & `locationOverride` masks later edits**
    - **Evidence:** [2026-12-17-video-workouts.md](docs/plans/2026-12-17-video-workouts.md#L164-L166), [WorkoutDetailModal.tsx](src/features/calendar/components/WorkoutDetailModal.tsx#L60-L71), [useCalendarData.ts](src/features/calendar/useCalendarData.ts#L31-L57).
      - If the user edits Session A's location and clicks Session B's switcher chip (firing blur + switch together), ignoring the entire async completion skips `onLocationUpdated` and `invalidateWorkoutSessionData`, leaving Session A's location stale when switching back.
      - In `useCalendarData.ts:53-55`, `locationOverride` is never cleared when `dayQuery` refetches, so editing the same session's location afterwards via `VideoWorkoutForm` will be masked by the stale override until the modal closes.
    - **Fix:** On blur completion, always run `invalidateWorkoutSessionData` and `onLocationUpdated(capturedId, value)` (only guard `setLocationInput` rollback by `capturedId === currentId`), and clear `locationOverride` when `dayQuery` refetches (or drop `locationOverride` once invalidation refetches `dayQuery`).

11. **Location filter chips stay stale on already-mounted views & `duplicate` omitted from invalidation caller list**
    - **Evidence:** [2026-12-17-video-workouts.md](docs/plans/2026-12-17-video-workouts.md#L98-L105), [WorkoutHistoryList.tsx](src/features/workout-history/components/WorkoutHistoryList.tsx#L46-L51), [query-keys.ts](src/lib/api/query-keys.ts#L82-L85), [useWorkoutHistory.ts](src/features/workout-history/useWorkoutHistory.ts#L113-L119), [useWorkoutDetailActions.ts](src/features/workout-detail/useWorkoutDetailActions.ts#L58-L59).
      - Because `WorkoutHistoryList` only calls `fetchLocationNames()` on mount (`WorkoutHistoryList.tsx:47-51`), logging or editing a Video Workout with a new location from `/history` or Home's "Workout Log" tab leaves the filter chips stale until full reload — even though `queryKeys.locations` **already exists** in `query-keys.ts:82-85`.
      - §3 (L98–102) lists callers of `invalidateWorkoutSessionData` for delete and location edit, but omits ordinary-session `duplicate` in `useWorkoutHistory.ts:117` and `useWorkoutDetailActions.ts:59` (which copy sets and must pass `setsChanged: true`).
    - **Fix:** Migrate the `fetchLocationNames()` sites to `useQuery` on the existing `queryKeys.locations.list()` and invalidate `queryKeys.locations.all` inside `invalidateWorkoutSessionData`; add `duplicate` (`setsChanged: true`) to the helper's caller list.

12. **Mobile CTA crowding at 360px, clickable-card event bubbling, and modal combobox overflow**
    - **Evidence:** [2026-12-17-video-workouts.md](docs/plans/2026-12-17-video-workouts.md#L106-L113), [2026-12-17-video-workouts.md](docs/plans/2026-12-17-video-workouts.md#L121), [2026-12-17-video-workouts.md](docs/plans/2026-12-17-video-workouts.md#L156-L159), [WorkoutDashboard.tsx](src/features/workout-session/components/WorkoutDashboard.tsx#L235-L251), [WorkoutSessionCard.tsx](src/features/workout-session/components/WorkoutSessionCard.tsx#L44-L47).
      - `WorkoutDashboard.tsx:235` is already a 2-column grid (`Start Workout` + `Exercises`); squeezing a 3rd CTA "beside Start Workout" at 360px will wrap/cramp unless the mobile grid placement is explicit (e.g., full-width secondary row on `<sm`, 3 columns on `sm+`).
      - `WorkoutSessionCard.tsx:45` has `onClick` on the card wrapper; adding an `"Open video"` `<a>` without `e.stopPropagation()` will open `WorkoutDetailModal` behind the new tab. (Also §5 L159 and §6 L204 state the history card hides sets/volume, whereas `WorkoutSessionCard` never rendered them — only `WorkoutDetailModal` does.)
      - `VideoWorkoutForm` needs a scrollable body (`max-h-[90dvh]`) with sticky footer for mobile keyboards, and its Name combobox popup must not be clipped by `overflow-hidden` on the sheet container.
    - **Fix:** Specify mobile grid placement for the 3rd CTA on Home, call `e.stopPropagation()` on the card's `"Open video"` link (with a test), move the "hides sets/volume" test to `WorkoutDetailModal`, and ensure the combobox popover renders without container clipping.

---

### Low

13. **Trimming vs DB `char_length(name) <= 100` & `datetime-local` second-truncation in edit mode**
    - **Evidence:** [2026-12-17-video-workouts.md](docs/plans/2026-12-17-video-workouts.md#L20), [2026-12-17-video-workouts.md](docs/plans/2026-12-17-video-workouts.md#L50), [2026-12-17-video-workouts.md](docs/plans/2026-12-17-video-workouts.md#L117), [2026-12-17-video-workouts.md](docs/plans/2026-12-17-video-workouts.md#L203).
      - Untrimmed 100-char names with leading/trailing spaces pass `name.trim().length <= 100` in JS but fail `char_length(name) <= 100` (`23514`) in Postgres unless trimmed before persistence.
      - `<input type="datetime-local">` truncates seconds/milliseconds, so comparing formatted values against raw `session.end_time` in edit mode would falsely mark timestamps dirty on a notes-only edit; also §2 L69 mislabels `queries/calendar.ts` as a "month aggregate" (it is a rolling 30-day / date-range aggregate).
    - **Fix:** Trim `name` before validating length and writing to Postgres, and track edit-mode dirty state against the initial `datetime-local` string and integer minutes so untouched timestamps are omitted from PATCH.

---

## Unnecessary Scope / Over-Engineering (for a single-user personal app)

1. **Two-connection concurrency DB test for `GYM06`** ([plan §6 L180](docs/plans/2026-12-17-video-workouts.md#L180))
   - Because `enforce_workout_session_kind()` unconditionally rejects `NULL -> non-NULL` on `video_url` for *every* session regardless of whether sets exist, attaching a link fails with `GYM06` in a single connection. Orchestrating two concurrent Postgres connections to test an already-unconditional transition adds harness complexity with zero extra coverage.
2. **Full page-mode `VideoWorkoutForm` inside `WorkoutSessionManager` + 6-state `detailStatus` machine** ([plan §4 L129–146](docs/plans/2026-12-17-video-workouts.md#L129-L146))
   - No UI link in the app navigates a Video Workout to `/workout?sessionId=...` (both History and Calendar open the dialog). Building a dual dialog/page form layout and refactoring `WorkoutSessionManager`'s ordinary-session loading/error states just for manual URL deep links is heavy; if the loading/error guard is kept, rendering a simple "This is a Video Workout" card with a button that opens the existing dialog (or redirecting to `/history`) avoids maintaining two form layouts.
3. **Unused `startTime` and `endTime` columns in `queries/workout-details.ts`** ([plan §2 L68](docs/plans/2026-12-17-video-workouts.md#L68))
   - Edit mode seeds exclusively from `workoutSessionDetailOptions` (§3 L117), and `WorkoutDetailModal` already receives computed `duration` (`workout-details.ts:112`) and never renders raw `startTime`/`endTime`. Only `name` and `videoUrl` are needed in `workout-details.ts`, its contract, and `WorkoutSessionWithSets`.
4. **Client-sent `date` agreement check on Video POST** ([plan §2 L54](docs/plans/2026-12-17-video-workouts.md#L54))
   - If the server derives `date` from `start_time` and `VideoWorkoutForm` never needs to send `date`, simply rejecting any client-sent `date` on Video Workout POST/PATCH (or ignoring it) is simpler and removes the §2/§6 contradiction.
5. **Keeping component-local `fetchLocationNames()` arrays + mount-refetch tests** ([plan §3 L105](docs/plans/2026-12-17-video-workouts.md#L105))
   - Working around uncached location lists with per-open fetches and bespoke mount-refetch tests is more code (and still buggy on mounted `/history`) than switching the 3 call sites to `useQuery` with the already-defined `queryKeys.locations.list()`.

VERDICT: REVISE

### Claude's response (plan → v5)

Verified each claim against source on main.

Rejected:
- **1a, CHECK passes on null `start_time`**: false. `start_time timestamptz not null` (`20260520000000_init_schema.sql:115`). The TS row types are looser than the DB.

Accepted, with plan changes:
- **1b**: the set trigger is now explicitly `security invoker` with an empty search_path. A test proves that a set insert into a foreign Video Workout comes back not-found, not GYM05.
- **2**: `video_url` presence means the key is present (`null`/`""` → 400). The client must never send `date` for a Video Workout (400), which removes the §2/§6 contradiction. Any Video Workout PATCH containing `date` → 400.
- **3**: strict ISO parsing with `isValidCalendarDate`, range-checked time fields and offsets, `Z` allowed. Start and end offsets may now differ (DST). Duration is checked in ms. `22007`/`22008` map to 400 as a backstop. (The operator is in Singapore with no DST; the change is cheap and removes a footgun.)
- **4**: the route passes `requestedSessionId`, so the first render is `'loading'`, never `'new'`. `resetSession` clears `createdHereSessionId`. Edit seeds only from a post-mount fetch. The `/workout` subtitle is hidden for a Video Workout.
- **5**: the shared `WorkoutDetailModal` branches for Video Workouts via `onEditVideoWorkout`/`onDuplicateVideoWorkout` from both parents. The modal closes before the form opens (no stacked dialogs or Escape clash). The day-modal log action is calendar-only. The calendar day modal closes when an edit moves its session.
- **6**: stub `.not(col,'is',null)` treats undefined as NULL. Confirmed at `stub-supabase.ts:185–189`.
- **7**: confirmed. `define-private-route.ts:88` now logs only `{ name, code }`. It's a one-line change for all private routes; the risk entry was removed.
- **8**: a past-date finished-at defaults to 18:00 on that date (today → now).
- **9**: `.rcg-cell-clickable` gets cursor, hover and focus-visible styles plus an aria-label. Confirmed `.rcg-cell` sets `cursor: default; outline: none`.
- **10**: location-save completion always invalidates and reports to the captured id; only the input rollback is guarded. `locationOverride` clears on `dayQuery` update.
- **11**: location lists move to `useQuery` on the existing (unused) `queryKeys.locations.list()`, and the helper invalidates them. Duplicate callers are added with `setsChanged: true`.
- **12**: Home control as a full-width row under the 2-col grid. "Open video" uses `stopPropagation`. The sets/volume test moves to `WorkoutDetailModal`. Mobile sheet scroll and footer rules added.
- **13**: name trimmed before validation and write. Edit dirty tracking is based on the datetime-local string, and untouched times are omitted. Calendar query relabelled as a rolling range.

Scope cuts accepted:
- concurrency test dropped;
- page-mode form replaced by a small read-only card with an Edit dialog;
- `startTime`/`endTime` dropped from the details projection;
- client `date` rejected instead of checked for agreement;
- location lists via `useQuery` instead of the per-open refetch workaround.

## Round A2 — agy

## 1. Round-1 Finding Check

- **1a (`start_time` nullable in CHECK — rejected):** **Rejection confirmed.** Verified [20260520000000_init_schema.sql](supabase/migrations/20260520000000_init_schema.sql#L115) declares `start_time timestamptz not null`. The looser TS types in `workout-details.ts` and `calendar.ts` do not affect Postgres three-valued logic.
- **1b (`SECURITY INVOKER` on set trigger):** **Resolved** ([plan §1 L27](docs/plans/2026-12-17-video-workouts.md#L27), [§6 L190](docs/plans/2026-12-17-video-workouts.md#L190)).
- **2 (POST/PATCH `date` & `video_url` rules):** **Resolved** ([plan §2 L49–65](docs/plans/2026-12-17-video-workouts.md#L49-L65), [§6 L193–203](docs/plans/2026-12-17-video-workouts.md#L193-L203)). Key-presence check closes the `""`/`null` loophole, and rejecting client-sent `date` on Video Workout POST/PATCH removes the §2/§6 contradiction cleanly.
- **3 (DST offsets & strict ISO parsing):** **Resolved** ([plan §1 L31](docs/plans/2026-12-17-video-workouts.md#L31), [§2 L52–56](docs/plans/2026-12-17-video-workouts.md#L52-L56)).
- **4 (`WorkoutSessionManager` `'new'` flash & stale edit seed):** **Partially resolved — introduced a new High bug** (see §2 below). `requestedSessionId`, `createdHereSessionId` + `resetSession()`, and the simplified read-only deep-link card cleanly fix the `'new'` flash and scope, but gating edit-mode seeding on `isFetchedAfterMount` deadlocks under the app's 30s `staleTime`.
- **5 (`WorkoutDetailModal` Video Edit/Duplicate, dialog stacking, Calendar date-move):** **Resolved** ([plan §4 L131–135](docs/plans/2026-12-17-video-workouts.md#L131-L135)). Closing the detail modal before opening `VideoWorkoutForm` eliminates stacked Escape listeners and z-index collisions.
- **6 (`stub-supabase.ts` `.not(..., 'is', null)`):** **Resolved** ([plan §6 L204–206](docs/plans/2026-12-17-video-workouts.md#L204-L206)).
- **7 (`define-private-route.ts:88` raw error log):** **Resolved** ([plan §2 L79](docs/plans/2026-12-17-video-workouts.md#L79), [§6 L207](docs/plans/2026-12-17-video-workouts.md#L207)).
- **8 (Past empty calendar day midnight wrap):** **Resolved** ([plan §4 L130](docs/plans/2026-12-17-video-workouts.md#L130)). 18:00 local guarantees any 1–600 min workout stays on the clicked past date.
- **9 (`.rcg-cell-clickable` cursor/hover/focus-visible + aria-label):** **Resolved** ([plan §4 L129](docs/plans/2026-12-17-video-workouts.md#L129)).
- **10 (Multi-session location-blur race & `locationOverride`):** **Resolved** ([plan §5 L172–174](docs/plans/2026-12-17-video-workouts.md#L172-L174)).
- **11 (Locations on `useQuery` + `duplicate` invalidation callers):** **Resolved** ([plan §3 L96–108](docs/plans/2026-12-17-video-workouts.md#L96-L108)).
- **12 (Mobile 360px layout, card `stopPropagation`, modal sheet scroll/combobox):** **Resolved** ([plan §3 L120](docs/plans/2026-12-17-video-workouts.md#L120), [§4 L126](docs/plans/2026-12-17-video-workouts.md#L126), [§5 L166–167](docs/plans/2026-12-17-video-workouts.md#L166-L167), [§6 L217](docs/plans/2026-12-17-video-workouts.md#L217)).
- **13 (Trim `name` before validation/write & `datetime-local` dirty tracking):** **Resolved** ([plan §2 L51](docs/plans/2026-12-17-video-workouts.md#L51), [§3 L122](docs/plans/2026-12-17-video-workouts.md#L122), [§6 L193](docs/plans/2026-12-17-video-workouts.md#L193)).

---

## 2. New Issues Introduced by v5

### High

1. **Edit mode `isFetchedAfterMount` deadlocks on fresh cache under the app's 30s `staleTime`**
   - **Evidence:** [2026-12-17-video-workouts.md](docs/plans/2026-12-17-video-workouts.md#L122), [2026-12-17-video-workouts.md](docs/plans/2026-12-17-video-workouts.md#L144), [2026-12-17-video-workouts.md](docs/plans/2026-12-17-video-workouts.md#L216), [router.tsx](src/router.tsx#L66-L70), [client.ts](src/features/workout-session/client.ts#L41-L46).
     - `createRouter()` sets `defaultOptions: { queries: { staleTime: 30_000, retry: 1 } }` ([router.tsx:66-70](src/router.tsx#L66-L70)), and `workoutSessionDetailOptions` ([client.ts:41-46](src/features/workout-session/client.ts#L41-L46)) uses TanStack Query's default `refetchOnMount: true` (refetch only when stale).
     - Whenever `editorDetail(id)` is warm and **fresh** (< 30s old), mounting `VideoWorkoutForm` in edit mode issues **no** fetch, so `isSuccess` is `true`, `fetchStatus` is `'idle'`, and **`isFetchedAfterMount` stays `false` forever** — leaving the edit form permanently stuck unseeded/loading.
     - This triggers 100% of the time when clicking **Edit** on the `/workout?sessionId=<video-id>` deep-link card (which just fetched `editorDetail(id)`) and whenever the user opens Edit from History/Calendar, cancels, and reopens Edit within 30s. Because unit tests typically construct `new QueryClient()` with `staleTime: 0`, the planned test at [§6 L216](docs/plans/2026-12-17-video-workouts.md#L216) will pass while production deadlocks.
   - **Fix:** Pass `refetchOnMount: 'always'` on `VideoWorkoutForm`'s edit-mode `useQuery({ ...workoutSessionDetailOptions(id), refetchOnMount: 'always' })` so a post-mount fetch always executes even against a fresh 30s cache, and run the §6 L216 edit-seeding test with `staleTime: 30_000` (matching [router.tsx:68](src/router.tsx#L68)).

VERDICT: REVISE

### Claude's response (plan → v5.1)

Accepted. Confirmed `staleTime: 30_000` at `router.tsx:68` and no `refetchOnMount` override in `workoutSessionDetailOptions` (`client.ts:41–46`). The edit-mode query now uses `refetchOnMount: 'always'`, and the seeding test runs with the production `staleTime`, covering the warm deep-link and cancel-then-reopen cases.

## Round A3 — agy

## 1. Round-2 Finding Check

- **Edit mode `isFetchedAfterMount` deadlock under 30s `staleTime`:** **Resolved.**
  - [2026-12-17-video-workouts.md](docs/plans/2026-12-17-video-workouts.md#L122) now specifies `refetchOnMount: 'always'` on `VideoWorkoutForm`'s edit-mode `useQuery` (leaving `workoutSessionDetailOptions` at [client.ts](src/features/workout-session/client.ts#L41-L46) unchanged for other callers). In `@tanstack/react-query` v5 (`^5.101.2` in [package.json](package.json#L26)), `refetchOnMount: 'always'` forces a post-mount fetch regardless of the 30s `staleTime` in [router.tsx](src/router.tsx#L68), advancing `dataUpdateCount` so `isFetchedAfterMount` flips `true` even on identical payloads and warm caches.
  - [2026-12-17-video-workouts.md](docs/plans/2026-12-17-video-workouts.md#L216) updates the edit-seeding test to run with `staleTime: 30_000` covering both warm-cache paths (deep-link card **Edit** and cancel-then-reopen).

## 2. New Blocking / High Issues

None.

VERDICT: APPROVED

## Resolution (second reviewer)

Converged: agy (Gemini 4 Neon High) gave **VERDICT: APPROVED** in round A3 of 3, on plan v5.1.

Codex approved v4 (round 5). The v5/v5.1 changes since then are agy's 12 accepted findings plus the `refetchOnMount` fix; they have been reviewed by agy only. Awaiting operator sign-off before any code.
