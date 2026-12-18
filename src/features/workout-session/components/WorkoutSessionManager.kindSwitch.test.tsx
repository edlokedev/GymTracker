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
    fireEvent.click(await screen.findByRole('button', { name: 'Video' }))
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
    expect(body).toMatchObject({
      name: 'Yoga Flow',
      video_url: 'https://www.youtube.com/watch?v=abc',
    })
  })
})
