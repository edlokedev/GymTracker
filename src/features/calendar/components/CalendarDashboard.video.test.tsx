import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { MouseEventHandler, ReactNode } from 'react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WorkoutCalendarData, WorkoutSessionWithSets } from '@/lib/types/calendar'
import { createQueryWrapper } from '../../../../test/queryWrapper'
import type { useCalendarData } from '../useCalendarData'
import { CalendarDashboardContent } from './CalendarDashboard'

vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }))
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

type Controller = ReturnType<typeof useCalendarData>

const user = { id: 'u1' } as never

const ok = (data: unknown) => Response.json({ success: true, data })

const video: WorkoutSessionWithSets = {
  id: 'v1',
  userId: 'u1',
  name: 'Yoga flow',
  videoUrl: 'https://example.com/watch?v=1',
  date: '2026-12-15',
  duration: 30,
  sets: [],
  totalVolume: 0,
  exerciseCount: 0,
}
const ordinary: WorkoutSessionWithSets = {
  id: 'o1',
  userId: 'u1',
  name: 'Full Body',
  date: '2026-12-15',
  sets: [],
  totalVolume: 0,
  exerciseCount: 0,
}

const workoutDay = (date: string): WorkoutCalendarData => ({
  date,
  hasWorkout: true,
  workoutCount: 1,
  totalSets: 0,
  totalVolume: 0,
  exerciseCount: 0,
  sessionIds: ['v1'],
  intensity: 'light',
  hasVideoWorkout: true,
})

interface HarnessProps {
  days?: WorkoutSessionWithSets[]
  workoutData?: WorkoutCalendarData[]
  open?: boolean
  isLoading?: boolean
  actionsSpy?: Partial<Controller['actions']>
}

// A stateful stand-in for useCalendarData so closing the modal really hides it.
function Harness({
  days = [],
  workoutData = [],
  open = false,
  isLoading = false,
  actionsSpy = {},
}: HarnessProps) {
  const [isModalOpen, setOpen] = useState(open)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = days.find((d) => d.id === selectedId) ?? days[0] ?? null
  const calendar = {
    state: {
      currentDate: new Date(2026, 11, 17),
      dateRange: { start: new Date(2026, 11, 10, 12), end: new Date(2026, 11, 20, 12) },
      isLoading,
      error: null,
      workoutData,
      summaryStats: {
        totalWorkouts: 0,
        totalVolume: 0,
        averageWorkoutsPerWeek: 0,
        longestStreak: 0,
        currentStreak: 0,
        lastWorkoutDate: null,
        workoutsThisMonth: 0,
      },
      isModalOpen,
      selectedDate: new Date(2026, 11, 15),
      selectedWorkout: selected,
      daySessions: days,
      selectedSessionId: selected?.id ?? null,
      calendarView: 'rolling',
    },
    actions: {
      refreshData: vi.fn(),
      navigateMonth: vi.fn(),
      setCurrentDate: vi.fn(),
      setCalendarView: vi.fn(),
      selectDate: vi.fn(),
      openWorkoutModal: vi.fn(() => setOpen(true)),
      closeWorkoutModal: vi.fn(() => setOpen(false)),
      selectSession: vi.fn((id: string) => setSelectedId(id)),
      updateSessionLocation: vi.fn(),
      ...actionsSpy,
    },
    workoutEvents: [],
  } as unknown as Controller
  return <CalendarDashboardContent calendar={calendar} user={user} showSummaryStats={false} />
}

function renderDashboard(
  props: HarnessProps = {},
  fetchImpl?: (url: string) => Response | undefined,
) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      const custom = fetchImpl?.(url)
      if (custom) return custom
      if (url === '/api/video-links') return ok([])
      if (url === '/api/workout-locations') return ok([])
      throw new Error(`Unexpected fetch ${url}`)
    }),
  )
  const { wrapper } = createQueryWrapper()
  return render(<Harness {...props} />, { wrapper })
}

const finishedAt = () => (screen.getByLabelText(/finished at/i) as HTMLInputElement).value

describe('CalendarDashboard video workouts', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 17, 14, 7, 30) })
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('an empty past day opens the form with finished-at 18:00 on that date', () => {
    renderDashboard()
    fireEvent.click(screen.getByRole('button', { name: 'December 12, 2026 — log video workout' }))
    expect(screen.getByRole('dialog', { name: 'Log video workout' })).toBeInTheDocument()
    expect(finishedAt()).toBe('2026-12-12T18:00')
  })

  it('a pending calendar disables empty cells and opens nothing', () => {
    renderDashboard({ isLoading: true })
    const cell = screen.getByRole('button', { name: 'December 12, 2026' })
    expect(cell).toBeDisabled()
    fireEvent.click(cell)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('today opens the form with finished-at now', () => {
    renderDashboard()
    fireEvent.click(screen.getByRole('button', { name: 'December 17, 2026 — log video workout' }))
    expect(finishedAt()).toBe('2026-12-17T14:07')
  })

  it('a future empty day stays disabled and opens nothing', () => {
    renderDashboard()
    const future = screen.getByRole('button', { name: 'December 18, 2026' })
    expect(future).toBeDisabled()
    fireEvent.click(future)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('a day with sessions still opens the day modal', () => {
    const open = vi.fn()
    renderDashboard({
      days: [video],
      workoutData: [workoutDay('2026-12-15')],
      actionsSpy: { openWorkoutModal: open },
    })
    fireEvent.click(screen.getByRole('button', { name: 'December 15, 2026 — has workout' }))
    expect(open).toHaveBeenCalledTimes(1)
  })

  it('the day modal Log video workout closes the modal and opens the form on the selected day', () => {
    renderDashboard({ days: [ordinary], open: true })
    fireEvent.click(screen.getByRole('button', { name: 'Log video workout' }))
    expect(screen.queryByRole('dialog', { name: 'Full Body' })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Log video workout' })).toBeInTheDocument()
    expect(finishedAt()).toBe('2026-12-15T18:00')
  })

  it('Edit on a Video Workout closes the day modal, then opens the form in edit mode', async () => {
    renderDashboard({ days: [video], open: true }, (url) =>
      url.includes('includeDetails=true')
        ? ok({
            id: 'v1',
            user_id: 'u1',
            name: 'Yoga flow',
            date: '2026-12-15',
            start_time: '2026-12-15T17:30:00.000Z',
            end_time: '2026-12-15T18:00:00.000Z',
            video_url: 'https://example.com/watch?v=1',
            exercises: [],
          })
        : undefined,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Edit Yoga flow' }))
    expect(screen.queryByRole('dialog', { name: 'Yoga flow' })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Edit video workout' })).toBeInTheDocument()
    await waitFor(() =>
      expect((screen.getByLabelText(/^name/i) as HTMLInputElement).value).toBe('Yoga flow'),
    )
  })

  it('Duplicate on a Video Workout opens the form in repeat mode and never calls duplicate()', async () => {
    renderDashboard({ days: [video], open: true }, (url) =>
      url.includes('includeDetails=true')
        ? ok({
            id: 'v1',
            user_id: 'u1',
            name: 'Yoga flow',
            date: '2026-12-15',
            start_time: '2026-12-15T17:30:00.000Z',
            end_time: '2026-12-15T18:00:00.000Z',
            video_url: 'https://example.com/watch?v=1',
            exercises: [],
          })
        : undefined,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate Yoga flow' }))
    expect(screen.getByRole('dialog', { name: 'Repeat video workout' })).toBeInTheDocument()
    const calls = vi.mocked(fetch).mock.calls.map(([u, init]) => `${init?.method ?? 'GET'} ${u}`)
    expect(calls.some((c) => c.includes('action=duplicate'))).toBe(false)
  })

  it('shows the switcher for a multi-session day and selects the chosen session', () => {
    const select = vi.fn()
    renderDashboard({ days: [ordinary, video], open: true, actionsSpy: { selectSession: select } })
    const group = screen.getByRole('group', { name: 'Sessions on this day' })
    fireEvent.click(group.querySelectorAll('button')[1])
    expect(select).toHaveBeenCalledWith('v1')
  })

  it('a location edit reports the actual session id to the calendar controller', async () => {
    const updateSessionLocation = vi.fn()
    renderDashboard(
      { days: [ordinary, video], open: true, actionsSpy: { updateSessionLocation } },
      (url) => (url.startsWith('/api/workout-sessions?id=') ? ok({}) : undefined),
    )
    fireEvent.click(
      screen.getByRole('group', { name: 'Sessions on this day' }).querySelectorAll('button')[1],
    )
    const input = screen.getByLabelText('Location')
    fireEvent.change(input, { target: { value: 'Home' } })
    fireEvent.blur(input)
    await waitFor(() => expect(updateSessionLocation).toHaveBeenCalledWith('v1', 'Home'))
  })
})
