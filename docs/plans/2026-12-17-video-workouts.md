# Plan: Video Workouts (log home follow-along videos)

_Locked via grill-with-docs — by Claude + Eddie, 2026-12-17. Terms per CONTEXT.md (Video Workout, Video Link, Workout Session, Workout Location, Workout Set). Decision record: ADR-0008. Revision v5 (Codex APPROVED v4 in round 5; v5 applies the agy/Gemini Neon review, round A1)._

## Goal

Let the operator record a home follow-along video (e.g. a Jordan Yeoh YouTube routine) as a **Video Workout**: a Workout Session carrying a **Video Link**, a name, a duration, and optional Workout Location and notes, with **no Workout Sets**. It is logged after the fact through a quick form in about 10 seconds. Past Video Links are suggested so a repeat video fills in its name, link, duration and location. Video Workouts count on the calendar, in history and toward streaks like any Workout Session; exercise progress ignores them.

## Approach

### 1. Schema — migration `supabase/migrations/20261217000000_video_workouts.sql`

- `alter table public.workout_sessions add column video_url text` (nullable).
- **Row check `workout_sessions_video_workout_check`** (row-local half of the invariant):
  ```sql
  video_url is null or (
        char_length(video_url) <= 2048
    and video_url ~* '^https?://[^/?#\s]+'
    and video_url !~ '\s'
    and name is not null and btrim(name) <> '' and char_length(name) <= 100
    and end_time is not null
    and end_time - start_time between interval '1 minute' and interval '10 hours'
  )
  ```
  Violations are `23514`, which `errors.ts:91` already maps to 400.
- **Session kind is immutable** (v3, Codex round 3). Trigger fn `public.enforce_workout_session_kind()` runs on `workout_sessions` **BEFORE UPDATE** (`security invoker`, `set search_path = ''`). It raises `GYM06` when `(old.video_url is null) is distinct from (new.video_url is null)`. An ordinary session can never gain a link and a Video Workout can never lose one, even by direct Supabase writes. Changing a Video Workout's link to another valid link is allowed.
- **No sets on a Video Workout.** Trigger fn `public.enforce_video_workout_has_no_sets()` runs on `workout_sets` **BEFORE INSERT OR UPDATE OF workout_id** (`security invoker`, `set search_path = ''`, never `security definer`). It raises `GYM05` when the parent session's `video_url is not null`. Because the kind is fixed at session INSERT and immutable afterwards, a set insert can't race a link attach, so no row lock is needed. As invoker, the parent lookup runs under RLS: another user's Video Workout is invisible, so the trigger passes and the RLS check rejects the insert (404, not a 409 that would leak the session's existence and kind).
- Error mapping in `src/lib/api/errors.ts` (both codes are free):
  - `GYM05` → 409 "Video Workouts can't have sets";
  - `GYM06` → 409 "A workout can't switch between a Video Workout and a regular workout";
  - also map `22007`/`22008` (invalid datetime format / field overflow) → 400. They are backstops, since the route validates timestamps first.
- RLS: the existing row-level owner policies cover the new column; no policy change. The triggers are the guard against direct owner writes (RLS lets owners insert sets into any owned session).
- **Types** (`src/lib/types/database.ts` has hand-written domain types, not generated Row/Insert/Update):
  - add optional `video_url?: string | null` to `WorkoutSession` / `WorkoutSessionInput`;
  - add a nullable field on the query-row types in `queries/workout-sessions.ts`;
  - map the field in their mappers.
  Existing ordinary-session callers are untouched.

### 2. API

- **Link policy** (one shared fn `normalizeVideoLink` in `src/features/video-workout/model.ts`, imported by route and form):
  1. Trim the input.
  2. Reject any internal whitespace.
  3. `new URL(input)` must succeed with protocol `http:`/`https:` and a non-empty `hostname`.
  4. **Store `url.href`**, the serialized form, and validate its length ≤ 2048.

  The DB check is the backstop, and render-time protocol checking stays on.
- **`POST /api/workout-sessions`**:
  - When the body **contains the `video_url` key** (`'video_url' in body` and the value is not `undefined`), it is a Video Workout create. `null`, `""` or a non-string value → 400, never a silent ordinary session (route handlers do not run zod at runtime, so this is checked explicitly). Require all of:
    - `video_url` passes the link policy;
    - `name`, **trimmed before validation and before the write**, is non-blank and ≤ 100 characters;
    - `start_time` and `end_time` are strict ISO strings **with an explicit offset**: `YYYY-MM-DDTHH:MM[:SS[.sss]]` plus `Z` or `±HH:MM` within `-12:00..+14:00`; the date part passes `isValidCalendarDate` (so `2026-02-31` → 400 instead of rolling over), and the time fields are in range. The two offsets **may differ** (a workout can span a DST change);
    - duration, measured in milliseconds, is 60 000–36 000 000 (1–600 minutes, matching the Postgres interval check);
    - `end_time ≤ now + 5 min` (no future workouts).
  - **Date contract**: for a Video Workout the server **derives** `date`. It is the calendar date of `start_time` read in that string's own offset, i.e. the user's local start date, the same rule as `getLocalCalendarDate` on the client. The client **must not send `date`** for a Video Workout; a body with both `video_url` and `date` → 400. (Simpler than an agreement check, and the form never sends it.)
  - **Separately from the 5-minute timestamp tolerance**, the derived date must be ≤ *server now expressed in the submitted offset*. Otherwise → 400. Example: server now 23:59+08:00 and start 00:00+08:00 the next day passes the tolerance but fails this check. So calendar summaries and streaks can't anchor on a future Video Workout. A midnight-boundary regression test pins it.
  - Derivation happens **only at the request boundary, where the original offset exists**. Postgres `timestamptz` keeps the instant but not the offset, so stored rows come back UTC-normalized.
  - Without `video_url`, behaviour is unchanged. An *invalid* link is a 400; an *omitted* link is an ordinary session.
- **`PATCH`**:
  - Validate the **resulting row**: merge the patch over the current session, and if the result is a Video Workout, apply the same rules.
  - A Video Workout PATCH that changes `start_time` or `end_time` must send both, offset-qualified. The server re-derives `date` from them and applies the not-in-the-future check.
  - Any Video Workout PATCH body containing `date` → 400, whatever else it contains (e.g. `{ name, date }`); the date only ever moves through `start_time`/`end_time`.
  - A PATCH body containing the `video_url` key follows the POST rules for presence: `null` or `""` → 409 via the kind rule (clearing), an invalid string → 400.
  - Metadata-only PATCHes (`{ notes }`, `{ location_name }`, `{ name }`) need nothing else restated. They **keep the stored `date` and skip date derivation and consistency checks entirely**; the stored timestamps are UTC-normalized and can't reproduce the local date. The row check and name/link rules still apply. Link, date, timestamps and duration stay unchanged.
  - Any change to whether `video_url` is null → 409 (mirrors `GYM06`).
- **`duplicate()`** (`queries/workout-sessions.ts:220`): immediately after the owned source lookup and before creating any row, return 409 if the source has `video_url`. The UI never calls it for a Video Workout (§4).
- **Templates**: `queries/workout-templates.ts` create with `sourceSessionId` pointing at a Video Workout → 409. No empty template is made.
- **Projections**. Each query selects its own columns, so each is updated explicitly:
  - `queries/workout-sessions.ts` list and editor detail: `video_url`.
  - `queries/workout-details.ts` (calendar/history day detail): add `name` and `videoUrl` only, for chips and display. Duration is already computed there (`workout-details.ts:112`); edit mode seeds from the editor detail, so raw times are not needed.
  - `queries/calendar.ts` rolling date-range aggregate: add `hasVideoWorkout: boolean` per day. It carries no link, because a day can hold two videos.

  Route Contracts and response types are updated to match.
- **`GET /api/video-links`** (`src/routes/api.video-links.ts`, `privateMethod`, `Cache-Control: private, no-store`, matching `api.workout-locations.ts:23`; a private link may carry an unlisted id):
  - Reads the user's Video Workouts ordered `end_time desc, id desc`, with `.limit(200)` (the PostgREST cap lesson from #0007).
  - Dedupes by `video_url` in the handler, keeping the first (latest by workout time).
  - Returns up to 50 of `{ videoUrl, name, durationMinutes, locationName }`.
  - Registered in `tests/routes/server-route-registration.test.ts` and `scripts/http-parity/routes.ts`.
- **Logging**: new handlers log operation name, status and SQLSTATE only, never the link, notes or the raw Postgres error detail (a check violation's detail contains the failing row). Because `/api/video-links` and the session routes go through `privateMethod`, whose catch at `define-private-route.ts:88` logs the raw error object for any ≥ 500, that one line is changed to log only `{ name, code }` of the error. It is a one-line change that applies to all private routes, needed for this guarantee to hold; a test asserts the log call carries no row detail.

### 3. Feature `src/features/video-workout/`

Built in feature-first layering: `model.ts`, `client.ts`, one hook, presentational components.

- **`model.ts`**:
  - `isVideoWorkout(x)`: a typed helper accepting both projection shapes (`{ video_url?: string | null }` from sessions, `{ videoUrl?: string | null }` from calendar detail), with tests for each;
  - `safeVideoHref(link)`: returns the normalized href or `null`. Links render **only** when it succeeds; a legacy or bad value renders as plain text with no anchor;
  - `normalizeVideoLink`;
  - duration math (`start_time = finishedAt − minutes`);
  - local-date derivation via `getLocalCalendarDate`;
  - form validation (minutes 1–600, finished-at not in the future).
- **`client.ts`**:
  - `videoLinksOptions(userId)`, keyed `queryKeys.videoWorkouts.links(userId)`, so it is **user-scoped**;
  - `logVideoWorkout` and `updateVideoWorkout`, using the envelope helpers.
- **Shared invalidation helper** `invalidateWorkoutSessionData(queryClient, { setsChanged, keepEditorDetailId? })` in `src/lib/api/`.
  - It always invalidates `['workout-sessions']`, `['calendar']`, the video-links prefix, `queryKeys.locations.all` and `workoutTemplates.nextWorkout()`.
  - It invalidates `['exercises','recent']` only when `setsChanged`.
  - With `keepEditorDetailId`, that editor-detail query is marked stale with `refetchType: 'none'`, preserving the deliberate exclusion in `useWorkoutSession.ts:330–355`. The existing regression test (`useWorkoutSession.test.tsx:934–979`) is ported to `editorDetail()` and must stay green.

  Callers:
  - video create/update/delete pass `setsChanged: false`;
  - history delete and calendar-detail delete pass `setsChanged: true`;
  - ordinary-session duplicate (`useWorkoutHistory.ts:117`, `useWorkoutDetailActions.ts:59`) passes `setsChanged: true`, since it copies sets;
  - inline location edit passes `setsChanged: false`;
  - `useWorkoutSession` keeps its own options through the helper.

  This means deleting a video or editing its location never leaves a stale suggestion.
- **Workout Location lists move to TanStack Query.** Today the manager (`WorkoutSessionManager.tsx:70`), history list (`WorkoutHistoryList.tsx:48,148`) and detail modal (`WorkoutDetailModal.tsx:55`) call `fetchLocationNames()` into component-local arrays, although `queryKeys.locations.list()` already exists unused (`query-keys.ts:82–85`). Add `locationNamesOptions()` on that key and switch those call sites, plus `VideoWorkoutForm`, to `useQuery`. The shared helper invalidates `queryKeys.locations.all`, so a location first entered on a Video Workout reaches already-mounted views (e.g. `/history`) at once. This replaces the earlier per-open refetch workaround and its bespoke tests, and drops the manual refetch at `WorkoutHistoryList.tsx:148`.
- **`VideoWorkoutForm`** (dialog/bottom sheet, mobile-first, ≥ 44px targets). Fields:
  - **Name** (required): a combobox over past-video suggestions. Picking one fills link, minutes and location.
  - **Video Link** (required).
  - **Minutes** (required).
  - **Finished at** (date-time, default now, max now).
  - **Workout Location** (optional; the existing autocomplete).
  - **Notes** (optional).

  States:
  - Suggestions load **non-blocking**. Manual entry works while they load, if they fail (small "Couldn't load past videos · Retry"), or when there are none.
  - Save shows a busy state; errors render inside the dialog (#0024 pattern).
  - Mobile layout: a scrollable body (`max-h-[90dvh]`) with a sticky Save/Cancel footer that stays above the on-screen keyboard, and a Name suggestion popover that is not clipped by the sheet's `overflow-hidden`.
  - It renders above any open `WorkoutDetailModal` only after that modal closes (see §4), so there is never a stacked pair of dialogs or a shared Escape listener.
- **Edit mode** seeds from the **editor-detail query by session id** (`workoutSessionDetailOptions`, which includes `name`, `start_time`, `end_time`, `video_url`, `location_name`, `notes`). It seeds once, from a fetch made after the form mounted: the edit-mode query uses `refetchOnMount: 'always'` and seeds when `isFetchedAfterMount` is true. Without `'always'`, a cache fresher than the app's 30 s `staleTime` (`router.tsx:68`, ADR-0007) would issue no fetch and the form would never seed. It is never seeded from the calendar projection or with defaults. Dirty tracking compares against the initial `datetime-local` string and integer minutes (not the raw stored timestamps, which carry seconds), and untouched time fields are **omitted** from the PATCH, so editing notes cannot move the timestamps. Every field is editable except clearing the link.

### 4. Entry points and routing

- **Home overview** (`WorkoutDashboardOverview`, home `/`): a secondary "Log video workout" control as a **full-width row below** the existing two-column Start Workout / Exercises grid (`WorkoutDashboard.tsx:235`), at every width, so 360px never gets a cramped third column. It is added once; `WorkoutDashboard` with `showOverview={false}` on `index.tsx:101` gets no second copy.
- **`/workout` with no active session** (`WorkoutSessionManager`'s new-session/empty state): the same secondary control.
- **Calendar**:
  - **Empty past and today days become clickable**: change `RollingCalendarGrid.tsx:98–99` and `CalendarDashboard.handleDayClick`. Add an `.rcg-cell-clickable` rule in `calendar.css` restoring `cursor: pointer`, a hover state and a `:focus-visible` ring (the base `.rcg-cell` sets `cursor: default; outline: none`), and an aria-label ending "— log video workout". Future empty days stay disabled.
  - **Finished-at default for a chosen date**: today → now; a past date → that date at 18:00 local. (Using the current time of day would put a click on yesterday at 00:05 into the day before yesterday once the duration is subtracted; with the 10-hour cap an 18:00 finish never crosses midnight.) The same rule applies to the day modal's action below.
  - Days with sessions open the day modal as today, which also gains a "Log video workout" action, **shown in calendar mode only** (not when the same modal is opened from history).
  - When an edit moves the calendar's selected session to another date, the day modal closes (otherwise it would show "No workout found").
- **Edit / Duplicate on a Video Workout**. `WorkoutDetailModal` is shared by `CalendarDashboard` and `WorkoutHistoryList`, and history wires Duplicate straight to `duplicateSession` (`WorkoutHistoryList.tsx:143`) while Edit is a hard-coded `/workout` link. So the modal itself branches on `isVideoWorkout`: for a Video Workout its Edit and Duplicate call new `onEditVideoWorkout(id)` / `onDuplicateVideoWorkout(id)` props that **both** parents supply. The modal closes first, then `VideoWorkoutForm` opens; no stacked dialogs and no shared Escape listener. History's `WorkoutSessionCard` uses the same callbacks.
  - Edit opens `VideoWorkoutForm` in edit mode.
  - Duplicate opens it prefilled from the session with finished-at = now; it never calls `duplicate()`.
- **Deep link `/workout?sessionId=<Video Workout>`**: guarded **inside `WorkoutSessionManager`**, not at the route.
  - `useWorkoutSession` gains a **separate** `createdHereSessionId`. It is set only by the manual-create path (`useWorkoutSession.ts:364`) and the template-create path (`:412`), never by the detail-seed path (`:274`), and `resetSession()` (`:147–164`) clears it. `loadedSessionId` is set by all three, so it can't tell them apart.
  - **No `'new'` flash on first paint**: `WorkoutPage` seeds its scaffold in an effect (`workout.tsx:50–62`), so the first render (and SSR) has no session. The route passes `requestedSessionId={sessionId}` to `WorkoutSessionManager`, and a requested-but-unseeded id counts as `'loading'`, never `'new'`.
  - The hook exposes `detailStatus: 'new' | 'local' | 'loading' | 'error' | 'ready'` and `retryDetail()`, which refetches `editorDetail(id)`:
    - `'new'`: no session and no requested id (plain `/workout`).
    - `'local'`: `session.id === createdHereSessionId`; nothing to load.
    - otherwise the editor-detail query status.
  - The mounted manager picks its state in this **priority order**:
    1. **resolved editor detail with `video_url`**: a small read-only **Video Workout card** (marker, name, duration, "Open video") with **Edit** (opens `VideoWorkoutForm` as a dialog) and **Back to history**. This always wins, whatever else is true. There is no page-mode form: no UI navigates a Video Workout here (history and calendar open the dialog), so only hand-typed or stale links land here and one form layout is enough. The page heading and the "Track your exercises, sets, reps, and weights" subtitle (`workout.tsx:104–110`) are hidden in this state.
    2. **`'new'`**: today's new-workout editor, including the new "Log video workout" control.
    3. **`'local'`**: today's editor.
    4. **`'loading'`**: a skeleton. Lifecycle buttons, delete and add-exercise are **hidden**, which changes today's behaviour where they show over the scaffold (`useWorkoutSession.ts:814–819`, `WorkoutSessionManager.tsx:419,625–654`).
    5. **`'error'`**: an inline error with **Retry** (`retryDetail`) and **Back to history**. Today `InlineError` has no retry, so these are new controls.
    6. **`'ready'` without `video_url`**: today's editor.

    Tests cover each state, plus "loaded Video Workout never renders the set editor" and "template-created session stays `'local'` and keeps planned exercises".
  - There is no route-level skeleton swap, so a locally created session writing its id to the URL never remounts the manager, and planned template exercises survive (`workout.tsx:35–42`).
  - **Leaving the deep-link card**: a successful Save from its Edit dialog, a delete, or Back to history all `navigate({ to: '/history', replace: true })`, so the URL no longer holds the video session id.
  - **Edits opened from history or calendar** use dialog mode over the invoking view; closing returns to it.
- **Fix #0028 (query-key collision, prerequisite)**:
  - Split `queryKeys.workoutSessions.detail(id)` into `editorDetail(id)` (editor `WorkoutWithDetails`) and `historyDetail(id, date)` (history/calendar `SelectedWorkout`). The history fetch depends on `session.date` (`workout-history/client.ts:62–74`), so the date is part of the key: a session moved to another date can't serve a cached `null`. Both stay under the `['workout-sessions', …]` prefix, so prefix invalidation is unchanged.
  - When an edit changes a session's date while its history detail is open, the history selection is closed (`useWorkoutHistory`'s retained selected session is cleared on a successful date change).
  - Regression tests:
    - open history detail, then the editor, with a warm cache in both directions;
    - edit a Video Workout to another date with its history detail open, then reopen it, and it renders.

### 5. Display

- **History card and detail modal** for a Video Workout:
  - a video marker, the name and the duration;
  - an "Open video" link (`target="_blank" rel="noopener noreferrer"`, rendered only when the stored link re-passes the protocol check). On `WorkoutSessionCard`, whose whole wrapper is clickable (`WorkoutSessionCard.tsx:45`), the link calls `e.stopPropagation()` so it doesn't also open the detail modal;
  - in `WorkoutDetailModal` (the only place that renders them), Total Sets, Total Volume and the exercise list are hidden.
- **Calendar cell**: a small video marker when `hasVideoWorkout`. Intensity for a Video-Workout-only day stays as computed ("light"), accepted for v1.
- **Multi-session days**: the calendar day modal currently shows only `dayQuery.data[0]`. Fix in scope:
  - When the day has more than one session, show a **session switcher** (chips: name or "Workout", plus a video marker). The selected session id drives detail, edit, duplicate, delete and location edit.
  - Delete confirmation **captures the target session id** when it opens, and switching the selection resets transient action state (pending confirm, errors).
  - Location-edit callbacks pass the actual session id; `locationOverride` stays keyed by id and is **cleared whenever `dayQuery` data updates** (`useCalendarData.ts:53–55` never clears it today), so a later location change made through `VideoWorkoutForm` isn't masked.
  - `WorkoutDetailModal`'s location input resets on **session id** change, not only on `locationName` change (`:46–51`), so two sessions with the same saved location don't share a stale input.
  - Async location save completion and rollback (`:60–70`) capture the session id at blur. On completion, invalidation and `onLocationUpdated(capturedId, value)` **always** run; only the `setLocationInput` rollback is skipped when the selected id has changed, so switching chips mid-save never loses the update.
- **Progress**: no change; zero-set sessions never reach it.

### 6. Tests (TDD, red→green per slice)

- **DB (real Postgres, not the stub)**: run against local `supabase start` if Docker is available, otherwise a Supabase branch after the operator OKs the cost (metered-service budget rule).
  - The check rejects `javascript:`, whitespace, `end ≤ start`, blank name, and > 10 h.
  - The check rejects `https://` and `https://?` (no authority).
  - The triggers reject:
    - a set on a Video Workout;
    - set reassignment into one;
    - attaching a link to an **empty** ordinary session (`GYM06`);
    - clearing a link (`GYM06`).
  - The triggers allow changing a Video Workout's link to another valid link.
  - (No two-connection concurrency test: the kind trigger rejects every null↔non-null transition unconditionally, so single-connection tests cover it fully.)
  - Direct owner writes go through RLS and hit the triggers; a foreign owner can't see or write.
  - **A set insert into another user's Video Workout is rejected as not-found (RLS), not `GYM05`**, proving the invoker trigger leaks nothing.
  - Suggestion ordering is checked against real Postgres with deliberately conflicting `end_time` and `id` values.
- **Routes**:
  - Video POST validation: invalid link, bad protocol, whitespace, `video_url: null`, `video_url: ""`, naive timestamps, impossible dates (`2026-02-31`), out-of-range offset (`+25:00`), future end, 0 or 601 minutes, a 100-character name padded with spaces (accepted after trimming).
  - An omitted `video_url` key still creates an ordinary session.
  - Date contract:
    - any client `date` on a Video Workout POST → 400;
    - differing start/end offsets are accepted, and the date comes from the start's offset;
    - the derived date equals the local start date across midnight (e.g. `23:50+08:00` start);
    - **future local date rejected at the boundary**: server now 23:59+08:00, start 00:00+08:00 the next day, 1 minute long → 400;
    - **metadata-only PATCH against a UTC-normalized stored row**: create at `2026-12-17T00:10:00+08:00` (stored date 2026-12-17, read back as `…16:10:00Z`), then PATCH `{ notes }` → 200 and the date is still 2026-12-17. Run against real Postgres as well as the stub.
  - PATCH merged-row rules:
    - blank name, clearing end time, clearing the link (`null` and `""`), adding a link to an empty session, date-only PATCH, `{ name, date }` PATCH → rejected;
    - **positive**: `{ notes }`-only, `{ location_name }`-only and `{ name }`-only PATCHes on a Video Workout succeed with link, date, timestamps and duration unchanged.
  - **Contract stub fixes**, each with its own test, before writing the suggestion tests:
    - `tests/contract/stub-supabase.ts:85–101` applies chained `.order()` calls with the last one as primary. Make it lexicographic (first call primary).
    - `.not(col, 'is', null)` at `:185–189` compares `readCol(r, col) !== null`, so a fixture row with no `video_url` (undefined) wrongly matches. Treat `undefined` as NULL, mirroring `.is()` at `:179–180`.
  - `define-private-route.ts` logs only `{ name, code }` for a ≥ 500 error.
  - `duplicate()` 409.
  - Template-from-Video-Workout 409.
  - `/api/video-links`: dedupe, ordering, tie-break, the 50 cap, user scope, anonymous 401, private cache header.
  - **Projection tests assert the selected column lists**: the contract stub returns full fixture rows, so a missing `video_url` in a real select would otherwise pass.
- **`model.ts`**: link normalization (`https:example.com` → stored `href`), duration and local date across midnight, future-time rejection.
- **Components**:
  - the form works with suggestions loading or failed, and prefills from a suggestion;
  - edit mode never rewrites timestamps when only notes change;
  - edit mode waits for a post-mount fetch before seeding, and still seeds when the cache is fresh. The test uses a QueryClient with `staleTime: 30_000` (the production default), with a warm cache from the deep-link card and from a cancel-then-reopen;
  - `WorkoutDetailModal` hides sets/volume for a Video Workout; the history card shows the link, and clicking it does not open the modal;
  - Edit/Duplicate on a Video Workout from both the calendar and the history modal open the form (closing the modal), and history Duplicate never calls `duplicate()`;
  - the manager renders the Video Workout card for a deep link, its first render is `'loading'` (never the new-workout editor), and it keeps template exercises for a locally created session;
  - an empty past calendar day opens the form with finished-at 18:00 on that date, today opens with now, and a future day does not open;
  - a location first entered on a Video Workout appears in mounted `/history` filter chips without a reload;
  - a location save that resolves after switching sessions still updates the original session;
  - the switcher captures the delete target id;
  - #0028 warm-cache regression.

### 7. Release

- Branch `feat/video-workouts`, built via the `crew` skill. Commit from a local clone, because the NAS copy can't commit (husky).
- Apply the migration to production Supabase **before** promoting. It is additive, and the old build ignores `video_url`.
- Preview gate:
  - log, edit, duplicate and delete a Video Workout on the preview while signed in;
  - check the calendar (including a mixed gym + video day), history, suggestions and progress;
  - screenshot at 360–390px, which is a hard gate.
- Promote per the Vercel production-redeploy gotcha.

## Crew spec (build run `vw`, 2026-12-17)

- **Goal chain**: no campaign → *let the operator record home follow-along video sessions in Gymmie so their real training shows on the calendar, in history and in streaks*.
- **Advisor**: phase 2 is satisfied by the plan reviews: Codex 5 rounds (APPROVED v4) and agy/Gemini Neon High 3 rounds (APPROVED v5.1); log in `2026-12-17-video-workouts-PLAN-REVIEW-LOG.md`. Operator signed off v5.1 on 2026-12-17.
- **Frozen contracts** (tickets build against these; changing one needs the orchestrator):
  - `queryKeys.workoutSessions.editorDetail(id)` and `.historyDetail(id, date)` (both under `['workout-sessions', …]`); `queryKeys.videoWorkouts.links(userId)`; existing `queryKeys.locations.list()`.
  - `src/features/video-workout/model.ts` exports `normalizeVideoLink(input: string): string | null`, `safeVideoHref(link: string | null | undefined): string | null`, `isVideoWorkout(x: { video_url?: string | null } | { videoUrl?: string | null }): boolean`.
  - API: `POST/PATCH /api/workout-sessions` accept `video_url` per §2; `GET /api/video-links` → envelope `data: Array<{ videoUrl: string; name: string; durationMinutes: number; locationName: string | null }>`; session list/editor detail rows carry `video_url: string | null`; day detail (`SelectedWorkout`/`WorkoutSessionWithSets`) carries `name` and `videoUrl`; calendar day aggregate carries `hasVideoWorkout: boolean`.
  - Error codes: `GYM05`, `GYM06` → 409; `22007`/`22008` → 400.
  - `invalidateWorkoutSessionData(queryClient, { setsChanged: boolean; keepEditorDetailId?: string })` in `src/lib/api/`.
  - `WorkoutDetailModal` gains `onEditVideoWorkout?(id: string)` and `onDuplicateVideoWorkout?(id: string)`.
- **Test seams**: contract stub (`tests/contract/stub-supabase.ts`) for routes; Vitest + Testing Library for hooks/components with a QueryClient at `staleTime: 30_000` where seeding matters; real Postgres for the migration (§6). Acceptance = §6 lists.
- **Risk note**:
  - *data*: additive nullable column + two triggers on prod; migration applied before promote; trigger correctness needs real Postgres (no Docker on OAK → Supabase branch, metered, operator OK required).
  - *security*: link rendering (protocol allow-list, `noopener`), invoker triggers under RLS, no row data in logs.
  - *UI*: calendar/history/manager behaviour changes for ordinary sessions too (loading state hides lifecycle buttons; multi-session switcher); 360–390px screenshot gate.

## Key decisions & tradeoffs

- **Session-level only; Video Workouts never have Workout Sets** (operator, rounds 1 and 3). The video dictates reps and timing.
- **Same Workout Session, marked by `video_url`; no `kind` column** (ADR-0008). Calendar, history and streaks work unchanged. The cost is that a linkless video workout can't exist, which the operator accepted.
- **The invariant lives in the DB**:
  - a row check for link format, name, completion and duration bounds;
  - an immutable-kind trigger;
  - a "no sets on a Video Workout" trigger.

  The API mirrors it for good error messages. RLS alone would let direct owner writes break it.
- **Session kind is immutable** (Codex round 3). An ordinary session can't gain a link and a Video Workout can't lose it; delete and re-log instead. Because the kind is fixed at INSERT, the set-insert vs link-attach race can't occur, so no row locking is needed.
- **The server derives a Video Workout's date** from its offset-qualified start time, so the date can't disagree with the timestamps or be in the future.
- **Quick log after, any http/https link, user-typed title, suggestions instead of a managed library, no YouTube calls** (rounds 1–3).
- **Deep-link guard inside the manager, not at the route**: preserves the existing no-remount design for template sessions and reuses #0025 loading and error handling.
- **Calendar gains empty-day logging and a multi-session switcher**: both are needed for the operator's chosen calendar entry point to work.

## Risks / open questions

- The two triggers are new to this schema. Correctness depends on the real-Postgres tests in §6.
- Hiding lifecycle buttons while an externally opened session loads changes current editor behaviour for ordinary sessions too. This is intended (it closes the #0025-family window), but it is a visible change.
- Real-Postgres tests need either Docker (local Supabase) or a metered Supabase branch. Ask the operator before using a branch.
- Calendar intensity for a hard video-only day shows "light". Accepted for v1.
- `calculateCurrentStreak` would anchor on a future-dated session. Video Workouts can't be future-dated now, but ordinary sessions still could. Pre-existing, out of scope; log it if it is confirmed.
- QueryClient is not cleared on an in-place auth identity change. Video-links is user-scoped, but other private keys are not. Pre-existing; out of scope, to be recorded.
- Supabase domain types are hand-written placeholders, so type safety on the new column relies on tests.

## Out of scope

- Per-exercise or benchmark sets on Video Workouts; conversion between session kinds.
- YouTube title/thumbnail fetching, an embedded player, a live timer.
- A managed video library, Video Workout templates, an effort/RPE rating.
- Calendar intensity rework, video analytics in progress, and streak future-date hardening for ordinary sessions.

## Addendum 2026-12-18: Gym | Video switch on the Workouts tab (crew run `vs`)

Operator decision (2026-12-18, after a UI/UX debate). On `/workout` the in-card purple "Log video workout" button had two problems: what you typed in the card was lost when the video form opened, and the gym form ranked above video even though video is now the common case. It is replaced by a **kind switch** in the Log Workout card.

- **Where it shows:** a two-option switch, **Gym | Video**, at the top of the card. It appears only in the new-session state: `detailStatus === 'new'`, not started, no template. Editing, template start and started sessions are unchanged.
- **Gym side:** today's form (Name, Notes, Location, Date) and **Start Workout**, unchanged.
- **Video side:** the card swaps *in place* (no dialog) to the Video Workout fields: Name (with suggestions), Video link, Minutes, Finished at (defaults to now), Location, Notes, plus **Save**.
  - Save follows the same create path and validation as `VideoWorkoutForm` create mode.
  - On success it calls `onLeaveToHistory`, as before.
- **Default side:** the switch opens on the last-used kind, stored per device in `localStorage` (key `gymmie.logWorkoutKind`). If nothing is stored or the value is unreadable, it opens on Gym. SSR-safe.
- **Carry-over:** Name, Location and Notes carry over in both directions when switching. Gym's Date stays on the Gym side; link, minutes and finished-at stay on the Video side.
- **Copy:** in the new-session state the subtitle reads "Start a gym session or log a video you followed". Edit and template headings keep their current subtitle.
- **Removed and kept:** the in-card `LogVideoWorkoutEntry` on `/workout` is removed. The Home shortcut and the calendar entry points are unchanged.
- **Style:** no purple. The switch is a segmented control in system blue (DESIGN.md: Semantic Color and One Primary Action rules). Each option is at least 44px tall, and the selected state is not shown by colour alone.
- **Accessibility:** the switch is a labelled group with `aria-pressed` or radio semantics and works by keyboard.
