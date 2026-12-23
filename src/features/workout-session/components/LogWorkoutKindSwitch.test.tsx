import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LogWorkoutKindSwitch } from './LogWorkoutKindSwitch'

describe('LogWorkoutKindSwitch', () => {
  afterEach(cleanup)

  it('is a labelled group with Gym and Video options', () => {
    render(<LogWorkoutKindSwitch value="gym" onChange={vi.fn()} />)
    const group = screen.getByRole('group', { name: 'Workout type' })
    expect(group).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Gym' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Video' }).getAttribute('aria-pressed')).toBe('false')
  })

  it('reports the chosen kind', () => {
    const onChange = vi.fn()
    render(<LogWorkoutKindSwitch value="gym" onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: 'Video' }))
    expect(onChange).toHaveBeenCalledWith('video')
  })

  it('has 44px touch targets, blue selection, a bold selected label and no purple', () => {
    const { container } = render(<LogWorkoutKindSwitch value="video" onChange={vi.fn()} />)
    for (const name of ['Gym', 'Video']) {
      expect(screen.getByRole('button', { name }).className).toContain('min-h-11')
    }
    const selected = screen.getByRole('button', { name: 'Video' })
    expect(selected.className).toContain('bg-blue-600')
    expect(selected.className).toContain('font-semibold')
    expect(container.innerHTML).not.toContain('purple')
  })
})
