import { describe, expect, it } from 'vitest'
import { calendarDataContract } from '../../src/lib/api/contracts/calendar-data.contract'
import { workoutDetailsContract } from '../../src/lib/api/contracts/workout-details.contract'
import { getCalendarData } from '../../src/routes/api.calendar-data'
import { getWorkoutDetails } from '../../src/routes/api.workout-details'
import { spyOnQueries } from './select-spy'
import { fakeUser, runRoute } from './run-route'
import { stubSupabase } from './stub-supabase'

const LINK = 'https://www.youtube.com/watch?v=abc'

const sessions = [
  {
    id: 'plain',
    user_id: fakeUser.id,
    name: 'Push',
    date: '2026-12-16',
    start_time: '2026-12-16T10:00:00Z',
    end_time: '2026-12-16T11:00:00Z',
    notes: null,
    video_url: null,
  },
  {
    id: 'video',
    user_id: fakeUser.id,
    name: 'Morning flow',
    date: '2026-12-17',
    start_time: '2026-12-17T10:00:00Z',
    end_time: '2026-12-17T10:30:00Z',
    notes: null,
    video_url: LINK,
  },
  {
    id: 'plain-2',
    user_id: fakeUser.id,
    name: null,
    date: '2026-12-17',
    start_time: '2026-12-17T18:00:00Z',
    end_time: null,
    notes: null,
    // video_url absent: a fixture row without the column is an ordinary session
  },
]

function db() {
  return stubSupabase({ workout_sessions: sessions, workout_sets: [] }, { userId: fakeUser.id })
}

describe('GET /api/workout-details video projection', () => {
  it('selects name and video_url and returns name + videoUrl per session', async () => {
    const supabase = db()
    const spy = spyOnQueries(supabase)
    const res = await runRoute({
      contract: workoutDetailsContract,
      method: 'GET',
      handler: getWorkoutDetails,
      user: fakeUser,
      supabase,
      query: { date: '2026-12-17' },
    })
    expect(res.status).toBe(200)
    const cols = spy.selects.find((s) => s.table === 'workout_sessions')?.cols.split(', ')
    expect(cols).toEqual(expect.arrayContaining(['name', 'video_url']))
    const parsed = workoutDetailsContract.methods.GET.response.parse(res.body.data)
    const byId = Object.fromEntries(parsed.map((s) => [s.id, s]))
    expect(byId.video).toMatchObject({ name: 'Morning flow', videoUrl: LINK, duration: 30 })
    expect(byId['plain-2'].videoUrl).toBeUndefined()
  })
})

describe('GET /api/calendar-data video projection', () => {
  it('selects video_url and flags hasVideoWorkout per day', async () => {
    const supabase = db()
    const spy = spyOnQueries(supabase)
    const res = await runRoute({
      contract: calendarDataContract,
      method: 'GET',
      handler: getCalendarData,
      user: fakeUser,
      supabase,
      query: { start: '2026-12-16', end: '2026-12-18', today: '2026-12-18' },
    })
    expect(res.status).toBe(200)
    const windowSelect = spy.selects.find(
      (s) => s.table === 'workout_sessions' && s.cols.includes('start_time'),
    )
    expect(windowSelect?.cols.split(', ')).toContain('video_url')
    const parsed = calendarDataContract.methods.GET.response.parse(res.body.data)
    const flags = Object.fromEntries(parsed.workouts.map((d) => [d.date, d.hasVideoWorkout]))
    expect(flags).toEqual({ '2026-12-16': false, '2026-12-17': true, '2026-12-18': false })
  })
})
