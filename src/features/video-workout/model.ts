// Video Workout rules shared by the API routes and (later) the form: link
// policy, name policy, offset-qualified timestamp parsing and date derivation.
// See ADR-0008 and the Video Workouts spec §2.
import { dayjs, getLocalCalendarDate, isValidCalendarDate } from '../../lib/utils/calendar'

const MAX_LINK_LENGTH = 2048
const MAX_NAME_LENGTH = 100
const MIN_DURATION_MS = 60_000
const MAX_DURATION_MS = 36_000_000
const FUTURE_TOLERANCE_MS = 5 * 60_000

// Trim, reject internal whitespace, require an http(s) URL with a host, and
// return the serialized `href` (what gets stored). null when invalid.
export function normalizeVideoLink(input: string): string | null {
  if (typeof input !== 'string') return null
  const trimmed = input.trim()
  if (trimmed === '' || /\s/.test(trimmed)) return null
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  if (url.hostname === '') return null
  return url.href.length <= MAX_LINK_LENGTH ? url.href : null
}

// The href to render as an anchor, or null: legacy or bad values render as
// plain text with no anchor.
export function safeVideoHref(link: string | null | undefined): string | null {
  return typeof link === 'string' ? normalizeVideoLink(link) : null
}

export function isVideoWorkout(
  x: { video_url?: string | null } | { videoUrl?: string | null },
): boolean {
  const link = 'video_url' in x ? x.video_url : (x as { videoUrl?: string | null }).videoUrl
  return typeof link === 'string' && link !== ''
}

// Trimmed, non-blank, <= 100 characters; null otherwise.
export function normalizeVideoName(name: unknown): string | null {
  if (typeof name !== 'string') return null
  const trimmed = name.trim()
  return trimmed !== '' && trimmed.length <= MAX_NAME_LENGTH ? trimmed : null
}

export interface ParsedTimestamp {
  // The instant, ms since epoch.
  ms: number
  // Offset of the string, minutes east of UTC.
  offsetMinutes: number
  // Calendar date of the string read in its own offset (YYYY-MM-DD).
  localDate: string
}

const OFFSET_ISO =
  /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{3}))?)?(?:Z|([+-])(\d{2}):(\d{2}))$/

// Strict ISO timestamp WITH an explicit offset (Z or ±HH:MM within
// -12:00..+14:00). Naive strings, impossible dates and out-of-range fields
// return null.
export function parseOffsetTimestamp(value: unknown): ParsedTimestamp | null {
  if (typeof value !== 'string') return null
  const m = OFFSET_ISO.exec(value)
  if (!m) return null
  const [, date, hh, mm, ss = '0', sss = '0', sign, oh, om] = m
  if (!isValidCalendarDate(date)) return null
  if (Number(hh) > 23 || Number(mm) > 59 || Number(ss) > 59) return null
  let offsetMinutes = 0
  if (sign) {
    if (Number(om) > 59) return null
    offsetMinutes = (sign === '-' ? -1 : 1) * (Number(oh) * 60 + Number(om))
    if (offsetMinutes < -720 || offsetMinutes > 840) return null
  }
  const [y, mo, d] = date.split('-').map(Number)
  const ms =
    Date.UTC(y, mo - 1, d, Number(hh), Number(mm), Number(ss), Number(sss)) - offsetMinutes * 60_000
  return { ms, offsetMinutes, localDate: date }
}

function dateInOffset(nowMs: number, offsetMinutes: number): string {
  return new Date(nowMs + offsetMinutes * 60_000).toISOString().slice(0, 10)
}

export type VideoTimesResult = { ok: true; date: string } | { ok: false; error: string }

// Validate a Video Workout's start/end pair and derive its `date`: the start's
// local calendar date in the start string's own offset. Offsets may differ.
export function deriveVideoTimes(start: unknown, end: unknown, nowMs: number): VideoTimesResult {
  const s = parseOffsetTimestamp(start)
  const e = parseOffsetTimestamp(end)
  if (!s || !e) {
    return {
      ok: false,
      error: 'start_time and end_time must be ISO timestamps with an explicit offset',
    }
  }
  const duration = e.ms - s.ms
  if (duration < MIN_DURATION_MS || duration > MAX_DURATION_MS) {
    return { ok: false, error: 'Video Workout duration must be 1 to 600 minutes' }
  }
  if (e.ms > nowMs + FUTURE_TOLERANCE_MS) {
    return { ok: false, error: 'Video Workout cannot end in the future' }
  }
  if (s.localDate > dateInOffset(nowMs, s.offsetMinutes)) {
    return { ok: false, error: 'Video Workout cannot be dated in the future' }
  }
  return { ok: true, date: s.localDate }
}

// --- Form helpers (client side) ---

const DATETIME_LOCAL_FORMAT = 'YYYY-MM-DDTHH:mm'
const PAST_DAY_FINISH_HOUR = 18

// A <input type=datetime-local> value for a local Date (no seconds, no offset).
export function formatDatetimeLocal(d: Date): string {
  return dayjs(d).format(DATETIME_LOCAL_FORMAT)
}

// Finished-at default: today (or no date) -> now; a past date -> 18:00 that day
// (a 10 h cap means an 18:00 finish never crosses midnight); a future date is
// clamped to now since a Video Workout cannot be future-dated.
export function initialFinishedAt(defaultDate: string | undefined, now: Date): string {
  if (!defaultDate || defaultDate >= getLocalCalendarDate(now)) return formatDatetimeLocal(now)
  return `${defaultDate}T${PAST_DAY_FINISH_HOUR}:00`
}

// Offset-qualified start/end strings in the user's local offset for the API:
// start = finished-at minus minutes. The server derives `date` from the start
// string's own offset, so each string carries its own local offset.
export function buildVideoTimes(
  finishedAtLocal: string,
  minutes: number,
): { start_time: string; end_time: string } {
  const end = dayjs(finishedAtLocal)
  const start = end.subtract(minutes, 'minute')
  return { start_time: start.format(), end_time: end.format() }
}

export function minutesBetween(startIso: string, endIso: string): number {
  return Math.round((new Date(endIso).getTime() - new Date(startIso).getTime()) / 60_000)
}

export interface VideoFormInput {
  name: string
  link: string
  minutes: string
  finishedAt: string
}

export interface VideoFormValue {
  name: string
  link: string
  minutes: number
  finishedAt: string
}

export type VideoFormErrors = Partial<Record<keyof VideoFormInput, string>>

export type VideoFormResult =
  | { ok: true; value: VideoFormValue }
  | { ok: false; errors: VideoFormErrors }

export function validateVideoForm(input: VideoFormInput, now: Date): VideoFormResult {
  const errors: VideoFormErrors = {}
  const name = normalizeVideoName(input.name)
  if (name === null) errors.name = 'Enter a name (up to 100 characters).'
  const link = normalizeVideoLink(input.link)
  if (link === null) errors.link = 'Enter a valid http(s) link.'
  const minutesText = input.minutes.trim()
  const minutes = /^\d+$/.test(minutesText) ? Number(minutesText) : Number.NaN
  if (!(minutes >= 1 && minutes <= 600))
    errors.minutes = 'Minutes must be a whole number from 1 to 600.'
  const finishedAtValid =
    /^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}$/.test(input.finishedAt) &&
    dayjs(input.finishedAt).isValid()
  if (!finishedAtValid) errors.finishedAt = 'Choose when you finished.'
  else if (input.finishedAt > formatDatetimeLocal(now)) {
    errors.finishedAt = 'Finished-at cannot be in the future.'
  }
  if (name === null || link === null || Object.keys(errors).length > 0) return { ok: false, errors }
  return { ok: true, value: { name, link, minutes, finishedAt: input.finishedAt } }
}
