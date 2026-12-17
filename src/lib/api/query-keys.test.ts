import { describe, expect, it } from 'vitest'
import { queryKeys } from './query-keys'

describe('queryKeys factories', () => {
  it('produce stable keys for equal inputs', () => {
    expect(queryKeys.calendar.data('2026-06-07', '2026-07-07')).toEqual(
      queryKeys.calendar.data('2026-06-07', '2026-07-07'),
    )
    expect(queryKeys.workoutSessions.editorDetail('s1')).toEqual(
      queryKeys.workoutSessions.editorDetail('s1'),
    )
    expect(queryKeys.workoutSessions.historyDetail('s1', '2026-05-10')).toEqual(
      queryKeys.workoutSessions.historyDetail('s1', '2026-05-10'),
    )
    expect(queryKeys.exercises.search({ query: 'bench' })).toEqual(
      queryKeys.exercises.search({ query: 'bench' }),
    )
  })

  it('vary the key when inputs differ', () => {
    expect(queryKeys.calendar.data('2026-06-07', '2026-07-07')).not.toEqual(
      queryKeys.calendar.data('2026-07-07', '2026-08-07'),
    )
    expect(queryKeys.workoutSets.history('e1')).not.toEqual(queryKeys.workoutSets.history('e2'))
  })

  it('never collide the editor and history detail keys for one session id', () => {
    expect(queryKeys.workoutSessions.editorDetail('s1')).not.toEqual(
      queryKeys.workoutSessions.historyDetail('s1', '2026-05-10'),
    )
    expect(queryKeys.workoutSessions.historyDetail('s1', '2026-05-10')).not.toEqual(
      queryKeys.workoutSessions.historyDetail('s1', '2026-05-11'),
    )
  })

  it('nest every domain query under its `all` root for prefix invalidation', () => {
    expect(queryKeys.calendar.data('2026-06-07', '2026-07-07')[0]).toBe(queryKeys.calendar.all[0])
    expect(queryKeys.calendar.day('2026-07-04')[0]).toBe(queryKeys.calendar.all[0])
    expect(queryKeys.workoutSessions.list()[0]).toBe(queryKeys.workoutSessions.all[0])
    expect(queryKeys.workoutSessions.editorDetail('s1')[0]).toBe(queryKeys.workoutSessions.all[0])
    expect(queryKeys.workoutSessions.historyDetail('s1', '2026-05-10')[0]).toBe(
      queryKeys.workoutSessions.all[0],
    )
    expect(queryKeys.exercises.favourites()[0]).toBe(queryKeys.exercises.all[0])
    expect(queryKeys.exercises.facets()[0]).toBe(queryKeys.exercises.all[0])
    expect(queryKeys.workoutTemplates.detail('t1')[0]).toBe(queryKeys.workoutTemplates.all[0])
    expect(queryKeys.progress.data()[0]).toBe(queryKeys.progress.all[0])
    expect(queryKeys.locations.list()[0]).toBe(queryKeys.locations.all[0])
  })

  it('cover the full key surface from the migration plan', () => {
    expect(queryKeys.calendar.data('2026-06-07', '2026-07-07')).toEqual([
      'calendar',
      'data',
      { start: '2026-06-07', end: '2026-07-07' },
    ])
    expect(queryKeys.workoutSessions.list({ limit: 20 })).toEqual([
      'workout-sessions',
      'list',
      { limit: 20 },
    ])
    expect(queryKeys.workoutSets.history('e1')).toEqual(['workout-sets', 'history', 'e1'])
    expect(queryKeys.exercises.recent()).toEqual(['exercises', 'recent'])
    expect(queryKeys.exercises.suggestions()).toEqual(['exercises', 'suggestions'])
    expect(queryKeys.workoutTemplates.list()).toEqual(['workout-templates', 'list'])
    expect(queryKeys.locations.list()).toEqual(['workout-locations'])
  })

  it('scopes video-workout suggestions to the user', () => {
    expect(queryKeys.videoWorkouts.links('u1')).toEqual(['video-workouts', 'links', 'u1'])
    expect(queryKeys.videoWorkouts.links('u2')).not.toEqual(queryKeys.videoWorkouts.links('u1'))
    expect(queryKeys.videoWorkouts.links('u1')[0]).toBe(queryKeys.videoWorkouts.all[0])
  })
})
