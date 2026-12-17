import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WorkoutSessionWithSets } from '@/lib/types/calendar'
import { createQueryWrapper } from '../../../../test/queryWrapper'
import type { useCalendarData } from '../useCalendarData'
import { CalendarDashboardContent } from './CalendarDashboard'

type SavedHandler = (r: { id: string; date: string; previousDate?: string }) => void

// The real form closes itself after onSaved; here we drive onSaved directly.
vi.mock('@/features/video-workout/components/VideoWorkoutForm', () => ({
  VideoWorkoutForm: ({ onSaved }: { onSaved: SavedHandler }) => (
    <div>
      <button
        type="button"
        onClick={() => onSaved({ id: 'v1', date: '2026-12-10', previousDate: '2026-12-15' })}
      >
        saved-moved
      </button>
      <button type="button" onClick={() => onSaved({ id: 'v1', date: '2026-12-15' })}>
        saved-same-date
      </button>
    </div>
  ),
}))
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/workout">{children}</a>,
  useNavigate: () => vi.fn(),
}))
vi.mock('@/features/workout-session/client', () => ({
  locationNamesOptions: () => ({ queryKey: ['locations', 'list'], queryFn: async () => [] }),
}))

type Controller = ReturnType<typeof useCalendarData>

const video: WorkoutSessionWithSets = {
  id: 'v1',
  userId: 'u1',
  name: 'Yoga flow',
  videoUrl: 'https://example.com/y',
  date: '2026-12-15',
  duration: 30,
  sets: [],
  totalVolume: 0,
  exerciseCount: 0,
}

function renderOpenDay(close: () => void) {
  const calendar = {
    state: {
      currentDate: new Date(2026, 11, 17),
      dateRange: { start: new Date(2026, 11, 10, 12), end: new Date(2026, 11, 20, 12) },
      isLoading: false,
      error: null,
      workoutData: [],
      summaryStats: {
        totalWorkouts: 0,
        totalVolume: 0,
        averageWorkoutsPerWeek: 0,
        longestStreak: 0,
        currentStreak: 0,
        lastWorkoutDate: null,
        workoutsThisMonth: 0,
      },
      isModalOpen: true,
      selectedDate: new Date(2026, 11, 15),
      selectedWorkout: video,
      daySessions: [video],
      selectedSessionId: 'v1',
      calendarView: 'rolling',
    },
    // A close that leaves the modal open models a controller still showing the
    // session when the form reports its date move.
    actions: { closeWorkoutModal: close, refreshData: vi.fn() },
    workoutEvents: [],
  } as unknown as Controller
  const { wrapper } = createQueryWrapper()
  render(
    <CalendarDashboardContent
      calendar={calendar}
      user={{ id: 'u1' } as never}
      showSummaryStats={false}
    />,
    { wrapper },
  )
}

describe('CalendarDashboard date-moving edit', () => {
  afterEach(() => cleanup())

  it('closes the day modal when the saved session moved to another date', () => {
    const close = vi.fn()
    renderOpenDay(close)
    fireEvent.click(screen.getByRole('button', { name: 'Edit Yoga flow' }))
    expect(close).toHaveBeenCalledTimes(1) // the modal's own close-before-edit
    fireEvent.click(screen.getByRole('button', { name: 'saved-moved' }))
    expect(close).toHaveBeenCalledTimes(2)
  })

  it('leaves the day modal alone when the date did not change', () => {
    const close = vi.fn()
    renderOpenDay(close)
    fireEvent.click(screen.getByRole('button', { name: 'Edit Yoga flow' }))
    fireEvent.click(screen.getByRole('button', { name: 'saved-same-date' }))
    expect(close).toHaveBeenCalledTimes(1)
  })
})
