import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WorkoutCalendarData } from '@/lib/types/calendar'
import { RollingCalendarGrid } from './RollingCalendarGrid'

const range = { start: new Date(2026, 11, 10, 12), end: new Date(2026, 11, 20, 12) }

const day = (date: string, extra: Partial<WorkoutCalendarData> = {}): WorkoutCalendarData => ({
  date,
  hasWorkout: true,
  workoutCount: 1,
  totalSets: 0,
  totalVolume: 0,
  exerciseCount: 0,
  sessionIds: ['s1'],
  intensity: 'light',
  hasVideoWorkout: false,
  ...extra,
})

describe('RollingCalendarGrid', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 17, 10) })
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('makes empty past and today cells clickable and leaves future cells disabled', () => {
    const onDayClick = vi.fn()
    render(<RollingCalendarGrid workoutData={[]} dateRange={range} onDayClick={onDayClick} />)

    const past = screen.getByRole('button', { name: 'December 12, 2026 — log video workout' })
    expect(past).toBeEnabled()
    expect(past).toHaveClass('rcg-cell-clickable')
    fireEvent.click(past)
    expect(onDayClick).toHaveBeenCalledTimes(1)
    expect((onDayClick.mock.calls[0][0] as Date).getDate()).toBe(12)

    expect(
      screen.getByRole('button', { name: 'December 17, 2026 — log video workout' }),
    ).toBeEnabled()
    expect(screen.getByRole('button', { name: 'December 18, 2026' })).toBeDisabled()
  })

  it('keeps worked-out days labelled as before and shows a video marker', () => {
    render(
      <RollingCalendarGrid
        workoutData={[day('2026-12-12', { hasVideoWorkout: true }), day('2026-12-13')]}
        dateRange={range}
        onDayClick={vi.fn()}
      />,
    )
    const withVideo = screen.getByRole('button', { name: 'December 12, 2026 — has workout' })
    expect(withVideo.querySelector('[data-testid="video-marker"]')).not.toBeNull()
    const plain = screen.getByRole('button', { name: 'December 13, 2026 — has workout' })
    expect(plain.querySelector('[data-testid="video-marker"]')).toBeNull()
  })

  it('keeps empty cells disabled and unlabelled while the calendar is loading', () => {
    const onDayClick = vi.fn()
    render(
      <RollingCalendarGrid workoutData={[]} dateRange={range} onDayClick={onDayClick} isLoading />,
    )
    const past = screen.getByRole('button', { name: 'December 12, 2026' })
    expect(past).toBeDisabled()
    fireEvent.click(past)
    expect(onDayClick).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: /log video workout/ })).not.toBeInTheDocument()
  })
})
