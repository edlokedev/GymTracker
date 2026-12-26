// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LOG_WORKOUT_KIND_KEY, readLogWorkoutKind, writeLogWorkoutKind } from './log-workout-kind'

describe('log workout kind', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('defaults to gym when nothing is stored', () => {
    expect(readLogWorkoutKind()).toBe('gym')
  })

  it('reads a stored video kind', () => {
    localStorage.setItem('gymmie.logWorkoutKind', 'video')
    expect(readLogWorkoutKind()).toBe('video')
  })

  it('falls back to gym for an invalid value', () => {
    localStorage.setItem(LOG_WORKOUT_KIND_KEY, 'swim')
    expect(readLogWorkoutKind()).toBe('gym')
  })

  it('writes the chosen kind under the documented key', () => {
    writeLogWorkoutKind('video')
    expect(localStorage.getItem('gymmie.logWorkoutKind')).toBe('video')
  })

  it('does not throw when localStorage is unavailable', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
    })
    expect(readLogWorkoutKind()).toBe('gym')
    expect(() => writeLogWorkoutKind('video')).not.toThrow()
  })
})
