import type { QueryClient } from '@tanstack/react-query'
import { queryKeys } from './query-keys'

interface InvalidateWorkoutSessionDataOptions {
  /** True when workout_sets rows changed (feeds the exercise recents ranking). */
  setsChanged: boolean
  /**
   * An editor detail that is mounted and only a one-time seed (local state owns
   * editing): it is marked stale with `refetchType: 'none'` so a later visit
   * refetches but the write does not trigger a wasted full-session GET.
   */
  keepEditorDetailId?: string
}

// Every server view a workout-session write can touch. One place, so a new view
// (video-link suggestions, locations) cannot be forgotten by one caller.
export function invalidateWorkoutSessionData(
  queryClient: QueryClient,
  { setsChanged, keepEditorDetailId }: InvalidateWorkoutSessionDataOptions,
): void {
  const keptKey = keepEditorDetailId
    ? queryKeys.workoutSessions.editorDetail(keepEditorDetailId)
    : null
  void queryClient.invalidateQueries({
    queryKey: queryKeys.workoutSessions.all,
    predicate: (query) => !keptKey || JSON.stringify(query.queryKey) !== JSON.stringify(keptKey),
  })
  if (keptKey) void queryClient.invalidateQueries({ queryKey: keptKey, refetchType: 'none' })
  void queryClient.invalidateQueries({ queryKey: queryKeys.calendar.all })
  void queryClient.invalidateQueries({ queryKey: queryKeys.videoWorkouts.all })
  void queryClient.invalidateQueries({ queryKey: queryKeys.locations.all })
  void queryClient.invalidateQueries({ queryKey: queryKeys.workoutTemplates.nextWorkout() })
  if (setsChanged) void queryClient.invalidateQueries({ queryKey: queryKeys.exercises.recent() })
}
