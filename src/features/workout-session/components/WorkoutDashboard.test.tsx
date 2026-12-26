import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createQueryWrapper } from '../../../../test/queryWrapper'
import WorkoutDashboard, { WorkoutDashboardOverview } from './WorkoutDashboard'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
  useNavigate: () => vi.fn(),
}))
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'u1', name: 'Ed' } }) }))
vi.mock('@/features/workout-history', () => ({
  WorkoutHistoryList: () => <div>history list</div>,
}))
vi.mock('@/features/workout-history/useWorkoutHistory', () => ({
  useWorkoutHistory: () => ({
    isLoading: false,
    sessions: [],
    lastWorkoutDate: null,
    duplicatingId: null,
  }),
}))
vi.mock('@/features/workout-templates/useNextWorkout', () => ({
  useNextWorkout: () => ({ recommendation: null, isLoading: false }),
}))
vi.mock('@/features/video-workout/components/VideoWorkoutForm', () => ({
  VideoWorkoutForm: ({ open, mode }: { open: boolean; mode: string }) =>
    open ? <div role="dialog">form:{mode}</div> : null,
}))

const summaryStats = {
  totalWorkouts: 3,
  totalVolume: 0,
  averageWorkoutsPerWeek: 1,
  longestStreak: 2,
  currentStreak: 1,
  lastWorkoutDate: null,
  workoutsThisMonth: 3,
}

const renderWithQuery = (ui: ReactNode) => render(ui, { wrapper: createQueryWrapper().wrapper })

describe('home Log video workout control', () => {
  afterEach(cleanup)

  it('is a full-width row in the overview that opens the form in create mode', () => {
    renderWithQuery(<WorkoutDashboardOverview summaryStats={summaryStats} />)
    const button = screen.getByRole('button', { name: /log video workout/i })
    expect(button.className).toContain('w-full')
    // Sits below the Start Workout / Exercises grid, not inside it.
    const grid = screen.getByRole('link', { name: /start workout/i }).parentElement
    expect(grid?.contains(button)).toBe(false)
    expect(
      (grid?.compareDocumentPosition(button) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()

    fireEvent.click(button)
    expect(screen.getByRole('dialog').textContent).toBe('form:create')
  })

  it('is absent from the history tab, which lists recent workouts', () => {
    renderWithQuery(<WorkoutDashboard />)
    expect(screen.getAllByText('history list')).toHaveLength(1)
    expect(screen.queryByRole('button', { name: /log video workout/i })).toBeNull()
  })
})
