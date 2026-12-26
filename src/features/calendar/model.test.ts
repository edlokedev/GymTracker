import { describe, expect, it } from 'vitest'
import type { WorkoutCalendarData } from '@/lib/types/calendar'
import { findWorkoutDayForDate } from './model'

const makeWorkoutDay = (overrides: Partial<WorkoutCalendarData> = {}): WorkoutCalendarData => ({
  date: '2026-05-10',
  hasWorkout: true,
  workoutCount: 1,
  totalSets: 9,
  totalVolume: 3200,
  exerciseCount: 3,
  sessionIds: ['session-1'],
  intensity: 'moderate',
  duration: 45,
  hasVideoWorkout: false,
  ...overrides,
})

describe('calendar model', () => {
  it('finds a workout day by calendar date', () => {
    const day = makeWorkoutDay({ date: '2026-05-10' })

    expect(findWorkoutDayForDate([day], new Date('2026-05-10T08:00:00.000Z'))).toBe(day)
    expect(findWorkoutDayForDate([day], new Date('2026-05-11T00:00:00.000Z'))).toBeUndefined()
  })
})
