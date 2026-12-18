import { QueryClient } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createQueryWrapper } from '../../../../test/queryWrapper'
import WorkoutSessionManager from './WorkoutSessionManager'

vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }))
vi.mock('@/features/exercise-library/components/ExerciseSelector', () => ({
  default: () => <div>Mock selector</div>,
}))

const ok = (data: unknown) => Response.json({ success: true, data })

function stubFetch() {
  const mock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
    const url = String(input)
    if (url === '/api/workout-locations' || url === '/api/video-links') return ok([])
    if (url.includes('includeDetails=true'))
      return ok({
        id: 'o1',
        user_id: 'u1',
        name: 'Push Day',
        date: '2026-12-17',
        start_time: '2026-12-17T10:00:00.000Z',
        exercises: [],
      })
    if (url === '/api/workout-sessions' || url.startsWith('/api/workout-sessions'))
      return ok({ id: 'new1', date: '2026-12-18' })
    throw new Error(`Unexpected fetch ${url}`)
  })
  vi.stubGlobal('fetch', mock)
  return mock
}

function renderManager(props: Partial<React.ComponentProps<typeof WorkoutSessionManager>> = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const { wrapper } = createQueryWrapper(client)
  return render(<WorkoutSessionManager {...props} />, { wrapper })
}

describe('WorkoutSessionManager Gym | Video switch', () => {
  beforeEach(() => {
    localStorage.clear()
    stubFetch()
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('shows the switch on Gym by default, with no Log video workout button', async () => {
    renderManager()
    await screen.findByRole('button', { name: 'Start Workout' })
    expect(screen.getByRole('group', { name: 'Workout type' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Gym' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByRole('button', { name: 'Log video workout' })).toBeNull()
  })

  it('is absent when starting from a template', () => {
    renderManager({ initialTemplateId: 't1' })
    expect(screen.queryByRole('group', { name: 'Workout type' })).toBeNull()
  })

  it('opens on the last-used kind and writes the key on choosing', async () => {
    localStorage.setItem('gymmie.logWorkoutKind', 'video')
    renderManager()
    expect(
      (await screen.findByRole('button', { name: 'Video' })).getAttribute('aria-pressed'),
    ).toBe('true')
    expect(screen.queryByRole('button', { name: 'Start Workout' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Gym' }))
    expect(localStorage.getItem('gymmie.logWorkoutKind')).toBe('gym')
    expect(screen.getByRole('button', { name: 'Start Workout' })).toBeTruthy()
  })

  it('renders the Video fields inline with a Save button and no dialog', async () => {
    renderManager()
    fireEvent.click(await screen.findByRole('button', { name: 'Video' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByLabelText('Video link')).toBeTruthy()
    expect(screen.getByLabelText('Minutes')).toBeTruthy()
    expect(screen.getByLabelText('Finished at')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Start Workout' })).toBeNull()
  })

  it('carries Name, Location and Notes across in both directions', async () => {
    renderManager()
    await screen.findByRole('button', { name: 'Start Workout' })
    fireEvent.change(screen.getByLabelText('Workout Name'), { target: { value: 'Yoga' } })
    fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'Home' } })
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'felt ok' } })
    fireEvent.click(screen.getByRole('button', { name: 'Video' }))
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Yoga')
    expect((screen.getByLabelText(/^Location/) as HTMLInputElement).value).toBe('Home')
    expect((screen.getByLabelText(/^Notes/) as HTMLTextAreaElement).value).toBe('felt ok')

    fireEvent.change(screen.getByLabelText(/^Notes/), { target: { value: 'edited' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gym' }))
    expect((screen.getByLabelText('Workout Name') as HTMLInputElement).value).toBe('Yoga')
    expect((screen.getByLabelText('Location') as HTMLInputElement).value).toBe('Home')
    expect((screen.getByLabelText('Notes') as HTMLTextAreaElement).value).toBe('edited')
  })

  it('shows validation errors inline and saves through the create path', async () => {
    const fetchMock = stubFetch()
    const onLeaveToHistory = vi.fn()
    renderManager({ onLeaveToHistory })
    await screen.findByRole('button', { name: 'Start Workout' })
    fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'Home' } })
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'felt ok' } })
    fireEvent.click(screen.getByRole('button', { name: 'Video' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0)
    expect(onLeaveToHistory).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Yoga Flow' } })
    fireEvent.change(screen.getByLabelText('Video link'), {
      target: { value: 'https://www.youtube.com/watch?v=abc' },
    })
    fireEvent.change(screen.getByLabelText('Minutes'), { target: { value: '25' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onLeaveToHistory).toHaveBeenCalledTimes(1))
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')
    const body = JSON.parse(String(post?.[1]?.body))
    const { start_time, end_time, ...rest } = body
    expect(rest).toEqual({
      name: 'Yoga Flow',
      video_url: 'https://www.youtube.com/watch?v=abc',
      location_name: 'Home',
      notes: 'felt ok',
    })
    expect(new Date(end_time).getTime() - new Date(start_time).getTime()).toBe(25 * 60_000)
    expect(Math.abs(Date.now() - new Date(end_time).getTime())).toBeLessThan(120_000)
  })

  it('keeps link, minutes and finished-at across a Gym round trip', async () => {
    renderManager()
    fireEvent.click(await screen.findByRole('button', { name: 'Video' }))
    fireEvent.change(screen.getByLabelText('Video link'), {
      target: { value: 'https://youtu.be/abc' },
    })
    fireEvent.change(screen.getByLabelText('Minutes'), { target: { value: '30' } })
    fireEvent.change(screen.getByLabelText('Finished at'), {
      target: { value: '2026-12-17T08:30' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Gym' }))
    fireEvent.click(screen.getByRole('button', { name: 'Video' }))
    expect((screen.getByLabelText('Video link') as HTMLInputElement).value).toBe(
      'https://youtu.be/abc',
    )
    expect((screen.getByLabelText('Minutes') as HTMLInputElement).value).toBe('30')
    expect((screen.getByLabelText('Finished at') as HTMLInputElement).value).toBe(
      '2026-12-17T08:30',
    )
  })

  it('gives an untouched Finished at a fresh now after a Gym detour', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-18T10:00:00') })
    try {
      renderManager()
      fireEvent.click(await screen.findByRole('button', { name: 'Video' }))
      expect((screen.getByLabelText('Finished at') as HTMLInputElement).value).toBe(
        '2026-12-18T10:00',
      )
      fireEvent.click(screen.getByRole('button', { name: 'Gym' }))
      vi.setSystemTime(new Date('2026-12-18T10:45:00'))
      fireEvent.click(screen.getByRole('button', { name: 'Video' }))
      expect((screen.getByLabelText('Finished at') as HTMLInputElement).value).toBe(
        '2026-12-18T10:45',
      )
    } finally {
      vi.useRealTimers()
    }
  })

  it('drops the Video draft once a gym session has started and been deleted', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'DELETE') return ok(null)
        if (init?.method === 'POST') return ok({ id: 'new1', date: '2026-12-18' })
        if (url === '/api/workout-locations' || url === '/api/video-links') return ok([])
        throw new Error(`Unexpected fetch ${url}`)
      }),
    )
    renderManager()
    fireEvent.click(await screen.findByRole('button', { name: 'Video' }))
    fireEvent.change(screen.getByLabelText('Video link'), {
      target: { value: 'https://youtu.be/abc' },
    })
    fireEvent.change(screen.getByLabelText('Minutes'), { target: { value: '30' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gym' }))
    fireEvent.click(screen.getByRole('button', { name: 'Start Workout' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Delete workout' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Workout' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Video' }))
    expect((screen.getByLabelText('Video link') as HTMLInputElement).value).toBe('')
    expect((screen.getByLabelText('Minutes') as HTMLInputElement).value).toBe('')
  })

  it('disables the switch while the inline Save is pending', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST') return new Promise<Response>(() => {})
        if (url === '/api/workout-locations' || url === '/api/video-links') return ok([])
        throw new Error(`Unexpected fetch ${url}`)
      }),
    )
    renderManager()
    fireEvent.click(await screen.findByRole('button', { name: 'Video' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Yoga' } })
    fireEvent.change(screen.getByLabelText('Video link'), {
      target: { value: 'https://youtu.be/abc' },
    })
    fireEvent.change(screen.getByLabelText('Minutes'), { target: { value: '20' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'Gym' }) as HTMLButtonElement).disabled).toBe(
        true,
      ),
    )
  })

  it('ignores a stored video preference when editing an existing session', async () => {
    localStorage.setItem('gymmie.logWorkoutKind', 'video')
    renderManager({
      existingSession: {
        id: 'o1',
        user_id: 'u1',
        date: '2026-12-17',
        start_time: '2026-12-17T10:00:00.000Z',
        created_at: new Date(),
        updated_at: new Date(),
      },
      requestedSessionId: 'o1',
    })
    await screen.findByRole('heading', { name: 'Add Exercise' })
    expect(screen.queryByRole('group', { name: 'Workout type' })).toBeNull()
    expect(screen.queryByLabelText('Video link')).toBeNull()
    expect(screen.getByRole('button', { name: /complete workout/i })).toBeTruthy()
  })
})
