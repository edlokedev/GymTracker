# 0008. A Video Workout Is a Workout Session Marked by Its Video Link

## Status

Accepted (2026-12-17; locked via grill-with-docs, plan reviewed by Codex and agy, signed off by the operator)

## Context

The operator mostly trains at home following YouTube follow-along videos (e.g. Jordan Yeoh). These don't fit Gymmie's set-based logging: the video dictates the moves, reps and timing, so transcribing them as Workout Sets adds typing but no insight, and exercise progress over numbers the user didn't choose is meaningless. What matters is that the workout happened, which video, how long, and notes.

Facts that shaped the choice (2026-12-17 code read):

- `workout_sessions` has no kind/type or duration column; duration is `end_time - start_time`, "completed" is `end_time is not null`.
- A session with zero sets is already valid in the DB and API, already appears on the calendar and in history, and already counts toward streaks and workout totals. Progress queries join `workout_sets` with `!inner`, so zero-set sessions never reach exercise progress.
- Only the session UI blocks completing a zero-set session.

Options considered:

1. **Separate entity** (`video_workouts` table / activity log). Clean separation, but calendar, history and streaks would all need a second source and merge logic.
2. **Workout Session + explicit `kind` column** (`'sets' | 'video'`), link optional. Allows a linkless video workout, but adds a second concept that must stay consistent with the link and the sets.
3. **Workout Session + nullable `video_url`; the link is the marker.** A session with a Video Link is a Video Workout. No new concept beyond the link.

## Decision

Option 3. Add nullable `video_url text` to `workout_sessions`. A Video Workout is a Workout Session whose `video_url` is set; it never has Workout Sets. A home workout without a video is an ordinary Workout Session.

- Duration reuses `start_time` / `end_time`; no duration column.
- Only `http`/`https` links are accepted (DB check + API validation), so a stored link can be rendered as an `href` safely.
- "Video Workout ⇒ zero sets" is enforced in the database, not only the UI, because the API's other write paths (sets, session PATCH, duplicate) would otherwise be able to mix the two.
- **The kind is immutable**: a session cannot gain or lose its Video Link after creation (it may change to another valid link). Conversion would need its own rules for existing sets and dates; delete and re-log instead. Immutability also removes any race between adding a set and attaching a link.
- A Video Workout's `date` is derived server-side from its offset-qualified start time, so it always matches the local start date and is never in the future.

## Consequences

- Calendar, history, streaks and workout totals pick up Video Workouts with no query changes; exercise progress ignores them by construction.
- Views that show sets/volume must branch on `video_url` to avoid "0 sets / 0 kg".
- A linkless follow-along workout cannot be a Video Workout; the user logs it as a plain session with notes. Accepted.
- If a third session kind ever appears, a `kind` column becomes the better model; `video_url is not null` is then the migration source for `kind = 'video'`.
- Two triggers (immutable kind; no sets on a Video Workout) are the first cross-row/transition rules in this schema and need real-Postgres tests.
