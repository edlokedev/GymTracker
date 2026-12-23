import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { queryKeys } from '@/lib/api/query-keys'
import { createQueryWrapper } from '../../../test/queryWrapper'
import { useWorkoutDetailActions } from './useWorkoutDetailActions'

vi.mock('@tanstack/react-router', () => ({ useNavigate: () => vi.fn() }))

describe('useWorkoutDetailActions', () => {
  it('confirms the delete against the id captured when the confirm opened', async () => {
    const onDeleteWorkout = vi.fn().mockResolvedValue(undefined)
    const { wrapper } = createQueryWrapper()
    const { result, rerender } = renderHook(
      ({ workoutId }) =>
        useWorkoutDetailActions({
          isOpen: true,
          onClose: vi.fn(),
          onDeleteWorkout,
          workoutId,
        }),
      { wrapper, initialProps: { workoutId: 'a' } },
    )

    act(() => result.current.actions.requestDelete('a'))
    // The selection changes after the confirm opened (e.g. a late rerender).
    rerender({ workoutId: 'b' })
    // Switching resets transient state, so reopening for the new id targets it.
    expect(result.current.isDeleteDialogOpen).toBe(false)

    act(() => result.current.actions.requestDelete('b'))
    await act(async () => {
      await result.current.actions.confirmDelete()
    })
    expect(onDeleteWorkout).toHaveBeenCalledWith('b')
  })

  it('does not retarget an open confirm when only the selection prop changes', async () => {
    const onDeleteWorkout = vi.fn().mockResolvedValue(undefined)
    const { wrapper } = createQueryWrapper()
    const { result } = renderHook(
      () =>
        useWorkoutDetailActions({
          isOpen: true,
          onClose: vi.fn(),
          onDeleteWorkout,
          workoutId: 'b',
        }),
      { wrapper },
    )
    act(() => result.current.actions.requestDelete('a'))
    await act(async () => {
      await result.current.actions.confirmDelete()
    })
    expect(onDeleteWorkout).toHaveBeenCalledWith('a')
  })

  it('a fallback delete invalidates exercise recents (sets were removed)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ success: true, data: { id: 'a' } })),
    )
    const { wrapper, queryClient } = createQueryWrapper()
    const spy = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(
      () => useWorkoutDetailActions({ isOpen: true, onClose: vi.fn(), workoutId: 'a' }),
      { wrapper },
    )
    act(() => result.current.actions.requestDelete('a'))
    await act(async () => {
      await result.current.actions.confirmDelete()
    })
    const keys = spy.mock.calls.map(([f]) => JSON.stringify(f?.queryKey))
    expect(keys).toContain(JSON.stringify(queryKeys.exercises.recent()))
    expect(keys).toContain(JSON.stringify(queryKeys.locations.all))
    vi.unstubAllGlobals()
  })
})
