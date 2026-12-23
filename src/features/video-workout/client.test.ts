import { afterEach, describe, expect, it, vi } from 'vitest'
import { queryKeys } from '@/lib/api/query-keys'
import { logVideoWorkout, updateVideoWorkout, videoLinksOptions } from './client'

afterEach(() => vi.unstubAllGlobals())

const ok = (data: unknown) => Response.json({ success: true, data })

describe('video-workout client', () => {
  it('keys the suggestions query per user and reads /api/video-links', async () => {
    const fetchMock = vi.fn(async () =>
      ok([{ videoUrl: 'https://a.test/', name: 'A', durationMinutes: 20, locationName: null }]),
    )
    vi.stubGlobal('fetch', fetchMock)
    const options = videoLinksOptions('u1')
    expect(options.queryKey).toEqual(queryKeys.videoWorkouts.links('u1'))
    const data = await (options.queryFn as () => Promise<unknown[]>)()
    expect(fetchMock).toHaveBeenCalledWith('/api/video-links')
    expect(data).toHaveLength(1)
  })

  it('POSTs a Video Workout without a date', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => ok({ id: 's1' }))
    vi.stubGlobal('fetch', fetchMock)
    await logVideoWorkout({
      name: 'Yoga',
      video_url: 'https://a.test/',
      start_time: '2026-12-17T10:00:00+08:00',
      end_time: '2026-12-17T10:30:00+08:00',
      notes: 'felt good',
    })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/workout-sessions')
    expect(init?.method).toBe('POST')
    const body = JSON.parse(String(init?.body))
    expect(body).toEqual({
      name: 'Yoga',
      video_url: 'https://a.test/',
      start_time: '2026-12-17T10:00:00+08:00',
      end_time: '2026-12-17T10:30:00+08:00',
      notes: 'felt good',
    })
    expect('date' in body).toBe(false)
  })

  it('PATCHes only the fields given', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => ok({ id: 's1' }))
    vi.stubGlobal('fetch', fetchMock)
    await updateVideoWorkout('s 1', { notes: 'new' })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/workout-sessions?id=s%201')
    expect(init?.method).toBe('PATCH')
    expect(JSON.parse(String(init?.body))).toEqual({ notes: 'new' })
  })

  it('surfaces the API error message', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ success: false, error: 'Bad link' }, { status: 400 })),
    )
    await expect(
      logVideoWorkout({
        name: 'x',
        video_url: 'u',
        start_time: 's',
        end_time: 'e',
      }),
    ).rejects.toThrow('Bad link')
  })
})
