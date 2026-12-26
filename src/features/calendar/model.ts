import type { CalendarState, WorkoutCalendarData } from '@/lib/types/calendar'
import { formatCalendarDate } from '@/lib/utils/calendar'

export const emptyCalendarSummary: CalendarState['summaryStats'] = {
  totalWorkouts: 0,
  totalVolume: 0,
  averageWorkoutsPerWeek: 0,
  longestStreak: 0,
  currentStreak: 0,
  lastWorkoutDate: null,
  workoutsThisMonth: 0,
}

export function findWorkoutDayForDate(
  workoutData: WorkoutCalendarData[],
  date: Date,
): WorkoutCalendarData | undefined {
  const dateKey = formatCalendarDate(date)
  return workoutData.find((day) => formatCalendarDate(day.date) === dateKey)
}
