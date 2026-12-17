import { QueryClient } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { queryKeys } from '@/lib/api/query-keys'
import { createQueryWrapper } from '../../../test/queryWrapper'
import WorkoutSessionManager from './components/WorkoutSessionManager'

vi.mock('@/features/exercise-library/components/ExerciseSelector', () => ({
  default: () => <div>Mock selector</div>,
}))

// Production staleTime so seeded cache entries are served without a refetch.
function renderManager(ui: ReactElement, client?: QueryClient) {
  const queryClient =
    client ??
    new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: Infinity, staleTime: 30_000 },
        mutations: { retry: false },
      },
    })
  const { wrapper } = createQueryWrapper(queryClient)
  return { ...render(ui, { wrapper }), queryClient }
}

describe('WorkoutSessionManager location suggestions', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('reads location names through the shared locations query', async () => {
    const fetchMock = vi.fn(async () => Response.json({ success: true, data: [] }))
    vi.stubGlobal('fetch', fetchMock)
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
    })
    queryClient.setQueryData(queryKeys.locations.list(), ['Home Gym'])
    const { container } = renderManager(<WorkoutSessionManager />, queryClient)
    await screen.findByText('Start Workout')
    expect(container.querySelector('datalist option[value="Home Gym"]')).not.toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
