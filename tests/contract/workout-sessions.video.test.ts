import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { workoutSessionsContract } from '../../src/lib/api/contracts/workout-sessions.contract'
import {
  createWorkoutSession,
  patchWorkoutSession,
} from '../../src/routes/api.workout-sessions'
import { fakeUser, runRoute } from './run-route'
import { spyOnQueries } from './select-spy'
import { stubSupabase } from './stub-supabase'

const LINK = 'https://www.youtube.com/watch?v=abc'
// Server "now": 2026-12-17T12:00:00Z
const NOW = new Date('2026-12-17T12:00:00.000Z')

const parentRefs = { workout_sets: { table: 'workout_sessions', childKey: 'workout_id' } }

function validBody(over: Record<string, unknown> = {}) {
  return {
    video_url: LINK,
    name: 'Morning flow',
    start_time: '2026-12-17T10:00:00Z',
    end_time: '2026-12-17T10:30:00Z',
    ...over,
  }
}

function emptyDb() {
  return stubSupabase({ workout_sessions: [], workout_sets: [] }, { userId: fakeUser.id, parentRefs })
}

function post(body: unknown, supabase = emptyDb()) {
  return runRoute({
    contract: workoutSessionsContract,
    method: 'POST',
    handler: createWorkoutSession,
    user: fakeUser,
    supabase,
    body,
  })
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('POST /api/workout-sessions: Video Workout', () => {
  it('creates a Video Workout with a server-derived date', async () => {
    const supabase = emptyDb()
    const spy = spyOnQueries(supabase)
    const res = await post(validBody({ notes: 'ok', location_name: ' Living room ' }), supabase)
    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({
      name: 'Morning flow',
      date: '2026-12-17',
      video_url: LINK,
      location_name: 'Living room',
      notes: 'ok',
    })
    expect(spy.inserts[0].row).toMatchObject({ video_url: LINK, date: '2026-12-17' })
  })

  it('stores the normalized href of the link', async () => {
    const res = await post(validBody({ video_url: '  https:example.com  ' }))
    expect(res.status).toBe(200)
    expect(res.body.data.video_url).toBe('https://example.com/')
  })

  it('trims the name; a 100-char name padded with spaces is accepted', async () => {
    const res = await post(validBody({ name: `  ${'n'.repeat(100)}  ` }))
    expect(res.status).toBe(200)
    expect(res.body.data.name).toBe('n'.repeat(100))
  })

  it.each([
    ['invalid link', { video_url: 'not a url' }],
    ['javascript: protocol', { video_url: 'javascript:alert(1)' }],
    ['link with whitespace', { video_url: 'https://example.com/a b' }],
    ['null link', { video_url: null }],
    ['empty link', { video_url: '' }],
    ['non-string link', { video_url: 5 }],
    ['blank name', { name: '   ' }],
    ['missing name', { name: undefined }],
    ['name over 100 chars', { name: 'x'.repeat(101) }],
    ['naive start', { start_time: '2026-12-17T10:00:00' }],
    ['naive end', { end_time: '2026-12-17T10:30:00' }],
    ['impossible date', { start_time: '2026-02-31T10:00:00Z', end_time: '2026-02-31T10:30:00Z' }],
    ['out-of-range offset', { start_time: '2026-12-17T10:00:00+25:00' }],
    ['missing end', { end_time: undefined }],
    ['future end', { start_time: '2026-12-17T12:00:00Z', end_time: '2026-12-17T12:06:00Z' }],
    ['zero minutes', { end_time: '2026-12-17T10:00:00Z' }],
    ['601 minutes', { start_time: '2026-12-17T00:00:00Z', end_time: '2026-12-17T10:01:00Z' }],
    ['client-sent date', { date: '2026-12-17' }],
  ] as [string, Record<string, unknown>][])('rejects %s with 400', async (_l, over) => {
    const supabase = emptyDb()
    const spy = spyOnQueries(supabase)
    const res = await post(validBody(over), supabase)
    expect(res.status).toBe(400)
    expect(spy.inserts).toEqual([])
  })

  it('accepts 1 and 600 minutes', async () => {
    expect(
      (await post(validBody({ start_time: '2026-12-17T10:00:00Z', end_time: '2026-12-17T10:01:00Z' })))
        .status,
    ).toBe(200)
    expect(
      (await post(validBody({ start_time: '2026-12-17T01:00:00Z', end_time: '2026-12-17T11:00:00Z' })))
        .status,
    ).toBe(200)
  })

  it('an omitted video_url key still creates an ordinary session', async () => {
    const res = await post({ name: 'Push' })
    expect(res.status).toBe(200)
    expect(res.body.data.video_url).toBeNull()
  })

  describe('date contract', () => {
    it('allows differing start/end offsets; date comes from the start offset', async () => {
      const res = await post(
        validBody({ start_time: '2026-12-17T10:00:00+01:00', end_time: '2026-12-17T10:30:00Z' }),
      )
      expect(res.status).toBe(200)
      expect(res.body.data.date).toBe('2026-12-17')
    })

    it('derives the local start date across midnight (23:50+08:00)', async () => {
      vi.setSystemTime(new Date('2026-12-18T01:00:00Z'))
      const res = await post(
        validBody({ start_time: '2026-12-17T23:50:00+08:00', end_time: '2026-12-18T00:20:00+08:00' }),
      )
      expect(res.status).toBe(200)
      expect(res.body.data.date).toBe('2026-12-17')
    })

    it('rejects a future local date at the boundary (now 23:59+08:00, start 00:00+08:00 next day)', async () => {
      vi.setSystemTime(new Date('2026-12-17T15:59:00Z')) // 23:59+08:00 on 2026-12-17
      const res = await post(
        validBody({ start_time: '2026-12-18T00:00:00+08:00', end_time: '2026-12-18T00:01:00+08:00' }),
      )
      expect(res.status).toBe(400)
    })
  })

  it('stores the UTC-normalized row; a metadata-only PATCH keeps the stored date', async () => {
    const supabase = emptyDb()
    vi.setSystemTime(new Date('2026-12-16T17:00:00Z'))
    const created = await post(
      validBody({ start_time: '2026-12-17T00:10:00+08:00', end_time: '2026-12-17T00:40:00+08:00' }),
      supabase,
    )
    expect(created.status).toBe(200)
    expect(created.body.data.date).toBe('2026-12-17')
    // Simulate Postgres returning a UTC-normalized timestamptz.
    const row = supabase._tables.workout_sessions[0]
    row.start_time = '2026-12-16T16:10:00Z'
    row.end_time = '2026-12-16T16:40:00Z'

    const res = await runRoute({
      contract: workoutSessionsContract,
      method: 'PATCH',
      handler: patchWorkoutSession,
      user: fakeUser,
      supabase,
      query: { id: created.body.data.id },
      body: { notes: 'felt good' },
    })
    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({ date: '2026-12-17', notes: 'felt good', video_url: LINK })
    expect(res.body.data.start_time).toBe('2026-12-16T16:10:00Z')
  })
})

function videoDb() {
  return stubSupabase(
    {
      workout_sessions: [
        {
          id: 'video',
          user_id: fakeUser.id,
          name: 'Morning flow',
          date: '2026-12-17',
          start_time: '2026-12-17T02:10:00Z',
          end_time: '2026-12-17T02:40:00Z',
          notes: null,
          location_name: 'Living room',
          video_url: LINK,
          created_at: '2026-12-17T03:00:00Z',
          updated_at: '2026-12-17T03:00:00Z',
        },
        {
          id: 'plain',
          user_id: fakeUser.id,
          name: 'Push',
          date: '2026-12-17',
          start_time: '2026-12-17T08:00:00Z',
          end_time: null,
          notes: null,
          video_url: null,
          created_at: '2026-12-17T08:00:00Z',
          updated_at: '2026-12-17T08:00:00Z',
        },
      ],
      workout_sets: [],
    },
    { userId: fakeUser.id, parentRefs },
  )
}

function patch(id: string, body: unknown, supabase = videoDb()) {
  return runRoute({
    contract: workoutSessionsContract,
    method: 'PATCH',
    handler: patchWorkoutSession,
    user: fakeUser,
    supabase,
    query: { id },
    body,
  })
}

describe('PATCH /api/workout-sessions: Video Workout merged-row rules', () => {
  it.each([
    ['notes only', { notes: 'great' }],
    ['location only', { location_name: 'Garage' }],
    ['name only', { name: '  New name  ' }],
  ])('%s succeeds and keeps link, date, timestamps and duration', async (_l, body) => {
    const res = await patch('video', body)
    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({
      video_url: LINK,
      date: '2026-12-17',
      start_time: '2026-12-17T02:10:00Z',
      end_time: '2026-12-17T02:40:00Z',
    })
  })

  it('trims a name-only PATCH before the write', async () => {
    const res = await patch('video', { name: '  New name  ' })
    expect(res.body.data.name).toBe('New name')
  })

  it('changing the link to another valid link is allowed and normalized', async () => {
    const res = await patch('video', { video_url: 'https:vimeo.com/1' })
    expect(res.status).toBe(200)
    expect(res.body.data.video_url).toBe('https://vimeo.com/1')
  })

  it('both times, offset-qualified, move the date and re-run the future check', async () => {
    const ok = await patch('video', {
      start_time: '2026-12-16T23:30:00-05:00',
      end_time: '2026-12-17T00:00:00-05:00',
    })
    expect(ok.status).toBe(200)
    expect(ok.body.data.date).toBe('2026-12-16')

    const future = await patch('video', {
      start_time: '2026-12-17T12:00:00Z',
      end_time: '2026-12-17T12:06:00Z',
    })
    expect(future.status).toBe(400)
  })

  it.each([
    ['blank name', { name: '   ' }],
    ['clearing end_time', { end_time: null }],
    ['only start_time', { start_time: '2026-12-17T09:00:00Z' }],
    ['only end_time', { end_time: '2026-12-17T10:30:00Z' }],
    ['naive times', { start_time: '2026-12-17T09:00:00', end_time: '2026-12-17T09:30:00' }],
    ['date only', { date: '2026-12-18' }],
    ['name and date', { name: 'x', date: '2026-12-17' }],
    ['invalid link string', { video_url: 'javascript:alert(1)' }],
    ['non-string link', { video_url: 7 }],
  ])('rejects %s with 400', async (_l, body) => {
    expect((await patch('video', body)).status).toBe(400)
  })

  it.each([
    ['null', { video_url: null }],
    ['empty string', { video_url: '' }],
  ])('clearing the link (%s) is a 409', async (_l, body) => {
    const res = await patch('video', body)
    expect(res.status).toBe(409)
  })

  it('adding a link to an ordinary session is a 409', async () => {
    const res = await patch('plain', { video_url: LINK })
    expect(res.status).toBe(409)
  })

  it('ordinary sessions patch exactly as before (date allowed, no video rules)', async () => {
    const res = await patch('plain', { date: '2026-12-18', name: '' })
    expect(res.status).toBe(200)
    expect(res.body.data.date).toBe('2026-12-18')
  })

  it('returns 404 for a session that is not visible', async () => {
    expect((await patch('missing', { notes: 'x' })).status).toBe(404)
  })
})
