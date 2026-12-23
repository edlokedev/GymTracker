import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { MouseEventHandler, ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { invalidateWorkoutSessionData } from '@/lib/api/invalidate-workout-session-data'
import type { WorkoutSession } from '@/lib/types/database'
import { createQueryWrapper } from '../../../../test/queryWrapper'
import type { useWorkoutHistory } from '../useWorkoutHistory'
import { WorkoutHistoryList } from './WorkoutHistoryList'

type SavedHandler = (r: { id: string; date: string; previousDate?: string }) => void

// The form itself is covered by its own tests; here only its props and saved
// callback matter.
vi.mock('@/features/video-workout/components/VideoWorkoutForm', () => ({
  VideoWorkoutForm: ({
    mode,
    sessionId,
    onSaved,
    onClose,
  }: {
    mode: string
    sessionId?: string
    onSaved: SavedHandler
    onClose: () => void
  }) => (
    <div role="dialog" aria-label={`form:${mode}:${sessionId}`}>
      <button
        type="button"
        onClick={() => {
          onSaved({ id: 'v1', date: '2026-05-01', previousDate: '2026-05-10' })
          onClose()
        }}
      >
        saved-moved
      </button>
      <button
        type="button"
        onClick={() => {
          onSaved({ id: 'v1', date: '2026-05-10' })
          onClose()
        }}
      >
        saved-same-date
      </button>
    </div>
  ),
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
  }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
  useNavigate: () => vi.fn(),
}))

type History = ReturnType<typeof useWorkoutHistory>

const videoSession: WorkoutSession = {
  id: 'v1',
  user_id: 'u1',
  name: 'Yoga flow',
  date: '2026-05-10',
  start_time: '2026-05-10T17:30:00.000Z',
  end_time: '2026-05-10T18:00:00.000Z',
  video_url: 'https://example.com/watch?v=1',
  created_at: new Date('2026-05-10T10:00:00.000Z'),
  updated_at: new Date('2026-05-10T10:00:00.000Z'),
}

const videoDetail = {
  id: 'v1',
  userId: 'u1',
  name: 'Yoga flow',
  videoUrl: 'https://example.com/watch?v=1',
  date: '2026-05-10',
  duration: 30,
  sets: [],
  totalVolume: 0,
  exerciseCount: 0,
}

function fakeHistory(overrides: Partial<History> = {}) {
  const actions = {
    loadMore: vi.fn(),
    refresh: vi.fn(),
    duplicateSession: vi.fn(),
    requestDelete: vi.fn(),
    confirmDelete: vi.fn(),
    deleteSession: vi.fn(),
    cancelDelete: vi.fn(),
    openWorkoutDetails: vi.fn(),
    closeDetailModal: vi.fn(),
    clearSelectedWorkout: vi.fn(),
    removeDeletedSession: vi.fn(),
    filterByLocation: vi.fn(),
    updateSessionLocation: vi.fn(),
  }
  const history = {
    sessions: [videoSession],
    isLoading: false,
    hasMore: false,
    error: null,
    lastWorkoutDate: null,
    duplicatingId: null,
    deletingId: null,
    duplicateError: null,
    deleteCandidate: null,
    deleteCandidateLabel: '',
    deleteError: null,
    isModalOpen: false,
    isModalLoading: false,
    selectedWorkout: null,
    selectedDate: null,
    locationFilter: undefined,
    ...overrides,
    actions: { ...actions, ...overrides.actions },
  } as unknown as History
  return { history, actions: history.actions }
}

let locations: string[] = []

function renderList(history: History) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === '/api/workout-locations') {
        return Response.json({ success: true, data: locations })
      }
      throw new Error(`Unexpected fetch ${String(input)}`)
    }),
  )
  const view = createQueryWrapper()
  render(
    <WorkoutHistoryList
      history={history}
      emptyTitle="Nothing"
      emptyActionLabel="Start"
      showLoadMore
    />,
    { wrapper: view.wrapper },
  )
  return view
}

describe('WorkoutHistoryList', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    locations = []
  })

  it('a location first entered elsewhere appears in the mounted chips without a reload', async () => {
    const { queryClient } = renderList(fakeHistory().history)
    await waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: /Home Gym/ })).not.toBeInTheDocument()

    // VideoWorkoutForm's save runs the shared invalidation.
    locations = ['Home Gym']
    invalidateWorkoutSessionData(queryClient, { setsChanged: false })

    expect(await screen.findByRole('button', { name: /Home Gym/ })).toBeInTheDocument()
  })

  it('card Edit opens the form in edit mode without the set editor link', () => {
    renderList(fakeHistory().history)
    fireEvent.click(screen.getByRole('button', { name: 'Edit Yoga flow' }))
    expect(screen.getByRole('dialog', { name: 'form:edit:v1' })).toBeInTheDocument()
  })

  it('card Duplicate opens the form in duplicate mode and never calls duplicateSession', () => {
    const { history, actions } = fakeHistory()
    renderList(history)
    fireEvent.click(screen.getByLabelText('Duplicate Yoga flow'))
    expect(screen.getByRole('dialog', { name: 'form:duplicate:v1' })).toBeInTheDocument()
    expect(actions.duplicateSession).not.toHaveBeenCalled()
    expect(actions.openWorkoutDetails).not.toHaveBeenCalled()
  })

  it('detail modal Edit closes the modal first, then opens the form', () => {
    const { history, actions } = fakeHistory({
      isModalOpen: true,
      selectedWorkout: videoDetail,
      selectedDate: new Date(2026, 4, 10),
    })
    renderList(history)
    // Both the card and the modal expose Edit; the modal's is inside its dialog.
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit Yoga flow' }).at(-1) as HTMLElement)
    expect(actions.closeDetailModal).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('dialog', { name: 'form:edit:v1' })).toBeInTheDocument()
  })

  it('detail modal Duplicate on a Video Workout never calls duplicateSession', () => {
    const { history, actions } = fakeHistory({
      isModalOpen: true,
      selectedWorkout: videoDetail,
      selectedDate: new Date(2026, 4, 10),
    })
    renderList(history)
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Duplicate Yoga flow' }).at(-1) as HTMLElement,
    )
    expect(actions.closeDetailModal).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('dialog', { name: 'form:duplicate:v1' })).toBeInTheDocument()
    expect(actions.duplicateSession).not.toHaveBeenCalled()
  })

  it('clears the history detail selection when an edit moved the date', () => {
    const { history, actions } = fakeHistory()
    renderList(history)
    fireEvent.click(screen.getByRole('button', { name: 'Edit Yoga flow' }))
    fireEvent.click(screen.getByRole('button', { name: 'saved-moved' }))
    expect(actions.clearSelectedWorkout).toHaveBeenCalledTimes(1)
  })

  it('keeps the selection when the date did not change', () => {
    const { history, actions } = fakeHistory()
    renderList(history)
    fireEvent.click(screen.getByRole('button', { name: 'Edit Yoga flow' }))
    fireEvent.click(screen.getByRole('button', { name: 'saved-same-date' }))
    expect(actions.clearSelectedWorkout).not.toHaveBeenCalled()
  })
})
