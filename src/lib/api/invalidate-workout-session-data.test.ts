import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { invalidateWorkoutSessionData } from './invalidate-workout-session-data'
import { queryKeys } from './query-keys'

function seededClient(keys: readonly (readonly unknown[])[]) {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } })
  for (const key of keys) client.setQueryData(key, 'seed')
  return client
}

const stale = (client: QueryClient, key: readonly unknown[]) =>
  client.getQueryState(key)?.isInvalidated

describe('invalidateWorkoutSessionData', () => {
  const always = [
    queryKeys.workoutSessions.list(),
    queryKeys.workoutSessions.editorDetail('s1'),
    queryKeys.calendar.data('2026-05-01', '2026-05-31'),
    queryKeys.videoWorkouts.links('u1'),
    queryKeys.locations.list(),
    queryKeys.workoutTemplates.nextWorkout(),
  ]

  it('always invalidates the session, calendar, video-link, location and next-workout views', () => {
    const client = seededClient([...always, queryKeys.exercises.recent()])
    invalidateWorkoutSessionData(client, { setsChanged: false })
    for (const key of always) expect(stale(client, key)).toBe(true)
  })

  it('invalidates exercise recents only when sets changed', () => {
    const client = seededClient([queryKeys.exercises.recent()])
    invalidateWorkoutSessionData(client, { setsChanged: false })
    expect(stale(client, queryKeys.exercises.recent())).toBe(false)
    invalidateWorkoutSessionData(client, { setsChanged: true })
    expect(stale(client, queryKeys.exercises.recent())).toBe(true)
  })

  it('marks the kept editor detail stale with refetchType none, and refetches no other view for it', () => {
    const client = seededClient(always)
    const spy = vi.spyOn(client, 'invalidateQueries')
    invalidateWorkoutSessionData(client, { setsChanged: false, keepEditorDetailId: 's1' })

    expect(spy).toHaveBeenCalledWith({
      queryKey: queryKeys.workoutSessions.editorDetail('s1'),
      refetchType: 'none',
    })
    // The prefix call must skip the kept detail so it is not refetched.
    const prefixCall = spy.mock.calls.find(
      ([filters]) =>
        JSON.stringify(filters?.queryKey) === JSON.stringify(queryKeys.workoutSessions.all),
    )
    const predicate = prefixCall?.[0]?.predicate
    expect(predicate?.({ queryKey: queryKeys.workoutSessions.editorDetail('s1') } as never)).toBe(
      false,
    )
    expect(predicate?.({ queryKey: queryKeys.workoutSessions.editorDetail('s2') } as never)).toBe(
      true,
    )
    expect(stale(client, queryKeys.workoutSessions.editorDetail('s1'))).toBe(true)
  })
})
