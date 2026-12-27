import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  ExerciseWithParsedFields,
  WorkoutSession,
  WorkoutWithDetails,
} from '@/lib/types/database'
import { createQueryWrapper } from '../../../test/queryWrapper'
import { makeExerciseFixture } from './__fixtures__/exercise'
import WorkoutSessionManager from './components/WorkoutSessionManager'

const setEntryRenders = vi.hoisted(() => vi.fn())
vi.mock('./components/SetEntry', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./components/SetEntry')>()
  return {
    default: (props: Parameters<typeof actual.default>[0]) => {
      setEntryRenders()
      return <actual.default {...props} />
    },
  }
})

// WorkoutSessionManager now consumes TanStack Query via useWorkoutSession
// (ADR-0007, Phase 4), so every render wraps in a fresh QueryClient.
function renderManager(ui: ReactElement) {
  const { wrapper } = createQueryWrapper()
  return render(ui, { wrapper })
}

const selectorExercise = vi.hoisted(() =>
  vi.fn(
    (): ExerciseWithParsedFields => ({
      id: 'bench-press',
      name: 'Bench Press',
      category_id: 'strength',
      category_name: 'Strength',
      equipment: 'barbell',
      primary_muscles: ['chest'],
      secondary_muscles: [],
      instructions: [],
      gif_path: null,
      preview_image_path: null,
      created_at: new Date('2026-05-01T10:00:00.000Z'),
      updated_at: new Date('2026-05-01T10:00:00.000Z'),
    }),
  ),
)

vi.mock('@/features/exercise-library/components/ExerciseSelector', () => ({
  default: ({
    onSelectExercise,
    suggestFromExerciseId,
  }: {
    onSelectExercise: (exercise: ExerciseWithParsedFields) => void
    suggestFromExerciseId?: string | null
  }) => (
    <button
      type="button"
      data-suggest-from={suggestFromExerciseId ?? 'none'}
      onClick={() => onSelectExercise(selectorExercise())}
    >
      Select mocked exercise
    </button>
  ),
}))

vi.mock('@/features/exercise-library/components/ExerciseHistory', () => ({
  ExerciseHistory: () => <div>Mock exercise history</div>,
}))

const makeSession = (overrides: Partial<WorkoutSession> = {}): WorkoutSession => ({
  id: 'session-1',
  user_id: 'user-1',
  name: 'Push Day',
  date: '2026-05-01',
  start_time: '2026-05-01T10:00:00.000Z',
  created_at: new Date('2026-05-01T10:00:00.000Z'),
  updated_at: new Date('2026-05-01T10:00:00.000Z'),
  ...overrides,
})

const makeWorkoutDetails = ({
  includeBenchSet = true,
  includeSecondExercise = false,
  includeCrowdedRail = false,
  endTime,
}: {
  includeBenchSet?: boolean
  includeSecondExercise?: boolean
  includeCrowdedRail?: boolean
  endTime?: string
} = {}): WorkoutWithDetails => ({
  ...makeSession({ end_time: endTime }),
  exercises: [
    {
      exercise: makeExerciseFixture({
        id: 'bench-press',
        name: 'Bench Press',
        primary_muscles: ['chest'],
        equipment: 'barbell',
        category_name: 'Strength',
        gif_path: null,
        preview_image_path: null,
      }),
      sets: includeBenchSet
        ? [
            {
              id: 'set-1',
              workout_id: 'session-1',
              exercise_id: 'bench-press',
              set_number: 1,
              reps: 8,
              weight: 100,
              created_at: new Date('2026-05-01T10:00:00.000Z'),
              updated_at: new Date('2026-05-01T10:00:00.000Z'),
            },
          ]
        : [],
    },
    ...(includeSecondExercise
      ? [
          {
            exercise: makeExerciseFixture({
              id: 'squat',
              name: 'Squat',
              primary_muscles: ['quadriceps'],
              equipment: 'barbell',
              category_name: 'Strength',
              gif_path: null,
              preview_image_path: null,
            }),
            sets: [
              {
                id: 'set-2',
                workout_id: 'session-1',
                exercise_id: 'squat',
                set_number: 1,
                reps: 5,
                weight: 120,
                created_at: new Date('2026-05-01T10:00:00.000Z'),
                updated_at: new Date('2026-05-01T10:00:00.000Z'),
              },
            ],
          },
        ]
      : []),
    ...(includeCrowdedRail
      ? [
          {
            exercise: makeExerciseFixture({
              id: 'deadlift',
              name: 'Deadlift',
              primary_muscles: ['back'],
              equipment: 'barbell',
              category_name: 'Strength',
              gif_path: null,
              preview_image_path: null,
            }),
            sets: [],
          },
          {
            exercise: makeExerciseFixture({
              id: 'overhead-press',
              name: 'Overhead Press',
              primary_muscles: ['shoulders'],
              equipment: 'barbell',
              category_name: 'Strength',
              gif_path: null,
              preview_image_path: null,
            }),
            sets: [],
          },
        ]
      : []),
  ],
})

describe('WorkoutSessionManager', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('does not render exercise cards when workout name or notes change', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) =>
        Response.json({
          success: true,
          data: String(input).includes('includeDetails=true') ? makeWorkoutDetails() : [],
        }),
      ),
    )
    renderManager(<WorkoutSessionManager existingSession={makeSession()} />)
    await screen.findByRole('heading', { name: 'Bench Press' })
    fireEvent.click(screen.getByRole('button', { name: /workout details/i }))
    setEntryRenders.mockClear()
    fireEvent.change(screen.getByPlaceholderText('e.g., Push Day, Legs, etc.'), {
      target: { value: 'Push Day!' },
    })
    fireEvent.change(
      screen.getByPlaceholderText('How are you feeling? Any goals for this workout?'),
      { target: { value: 'Notes' } },
    )
    expect(setEntryRenders).not.toHaveBeenCalled()
  })

  it('starts a new workout session', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ success: true, data: makeSession() })),
    )

    renderManager(<WorkoutSessionManager />)

    expect(screen.queryByText('New Workout')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Start Workout' }))

    await waitFor(() => expect(screen.getByText('Active Workout')).toBeInTheDocument())
    expect(screen.getByRole('heading', { name: 'Add Exercise' })).toBeInTheDocument()
  })

  it('renders workout command errors through inline error UI', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({ success: false, error: 'Unable to start workout' }, { status: 500 }),
      ),
    )

    renderManager(<WorkoutSessionManager />)

    fireEvent.click(screen.getByRole('button', { name: 'Start Workout' }))

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('Unable to start workout'),
    )
  })

  it('renders an existing workout with exercises and sets', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ success: true, data: makeWorkoutDetails() })),
    )

    renderManager(<WorkoutSessionManager existingSession={makeSession()} />)

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Bench Press' })).toBeInTheDocument(),
    )
    expect(screen.getByText('Set 1')).toBeInTheDocument()
    expect(screen.getByText('8')).toBeInTheDocument()
  })

  it('keeps the workout details fields disabled until the session has loaded', async () => {
    let releaseDetail: (() => void) | undefined
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).includes('includeDetails=true')) {
          await new Promise<void>((resolve) => {
            releaseDetail = resolve
          })
          return Response.json({ success: true, data: makeWorkoutDetails() })
        }
        return Response.json({ success: true, data: [] })
      }),
    )

    renderManager(<WorkoutSessionManager existingSession={makeSession({ name: undefined })} />)
    fireEvent.click(screen.getByRole('button', { name: /Workout details/ }))
    const detailFields = () => [
      screen.getByPlaceholderText('e.g., Push Day, Legs, etc.'),
      screen.getByPlaceholderText('How are you feeling? Any goals for this workout?'),
      screen.getByLabelText('Location'),
      screen.getByDisplayValue('2026-05-01'),
    ]

    await waitFor(() => expect(releaseDetail).toBeDefined())
    for (const field of detailFields()) expect(field).toBeDisabled()

    releaseDetail?.()

    await waitFor(() =>
      expect(screen.getByPlaceholderText('e.g., Push Day, Legs, etc.')).toHaveValue('Push Day'),
    )
    for (const field of detailFields()) expect(field).toBeEnabled()
  })

  it('keeps completed workout template save feedback visible after success', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.startsWith('/api/workout-templates')) {
        return Response.json({
          success: true,
          data: {
            id: 'template-1',
            user_id: 'user-1',
            name: 'Push Day',
            is_archived: false,
            created_at: '2026-05-01T10:00:00.000Z',
            updated_at: '2026-05-01T10:00:00.000Z',
            exercises: [],
          },
        })
      }
      return Response.json({
        success: true,
        data: makeWorkoutDetails({ endTime: '2026-05-01T11:00:00.000Z' }),
      })
    })
    vi.stubGlobal('fetch', fetchMock)

    renderManager(
      <WorkoutSessionManager
        existingSession={makeSession({ end_time: '2026-05-01T11:00:00.000Z' })}
      />,
    )

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Bench Press' })).toBeInTheDocument(),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Save as Workout' }))

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Workout Saved' })).toBeDisabled(),
    )
    expect(screen.getByRole('status')).toHaveTextContent('Saved to Workouts.')
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/workout-templates',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ sourceSessionId: 'session-1', name: 'Push Day' }),
      }),
    )
  })

  it('shows template save failures instead of silently returning to idle', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.startsWith('/api/workout-templates')) {
          return Response.json({ success: false, error: 'Could not save workout' }, { status: 500 })
        }
        return Response.json({
          success: true,
          data: makeWorkoutDetails({ endTime: '2026-05-01T11:00:00.000Z' }),
        })
      }),
    )

    renderManager(
      <WorkoutSessionManager
        existingSession={makeSession({ end_time: '2026-05-01T11:00:00.000Z' })}
      />,
    )

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Bench Press' })).toBeInTheDocument(),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Save as Workout' }))

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('Could not save workout'),
    )
    expect(screen.getByRole('button', { name: 'Save as Workout' })).toBeEnabled()
  })

  it('lets a logged exercise be marked done and resumed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ success: true, data: makeWorkoutDetails() })),
    )

    renderManager(<WorkoutSessionManager existingSession={makeSession()} />)

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Bench Press' })).toBeInTheDocument(),
    )
    expect(screen.getByText('Set 2')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Mark Bench Press done' }))

    expect(screen.getByText('Exercise done')).toBeInTheDocument()
    expect(screen.getByText('Ready for the next exercise.')).toBeInTheDocument()
    expect(screen.queryByText('Set 2')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Resume Bench Press' }))

    expect(screen.getByText('Set 2')).toBeInTheDocument()
  })

  it('pre-marks logged exercises done when editing a completed workout', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          success: true,
          data: makeWorkoutDetails({
            includeSecondExercise: true,
            endTime: '2026-05-01T11:00:00.000Z',
          }),
        }),
      ),
    )

    renderManager(
      <WorkoutSessionManager
        existingSession={makeSession({ end_time: '2026-05-01T11:00:00.000Z' })}
      />,
    )

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Bench Press' })).toBeInTheDocument(),
    )

    // Both logged exercises render the green "Exercise done" bar without any tap.
    await waitFor(() => expect(screen.getAllByText('Exercise done')).toHaveLength(2))
    expect(screen.queryByText('Set 2')).not.toBeInTheDocument()

    // Completion is still editable — resume restores the set-entry form.
    fireEvent.click(screen.getByRole('button', { name: 'Resume Bench Press' }))
    expect(screen.getByText('Set 2')).toBeInTheDocument()
  })

  it('does not pre-mark exercises done for an in-progress workout', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ success: true, data: makeWorkoutDetails() })),
    )

    renderManager(<WorkoutSessionManager existingSession={makeSession()} />)

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Bench Press' })).toBeInTheDocument(),
    )

    // No end_time → live session, completion stays driven by the user.
    expect(screen.queryByText('Exercise done')).not.toBeInTheDocument()
    expect(screen.getByText('Set 2')).toBeInTheDocument()
  })

  it('keeps exercise completion disabled until the exercise has a set', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({ success: true, data: makeWorkoutDetails({ includeBenchSet: false }) }),
      ),
    )

    renderManager(<WorkoutSessionManager existingSession={makeSession()} />)

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Bench Press' })).toBeInTheDocument(),
    )

    expect(screen.getByRole('button', { name: 'Mark Bench Press done' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Done Exercise' })).not.toBeInTheDocument()
  })

  it('moves through incomplete exercises and offers workout completion when all are done', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({ success: true, data: makeWorkoutDetails({ includeSecondExercise: true }) }),
      ),
    )

    renderManager(<WorkoutSessionManager existingSession={makeSession()} />)

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Bench Press' })).toBeInTheDocument(),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Mark Bench Press done' }))

    expect(screen.getByRole('button', { name: /Bench Press, 1 sets, done/i })).toHaveTextContent(
      'Done',
    )
    expect(screen.getByRole('heading', { name: 'Squat' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Mark Squat done' }))

    expect(screen.getByRole('button', { name: 'Add Exercise' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Complete Workout' }).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Exercise done')).toHaveLength(2)
  })

  it('resets completed exercise summaries when loading another session', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ success: true, data: makeWorkoutDetails() })),
    )

    const { rerender } = renderManager(<WorkoutSessionManager existingSession={makeSession()} />)

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Bench Press' })).toBeInTheDocument(),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Mark Bench Press done' }))
    expect(screen.getByText('Exercise done')).toBeInTheDocument()

    rerender(<WorkoutSessionManager existingSession={makeSession({ id: 'session-2' })} />)

    await waitFor(() => expect(screen.queryByText('Exercise done')).not.toBeInTheDocument())
    expect(screen.getByText('Set 2')).toBeInTheDocument()
  })

  it('shows a mobile exercise rail and switches the active exercise', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({ success: true, data: makeWorkoutDetails({ includeSecondExercise: true }) }),
      ),
    )

    renderManager(<WorkoutSessionManager existingSession={makeSession()} />)

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Bench Press' })).toBeInTheDocument(),
    )

    const rail = screen.getByRole('navigation', { name: 'Workout exercises' })
    const benchButton = screen.getByRole('button', { name: /Bench Press, 1 sets/i })
    const squatButton = screen.getByRole('button', { name: /Squat, 1 sets/i })
    expect(rail).toContainElement(benchButton)
    expect(rail).not.toHaveClass('-mx-4')
    expect(rail).toHaveClass('max-w-full')
    expect(rail).toHaveClass('scrollbar-none')
    expect(rail).toHaveClass('flex')
    expect(rail).not.toHaveClass('grid-rows-2')
    expect(screen.queryByRole('button', { name: '+ Exercise' })).not.toBeInTheDocument()
    expect(benchButton).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(squatButton)

    expect(squatButton).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('heading', { name: 'Squat' })).toBeInTheDocument()
  })

  it('uses two rail rows only when exercises are crowded', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          success: true,
          data: makeWorkoutDetails({ includeSecondExercise: true, includeCrowdedRail: true }),
        }),
      ),
    )

    renderManager(<WorkoutSessionManager existingSession={makeSession()} />)

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Bench Press' })).toBeInTheDocument(),
    )

    const rail = screen.getByRole('navigation', { name: 'Workout exercises' })
    expect(rail).toHaveClass('grid-rows-2')
    expect(rail).toHaveClass('grid-flow-col')
    expect(rail).not.toHaveClass('flex')
  })

  it('keeps a single-exercise rail compact', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ success: true, data: makeWorkoutDetails() })),
    )

    renderManager(<WorkoutSessionManager existingSession={makeSession()} />)

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Bench Press' })).toBeInTheDocument(),
    )

    const rail = screen.getByRole('navigation', { name: 'Workout exercises' })
    expect(rail).toHaveClass('flex')
    expect(rail).not.toHaveClass('grid-rows-2')
  })

  it('mobile sticky action saves the active prefilled set', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)

      if (url.includes('includeDetails=true')) {
        return Response.json({ success: true, data: makeWorkoutDetails() })
      }

      if (url === '/api/workout-sets' && init?.method === 'POST') {
        return Response.json({
          success: true,
          data: {
            id: 'set-2',
            workout_id: 'session-1',
            exercise_id: 'bench-press',
            set_number: 2,
            reps: 8,
            weight: 100,
            created_at: new Date('2026-05-01T10:00:00.000Z'),
            updated_at: new Date('2026-05-01T10:00:00.000Z'),
          },
        })
      }

      throw new Error(`Unexpected fetch ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    renderManager(<WorkoutSessionManager existingSession={makeSession()} />)

    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: 'Save Set' }).length).toBeGreaterThan(0),
    )

    const saveButtons = screen.getAllByRole('button', { name: 'Save Set' })
    fireEvent.click(saveButtons[saveButtons.length - 1])

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/workout-sets',
        expect.objectContaining({ method: 'POST' }),
      ),
    )
    const [, saveRequest] = fetchMock.mock.calls.find(
      ([input, init]) => String(input) === '/api/workout-sets' && init?.method === 'POST',
    ) as [RequestInfo | URL, RequestInit]
    expect(JSON.parse(String(saveRequest.body))).toEqual({
      workout_id: 'session-1',
      exercise_id: 'bench-press',
      set_order: 2,
      reps: 8,
      weight: 100,
    })
  })

  it('mobile sticky done action completes the active exercise, not the workout', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)

      if (url.includes('includeDetails=true')) {
        return Response.json({ success: true, data: makeWorkoutDetails() })
      }

      if (url.includes('action=complete')) {
        throw new Error('Workout completion should not run from Done Exercise')
      }

      throw new Error(`Unexpected fetch ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    renderManager(<WorkoutSessionManager existingSession={makeSession()} />)

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Bench Press' })).toBeInTheDocument(),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Done Exercise' }))

    expect(screen.getByText('Exercise done')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Complete' })).not.toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalledWith(
      expect.stringContaining('action=complete'),
      expect.anything(),
    )
  })

  it('confirms exercise removal before calling the remove action', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)

      if (url.includes('includeDetails=true')) {
        return Response.json({ success: true, data: makeWorkoutDetails() })
      }

      if (url.includes('workoutId=session-1') && init?.method === 'DELETE') {
        return Response.json({ success: true, data: { deletedCount: 1 } })
      }

      throw new Error(`Unexpected fetch ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    renderManager(<WorkoutSessionManager existingSession={makeSession()} />)

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Bench Press' })).toBeInTheDocument(),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Remove Bench Press' }))
    await waitFor(() => expect(screen.getByText(/remove "Bench Press"/i)).toBeInTheDocument())
    const removeButtons = screen.getAllByRole('button', { name: 'Remove' })
    const confirmRemoveButton = removeButtons[removeButtons.length - 1]
    if (!confirmRemoveButton) {
      throw new Error('Expected remove confirmation button')
    }
    fireEvent.click(confirmRemoveButton)

    await waitFor(() => expect(screen.queryByText('Bench Press')).not.toBeInTheDocument())
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/workout-sets?workoutId=session-1&exerciseId=bench-press',
      { method: 'DELETE' },
    )
  })

  it('confirms workout deletion, then sends the delete and returns to a new workout', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)

      if (url.includes('includeDetails=true')) {
        return Response.json({
          success: true,
          data: { ...makeSession(), exercises: [] },
        })
      }

      if (url.includes('/api/workout-sessions?id=session-1') && init?.method === 'DELETE') {
        return Response.json({ success: true, data: { id: 'session-1' } })
      }

      throw new Error(`Unexpected fetch ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    renderManager(<WorkoutSessionManager existingSession={makeSession()} />)

    // Delete stays hidden until the opened session's detail has loaded.
    fireEvent.click(await screen.findByLabelText('Delete workout'))
    await waitFor(() =>
      expect(screen.getByText(/permanently remove the workout/i)).toBeInTheDocument(),
    )
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Delete Workout' }))

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith('/api/workout-sessions?id=session-1', {
        method: 'DELETE',
      }),
    )
    await waitFor(() => expect(screen.queryByLabelText('Delete workout')).not.toBeInTheDocument())
  })

  it('asks the picker for suggestions only while an exercise is being changed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ success: true, data: makeWorkoutDetails() })),
    )

    renderManager(<WorkoutSessionManager existingSession={makeSession()} />)

    await screen.findByRole('heading', { name: 'Bench Press' })
    const picker = screen.getByRole('button', { name: 'Select mocked exercise' })
    expect(picker).toHaveAttribute('data-suggest-from', 'none')

    fireEvent.click(screen.getByRole('button', { name: 'Change Bench Press' }))
    expect(picker).toHaveAttribute('data-suggest-from', 'bench-press')

    const banner = screen.getByText('Pick a replacement exercise.').parentElement as HTMLElement
    fireEvent.click(within(banner).getByRole('button', { name: 'Cancel' }))
    expect(picker).toHaveAttribute('data-suggest-from', 'none')
  })

  it('shows a busy confirm button while an exercise change is in flight', async () => {
    const deadlift: ExerciseWithParsedFields = {
      ...selectorExercise(),
      id: 'deadlift',
      name: 'Deadlift',
      primary_muscles: ['back'],
    }
    selectorExercise.mockReturnValueOnce(deadlift)
    let resolvePatch: (response: Response) => void = () => {}
    let changed = false
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)

      if (url.includes('includeDetails=true')) {
        const details = makeWorkoutDetails()
        if (!changed) return Response.json({ success: true, data: details })
        const [bench] = details.exercises
        return Response.json({
          success: true,
          data: { ...details, exercises: [{ exercise: deadlift, sets: bench?.sets ?? [] }] },
        })
      }

      if (url.includes('fromExerciseId=bench-press') && init?.method === 'PATCH') {
        return new Promise<Response>((resolve) => {
          resolvePatch = (response) => {
            changed = true
            resolve(response)
          }
        })
      }

      if (url.includes('/api/workout-sets') || url.includes('/api/exercises')) {
        return Response.json({ success: true, data: [] })
      }

      throw new Error(`Unexpected fetch ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    renderManager(<WorkoutSessionManager existingSession={makeSession()} />)

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Bench Press' })).toBeInTheDocument(),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Change Bench Press' }))
    fireEvent.click(screen.getByRole('button', { name: 'Select mocked exercise' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Change Exercise' }))

    const busyButton = await within(dialog).findByRole('button', { name: 'Changing…' })
    expect(busyButton).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDisabled()

    resolvePatch(Response.json({ success: true, data: { repointed: 1, setIds: ['set-1'] } }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('shows exercise change failures inside the still-open confirm dialog', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.includes('includeDetails=true')) {
          return Response.json({
            success: true,
            data: makeWorkoutDetails({ includeSecondExercise: true }),
          })
        }
        throw new Error(`Unexpected fetch ${url}`)
      }),
    )

    renderManager(<WorkoutSessionManager existingSession={makeSession()} />)

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Squat' })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Change Squat' }))
    // The mocked picker returns Bench Press, which is already in this workout.
    fireEvent.click(screen.getByRole('button', { name: 'Select mocked exercise' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Change Exercise' }))

    await waitFor(() =>
      expect(within(dialog).getByRole('alert')).toHaveTextContent(
        'That exercise is already in your workout.',
      ),
    )
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('shows exercise removal failures inside the still-open confirm dialog', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.includes('includeDetails=true')) {
          return Response.json({ success: true, data: makeWorkoutDetails() })
        }
        if (url.includes('workoutId=session-1') && init?.method === 'DELETE') {
          return Response.json({ success: false, error: 'Server unavailable' }, { status: 500 })
        }
        throw new Error(`Unexpected fetch ${url}`)
      }),
    )

    renderManager(<WorkoutSessionManager existingSession={makeSession()} />)

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Bench Press' })).toBeInTheDocument(),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Remove Bench Press' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove' }))

    await waitFor(() =>
      expect(within(dialog).getByRole('alert')).toHaveTextContent('Server unavailable'),
    )
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  // P3: a closed <details> must not mount its history, or an 8-exercise
  // workout fires 8 history requests on mount.
  it('mounts exercise history only once its disclosure has been opened', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ success: true, data: makeWorkoutDetails() })),
    )

    const { container } = renderManager(<WorkoutSessionManager existingSession={makeSession()} />)
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Bench Press' })).toBeInTheDocument(),
    )

    expect(screen.queryByText('Mock exercise history')).not.toBeInTheDocument()

    const details = container.querySelector('details') as HTMLDetailsElement
    details.open = true

    await waitFor(() => expect(screen.getByText('Mock exercise history')).toBeInTheDocument())
  })

  // I4: the sticky bar's Save Set must show the saving state and stop taking
  // taps while the set request is in flight.
  it('disables the sticky Save Set button while a set is saving', async () => {
    let releaseSave: (() => void) | undefined
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.includes('includeDetails=true')) {
          return Response.json({ success: true, data: makeWorkoutDetails() })
        }
        if (url === '/api/workout-sets' && init?.method === 'POST') {
          await new Promise<void>((resolve) => {
            releaseSave = resolve
          })
          return Response.json({
            success: true,
            data: {
              id: 'set-2',
              workout_id: 'session-1',
              exercise_id: 'bench-press',
              set_number: 2,
              reps: 8,
              weight: 100,
              created_at: '2026-05-01T10:00:00.000Z',
              updated_at: '2026-05-01T10:00:00.000Z',
            },
          })
        }
        return Response.json({ success: true, data: [] })
      }),
    )

    renderManager(<WorkoutSessionManager existingSession={makeSession()} />)
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Bench Press' })).toBeInTheDocument(),
    )

    const stickyButton = screen.getAllByRole('button', { name: 'Save Set' }).at(-1) as HTMLElement
    expect(stickyButton).toBeEnabled()
    fireEvent.click(stickyButton)

    await waitFor(() => expect(stickyButton).toBeDisabled())
    expect(stickyButton).toHaveTextContent('Saving...')

    releaseSave?.()
    await waitFor(() => expect(stickyButton).toBeEnabled())
  })
})
