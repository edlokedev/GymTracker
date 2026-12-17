import { describe, expect, it } from 'vitest'
import {
  deriveVideoTimes,
  isVideoWorkout,
  normalizeVideoLink,
  normalizeVideoName,
  parseOffsetTimestamp,
  safeVideoHref,
} from './model'

describe('normalizeVideoLink', () => {
  it('stores the serialized href of a valid https link', () => {
    expect(normalizeVideoLink('https://www.youtube.com/watch?v=abc')).toBe(
      'https://www.youtube.com/watch?v=abc',
    )
  })

  it('trims and serializes host-only input', () => {
    expect(normalizeVideoLink('  https://example.com  ')).toBe('https://example.com/')
  })

  it('normalizes a scheme without slashes to its href', () => {
    expect(normalizeVideoLink('https:example.com')).toBe('https://example.com/')
  })

  it('accepts http', () => {
    expect(normalizeVideoLink('http://example.com/a')).toBe('http://example.com/a')
  })

  it.each([
    'javascript:alert(1)',
    'data:text/html,hi',
    'ftp://example.com/x',
    'https://exa mple.com',
    'https://example.com/a b',
    'https://example.com/\tx',
    'not a url',
    'example.com',
    '',
    '   ',
    'https://',
  ])('rejects %j', (input) => {
    expect(normalizeVideoLink(input)).toBeNull()
  })

  it('rejects a link whose href exceeds 2048 characters', () => {
    expect(normalizeVideoLink(`https://example.com/${'a'.repeat(2048)}`)).toBeNull()
    expect(normalizeVideoLink(`https://example.com/${'a'.repeat(2000)}`)).not.toBeNull()
  })
})

describe('safeVideoHref', () => {
  it('returns the href for a valid stored link', () => {
    expect(safeVideoHref('https://youtu.be/xyz')).toBe('https://youtu.be/xyz')
  })

  it.each([null, undefined, '', 'javascript:alert(1)', 'bad value'])('returns null for %j', (v) => {
    expect(safeVideoHref(v)).toBeNull()
  })
})

describe('isVideoWorkout', () => {
  it('reads the snake_case session projection', () => {
    expect(isVideoWorkout({ video_url: 'https://a.example/v' })).toBe(true)
    expect(isVideoWorkout({ video_url: null })).toBe(false)
    expect(isVideoWorkout({})).toBe(false)
  })

  it('reads the camelCase calendar-detail projection', () => {
    expect(isVideoWorkout({ videoUrl: 'https://a.example/v' })).toBe(true)
    expect(isVideoWorkout({ videoUrl: null })).toBe(false)
  })
})

describe('normalizeVideoName', () => {
  it('trims before validating', () => {
    expect(normalizeVideoName(`  ${'x'.repeat(100)}  `)).toBe('x'.repeat(100))
  })

  it.each(['', '   ', 'x'.repeat(101), null, undefined, 5])('rejects %j', (v) => {
    expect(normalizeVideoName(v)).toBeNull()
  })
})

describe('parseOffsetTimestamp', () => {
  it('parses Z, seconds and milliseconds', () => {
    expect(parseOffsetTimestamp('2026-12-17T10:00:00.500Z')).toEqual({
      ms: Date.UTC(2026, 11, 17, 10, 0, 0, 500),
      offsetMinutes: 0,
      localDate: '2026-12-17',
    })
  })

  it("reads the local date in the string's own offset", () => {
    const p = parseOffsetTimestamp('2026-12-17T23:50:00+08:00')
    expect(p?.localDate).toBe('2026-12-17')
    expect(p?.ms).toBe(Date.UTC(2026, 11, 17, 15, 50))
    expect(p?.offsetMinutes).toBe(480)
  })

  it('accepts seconds-less and negative offsets', () => {
    expect(parseOffsetTimestamp('2026-12-17T00:10-05:00')?.ms).toBe(Date.UTC(2026, 11, 17, 5, 10))
  })

  it.each([
    '2026-12-17T10:00:00',
    '2026-12-17 10:00:00Z',
    '2026-12-17',
    '2026-02-31T10:00:00Z',
    '2026-12-17T24:00:00Z',
    '2026-12-17T10:60:00Z',
    '2026-12-17T10:00:60Z',
    '2026-12-17T10:00:00+25:00',
    '2026-12-17T10:00:00-12:30',
    '2026-12-17T10:00:00+14:30',
    '2026-12-17T10:00:00+08:60',
    '2026-12-17T10:00:00.5Z',
    5,
    null,
  ])('rejects %j', (v) => {
    expect(parseOffsetTimestamp(v)).toBeNull()
  })

  it('accepts the offset extremes -12:00 and +14:00', () => {
    expect(parseOffsetTimestamp('2026-12-17T10:00:00-12:00')).not.toBeNull()
    expect(parseOffsetTimestamp('2026-12-17T10:00:00+14:00')).not.toBeNull()
  })
})

describe('deriveVideoTimes', () => {
  const now = Date.UTC(2026, 11, 17, 12, 0, 0)

  it('derives the local start date and allows differing offsets', () => {
    const r = deriveVideoTimes(
      '2026-12-17T23:50:00+08:00',
      '2026-12-18T00:20:00+08:00',
      Date.UTC(2026, 11, 18, 1),
    )
    expect(r).toEqual({ ok: true, date: '2026-12-17' })
    const mixed = deriveVideoTimes('2026-12-17T10:00:00+01:00', '2026-12-17T10:30:00Z', now)
    expect(mixed).toEqual({ ok: true, date: '2026-12-17' })
  })

  it('rejects durations under 1 minute and over 600 minutes (ms bounds)', () => {
    expect(deriveVideoTimes('2026-12-17T10:00:00Z', '2026-12-17T10:00:59.999Z', now).ok).toBe(false)
    expect(deriveVideoTimes('2026-12-17T01:00:00Z', '2026-12-17T01:01:00Z', now).ok).toBe(true)
    expect(deriveVideoTimes('2026-12-17T01:00:00Z', '2026-12-17T11:00:00Z', now).ok).toBe(true)
    expect(deriveVideoTimes('2026-12-17T01:00:00Z', '2026-12-17T11:00:00.001Z', now).ok).toBe(false)
  })

  it('rejects an end more than 5 minutes in the future, allows within', () => {
    expect(deriveVideoTimes('2026-12-17T11:30:00Z', '2026-12-17T12:05:00Z', now).ok).toBe(true)
    expect(deriveVideoTimes('2026-12-17T11:30:00Z', '2026-12-17T12:05:00.001Z', now).ok).toBe(false)
  })

  it('rejects a derived date after server-now expressed in the start offset (midnight boundary)', () => {
    // Server now 2026-12-17T15:59Z = 23:59+08:00. Start 00:00+08:00 next day is
    // 16:00Z: its end (16:01Z) is within the 5-minute tolerance, but the local
    // date 2026-12-18 is after "today" in +08:00.
    const boundaryNow = Date.UTC(2026, 11, 17, 15, 59)
    const r = deriveVideoTimes(
      '2026-12-18T00:00:00+08:00',
      '2026-12-18T00:01:00+08:00',
      boundaryNow,
    )
    expect(r.ok).toBe(false)
  })

  it('rejects naive or malformed timestamps', () => {
    expect(deriveVideoTimes('2026-12-17T10:00:00', '2026-12-17T10:30:00Z', now).ok).toBe(false)
    expect(deriveVideoTimes('2026-12-17T10:00:00Z', undefined, now).ok).toBe(false)
  })
})
