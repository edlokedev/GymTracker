import { QueryClient } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { queryKeys } from '@/lib/api/query-keys'
import { createQueryWrapper } from '../../../../test/queryWrapper'
import { VideoWorkoutForm } from './VideoWorkoutForm'

vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }))

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response> | undefined
const ok = (data: unknown) => Response.json({ success: true, data })
const fail = (status: number, error: string) => Response.json({ success: false, error }, { status })

const SUGGESTION = {
  videoUrl: 'https://www.youtube.com/watch?v=abc',
  name: 'Yoga Flow',
  durationMinutes: 25,
  locationName: 'Home Gym',
}

const storedVideo = (overrides: Record<string, unknown> = {}) => ({
  id: 's1',
  user_id: 'u1',
  name: 'Yoga Flow',
  date: '2026-12-16',
  start_time: '2026-12-16T18:00:00.000Z',
  end_time: '2026-12-16T18:25:00.000Z',
  video_url: 'https://www.youtube.com/watch?v=abc',
  location_name: 'Home Gym',
  notes: 'old notes',
  exercises: [],
  ...overrides,
})

function stubFetch(handler: Handler) {
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const custom = await handler(url, init)
    if (custom) return custom
    if (url === '/api/video-links') return ok([SUGGESTION])
    if (url === '/api/workout-locations') return ok(['Home Gym'])
    throw new Error(`Unexpected fetch ${url}`)
  })
  vi.stubGlobal('fetch', mock)
  return mock
}

// Production staleTime so a warm cache would NOT refetch without refetchOnMount: 'always'.
function newClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity, staleTime: 30_000 },
      mutations: { retry: false },
    },
  })
}

function setup(
  props: Partial<React.ComponentProps<typeof VideoWorkoutForm>> = {},
  client = newClient(),
) {
  const onClose = vi.fn()
  const onSaved = vi.fn()
  const { wrapper } = createQueryWrapper(client)
  const full = { open: true, mode: 'create' as const, onClose, onSaved, ...props }
  const view = render(<VideoWorkoutForm {...full} />, { wrapper })
  return {
    ...view,
    client,
    onClose,
    onSaved,
    rerenderWith: (next: Partial<typeof full>) =>
      view.rerender(<VideoWorkoutForm {...full} {...next} />),
  }
}

const bodyOf = (mock: ReturnType<typeof stubFetch>, method: string) => {
  const call = mock.mock.calls.find(([, init]) => init?.method === method)
  return call ? JSON.parse(String(call[1]?.body)) : undefined
}

const field = (label: RegExp | string) => screen.getByLabelText(label) as HTMLInputElement

describe('VideoWorkoutForm', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 17, 14, 7, 30) })
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  describe('create', () => {
    it('logs a video workout while suggestions are still loading, without sending a date', async () => {
      const mock = stubFetch((url, init) => {
        if (url === '/api/video-links') return new Promise<Response>(() => {}) // never resolves
        if (init?.method === 'POST') return ok({ id: 'new1', date: '2026-12-17' })
      })
      const { onSaved, onClose } = setup()
      fireEvent.change(field(/^name/i), { target: { value: ' Quick Yoga ' } })
      fireEvent.change(field(/video link/i), { target: { value: 'https://youtu.be/abc' } })
      fireEvent.change(field(/minutes/i), { target: { value: '20' } })
      fireEvent.click(screen.getByRole('button', { name: /^save/i }))

      await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ id: 'new1', date: '2026-12-17' }))
      const body = bodyOf(mock, 'POST')
      expect(body).toMatchObject({ name: 'Quick Yoga', video_url: 'https://youtu.be/abc' })
      expect('date' in body).toBe(false)
      expect(body.start_time).toMatch(/^2026-12-17T\d\d:\d\d:00[+-Z]/)
      expect(body.end_time).toMatch(/^2026-12-17T14:07:00/)
      expect(onClose).toHaveBeenCalled()
    })

    it('shows a retry control when past videos fail to load and keeps manual entry working', async () => {
      let attempts = 0
      stubFetch((url) => {
        if (url === '/api/video-links') {
          attempts += 1
          return attempts === 1 ? fail(500, 'boom') : ok([SUGGESTION])
        }
      })
      setup()
      expect(await screen.findByText(/couldn.t load past videos/i)).toBeTruthy()
      expect(field(/video link/i).disabled).toBe(false)
      fireEvent.click(screen.getByRole('button', { name: /retry/i }))
      await waitFor(() => expect(screen.queryByText(/couldn.t load past videos/i)).toBeNull())
      expect(attempts).toBe(2)
    })

    it('prefills link, minutes and location from a picked suggestion', async () => {
      stubFetch(() => undefined)
      setup()
      fireEvent.focus(field(/^name/i))
      fireEvent.click(await screen.findByRole('option', { name: /yoga flow/i }))
      expect(field(/^name/i).value).toBe('Yoga Flow')
      expect(field(/video link/i).value).toBe(SUGGESTION.videoUrl)
      expect(field(/minutes/i).value).toBe('25')
      expect(field(/location/i).value).toBe('Home Gym')
    })

    it('defaults finished-at to now for today and 18:00 for a past defaultDate', async () => {
      stubFetch(() => undefined)
      const today = setup({ defaultDate: '2026-12-17' })
      expect(field(/finished/i).value).toBe('2026-12-17T14:07')
      today.unmount()
      setup({ defaultDate: '2026-12-15' })
      expect(field(/finished/i).value).toBe('2026-12-15T18:00')
    })

    it('shows validation errors in the dialog and sends nothing', async () => {
      const mock = stubFetch(() => undefined)
      setup()
      fireEvent.click(screen.getByRole('button', { name: /^save/i }))
      expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0)
      expect(bodyOf(mock, 'POST')).toBeUndefined()
    })

    it('keeps the dialog open and shows the server error, with a busy save', async () => {
      let release: (r: Response) => void = () => {}
      stubFetch((_url, init) => {
        if (init?.method === 'POST') return new Promise<Response>((r) => (release = r))
      })
      const { onSaved, onClose } = setup()
      fireEvent.change(field(/^name/i), { target: { value: 'X' } })
      fireEvent.change(field(/video link/i), { target: { value: 'https://youtu.be/abc' } })
      fireEvent.change(field(/minutes/i), { target: { value: '20' } })
      fireEvent.click(screen.getByRole('button', { name: /^save/i }))
      const busy = await screen.findByRole('button', { name: /saving/i })
      expect((busy as HTMLButtonElement).disabled).toBe(true)
      release(fail(400, 'Video link is not allowed'))
      expect(await screen.findByText('Video link is not allowed')).toBeTruthy()
      expect(onSaved).not.toHaveBeenCalled()
      expect(onClose).not.toHaveBeenCalled()
    })
  })

  describe('edit', () => {
    it('seeds from a post-mount fetch even when the cache is fresh, then never rewrites timestamps on a notes-only edit', async () => {
      const client = newClient()
      // Warm, fresh (staleTime 30s) cache holding OLD data from the deep-link card.
      client.setQueryData(
        queryKeys.workoutSessions.editorDetail('s1'),
        storedVideo({ name: 'Old name' }),
      )
      const mock = stubFetch((url, init) => {
        if (url.includes('includeDetails=true')) return ok(storedVideo())
        if (init?.method === 'PATCH') return ok(storedVideo({ notes: 'new notes' }))
      })
      const { onSaved } = setup({ mode: 'edit', sessionId: 's1' }, client)

      await waitFor(() => expect(field(/^name/i).value).toBe('Yoga Flow'))
      expect(mock.mock.calls.some(([u]) => String(u).includes('includeDetails=true'))).toBe(true)
      fireEvent.change(field(/notes/i), { target: { value: 'new notes' } })
      fireEvent.click(screen.getByRole('button', { name: /^save/i }))

      await waitFor(() => expect(onSaved).toHaveBeenCalled())
      expect(bodyOf(mock, 'PATCH')).toEqual({ notes: 'new notes' })
      expect(onSaved).toHaveBeenCalledWith({ id: 's1', date: '2026-12-16' })
    })

    it('re-seeds from a fresh fetch when cancelled and reopened', async () => {
      const client = newClient()
      let name = 'First'
      stubFetch((url) => {
        if (url.includes('includeDetails=true')) return ok(storedVideo({ name }))
      })
      const view = setup({ mode: 'edit', sessionId: 's1' }, client)
      await waitFor(() => expect(field(/^name/i).value).toBe('First'))
      view.rerenderWith({ open: false })
      expect(screen.queryByRole('dialog')).toBeNull()
      name = 'Second'
      view.rerenderWith({ open: true })
      await waitFor(() => expect(field(/^name/i).value).toBe('Second'))
    })

    it('sends both times when finished-at changes and reports the previous date when the date moves', async () => {
      const mock = stubFetch((url, init) => {
        if (url.includes('includeDetails=true')) {
          return ok(
            storedVideo({
              date: '2026-12-16',
              start_time: new Date(2026, 11, 16, 10, 0).toISOString(),
              end_time: new Date(2026, 11, 16, 10, 25).toISOString(),
            }),
          )
        }
        if (init?.method === 'PATCH') return ok(storedVideo({ date: '2026-12-15' }))
      })
      const { onSaved } = setup({ mode: 'edit', sessionId: 's1' })
      await waitFor(() => expect(field(/finished/i).value).toBe('2026-12-16T10:25'))
      expect(field(/minutes/i).value).toBe('25')
      fireEvent.change(field(/finished/i), { target: { value: '2026-12-15T09:30' } })
      fireEvent.click(screen.getByRole('button', { name: /^save/i }))
      await waitFor(() => expect(onSaved).toHaveBeenCalled())
      const patch = bodyOf(mock, 'PATCH')
      expect(Object.keys(patch).sort()).toEqual(['end_time', 'start_time'])
      expect(patch.end_time).toMatch(/^2026-12-15T09:30:00/)
      expect(patch.start_time).toMatch(/^2026-12-15T09:05:00/)
      expect(onSaved).toHaveBeenCalledWith({
        id: 's1',
        date: '2026-12-15',
        previousDate: '2026-12-16',
      })
    })

    it('does not offer the form until the seed arrives, and shows a retry when loading fails', async () => {
      let attempts = 0
      stubFetch((url) => {
        if (url.includes('includeDetails=true')) {
          attempts += 1
          return attempts === 1 ? fail(500, 'nope') : ok(storedVideo())
        }
      })
      setup({ mode: 'edit', sessionId: 's1' })
      expect(screen.queryByLabelText(/^name/i)).toBeNull()
      fireEvent.click(await screen.findByRole('button', { name: /retry/i }))
      await waitFor(() => expect(field(/^name/i).value).toBe('Yoga Flow'))
    })
  })

  describe('edit edge cases', () => {
    it('sends no request when nothing changed', async () => {
      const mock = stubFetch((url) =>
        url.includes('includeDetails=true') ? ok(storedVideo()) : undefined,
      )
      const { onClose } = setup({ mode: 'edit', sessionId: 's1' })
      await waitFor(() => expect(field(/^name/i).value).toBe('Yoga Flow'))
      fireEvent.click(screen.getByRole('button', { name: /^save/i }))
      await waitFor(() => expect(onClose).toHaveBeenCalled())
      expect(bodyOf(mock, 'PATCH')).toBeUndefined()
    })

    it('invalidates the shared views after an edit save', async () => {
      stubFetch((url, init) => {
        if (url.includes('includeDetails=true')) return ok(storedVideo())
        if (init?.method === 'PATCH') return ok(storedVideo({ notes: 'x' }))
      })
      const client = newClient()
      client.setQueryData(queryKeys.calendar.data('a', 'b'), 1)
      client.setQueryData(queryKeys.videoWorkouts.links('u1'), [])
      const { onSaved } = setup({ mode: 'edit', sessionId: 's1' }, client)
      await waitFor(() => expect(field(/^name/i).value).toBe('Yoga Flow'))
      fireEvent.change(field(/notes/i), { target: { value: 'x' } })
      fireEvent.click(screen.getByRole('button', { name: /^save/i }))
      await waitFor(() => expect(onSaved).toHaveBeenCalled())
      expect(client.getQueryState(queryKeys.calendar.data('a', 'b'))?.isInvalidated).toBe(true)
      expect(client.getQueryState(queryKeys.videoWorkouts.links('u1'))?.isInvalidated).toBe(true)
    })

    it('refuses to edit a session that is not a Video Workout', async () => {
      stubFetch((url) =>
        url.includes('includeDetails=true') ? ok(storedVideo({ video_url: null })) : undefined,
      )
      setup({ mode: 'edit', sessionId: 's1' })
      expect(await screen.findByText(/not a video workout/i)).toBeTruthy()
      expect(screen.queryByLabelText(/^name/i)).toBeNull()
      expect((screen.getByRole('button', { name: /^save/i }) as HTMLButtonElement).disabled).toBe(
        true,
      )
    })
  })

  describe('duplicate', () => {
    it('prefills from the session with finished-at now and logs a new one without calling duplicate()', async () => {
      const mock = stubFetch((url, init) => {
        if (url.includes('includeDetails=true')) return ok(storedVideo())
        if (init?.method === 'POST') return ok({ id: 'copy1', date: '2026-12-17' })
      })
      const { onSaved } = setup({ mode: 'duplicate', sessionId: 's1' })
      await waitFor(() => expect(field(/^name/i).value).toBe('Yoga Flow'))
      expect(field(/video link/i).value).toBe('https://www.youtube.com/watch?v=abc')
      expect(field(/minutes/i).value).toBe('25')
      expect(field(/finished/i).value).toBe('2026-12-17T14:07')
      expect(field(/notes/i).value).toBe('')
      fireEvent.click(screen.getByRole('button', { name: /^save/i }))
      await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ id: 'copy1', date: '2026-12-17' }))
      expect(mock.mock.calls.some(([u]) => String(u).includes('action=duplicate'))).toBe(false)
      expect('date' in bodyOf(mock, 'POST')).toBe(false)
    })
  })

  it('invalidates the shared session views after a save without refetching exercise recents', async () => {
    stubFetch((_u, init) => {
      if (init?.method === 'POST') return ok({ id: 'n', date: '2026-12-17' })
    })
    const client = newClient()
    client.setQueryData(queryKeys.calendar.data('a', 'b'), 1)
    client.setQueryData(queryKeys.exercises.recent(), 1)
    const { onSaved } = setup({}, client)
    fireEvent.change(field(/^name/i), { target: { value: 'X' } })
    fireEvent.change(field(/video link/i), { target: { value: 'https://youtu.be/abc' } })
    fireEvent.change(field(/minutes/i), { target: { value: '20' } })
    fireEvent.click(screen.getByRole('button', { name: /^save/i }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(client.getQueryState(queryKeys.calendar.data('a', 'b'))?.isInvalidated).toBe(true)
    expect(client.getQueryState(queryKeys.exercises.recent())?.isInvalidated).toBe(false)
  })
})
