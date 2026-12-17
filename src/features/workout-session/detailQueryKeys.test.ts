import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { workoutDetailOptions } from '@/features/workout-history/client'
import type { WorkoutSession } from '@/lib/types/database'
import { workoutSessionDetailOptions } from './client'

const session = {
  id: 'session-1',
  user_id: 'user-1',
  name: 'Push Day',
  date: '2026-05-10',
} as WorkoutSession

function stubFetch() {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.includes('includeDetails=true')) {
      return Response.json({ success: true, data: { id: 'session-1', exercises: [] } })
    }
    if (url.includes('/api/workout-details')) {
      const date = new URL(url, 'http://localhost').searchParams.get('date')
      return Response.json({ success: true, data: [{ id: 'session-1', date, sets: [] }] })
    }
    throw new Error(`Unexpected fetch ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('workout session detail query keys (#0028)', () => {
  it('history detail then editor detail each get their own shape', async () => {
    stubFetch()
    const client = new QueryClient()
    await client.fetchQuery({ ...workoutDetailOptions(session), staleTime: 30_000 })
    const editor = await client.fetchQuery({
      ...workoutSessionDetailOptions('session-1'),
      staleTime: 30_000,
    })
    expect(editor).toHaveProperty('exercises')
    expect(editor).not.toHaveProperty('sets')
  })

  it('editor detail then history detail each get their own shape', async () => {
    stubFetch()
    const client = new QueryClient()
    await client.fetchQuery({ ...workoutSessionDetailOptions('session-1'), staleTime: 30_000 })
    const history = await client.fetchQuery({ ...workoutDetailOptions(session), staleTime: 30_000 })
    expect(history).toHaveProperty('sets')
    expect(history).not.toHaveProperty('exercises')
  })

  it('history detail under the old date cannot serve a result for the new date', async () => {
    const fetchMock = stubFetch()
    const client = new QueryClient()
    await client.fetchQuery({ ...workoutDetailOptions(session), staleTime: 30_000 })
    const moved = await client.fetchQuery({
      ...workoutDetailOptions({ ...session, date: '2026-05-12' }),
      staleTime: 30_000,
    })
    expect(moved).toMatchObject({ date: '2026-05-12' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
