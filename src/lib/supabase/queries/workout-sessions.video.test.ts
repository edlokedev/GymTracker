import { describe, expect, it } from 'vitest'
import { spyOnQueries } from '../../../../tests/contract/select-spy'
import { stubSupabase } from '../../../../tests/contract/stub-supabase'
import { ConflictError } from '../../api/errors'
import { workoutSessionQueries } from './workout-sessions'

const LINK = 'https://www.youtube.com/watch?v=abc'

const base = {
  user_id: 'user',
  date: '2026-12-17',
  start_time: '2026-12-17T10:00:00Z',
  created_at: '2026-12-17T10:00:00Z',
  updated_at: '2026-12-17T10:00:00Z',
}
const video = {
  ...base,
  id: 'video',
  name: 'Morning flow',
  end_time: '2026-12-17T10:30:00Z',
  video_url: LINK,
}
const ordinary = { ...base, id: 'plain', name: 'Push', end_time: null }

const parentRefs = { workout_sets: { table: 'workout_sessions', childKey: 'workout_id' } }

function db() {
  return stubSupabase(
    { workout_sessions: [video, ordinary], workout_sets: [] },
    { userId: 'user', parentRefs },
  )
}

describe('workoutSessionQueries video_url projection', () => {
  it('selects video_url in list, getById and the editor detail', async () => {
    const client = db()
    const spy = spyOnQueries(client)
    await workoutSessionQueries.list(client, 20, 0)
    await workoutSessionQueries.getById(client, 'video')
    await workoutSessionQueries.getWithDetails(client, 'video')
    const sessionSelects = spy.selects.filter((s) => s.table === 'workout_sessions')
    expect(sessionSelects.length).toBeGreaterThanOrEqual(3)
    for (const s of sessionSelects) expect(s.cols.split(', ')).toContain('video_url')
  })

  it('maps video_url to the link, and null for ordinary sessions', async () => {
    const client = db()
    expect((await workoutSessionQueries.getById(client, 'video'))?.video_url).toBe(LINK)
    expect((await workoutSessionQueries.getById(client, 'plain'))?.video_url).toBeNull()
  })
})

describe('workoutSessionQueries.create with a link', () => {
  it('inserts video_url and returns it', async () => {
    const client = stubSupabase({ workout_sessions: [] }, { userId: 'user' })
    const spy = spyOnQueries(client)
    const created = await workoutSessionQueries.create(client, 'user', {
      name: 'Flow',
      date: '2026-12-17',
      start_time: '2026-12-17T10:00:00Z',
      end_time: '2026-12-17T10:30:00Z',
      video_url: LINK,
    })
    expect(spy.inserts[0].row).toMatchObject({ video_url: LINK })
    expect(created.video_url).toBe(LINK)
  })

  it('inserts video_url null for ordinary sessions', async () => {
    const client = stubSupabase({ workout_sessions: [] }, { userId: 'user' })
    const spy = spyOnQueries(client)
    await workoutSessionQueries.create(client, 'user', { name: 'Push' })
    expect(spy.inserts[0].row).toMatchObject({ video_url: null })
  })
})

describe('workoutSessionQueries.update', () => {
  it('patches video_url only when provided', async () => {
    const client = db()
    const next = 'https://vimeo.com/1'
    const updated = await workoutSessionQueries.update(client, 'video', { video_url: next })
    expect(updated?.video_url).toBe(next)
    const untouched = await workoutSessionQueries.update(client, 'video', { notes: 'hi' })
    expect(untouched?.video_url).toBe(next)
  })
})

describe('workoutSessionQueries.duplicate of a Video Workout', () => {
  it('throws ConflictError before creating any row', async () => {
    const client = db()
    const spy = spyOnQueries(client)
    await expect(
      workoutSessionQueries.duplicate(client, 'user', 'video', '2026-12-18'),
    ).rejects.toBeInstanceOf(ConflictError)
    expect(spy.inserts).toEqual([])
    expect(client._tables.workout_sessions).toHaveLength(2)
  })

  it('still duplicates an ordinary session', async () => {
    const client = db()
    const copy = await workoutSessionQueries.duplicate(client, 'user', 'plain', '2026-12-18')
    expect(copy?.video_url).toBeNull()
  })
})
