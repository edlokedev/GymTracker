# User Story: 6 - Edit a Workout's Start and End Times

Status: potential feature, not planned or started. Noted 2026-12-27 at the operator's request.

**As a** gym user,
**I want** to correct when a workout started and ended,
**so that** its duration is right when I forget to tap Start or log the workout later.

## Today

* A normal workout starts when Start Workout is tapped and ends when Complete Workout is tapped.
* The date can be edited, but neither time can. A workout logged late, or for an earlier day, gets the wrong duration.
* Video Workouts already let the user set the finish time and the length (`VideoWorkoutForm`).

## Existing code to build on

* `useWorkoutSession` has a `setSessionStartTime` action and a `userEditedStartTimeRef` flag, and `startSession` honours them. No screen calls the action. The 2026-12-26 leftover audit listed it for removal (GYM-37); the operator kept it for this feature.
* `saveSession` does not send `start_time`, and nothing in the workout screen edits `end_time`.
* The sessions API already accepts changes to `start_time` and `end_time`, so no schema change is expected.

## Acceptance ideas

* Start and end times can be edited on a workout in progress (start only) and on a completed one (both).
* The end must be after the start.
* The duration updates in the workout screen, the calendar and the workout details.

## Open questions

* When the date changes, should both times move to that date?
* Can a workout run past midnight?
* Is there an upper limit on length? Video Workouts allow 1 minute to 10 hours.
