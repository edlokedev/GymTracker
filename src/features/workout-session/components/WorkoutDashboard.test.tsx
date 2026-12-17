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

const renderWithQuery = (ui: ReactNode) => render(ui, { wrapper: createQueryWrapper().wrapper })

describe('home Log video workout control', () => {
  afterEach(cleanup)

  it('is a full-width row in the overview that opens the form in create mode', () => {
    renderWithQuery(<WorkoutDashboardOverview />)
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

  it('is absent when the dashboard renders without the overview', () => {
    renderWithQuery(<WorkoutDashboard showOverview={false} />)
    expect(screen.queryByRole('button', { name: /log video workout/i })).toBeNull()
  })

  it('appears exactly once when the dashboard renders the overview', () => {
    renderWithQuery(<WorkoutDashboard />)
    expect(screen.getAllByRole('button', { name: /log video workout/i })).toHaveLength(1)
  })
})
