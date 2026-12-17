import { QueryClient } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { queryKeys } from '@/lib/api/query-keys'
import type { WorkoutSession } from '@/lib/types/database'
import { createQueryWrapper } from '../../../test/queryWrapper'
import WorkoutSessionManager from './components/WorkoutSessionManager'

vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }))
vi.mock('@/features/exercise-library/components/ExerciseSelector', () => ({
  default: () => <div>Mock selector</div>,
}))
vi.mock('@/features/exercise-library/components/ExerciseHistory', () => ({
  ExerciseHistory: () => <div>Mock exercise history</div>,
}))

// Production staleTime so seeded cache entries are served without a refetch.
function newClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity, staleTime: 30_000 },
      mutations: { retry: false },
    },
  })
}

function renderManager(ui: ReactElement, client = newClient()) {
  const { wrapper } = createQueryWrapper(client)
  const view = render(ui, { wrapper })
  return { ...view, queryClient: client, wrapper }
}

const ok = (data: unknown) => Response.json({ success: true, data })

const scaffold = (id: string): WorkoutSession => ({
  id,
  user_id: 'u1',
  date: '2026-12-17',
  start_time: '2026-12-17T10:00:00.000Z',
  created_at: new Date('2026-12-17T10:00:00.000Z'),
  updated_at: new Date('2026-12-17T10:00:00.000Z'),
})

const videoDetail = (overrides: Record<string, unknown> = {}) => ({
  ...scaffold('v1'),
  name: 'Yoga Flow',
  date: '2026-12-16',
  start_time: '2026-12-16T18:00:00.000Z',
  end_time: '2026-12-16T18:25:00.000Z',
  video_url: 'https://www.youtube.com/watch?v=abc',
  location_name: 'Home Gym',
  notes: 'felt good',
  exercises: [],
  ...overrides,
})

const ordinaryDetail = () => ({
  ...scaffold('o1'),
  name: 'Push Day',
  exercises: [],
})

type Handler = (
  url: string,
  init?: RequestInit,
) => Response | undefined | Promise<Response | undefined>
function stubFetch(handler: Handler) {
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const custom = await handler(url, init)
    if (custom) return custom
    if (url === '/api/workout-locations' || url === '/api/video-links') return ok([])
    if (url.includes('action=history')) return ok([])
    throw new Error(`Unexpected fetch ${url}`)
  })
  vi.stubGlobal('fetch', mock)
  return mock
}

const isDetail = (url: string) => url.includes('includeDetails=true')

describe('WorkoutSessionManager', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('reads location names through the shared locations query', async () => {
    const fetchMock = stubFetch(() => undefined)
    const queryClient = newClient()
    queryClient.setQueryData(queryKeys.locations.list(), ['Home Gym'])
    const { container } = renderManager(<WorkoutSessionManager />, queryClient)
    await screen.findByText('Start Workout')
    expect(container.querySelector('datalist option[value="Home Gym"]')).not.toBeNull()
    expect(fetchMock).not.toHaveBeenCalledWith('/api/workout-locations')
  })

  describe('Video Workout deep link', () => {
    it('is loading (never the new-workout editor) on the first render, then shows the read-only card', async () => {
      stubFetch((url) => (isDetail(url) ? ok(videoDetail()) : undefined))
      renderManager(<WorkoutSessionManager requestedSessionId="v1" onLeaveToHistory={vi.fn()} />)

      // First paint: no editor, no lifecycle buttons.
      expect(screen.getByRole('status', { name: /loading workout/i })).toBeTruthy()
      expect(screen.queryByRole('button', { name: 'Start Workout' })).toBeNull()

      await screen.findByText('Yoga Flow')
      expect(screen.getByText(/25 min/)).toBeTruthy()
      const open = screen.getByRole('link', { name: /open video/i })
      expect(open.getAttribute('href')).toBe('https://www.youtube.com/watch?v=abc')
      expect(open.getAttribute('target')).toBe('_blank')
      expect(open.getAttribute('rel')).toBe('noopener noreferrer')
      // Never the set editor.
      expect(screen.queryByRole('heading', { name: 'Add Exercise' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Start Workout' })).toBeNull()
      expect(screen.queryByRole('button', { name: /complete workout/i })).toBeNull()
      expect(screen.queryByText('Mock selector')).toBeNull()
    })

    it('renders an unsafe stored link as plain text without an anchor', async () => {
      stubFetch((url) =>
        isDetail(url) ? ok(videoDetail({ video_url: 'javascript:alert(1)' })) : undefined,
      )
      renderManager(<WorkoutSessionManager requestedSessionId="v1" onLeaveToHistory={vi.fn()} />)
      await screen.findByText('Yoga Flow')
      expect(screen.queryByRole('link', { name: /open video/i })).toBeNull()
      expect(screen.getByText('javascript:alert(1)')).toBeTruthy()
    })

    it('wins over a scaffold session: a video detail replaces the editor', async () => {
      stubFetch((url) => (isDetail(url) ? ok(videoDetail()) : undefined))
      renderManager(
        <WorkoutSessionManager existingSession={scaffold('v1')} requestedSessionId="v1" />,
      )
      await screen.findByText('Yoga Flow')
      expect(screen.queryByRole('heading', { name: 'Add Exercise' })).toBeNull()
    })

    it('edits through the dialog and leaves for history after saving', async () => {
      const onLeave = vi.fn()
      stubFetch((url, init) => {
        if (isDetail(url)) return ok(videoDetail())
        if (init?.method === 'PATCH') return ok(videoDetail({ notes: 'new' }))
      })
      renderManager(<WorkoutSessionManager requestedSessionId="v1" onLeaveToHistory={onLeave} />)
      fireEvent.click(await screen.findByRole('button', { name: /^edit/i }))
      const dialog = await screen.findByRole('dialog')
      await waitFor(() =>
        expect((within(dialog).getByLabelText(/notes/i) as HTMLTextAreaElement).value).toBe(
          'felt good',
        ),
      )
      fireEvent.change(within(dialog).getByLabelText(/notes/i), { target: { value: 'new' } })
      fireEvent.click(within(dialog).getByRole('button', { name: /^save/i }))
      await waitFor(() => expect(onLeave).toHaveBeenCalled())
    })

    it('leaves for history on Back to history and after a confirmed delete', async () => {
      const onLeave = vi.fn()
      stubFetch((url, init) => {
        if (isDetail(url)) return ok(videoDetail())
        if (init?.method === 'DELETE') return ok(null)
      })
      // The route seeds a scaffold session for the requested id; delete acts on it.
      renderManager(
        <WorkoutSessionManager
          existingSession={scaffold('v1')}
          requestedSessionId="v1"
          onLeaveToHistory={onLeave}
        />,
      )
      fireEvent.click(await screen.findByRole('button', { name: /back to history/i }))
      expect(onLeave).toHaveBeenCalledTimes(1)

      fireEvent.click(screen.getByRole('button', { name: /delete/i }))
      const confirm = await screen.findByRole('dialog')
      fireEvent.click(within(confirm).getByRole('button', { name: /^delete/i }))
      await waitFor(() => expect(onLeave).toHaveBeenCalledTimes(2))
    })

    it('does not touch exercise recents when a Video Workout is deleted', async () => {
      stubFetch((url, init) => {
        if (isDetail(url)) return ok(videoDetail())
        if (init?.method === 'DELETE') return ok(null)
      })
      const client = newClient()
      client.setQueryData(queryKeys.exercises.recent(), [])
      renderManager(
        <WorkoutSessionManager
          existingSession={scaffold('v1')}
          requestedSessionId="v1"
          onLeaveToHistory={vi.fn()}
        />,
        client,
      )
      fireEvent.click(await screen.findByRole('button', { name: /delete/i }))
      const confirm = await screen.findByRole('dialog')
      fireEvent.click(within(confirm).getByRole('button', { name: /^delete/i }))
      await waitFor(() =>
        expect(client.getQueryData(queryKeys.workoutSessions.editorDetail('v1'))).toBeUndefined(),
      )
      expect(client.getQueryState(queryKeys.exercises.recent())?.isInvalidated).toBe(false)
    })

    it('shows Retry and Back to history when the detail fails to load', async () => {
      let attempts = 0
      const onLeave = vi.fn()
      stubFetch((url) => {
        if (!isDetail(url)) return undefined
        attempts += 1
        return attempts === 1
          ? Response.json({ success: false, error: 'boom' }, { status: 500 })
          : ok(videoDetail())
      })
      renderManager(<WorkoutSessionManager requestedSessionId="v1" onLeaveToHistory={onLeave} />)
      await screen.findByRole('button', { name: /retry/i })
      expect(screen.queryByRole('button', { name: 'Start Workout' })).toBeNull()
      expect(screen.getByRole('button', { name: /back to history/i })).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: /retry/i }))
      await screen.findByText('Yoga Flow')
    })

    it('tells the page when a Video Workout is showing so it can hide its heading', async () => {
      stubFetch((url) => (isDetail(url) ? ok(videoDetail()) : undefined))
      const onView = vi.fn()
      renderManager(
        <WorkoutSessionManager requestedSessionId="v1" onVideoWorkoutViewChange={onView} />,
      )
      await waitFor(() => expect(onView).toHaveBeenLastCalledWith(true))
    })
  })

  describe('ordinary session load', () => {
    it('hides lifecycle, delete and add-exercise controls while the detail loads', async () => {
      let release: (() => void) | undefined
      stubFetch(async (url) => {
        if (!isDetail(url)) return undefined
        await new Promise<void>((r) => {
          release = r
        })
        return ok(ordinaryDetail())
      })
      renderManager(
        <WorkoutSessionManager existingSession={scaffold('o1')} requestedSessionId="o1" />,
      )
      await waitFor(() => expect(release).toBeDefined())
      expect(screen.queryByRole('button', { name: /complete workout/i })).toBeNull()
      expect(screen.queryByRole('button', { name: /delete workout/i })).toBeNull()
      expect(screen.queryByRole('heading', { name: 'Add Exercise' })).toBeNull()
      release?.()
      await screen.findByRole('heading', { name: 'Add Exercise' })
      expect(screen.getByRole('button', { name: /delete workout/i })).toBeTruthy()
    })
  })

  describe('template-created session', () => {
    it('stays local and keeps planned exercises when the route passes its id back', async () => {
      const created = { ...scaffold('tpl-1'), name: 'Push Plan' }
      const template = {
        id: 't1',
        user_id: 'u1',
        name: 'Push Plan',
        is_archived: false,
        created_at: new Date(),
        updated_at: new Date(),
        exercises: [
          {
            templateExercise: {
              id: 'te1',
              template_id: 't1',
              exercise_id: 'bench-press',
              position: 1,
              target_sets: 3,
              created_at: new Date(),
            },
            exercise: {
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
              created_at: new Date(),
              updated_at: new Date(),
            },
          },
        ],
      }
      const fetchMock = stubFetch((url, init) => {
        if (url.includes('action=startFromTemplate') && init?.method === 'POST') {
          return ok({ session: created, template })
        }
        if (isDetail(url)) return ok({ ...created, exercises: [] })
      })
      const { rerender } = renderManager(<WorkoutSessionManager initialTemplateId="t1" />)
      await screen.findByRole('heading', { name: 'Bench Press' })

      // The route writes the id to the URL and passes a scaffold.
      rerender(
        <WorkoutSessionManager
          initialTemplateId="t1"
          existingSession={created}
          requestedSessionId="tpl-1"
        />,
      )
      await waitFor(() =>
        expect(fetchMock.mock.calls.some(([u]) => isDetail(String(u)))).toBe(true),
      )
      expect(screen.getByRole('heading', { name: 'Bench Press' })).toBeTruthy()
      expect(screen.getByRole('heading', { name: 'Add Exercise' })).toBeTruthy()
    })
  })

  describe('reopening and skeleton states', () => {
    it('hides lifecycle, delete, add-exercise and the mobile bar while a stale cached ordinary session refetches', async () => {
      let release: (() => void) | undefined
      stubFetch(async (url) => {
        if (!isDetail(url)) return undefined
        await new Promise<void>((r) => {
          release = r
        })
        return ok(ordinaryDetail())
      })
      const client = newClient()
      client.setQueryData(queryKeys.workoutSessions.editorDetail('o1'), ordinaryDetail(), {
        updatedAt: 0,
      })
      renderManager(
        <WorkoutSessionManager existingSession={scaffold('o1')} requestedSessionId="o1" />,
        client,
      )
      await waitFor(() => expect(release).toBeDefined())
      expect(screen.queryByRole('button', { name: /delete workout/i })).toBeNull()
      expect(screen.queryByRole('heading', { name: 'Add Exercise' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Add Exercise' })).toBeNull()
      expect(screen.queryByRole('button', { name: /complete workout/i })).toBeNull()
      release?.()
      await screen.findByRole('heading', { name: 'Add Exercise' })
      expect(screen.getByRole('button', { name: 'Add Exercise' })).toBeTruthy()
      expect(screen.getByRole('button', { name: /delete workout/i })).toBeTruthy()
    })

    it('shows only the skeleton, no editor fields, before the scaffold session exists', () => {
      stubFetch(() => new Promise<Response>(() => {}))
      renderManager(<WorkoutSessionManager requestedSessionId="o1" />)
      expect(screen.getByRole('status', { name: /loading workout/i })).toBeTruthy()
      expect(screen.queryByPlaceholderText('e.g., Push Day, Legs, etc.')).toBeNull()
    })

    it('does not render a deleted Video Workout from cache when its id is reopened', async () => {
      stubFetch((url, init) => {
        if (isDetail(url)) return ok(videoDetail())
        if (init?.method === 'DELETE') return ok(null)
      })
      const client = newClient()
      renderManager(
        <WorkoutSessionManager
          existingSession={scaffold('v1')}
          requestedSessionId="v1"
          onLeaveToHistory={vi.fn()}
        />,
        client,
      )
      fireEvent.click(await screen.findByRole('button', { name: /delete/i }))
      const confirm = await screen.findByRole('dialog')
      fireEvent.click(within(confirm).getByRole('button', { name: /^delete/i }))
      await waitFor(() =>
        expect(client.getQueryData(queryKeys.workoutSessions.editorDetail('v1'))).toBeUndefined(),
      )
    })
  })

  describe('deleting on /workout', () => {
    const confirmDelete = async () => {
      fireEvent.click(await screen.findByLabelText('Delete workout'))
      const dialog = await screen.findByRole('dialog')
      fireEvent.click(within(dialog).getByRole('button', { name: 'Delete Workout' }))
    }

    it('returns to the new-workout editor after deleting a session opened by id', async () => {
      const fetchMock = stubFetch((url, init) => {
        if (init?.method === 'DELETE') return ok({ id: 'o1' })
        if (isDetail(url)) return ok(ordinaryDetail())
      })
      const client = newClient()
      renderManager(
        <WorkoutSessionManager existingSession={scaffold('o1')} requestedSessionId="o1" />,
        client,
      )
      await confirmDelete()
      await screen.findByRole('button', { name: 'Start Workout' })
      expect(screen.queryByRole('status', { name: /loading workout/i })).toBeNull()
      // No refetch of the deleted id, and an ordinary session's cached detail stays
      // (only a Video Workout's is removed).
      const calls = fetchMock.mock.calls.map(([u, init]) => `${init?.method ?? 'GET'} ${u}`)
      const afterDelete = calls.slice(calls.findIndex((c) => c.startsWith('DELETE')) + 1)
      expect(afterDelete.some((c) => c.includes('includeDetails=true'))).toBe(false)
      expect(client.getQueryData(queryKeys.workoutSessions.editorDetail('o1'))).toBeDefined()
    })

    it('returns to the new-workout editor after deleting a session created here', async () => {
      const created = { ...scaffold('made'), name: 'Mine' }
      stubFetch((url, init) => {
        if (init?.method === 'DELETE') return ok({ id: 'made' })
        if (init?.method === 'POST') return ok(created)
        if (isDetail(url)) return ok({ ...created, exercises: [] })
      })
      const { rerender } = renderManager(<WorkoutSessionManager />)
      fireEvent.click(await screen.findByRole('button', { name: 'Start Workout' }))
      await screen.findByText('Active Workout')
      // The route writes the id to the URL and passes the scaffold back.
      rerender(<WorkoutSessionManager existingSession={created} requestedSessionId="made" />)
      await confirmDelete()
      await screen.findByRole('button', { name: 'Start Workout' })
      expect(screen.queryByRole('status', { name: /loading workout/i })).toBeNull()
    })
  })

  describe('log video workout entry', () => {
    it('is offered in the new-session state and opens the create form', async () => {
      stubFetch(() => undefined)
      renderManager(<WorkoutSessionManager />)
      fireEvent.click(await screen.findByRole('button', { name: /log video workout/i }))
      const dialog = await screen.findByRole('dialog')
      expect(within(dialog).getByRole('heading', { name: /log video workout/i })).toBeTruthy()
    })

    it('leaves for history after a video workout is logged from /workout', async () => {
      const onLeave = vi.fn()
      stubFetch((_url, init) => {
        if (init?.method === 'POST') return ok({ id: 'n1', date: '2026-12-17' })
      })
      renderManager(<WorkoutSessionManager onLeaveToHistory={onLeave} />)
      fireEvent.click(await screen.findByRole('button', { name: /log video workout/i }))
      const dialog = await screen.findByRole('dialog')
      fireEvent.change(within(dialog).getByLabelText(/^name/i), { target: { value: 'Yoga' } })
      fireEvent.change(within(dialog).getByLabelText(/video link/i), {
        target: { value: 'https://youtu.be/abc' },
      })
      fireEvent.change(within(dialog).getByLabelText(/minutes/i), { target: { value: '20' } })
      fireEvent.click(within(dialog).getByRole('button', { name: /^save/i }))
      await waitFor(() => expect(onLeave).toHaveBeenCalledTimes(1))
    })

    it('is hidden while a template workout is starting', async () => {
      stubFetch(() => new Promise<Response>(() => {}))
      renderManager(<WorkoutSessionManager initialTemplateId="t1" />)
      await screen.findByText(/start workout|starting/i)
      expect(screen.queryByRole('button', { name: /log video workout/i })).toBeNull()
    })

    it('is not offered once a session is active', async () => {
      stubFetch((url) => (isDetail(url) ? ok(ordinaryDetail()) : undefined))
      renderManager(
        <WorkoutSessionManager existingSession={scaffold('o1')} requestedSessionId="o1" />,
      )
      await screen.findByRole('heading', { name: 'Add Exercise' })
      expect(screen.queryByRole('button', { name: /log video workout/i })).toBeNull()
    })
  })
})
