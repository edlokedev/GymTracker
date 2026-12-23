import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { MouseEventHandler, ReactElement, ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { updateWorkoutSessionLocation } from '@/features/workout-detail/client'
import { queryKeys } from '@/lib/api/query-keys'
import { createQueryWrapper } from '../../../../test/queryWrapper'
import { WorkoutDetailModal } from './WorkoutDetailModal'

// useWorkoutDetailActions now reads a QueryClient (invalidation on the fallback
// mutation path), so the modal must render inside a provider.
function renderModal(ui: ReactElement) {
  const { wrapper } = createQueryWrapper()
  return render(ui, { wrapper })
}

vi.mock('@/features/workout-session/client', () => ({
  locationNamesOptions: () => ({
    queryKey: ['locations', 'list'],
    queryFn: async () => [] as string[],
  }),
}))

vi.mock('@/features/workout-detail/client', () => ({
  updateWorkoutSessionLocation: vi.fn().mockResolvedValue({}),
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    children,
    to,
    search: _search,
    ...props
  }: {
    children: ReactNode
    to: string
    search?: unknown
    onClick?: MouseEventHandler<HTMLAnchorElement>
    className?: string
  }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
  useNavigate: () => vi.fn(),
}))

const workout = {
  id: 'workout-1',
  userId: 'user-1',
  name: 'Full Body',
  date: '2026-04-25T00:00:00.000Z',
  notes: 'Good',
  sets: [
    {
      id: 'set-1',
      sessionId: 'workout-1',
      exerciseId: 'exercise-1',
      setNumber: 1,
      exerciseName: 'machine inner chest press',
      reps: 12,
      weight: 27.5,
    },
  ],
  totalVolume: 330,
  exerciseCount: 1,
}

describe('WorkoutDetailModal', () => {
  afterEach(() => {
    cleanup()
  })

  it('shows workout details without redundant footer close action', () => {
    renderModal(
      <WorkoutDetailModal
        isOpen
        onClose={vi.fn()}
        workout={workout}
        selectedDate={new Date('2026-04-25T00:00:00.000Z')}
        isLoading={false}
      />,
    )

    expect(screen.getByRole('dialog', { name: 'Full Body' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Full Body' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Close workout details' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Weight' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Reps' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Machine Inner Chest Press' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Edit Full Body' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Duplicate Full Body' })).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Volume' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()
    expect(screen.queryByText('Edit Workout')).not.toBeInTheDocument()
  })

  it('closes on backdrop click but keeps clicks inside the modal open', () => {
    const onClose = vi.fn()

    renderModal(
      <WorkoutDetailModal
        isOpen
        onClose={onClose}
        workout={workout}
        selectedDate={new Date('2026-04-25T00:00:00.000Z')}
        isLoading={false}
      />,
    )

    fireEvent.click(screen.getByRole('dialog', { name: 'Full Body' }))
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('presentation'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('delegates duplicate/delete commands without fetching in the modal', async () => {
    const onDuplicateWorkout = vi.fn()
    const onDeleteWorkout = vi.fn()
    const onWorkoutDeleted = vi.fn()
    const onClose = vi.fn()
    const fetchSpy = vi.spyOn(globalThis, 'fetch')

    renderModal(
      <WorkoutDetailModal
        isOpen
        onClose={onClose}
        workout={workout}
        selectedDate={new Date('2026-04-25T00:00:00.000Z')}
        isLoading={false}
        onDuplicateWorkout={onDuplicateWorkout}
        onDeleteWorkout={onDeleteWorkout}
        onWorkoutDeleted={onWorkoutDeleted}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Duplicate Full Body' }))
    await waitFor(() => expect(onDuplicateWorkout).toHaveBeenCalledWith('workout-1'))
    expect(onClose).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Delete workout' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete Workout' }))

    await waitFor(() => expect(onDeleteWorkout).toHaveBeenCalledWith('workout-1'))
    expect(onWorkoutDeleted).toHaveBeenCalledWith('workout-1')
    expect(fetchSpy).not.toHaveBeenCalled()

    fetchSpy.mockRestore()
  })

  describe('Video Workout', () => {
    const video = {
      id: 'video-1',
      userId: 'user-1',
      name: 'Yoga flow',
      videoUrl: 'https://example.com/watch?v=1',
      date: '2026-04-25',
      duration: 30,
      sets: [],
      totalVolume: 0,
      exerciseCount: 0,
    }
    const date = new Date('2026-04-25T00:00:00.000Z')

    it('shows marker, duration and a safe link, and hides sets, volume and exercises', () => {
      renderModal(
        <WorkoutDetailModal
          isOpen
          onClose={vi.fn()}
          workout={video}
          selectedDate={date}
          isLoading={false}
        />,
      )
      expect(screen.getByTestId('video-marker')).toBeInTheDocument()
      expect(screen.getByText('30m')).toBeInTheDocument()
      const link = screen.getByRole('link', { name: 'Open video' })
      expect(link).toHaveAttribute('href', 'https://example.com/watch?v=1')
      expect(link).toHaveAttribute('rel', 'noopener noreferrer')
      expect(screen.queryByText('Total Sets')).not.toBeInTheDocument()
      expect(screen.queryByText('Total Volume')).not.toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Exercises' })).not.toBeInTheDocument()
    })

    it('Edit closes the modal first, then calls onEditVideoWorkout', () => {
      const order: string[] = []
      const onClose = vi.fn(() => order.push('close'))
      const onEditVideoWorkout = vi.fn(() => order.push('edit'))
      renderModal(
        <WorkoutDetailModal
          isOpen
          onClose={onClose}
          workout={video}
          selectedDate={date}
          isLoading={false}
          onEditVideoWorkout={onEditVideoWorkout}
        />,
      )
      fireEvent.click(screen.getByRole('button', { name: 'Edit Yoga flow' }))
      expect(onEditVideoWorkout).toHaveBeenCalledWith('video-1')
      expect(order).toEqual(['close', 'edit'])
    })

    it('Duplicate calls onDuplicateVideoWorkout and never the ordinary duplicate path', () => {
      const onClose = vi.fn()
      const onDuplicateWorkout = vi.fn()
      const onDuplicateVideoWorkout = vi.fn()
      renderModal(
        <WorkoutDetailModal
          isOpen
          onClose={onClose}
          workout={video}
          selectedDate={date}
          isLoading={false}
          onDuplicateWorkout={onDuplicateWorkout}
          onDuplicateVideoWorkout={onDuplicateVideoWorkout}
        />,
      )
      fireEvent.click(screen.getByRole('button', { name: 'Duplicate Yoga flow' }))
      expect(onDuplicateVideoWorkout).toHaveBeenCalledWith('video-1')
      expect(onClose).toHaveBeenCalledTimes(1)
      expect(onDuplicateWorkout).not.toHaveBeenCalled()
    })

    it('ordinary sessions keep the Edit link and ordinary duplicate', async () => {
      const onDuplicateVideoWorkout = vi.fn()
      const onDuplicateWorkout = vi.fn()
      renderModal(
        <WorkoutDetailModal
          isOpen
          onClose={vi.fn()}
          workout={workout}
          selectedDate={date}
          isLoading={false}
          onDuplicateWorkout={onDuplicateWorkout}
          onDuplicateVideoWorkout={onDuplicateVideoWorkout}
          onEditVideoWorkout={vi.fn()}
        />,
      )
      expect(screen.getByRole('link', { name: 'Edit Full Body' })).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Duplicate Full Body' }))
      await waitFor(() => expect(onDuplicateWorkout).toHaveBeenCalledWith('workout-1'))
      expect(onDuplicateVideoWorkout).not.toHaveBeenCalled()
    })

    it('shows Log video workout only when the parent supplies it (calendar mode)', () => {
      const onLogVideoWorkout = vi.fn()
      const { rerender } = renderModal(
        <WorkoutDetailModal
          isOpen
          onClose={vi.fn()}
          workout={workout}
          selectedDate={date}
          isLoading={false}
        />,
      )
      expect(screen.queryByRole('button', { name: 'Log video workout' })).not.toBeInTheDocument()
      rerender(
        <WorkoutDetailModal
          isOpen
          onClose={vi.fn()}
          workout={workout}
          selectedDate={date}
          isLoading={false}
          onLogVideoWorkout={onLogVideoWorkout}
        />,
      )
      fireEvent.click(screen.getByRole('button', { name: 'Log video workout' }))
      expect(onLogVideoWorkout).toHaveBeenCalledTimes(1)
    })
  })

  describe('multi-session day', () => {
    const date = new Date('2026-04-25T00:00:00.000Z')
    const a = { ...workout, id: 'a', name: 'Full Body', locationName: 'Gym' }
    const b = {
      ...workout,
      id: 'b',
      name: 'Yoga flow',
      videoUrl: 'https://example.com/y',
      locationName: 'Gym',
      sets: [],
    }
    const sessions = [
      { id: 'a', name: 'Full Body' },
      { id: 'b', name: 'Yoga flow', videoUrl: 'https://example.com/y' },
    ]

    it('shows a switcher only with more than one session and reports the chosen id', () => {
      const onSelectSession = vi.fn()
      const { rerender } = renderModal(
        <WorkoutDetailModal
          isOpen
          onClose={vi.fn()}
          workout={a}
          selectedDate={date}
          isLoading={false}
          sessions={[sessions[0]]}
          onSelectSession={onSelectSession}
        />,
      )
      expect(screen.queryByRole('group', { name: 'Sessions on this day' })).not.toBeInTheDocument()
      rerender(
        <WorkoutDetailModal
          isOpen
          onClose={vi.fn()}
          workout={a}
          selectedDate={date}
          isLoading={false}
          sessions={sessions}
          onSelectSession={onSelectSession}
        />,
      )
      const chips = screen.getByRole('group', { name: 'Sessions on this day' })
      expect(chips.querySelector('[data-testid="video-marker"]')).not.toBeNull()
      expect(within(chips).getByRole('button', { name: 'Full Body' })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      fireEvent.click(within(chips).getByRole('button', { name: 'Yoga flow' }))
      expect(onSelectSession).toHaveBeenCalledWith('b')
    })

    it('switching resets a pending delete confirmation', () => {
      const props = {
        isOpen: true,
        onClose: vi.fn(),
        selectedDate: date,
        isLoading: false,
        sessions,
      }
      const { rerender } = renderModal(<WorkoutDetailModal {...props} workout={a} />)
      fireEvent.click(screen.getByRole('button', { name: 'Delete workout' }))
      expect(screen.getByRole('button', { name: 'Delete Workout' })).toBeInTheDocument()
      rerender(<WorkoutDetailModal {...props} workout={b} />)
      expect(screen.queryByRole('button', { name: 'Delete Workout' })).not.toBeInTheDocument()
    })

    it('resets the location input when the session changes even with the same saved location', () => {
      const props = {
        isOpen: true,
        onClose: vi.fn(),
        selectedDate: date,
        isLoading: false,
        sessions,
      }
      const { rerender } = renderModal(<WorkoutDetailModal {...props} workout={a} />)
      const input = screen.getByLabelText('Location')
      fireEvent.change(input, { target: { value: 'Typed but unsaved' } })
      rerender(<WorkoutDetailModal {...props} workout={b} />)
      expect(screen.getByLabelText('Location')).toHaveValue('Gym')
    })

    it('a location save resolving after a switch still updates the original session', async () => {
      let resolveSave: (v: unknown) => void = () => {}
      vi.mocked(updateWorkoutSessionLocation).mockReturnValueOnce(
        new Promise((resolve) => {
          resolveSave = resolve
        }) as never,
      )
      const onLocationUpdated = vi.fn()
      const props = {
        isOpen: true,
        onClose: vi.fn(),
        selectedDate: date,
        isLoading: false,
        sessions,
        onLocationUpdated,
      }
      const { rerender } = renderModal(<WorkoutDetailModal {...props} workout={a} />)
      const input = screen.getByLabelText('Location')
      fireEvent.change(input, { target: { value: 'New Gym' } })
      fireEvent.blur(input)
      rerender(<WorkoutDetailModal {...props} workout={b} />)
      resolveSave({})
      await waitFor(() => expect(onLocationUpdated).toHaveBeenCalledWith('a', 'New Gym'))
      expect(screen.getByLabelText('Location')).toHaveValue('Gym')
    })

    it('a failed save after a switch does not roll back the new session input', async () => {
      let rejectSave: (e: Error) => void = () => {}
      vi.mocked(updateWorkoutSessionLocation).mockReturnValueOnce(
        new Promise((_, reject) => {
          rejectSave = reject
        }) as never,
      )
      const onLocationUpdated = vi.fn()
      const props = {
        isOpen: true,
        onClose: vi.fn(),
        selectedDate: date,
        isLoading: false,
        sessions,
        onLocationUpdated,
      }
      const other = { ...b, locationName: 'Elsewhere' }
      const { rerender } = renderModal(<WorkoutDetailModal {...props} workout={a} />)
      const input = screen.getByLabelText('Location')
      fireEvent.change(input, { target: { value: 'New Gym' } })
      fireEvent.blur(input)
      rerender(<WorkoutDetailModal {...props} workout={other} />)
      rejectSave(new Error('boom'))
      await new Promise((r) => setTimeout(r, 0))
      expect(onLocationUpdated).not.toHaveBeenCalled()
      expect(screen.getByLabelText('Location')).toHaveValue('Elsewhere')
    })
  })

  describe('location edit', () => {
    const date = new Date('2026-04-25T00:00:00.000Z')
    const located = { ...workout, locationName: 'Gym' }

    function renderWithClient(ui: ReactElement) {
      const view = createQueryWrapper()
      const spy = vi.spyOn(view.queryClient, 'invalidateQueries')
      render(ui, { wrapper: view.wrapper })
      return { spy }
    }

    it('invalidates shared views but not exercise recents (no sets changed)', async () => {
      vi.mocked(updateWorkoutSessionLocation).mockClear()
      const { spy } = renderWithClient(
        <WorkoutDetailModal
          isOpen
          onClose={vi.fn()}
          workout={located}
          selectedDate={date}
          isLoading={false}
        />,
      )
      const input = screen.getByLabelText('Location')
      fireEvent.change(input, { target: { value: 'Home' } })
      fireEvent.blur(input)
      await waitFor(() =>
        expect(updateWorkoutSessionLocation).toHaveBeenCalledWith('workout-1', 'Home'),
      )
      const keys = spy.mock.calls.map(([f]) => JSON.stringify(f?.queryKey))
      await waitFor(() => expect(keys.length).toBeGreaterThan(0))
      expect(keys).toContain(JSON.stringify(queryKeys.locations.all))
      expect(keys).not.toContain(JSON.stringify(queryKeys.exercises.recent()))
    })

    it('skips the PATCH and invalidation when the value is unchanged', async () => {
      vi.mocked(updateWorkoutSessionLocation).mockClear()
      const onLocationUpdated = vi.fn()
      const { spy } = renderWithClient(
        <WorkoutDetailModal
          isOpen
          onClose={vi.fn()}
          workout={located}
          selectedDate={date}
          isLoading={false}
          onLocationUpdated={onLocationUpdated}
        />,
      )
      const input = screen.getByLabelText('Location')
      fireEvent.focus(input)
      fireEvent.blur(input)
      // An emptied field on a session with no location is also unchanged.
      await new Promise((r) => setTimeout(r, 0))
      expect(updateWorkoutSessionLocation).not.toHaveBeenCalled()
      expect(onLocationUpdated).not.toHaveBeenCalled()
      expect(spy).not.toHaveBeenCalled()
    })
  })
})
