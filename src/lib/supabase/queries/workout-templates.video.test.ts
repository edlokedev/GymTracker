import { describe, expect, it } from 'vitest'
import { spyOnQueries } from '../../../../tests/contract/select-spy'
import { stubSupabase } from '../../../../tests/contract/stub-supabase'
import { ConflictError } from '../../api/errors'
import { workoutTemplateQueries } from './workout-templates'

const session = {
  user_id: 'user',
  date: '2026-12-17',
  start_time: '2026-12-17T10:00:00Z',
  created_at: '2026-12-17T10:00:00Z',
  updated_at: '2026-12-17T10:00:00Z',
}

describe('workoutTemplateQueries.create from a Video Workout', () => {
  it('throws ConflictError and creates no template', async () => {
    const db = stubSupabase(
      {
        workout_sessions: [
          {
            ...session,
            id: 'video',
            name: 'Flow',
            end_time: '2026-12-17T10:30:00Z',
            video_url: 'https://youtu.be/x',
          },
        ],
        workout_sets: [],
        workout_templates: [],
        workout_template_exercises: [],
      },
      { userId: 'user' },
    )
    const spy = spyOnQueries(db)
    await expect(
      workoutTemplateQueries.create(db, 'user', { sourceSessionId: 'video' }),
    ).rejects.toBeInstanceOf(ConflictError)
    expect(spy.inserts).toEqual([])
    expect(db._tables.workout_templates).toHaveLength(0)
  })

  it('still creates from an ordinary session', async () => {
    const db = stubSupabase(
      {
        workout_sessions: [{ ...session, id: 'plain', name: 'Push', end_time: null }],
        workout_sets: [],
        workout_templates: [],
        workout_template_exercises: [],
      },
      { userId: 'user' },
    )
    const created = await workoutTemplateQueries.create(db, 'user', { sourceSessionId: 'plain' })
    expect(created?.name).toBe('Push')
  })
})
